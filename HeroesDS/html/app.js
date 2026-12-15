// HeroesDS in the browser: the strategic map as on the 3DS (h20): the paper texture
// tinted by the counties' owners, fog of war, heroes marching county by county, battles,
// the computer's turn, diplomacy. The rules are world/world.lua and combat/*.lua,
// unchanged, run by fengari (Lua in JavaScript) through game.lua; this file only draws.
// Data: ./data/ = the romfs of a 3DS build (?data=<folder>: a map of make_m3.py --out).
"use strict";

const DATA = (new URLSearchParams(location.search).get("data") || "data").replace(/\/?$/, "/");
const COMBAT = ["num", "rng", "stats", "grid", "hex", "board", "damage", "magic", "casting",
  "heroes", "abilities", "ai", "battle"];
const RES_PL = { gold: "złoto", wood: "drewno", ore: "ruda", crystal: "kryształ", sulfur: "siarka",
  mercury: "rtęć", gems: "klejnoty" };
const KIND_SEA = 1, KIND_NEUTRAL = 2;
const canvas = document.getElementById("map"), ctx = canvas.getContext("2d");
const info = document.getElementById("info");

const S = {
  map: null, scen: null, style: null, creatures: null, N: 0,
  paper: null, ids: null, image: null, img: null, middles: null, next: null,
  st: null, fogOn: true, known: null, seen: null,
  hero: 0, county: -1, view: "hero", why: "", trails: [], lastNews: [],
  cam: { x: 0, y: 0, scale: 1 },
};

const fetchOk = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error("Brak pliku " + path); return r; };
const fetchBuf = async (p) => (await fetchOk(p)).arrayBuffer();
const fetchText = async (p) => (await fetchOk(p)).text();
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

// --- Lua (fengari) ---------------------------------------------------------------------
const { lua, lauxlib, lualib, to_luastring } = fengari;
const L = lauxlib.luaL_newstate();
lualib.luaL_openlibs(L);
function luaRun(code) {
  if (lauxlib.luaL_loadstring(L, to_luastring(code)) !== 0 || lua.lua_pcall(L, 0, 1, 0) !== 0) {
    const e = lua.lua_tojsstring(L, -1);
    lua.lua_pop(L, 1);
    throw new Error("Lua: " + e);
  }
  const s = lua.lua_tojsstring(L, -1);
  lua.lua_pop(L, 1);
  return s;
}
function luaGlobal(name, text) {
  lua.lua_pushstring(L, to_luastring(text));
  lua.lua_setglobal(L, to_luastring(name));
}
const G = (fn, ...args) => JSON.parse(luaRun(`return require("game").${fn}(${args.map(toLua).join(",")})`));

// --- loading ---------------------------------------------------------------------------
async function load() {
  S.map = parseMap3d(await fetchBuf(DATA + "map3d.bin"));
  S.scen = parseLuaData(await fetchText(DATA + "scenario.lua"));
  S.style = parseLuaData(await fetchText(DATA + "style.lua"));
  const { h, regions, counties } = S.map;
  const provById = new Map(S.scen.provinces.map((p) => [p.id, p]));
  regions.forEach((r) => { const p = provById.get(r.id); if (p && p.name) r.name = p.name; });
  const realmIndex = new Map(S.scen.realms.map((r, i) => [r.id, i]));
  const owner = regions.map((r) => {
    if (r.kind !== 0) return -1;
    const p = provById.get(r.id);
    return p && p.owner ? realmIndex.get(p.owner) ?? -1 : -1;
  });

  const T = h.tiles, n = h.tex;
  S.N = T * n;
  S.paper = new Uint16Array(S.N * S.N);
  S.ids = new Uint16Array(S.N * S.N);
  const order = tileOrder(n);
  for (let j = 0; j < T; j++) {
    for (let i = 0; i < T; i++) {
      info.textContent = `Wczytywanie kafla ${j * T + i + 1}/${T * T}…`;
      const t = await parseTile(await fetchBuf(`${DATA}tiles/${i}_${j}.bin`), n, order);
      for (let y = 0; y < n; y++) {
        S.paper.set(t.paper.subarray(y * n, y * n + n), (j * n + y) * S.N + i * n);
        S.ids.set(t.ids.subarray(y * n, y * n + n), (j * n + y) * S.N + i * n);
      }
    }
  }
  info.textContent = "Sąsiedztwo powiatów…";
  await new Promise((r) => setTimeout(r));
  S.next = countyNeighbours(S.ids, S.N, counties.length);
  S.middles = countyMiddles(S.ids, S.N, counties.length);

  info.textContent = "Zasady gry (Lua)…";
  let pre = "";
  for (const c of COMBAT) pre += preloadLua("combat." + c, await fetchText(`../combat/${c}.lua`));
  pre += preloadLua("world.world", await fetchText("../world/world.lua"));
  pre += preloadLua("game", await fetchText("game.lua"));
  luaRun(pre + "return ''");
  // creatures (from the player's copy of the game) and the battlefield: without them no battles
  let cr = "nil", bf = "nil";
  try {
    const crText = await fetchText(DATA + "rules/creatures.lua").catch(() => fetchText("data/rules/creatures.lua"));
    S.creatures = parseLuaData(crText);
    luaGlobal("DATA_CR", crText);
    cr = "load(DATA_CR)()";
    const field = (S.scen.battle && S.scen.battle.battlefield) || "river";
    luaGlobal("DATA_BF", await fetchText(DATA + `battlefields/${field}.lua`).catch(() => fetchText(`../battlefields/${field}.lua`)));
    bf = "load(DATA_BF)()";
  } catch (e) { console.warn("bez bitew:", e.message); }
  const at = (x, z) => {
    const c = S.ids[Math.floor(toPx(z)) * S.N + Math.floor(toPx(x))];
    return c < counties.length ? c : -1;
  };
  const { m, starts } = worldSetup(S.map, S.scen, owner, S.next, at);
  luaGlobal("DATA_M", "return " + toLua({ m, starts }));
  S.st = JSON.parse(luaRun(`local d = load(DATA_M)(); return require("game").start(d.m, d.starts, ${cr}, ${bf})`));
  S.hero = S.st.heroes.findIndex((x) => x.realm === S.st.player) + 1;
  S.fogOn = S.scen.fog !== false;
  S.known = new Uint8Array(counties.length);
  S.image = new ImageData(S.N, S.N);
  S.img = document.createElement("canvas");
  S.img.width = S.img.height = S.N;
  fitView();
  if (S.hero) centreOn(S.st.heroes[S.hero - 1].county, 3);
  repaint();
}

// --- what is seen ----------------------------------------------------------------------
// the player's counties, their neighbours and the neighbours of the player's heroes are
// seen; once seen, a county stays known (dimmer)
function fogUpdate() {
  const nc = S.map.counties.length, st = S.st;
  S.seen = new Uint8Array(nc).fill(S.fogOn ? 0 : 2);
  if (!S.fogOn) return;
  const see = (c) => { S.seen[c] = 2; for (const k of S.next[c]) S.seen[k] = 2; };
  st.owners.forEach((o, c) => { if (o === st.player) see(c); });
  st.heroes.forEach((x) => { if (x.realm === st.player && !x.dead) see(x.county); });
  for (let c = 0; c < nc; c++) {
    if (S.seen[c] === 2) S.known[c] = 1;
    else if (S.known[c]) S.seen[c] = 1;
  }
}

// the colour a county's paper is multiplied by: its owner's (main.c regionTint)
function countyTint(c) {
  const g = S.map.regions[S.map.counties[c].region], v = S.style.view;
  if (g.kind === KIND_SEA) return [255, 255, 255];
  const o = S.st.owners[c];
  if (g.kind === KIND_NEUTRAL || o < 0) return v.neutral;
  const col = S.scen.realms[o].color, k = v.tint;
  return col.map((x) => k * x + (1 - k) * 255);
}

// the counties the chosen hero may march to now
function reachable() {
  const h = S.hero && S.st.heroes[S.hero - 1];
  const out = new Set();
  if (!h || h.dead || h.moves <= 0 || h.realm !== S.st.player) return out;
  for (const c of S.next[h.county]) if (S.map.regions[S.map.counties[c].region].kind === 0) out.add(c);
  return out;
}

function repaint() {
  fogUpdate();
  const { counties } = S.map, v = S.style.view;
  const tint = counties.map((c, k) => countyTint(k));
  const reach = reachable();
  const light = counties.map((c, k) => (k === S.county ? 1.45 : reach.has(k) ? 1.22 : 1));
  const un = v.fog.unseen, se = v.fog.seen;
  const out = S.image.data;
  for (let k = 0; k < S.paper.length; k++) {
    const c = S.paper[k], id = S.ids[k];
    let r = ((c >> 11) & 31) << 3, g = ((c >> 5) & 63) << 2, b = (c & 31) << 3;
    if (id < counties.length) {
      const t = tint[id], f = light[id];
      r = Math.min(255, (r * t[0] >> 8) * f); g = Math.min(255, (g * t[1] >> 8) * f); b = Math.min(255, (b * t[2] >> 8) * f);
      const s = S.seen[id];
      if (s < 2) {
        const fc = s === 0 ? un : se, a = fc[3] / 255;
        r = r * (1 - a) + fc[0] * a; g = g * (1 - a) + fc[1] * a; b = b * (1 - a) + fc[2] * a;
      }
    }
    const o = k * 4;
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
  }
  S.img.getContext("2d").putImageData(S.image, 0, 0);
  showPanel();
  draw();
}

// --- the view --------------------------------------------------------------------------
const toPx = (x) => (x / S.map.h.world + 0.5) * S.N;
const screenOf = (px, py) => [S.cam.x + px * S.cam.scale, S.cam.y + py * S.cam.scale];
const middleOf = (c) => S.middles[c] || [toPx(S.map.counties[c].cx), toPx(S.map.counties[c].cz)];

function fitView() {
  canvas.width = innerWidth; canvas.height = innerHeight;
  S.cam.scale = Math.min(canvas.width, canvas.height) / S.N;
  S.cam.x = (canvas.width - S.N * S.cam.scale) / 2;
  S.cam.y = (canvas.height - S.N * S.cam.scale) / 2;
}
function centreOn(c, scale) {
  const [px, py] = middleOf(c);
  if (scale) S.cam.scale = scale * Math.min(canvas.width, canvas.height) / S.N;
  S.cam.x = canvas.width * 0.6 - px * S.cam.scale;
  S.cam.y = canvas.height / 2 - py * S.cam.scale;
}

function draw() {
  const bg = S.style.view.background;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = `rgb(${bg})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = S.cam.scale < 1;
  ctx.setTransform(S.cam.scale, 0, 0, S.cam.scale, S.cam.x, S.cam.y);
  ctx.drawImage(S.img, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  labels();
  trails();
  pawns();
}

function labels() {
  const v = S.style.view, pxPerCell = S.cam.scale * S.N / S.map.h.world;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (pxPerCell > 14) {
    ctx.font = "italic 12px Georgia";
    ctx.fillStyle = `rgb(${v.labels.county})`;
    S.map.counties.forEach((c, k) => {
      if (!c.vcount || !S.seen[k]) return;
      const [sx, sy] = screenOf(toPx(c.cx), toPx(c.cz));
      ctx.fillText(c.name, sx, sy + 16);
    });
  }
  ctx.font = `bold ${Math.max(10, Math.min(20, pxPerCell * 1.6))}px Georgia`;
  ctx.fillStyle = `rgb(${v.labels.province})`;
  const seenRegion = new Uint8Array(S.map.regions.length);
  S.map.counties.forEach((c, k) => { if (S.seen[k]) seenRegion[c.region] = 1; });
  S.map.regions.forEach((g, i) => {
    if (g.kind === KIND_NEUTRAL || !seenRegion[i] || (g.kind === KIND_SEA && pxPerCell < 3)) return;
    const [sx, sy] = screenOf(toPx(g.cx), toPx(g.cz));
    ctx.fillText(g.kind === KIND_SEA ? g.name : g.name.toUpperCase(), sx, sy);
  });
}

// the computer's marches of the last turn, as dotted lines
function trails() {
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 2;
  for (const t of S.trails) {
    if (!t.path.some((c) => S.seen[c] === 2)) continue;
    ctx.strokeStyle = `rgba(${S.scen.realms[t.realm].color},0.9)`;
    ctx.beginPath();
    t.path.forEach((c, i) => { const [x, y] = screenOf(...middleOf(c)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
  }
  ctx.restore();
}

function pawnRadius() { return Math.max(7, Math.min(15, S.cam.scale * S.N / S.map.h.world * 0.45)); }

// heroes: a shield in the realm's colour (the 3DS's far-away look), moves as dots
function pawns() {
  const R = pawnRadius();
  S.st.heroes.forEach((h, i) => {
    if (h.dead || (S.fogOn && S.seen[h.county] !== 2)) return;
    let [x, y] = screenOf(...middleOf(h.county));
    if (drag && drag.pawn === i + 1 && drag.moved) { x = drag.mx; y = drag.my; }
    const col = S.scen.realms[h.realm].color;
    ctx.save();
    if (i + 1 === S.hero) { ctx.shadowColor = "#fff6c8"; ctx.shadowBlur = 14; }
    ctx.beginPath();
    ctx.moveTo(x - R, y - R); ctx.lineTo(x + R, y - R); ctx.lineTo(x + R, y + R * 0.2);
    ctx.quadraticCurveTo(x + R, y + R, x, y + R * 1.35);
    ctx.quadraticCurveTo(x - R, y + R, x - R, y + R * 0.2);
    ctx.closePath();
    ctx.fillStyle = `rgb(${col})`; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2; ctx.strokeStyle = "#2a1a0c"; ctx.stroke();
    ctx.fillStyle = col[0] + col[1] + col[2] > 500 ? "#2a1a0c" : "#fff8e8";
    ctx.font = `bold ${Math.round(R * 1.1)}px Georgia`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(S.scen.realms[h.realm].name[0], x, y);
    if (h.realm === S.st.player) {
      for (let k = 0; k < 3; k++) {
        ctx.beginPath(); ctx.arc(x - 6 + k * 6, y + R * 1.35 + 6, 2.4, 0, 7);
        ctx.fillStyle = k < h.moves ? "#ffe680" : "#5a4630"; ctx.fill();
      }
    }
    ctx.restore();
  });
}

// --- the panel (the 3DS's top screen) --------------------------------------------------
const realmName = (f) => (f >= 0 ? S.scen.realms[f].name : "niczyja");
const shield = (f) => (f >= 0 ? `<span class="shield" style="background:rgb(${S.scen.realms[f].color})"></span>` : "");
const countyPlace = (c) => {
  const cty = S.map.counties[c], g = S.map.regions[cty.region];
  return cty.vcount ? `${cty.name}, ${g.name}` : g.name;
};
const armyText = (army) => army.filter((s) => s[1] > 0).map((s) => {
  const cr = S.creatures && S.creatures[s[0]];
  return `${s[1]} ${cr ? (s[1] === 1 ? cr.name : cr.plural) : s[0]}`;
}).join(", ") || "nikt";

function resources(r) {
  return `<div class="res">` + S.st.resources.map((k) =>
    `<span>${RES_PL[k]}<br><b>${r.treasury[k]}</b> ${r.income[k] ? `<i>+${r.income[k]}</i>` : ""}</span>`).join("") + `</div>`;
}

function showPanel() {
  const st = S.st, me = st.realms[st.player];
  let s = `<h2>${shield(st.player)}${esc(realmName(st.player))}</h2>
    <div class="dim">Tydzień ${st.turn} · powiaty: ${me.counties} · reputacja ${me.reputation}</div>`;
  if (S.view === "realm") s += realmView();
  else {
    const h = S.hero && st.heroes[S.hero - 1];
    if (h && !h.dead) {
      s += `<h3>${shield(h.realm)}Bohater: ${esc(realmName(h.realm))}</h3>
        W ${esc(countyPlace(h.county))}<br>
        <span class="dim">Armia: ${esc(armyText(h.army))}</span><br>`;
      if (h.realm === st.player) s += `Ruchy: <b>${h.moves}</b> z 3 <span class="dim">— przeciągnij tarczę na sąsiedni powiat</span>`;
    }
    if (S.county >= 0) {
      const c = S.county, o = st.owners[c];
      const inc = G("county_income", c);
      const dep = st.deposits.find((d) => d[0] === c);
      s += `<h3>${esc(countyPlace(c))}</h3>${shield(o)}${esc(realmName(o))}` +
        (Object.keys(inc).length ? `<br><span class="dim">daje tygodniowo: ${Object.entries(inc).map(([k, v]) => `${v} ${RES_PL[k]}`).join(", ")}</span>` : "") +
        (dep ? `<br><span class="dim">złoże: ${RES_PL[dep[1]]} (${dep[2] ? "kopalnia działa" : "żyła do zbudowania"})</span>` : "");
    }
  }
  if (S.why) s += `<div class="why">${esc(S.why)}</div>`;
  s += resources(me);
  const news = st.news.length ? st.news : S.lastNews;
  if (news.length) s += `<h3>Wieści</h3><ul class="news">${news.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  s += `<div class="bar"><button onclick="endTurn()">Koniec tury (Enter)</button>
    <button onclick="toggleRealm()">${S.view === "realm" ? "Mapa" : "Państwo i dyplomacja"} (D)</button>
    <button onclick="nextHero()">Następny bohater</button></div>`;
  info.className = "";
  info.innerHTML = s;
}

function realmView() {
  const st = S.st;
  let s = `<h3>Dyplomacja</h3><table class="dip">`;
  st.realms.forEach((r, f) => {
    if (f === st.player || r.counties === 0) return;
    s += `<tr><td>${shield(f)}${esc(realmName(f))}<br><span class="dim">${r.counties} pow. · rep. ${r.reputation}</span></td>
      <td>${r.war ? "<b>wojna</b>" : "pokój"}<br><span class="dim">wrogość ${r.hostility}${r.cause ? ` · powód do wojny: ${r.cause} t.` : ""}</span></td><td>`;
    s += r.war
      ? `<button onclick="diplo('offer_peace',${f})">pokój${r.peace ? " ✓" : ""}</button>`
      : `<button onclick="diplo('declare_war',${f})">wojna</button> <button onclick="diplo('ultimatum',${f})">ultimatum</button>`;
    s += `</td></tr>`;
  });
  return s + `</table>`;
}

// --- actions ---------------------------------------------------------------------------
function refresh() { S.st = G("state"); repaint(); }

function modal(text, buttons) {
  const m = document.getElementById("modal");
  document.getElementById("modalText").innerHTML = text;
  const bar = document.getElementById("modalBar");
  bar.innerHTML = "";
  for (const [label, fn] of buttons) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => { m.style.display = "none"; if (fn) fn(); };
    bar.appendChild(b);
  }
  m.style.display = "flex";
}

function tryMarch(h, c) {
  const p = G("prompt", h, c);
  if (p.why !== undefined) { S.why = p.why; showPanel(); return; }
  const go = (surprise) => {
    const r = G("march", h, c, surprise);
    S.why = r.why || "";
    if (r.ok && r.ev.battle) modal(`<b>Bitwa</b><br>${esc(r.ev.battle.text)}<br><span class="dim">rundy: ${r.ev.battle.rounds}</span>`, [["Dalej"]]);
    refresh();
  };
  if (p.ask === "treachery") modal(`<b>Zdrada?</b><br>${esc(p.text)}`, [["Atakuj bez wypowiedzenia", () => go(true)], ["Nie"]]);
  else if (p.ask === "battle") modal(`<b>Bitwa</b><br>${esc(p.text)}`, [["Atakuj", () => go(false)], ["Nie"]]);
  else go(false);
}

function endTurn() {
  info.innerHTML += `<div class="dim">Komputer myśli…</div>`;
  setTimeout(() => {
    const before = S.st.heroes.map((h) => h.county);
    const r = G("end_turn");
    S.trails = r.done.map((d) => ({ realm: S.st.heroes[d.hero - 1].realm, path: [before[d.hero - 1], ...d.steps] }));
    S.lastNews = r.news;
    S.why = "";
    refresh();
    const mine = r.done.flatMap((d) => d.battles).filter((b) => b.text && r.news.includes(b.text));
    if (mine.length) modal(mine.map((b) => esc(b.text)).join("<br>"), [["Dalej"]]);
  }, 20);
}

function toggleRealm() { S.view = S.view === "realm" ? "hero" : "realm"; showPanel(); }
function diplo(fn, f) { const r = G(fn, f); S.why = r.text || ""; refresh(); }
function nextHero() {
  const mine = S.st.heroes.map((h, i) => i + 1).filter((i) => { const h = S.st.heroes[i - 1]; return h.realm === S.st.player && !h.dead; });
  if (!mine.length) return;
  S.hero = mine[(mine.indexOf(S.hero) + 1) % mine.length];
  centreOn(S.st.heroes[S.hero - 1].county);
  repaint();
}

// --- input -----------------------------------------------------------------------------
function pawnAt(sx, sy) {
  const R = pawnRadius() * 1.3;
  for (let i = S.st.heroes.length - 1; i >= 0; i--) {
    const h = S.st.heroes[i];
    if (h.dead || (S.fogOn && S.seen[h.county] !== 2)) continue;
    const [x, y] = screenOf(...middleOf(h.county));
    if (Math.abs(sx - x) < R && Math.abs(sy - y) < R * 1.2) return i + 1;
  }
  return 0;
}
function countyAt(sx, sy) {
  const px = Math.floor((sx - S.cam.x) / S.cam.scale), py = Math.floor((sy - S.cam.y) / S.cam.scale);
  if (px < 0 || py < 0 || px >= S.N || py >= S.N) return -1;
  const id = S.ids[py * S.N + px];
  return id < S.map.counties.length ? id : -1;
}

let drag = null;
canvas.addEventListener("mousedown", (e) => {
  if (!S.st) return;
  const p = pawnAt(e.clientX, e.clientY);
  drag = { x: e.clientX, y: e.clientY, moved: false, pawn: p && S.st.heroes[p - 1].realm === S.st.player ? p : 0, hit: p };
  canvas.style.cursor = "grabbing";
});
addEventListener("mousemove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.pawn) { drag.mx = e.clientX; drag.my = e.clientY; }
  else { S.cam.x += dx; S.cam.y += dy; drag.x = e.clientX; drag.y = e.clientY; }
  draw();
});
addEventListener("mouseup", (e) => {
  canvas.style.cursor = "grab";
  const d = drag;
  drag = null;
  if (!d || !S.st) return;
  if (d.pawn && d.moved) {          // a pawn dragged onto a county: march
    S.hero = d.pawn;
    const c = countyAt(e.clientX, e.clientY);
    if (c >= 0) tryMarch(d.pawn, c);
    draw();
    return;
  }
  if (d.moved) return;
  if (d.hit) { S.hero = d.hit; S.why = ""; S.view = "hero"; repaint(); return; }
  const c = countyAt(e.clientX, e.clientY);
  if (c >= 0 && reachable().has(c)) { tryMarch(S.hero, c); return; }
  S.county = c === S.county ? -1 : c;
  S.why = "";
  repaint();
});
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const k = Math.exp(-e.deltaY * 0.0015), s = Math.min(8, Math.max(0.1, S.cam.scale * k));
  const f = s / S.cam.scale;
  S.cam.x = e.clientX - (e.clientX - S.cam.x) * f;
  S.cam.y = e.clientY - (e.clientY - S.cam.y) * f;
  S.cam.scale = s;
  draw();
}, { passive: false });
addEventListener("keydown", (e) => {
  if (!S.st || document.getElementById("modal").style.display === "flex") return;
  if (e.key === "Enter") endTurn();
  else if (e.key === "d" || e.key === "D") toggleRealm();
  else if (e.key === "f" || e.key === "F") { S.fogOn = !S.fogOn; repaint(); }
  else if (e.key === "Escape") { S.county = -1; S.why = ""; repaint(); }
});
addEventListener("resize", () => { if (S.img) { canvas.width = innerWidth; canvas.height = innerHeight; draw(); } });

load().catch((e) => { info.textContent = "Błąd: " + e.message; console.error(e); });
