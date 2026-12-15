// HeroesDS in the browser: the strategic map as on the 3DS (h20), in 3D (gl3d.js): the paper texture
// tinted by the counties' owners, fog of war, heroes marching county by county, battles,
// the computer's turn, diplomacy. The rules are world/world.lua and combat/*.lua,
// unchanged, run by fengari (Lua in JavaScript) through game.lua; this file only draws.
// Data: ./europa/ = Europe in 1700 (tools/make_europe.py); ?data=data: the invented land of the
// 3DS build, ?data=<folder>: a map of make_m3.py --out.
"use strict";

let DATA = (new URLSearchParams(location.search).get("data") || "europa").replace(/\/?$/, "/");
const COMBAT = ["num", "rng", "stats", "grid", "hex", "board", "damage", "magic", "casting",
  "heroes", "abilities", "ai", "battle"];
const RES_PL = { gold: "złoto", wood: "drewno", ore: "ruda", crystal: "kryształ", sulfur: "siarka",
  mercury: "rtęć", gems: "klejnoty" };
const KIND_SEA = 1, KIND_NEUTRAL = 2;
const canvas = document.getElementById("map"), ctx = canvas.getContext("2d");
const info = document.getElementById("info");

const S = {
  map: null, scen: null, style: null, creatures: null, N: 0,
  paper: null, ids: null, image: null, middles: null, next: null, pawnPos: [],
  st: null, fogOn: true, known: null, seen: null,
  hero: 0, county: -1, view: "hero", why: "", trails: [], lastNews: [],
};

const fetchOk = async (path) => { const r = await fetch(path, { cache: "no-cache" }); if (!r.ok) throw new Error("Brak pliku " + path); return r; };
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
  // without Europe on the disk: the invented land
  if (DATA === "europa/" && !(await fetch(DATA + "scenario.lua")).ok) DATA = "data/";
  S.map = parseMap3d(await fetchBuf(DATA + "map3d.bin"));
  S.scen = parseLuaData(await fetchText(DATA + "scenario.lua"));
  S.style = parseLuaData(await fetchText(DATA + "style.lua"));
  const { h, regions, counties } = S.map;
  const provById = new Map(S.scen.provinces.map((p) => [p.id, p]));
  regions.forEach((r) => { const p = provById.get(r.id); if (p && p.name) r.name = p.name; });
  for (const c of S.scen.counties || []) if (counties[c.id] && c.name) counties[c.id].name = c.name;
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
  for (const [a, b] of S.scen.links || []) { S.next[a].push(b); S.next[b].push(a); }   // straits
  S.houses = S.scen.realms.map((r) => {
    if (!r.house) return null;
    const im = new Image();
    im.onload = draw; im.src = `data/houses/${r.house}.png`;
    return im;
  });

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
  view = new MapView3D(document.getElementById("gl"), h.world);
  if (new URLSearchParams(location.search).get("rzut") === "3d") view.cam.ortho = false;   // ?rzut=3d
  fitView();
  if (S.hero) centreOn(S.st.heroes[S.hero - 1].county, S.scen.links ? 70 : 45);
  if (S.scen.credits) document.getElementById("status").append(" · " + S.scen.credits);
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
  view.upload(S.image);
  showPanel();
  draw();
}

// --- the view --------------------------------------------------------------------------
// --- the view: the map in 3D (gl3d.js), names, shields and marches over it -------------
const toPx = (x) => (x / S.map.h.world + 0.5) * S.N;
const toWorld = (px) => (px / S.N - 0.5) * S.map.h.world;
// a county's middle in world units (where its pawn stands)
const middleOf = (c) => {
  const m = S.middles[c];
  return m ? [toWorld(m[0] + 0.5), toWorld(m[1] + 0.5)] : [S.map.counties[c].cx, S.map.counties[c].cz];
};
let view = null;
const offScreen = (p) => !p || p[0] < -150 || p[1] < -80 || p[0] > innerWidth + 150 || p[1] > innerHeight + 80;

function fitView() {
  view.resize(innerWidth, innerHeight);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  canvas.style.width = innerWidth + "px"; canvas.style.height = innerHeight + "px";
}
function centreOn(c, dist) {
  const [x, z] = middleOf(c);
  view.cam.tx = x; view.cam.tz = z;
  if (dist) view.cam.dist = dist;
  view.clamp();
}

let frameQueued = false;
function draw() {
  if (frameQueued || !view) return;
  frameQueued = true;
  requestAnimationFrame(() => { frameQueued = false; drawNow(); });
}
function drawNow() {
  view.draw(S.style.view.background);
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  named = [];
  straits();
  houses();
  labels();
  trails();
  pawns();
}

// straits an army crosses, as dotted lines from shore to shore
function straits() {
  ctx.save();
  ctx.setLineDash([2, 5]); ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.strokeStyle = "rgba(62,38,20,.65)";
  for (const [a, b, x, z, x2, z2] of S.scen.links || []) {
    if (!S.seen[a] && !S.seen[b]) continue;
    const p = view.project(x, 0, z), q = view.project(x2, 0, z2);
    if (offScreen(p) && offScreen(q) || !p || !q) continue;
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    ctx.quadraticCurveTo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - Math.hypot(p[0] - q[0], p[1] - q[1]) * 0.15, q[0], q[1]);
    ctx.stroke();
  }
  ctx.restore();
}

const houseWidth = (f, s) => Math.max(26, Math.min(150, s * 3.6)) * (S.scen.realms[f].city ? 0.75 : 1);
const hasHouse = (f) => S.houses[f] && S.houses[f].complete && S.houses[f].naturalWidth > 0;

// names do not lie on one another: a name moves a little up or down, or is left out
let named = [];
function room(text, x, y, size) {
  const w = ctx.measureText(text).width / 2 + 3, h = size * 0.5;
  for (const up of [0, 1.1, -1.1, 2.2, 3.3]) {
    const at = y + up * size;
    if (named.some((n) => Math.abs(n[0] - x) < n[2] + w && Math.abs(n[1] - at) < n[3] + h)) continue;
    named.push([x, at, w, h]);
    return at;
  }
  return null;
}

// every realm's capital: its own town hall (Cossacks: Back to War; tools/make_europe.py --houses)
function houses() {
  const at = [];
  S.st.realms.forEach((r, f) => {
    const im = S.houses[f], c = r.capital;
    if (!hasHouse(f) || c === undefined || c === null || !S.seen[c]) return;
    const [x, z] = middleOf(c), p = view.project(x, 0, z);
    if (!offScreen(p)) at.push([im, p, houseWidth(f, view.scaleAt(x, z))]);
  });
  ctx.imageSmoothingQuality = "high";
  for (const [im, p, w] of at.sort((a, b) => a[1][1] - b[1][1])) {
    const h = w * im.naturalHeight / im.naturalWidth;
    ctx.drawImage(im, p[0] - w * 0.56, p[1] - h * 0.82, w, h);
    named.push([p[0], p[1] - h * 0.3, w * 0.36, h * 0.42]);
  }
}

// far away the realms' names over their land, instead of the provinces'
function realmNames() {
  const sum = new Map();
  S.map.counties.forEach((c, k) => {
    const o = S.st.owners[k];
    if (o < 0 || !S.seen[k]) return;
    if (!sum.has(o)) sum.set(o, []);
    sum.get(o).push(middleOf(k));
  });
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  for (const [o, pts] of [...sum].sort((a, b) => b[1].length - a[1].length)) {
    // the middle of most of the land: islands far away do not pull the name into the sea
    const med = [0, 1].map((i) => pts.map((p) => p[i]).sort((a, b) => a - b)[pts.length >> 1]);
    const [x, z] = pts.reduce((b, p) => (Math.hypot(p[0] - med[0], p[1] - med[1]) < Math.hypot(b[0] - med[0], b[1] - med[1]) ? p : b));
    const p = view.project(x, 0, z), s = view.scaleAt(x, z);
    if (offScreen(p)) continue;
    const size = Math.max(10, Math.min(34, s * (0.75 + Math.sqrt(pts.length) * 0.28))), text = S.scen.realms[o].name.toUpperCase();
    ctx.font = `bold ${Math.round(size)}px Georgia`;
    const y = room(text, p[0], p[1] + size, size);
    if (y === null) continue;
    ctx.lineWidth = size / 5; ctx.strokeStyle = "rgba(240,224,186,.55)"; ctx.strokeText(text, p[0], y);
    ctx.fillStyle = "rgba(52,30,12,.92)"; ctx.fillText(text, p[0], y);
  }
}

// names lie on the map where the 3DS put them; their size follows the distance
function labels() {
  const v = S.style.view, big = !!S.scen.links;       // big: a map with many provinces
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (big && view.scaleAt(view.cam.tx, view.cam.tz) < 15) { realmNames(); return; }
  if (big) provinceNames();
  ctx.fillStyle = `rgb(${v.labels.county})`;
  S.map.counties.forEach((c, k) => {
    if (!c.vcount || !S.seen[k]) return;
    const s = view.scaleAt(c.cx, c.cz);
    if (s < (big ? 30 : 14)) return;   // as K_COUNTY: counties' names only up close
    const p = view.project(c.cx, 0, c.cz);
    if (offScreen(p)) return;
    ctx.font = `italic ${Math.round(Math.min(15, s * 0.5))}px Georgia`;
    const y = p[1] + Math.min(16, s * 0.55);
    if (!big) ctx.fillText(c.name, p[0], y);
    else if (c.name !== S.map.regions[c.region].name) { const q = room(c.name, p[0], y, 14); if (q !== null) ctx.fillText(c.name, p[0], q); }
  });
  if (!big) provinceNames();
}

function provinceNames() {
  const v = S.style.view, big = !!S.scen.links;
  const seenRegion = new Uint8Array(S.map.regions.length);
  S.map.counties.forEach((c, k) => { if (S.seen[k]) seenRegion[c.region] = 1; });
  ctx.fillStyle = `rgb(${v.labels.province})`;
  S.map.regions.forEach((g, i) => {
    if (g.kind === KIND_NEUTRAL || !seenRegion[i]) return;
    const s = view.scaleAt(g.cx, g.cz);
    if (g.kind === KIND_SEA && s < 3) return;
    const p = view.project(g.cx, 0, g.cz);
    if (offScreen(p)) return;
    ctx.font = `bold ${Math.round(Math.max(9, Math.min(24, s * (big ? 0.42 : 1.6))))}px Georgia`;
    const text = g.kind === KIND_SEA ? g.name : g.name.toUpperCase();
    const y = big ? room(text, p[0], p[1], Math.max(9, Math.min(24, s * 0.42))) : p[1];
    if (y !== null) ctx.fillText(text, p[0], y);
  });
}

// the computer's marches of the last turn, as dotted lines
function trails() {
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 2;
  for (const t of S.trails) {
    if (!t.path.some((c) => S.seen[c] === 2)) continue;
    ctx.strokeStyle = `rgba(${S.scen.realms[t.realm].color},0.95)`;
    ctx.beginPath();
    let first = true;
    for (const c of t.path) {
      const [x, z] = middleOf(c), p = view.project(x, 0, z);
      if (!p) continue;
      first ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]);
      first = false;
    }
    ctx.stroke();
  }
  ctx.restore();
}

// heroes: a shield in the realm's colour standing on a pole over its county, moves as dots
function pawns() {
  S.pawnPos = [];
  const order = S.st.heroes.map((h, i) => i).filter((i) => {
    const h = S.st.heroes[i];
    return !h.dead && !(S.fogOn && S.seen[h.county] !== 2);
  }).map((i) => { const [x, z] = middleOf(S.st.heroes[i].county); return [i, x, z, view.project(x, 0, z)]; })
    .filter((e) => !offScreen(e[3])).sort((a, b) => b[3][2] - a[3][2]);   // far ones first
  for (const [i, x, z, base] of order) {
    const h = S.st.heroes[i];
    const R = Math.max(6, Math.min(18, view.scaleAt(x, z) * 0.42));
    let bx = base[0], by = base[1];
    // beside the town hall, not before it
    if (S.st.realms.some((r, f) => r.capital === h.county && hasHouse(f))) bx += houseWidth(h.realm, view.scaleAt(x, z)) * 0.5 + R * 0.5;
    if (drag && drag.pawn === i + 1 && drag.moved) { bx = drag.mx; by = drag.my + R * 1.9; }
    const cx = bx, cy = by - R * 1.9;
    const col = S.scen.realms[h.realm].color;
    ctx.save();
    ctx.fillStyle = "rgba(30,20,10,0.35)";
    ctx.beginPath(); ctx.ellipse(bx, by, R * 0.7, R * 0.25, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "#2a1a0c"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(cx, cy + R); ctx.stroke();
    if (i + 1 === S.hero) { ctx.shadowColor = "#fff6c8"; ctx.shadowBlur = 16; }
    ctx.beginPath();
    ctx.moveTo(cx - R, cy - R); ctx.lineTo(cx + R, cy - R); ctx.lineTo(cx + R, cy + R * 0.1);
    ctx.quadraticCurveTo(cx + R, cy + R * 0.9, cx, cy + R * 1.3);
    ctx.quadraticCurveTo(cx - R, cy + R * 0.9, cx - R, cy + R * 0.1);
    ctx.closePath();
    ctx.fillStyle = `rgb(${col})`; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();
    ctx.fillStyle = col[0] + col[1] + col[2] > 500 ? "#2a1a0c" : "#fff8e8";
    ctx.font = `bold ${Math.round(R * 1.1)}px Georgia`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(S.scen.realms[h.realm].name[0], cx, cy);
    if (h.realm === S.st.player) {
      for (let k = 0; k < 3; k++) {
        ctx.beginPath(); ctx.arc(cx - 6 + k * 6, cy - R - 6, 2.4, 0, 7);
        ctx.fillStyle = k < h.moves ? "#ffe680" : "#5a4630"; ctx.fill();
        ctx.lineWidth = 1; ctx.stroke();
      }
    }
    ctx.restore();
    S.pawnPos.push([i + 1, cx, cy, R]);
  }
}

// --- the panel (the 3DS's top screen) --------------------------------------------------
const realmName = (f) => (f >= 0 ? S.scen.realms[f].name : "niczyja");
const shield = (f) => (f >= 0 ? `<span class="shield" style="background:rgb(${S.scen.realms[f].color})"></span>` : "");
const countyPlace = (c) => {
  const cty = S.map.counties[c], g = S.map.regions[cty.region];
  return cty.vcount && cty.name !== g.name ? `${cty.name}, ${g.name}` : g.name;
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
        Powiat: ${esc(countyPlace(h.county))}<br>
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
    <button onclick="nextHero()">Następny bohater</button>
    <button onclick="view.cam.ortho = !view.cam.ortho; showPanel(); draw()">${view.cam.ortho ? "Rzut: H4 (orto)" : "Rzut: 3D"} (B)</button></div>`;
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
  for (let k = (S.pawnPos || []).length - 1; k >= 0; k--) {
    const [h, x, y, R] = S.pawnPos[k];
    if (Math.abs(sx - x) < R * 1.2 && sy > y - R * 1.3 && sy < y + R * 1.5) return h;
  }
  return 0;
}
function countyAt(sx, sy) {
  const g = view.ground(sx, sy);
  if (!g) return -1;
  const px = Math.floor(toPx(g[0])), py = Math.floor(toPx(g[1]));
  if (px < 0 || py < 0 || px >= S.N || py >= S.N) return -1;
  const id = S.ids[py * S.N + px];
  return id < S.map.counties.length ? id : -1;
}

// left: a pawn (drag: march) or the map (drag: pan, the ground keeps under the cursor);
// right: turn round
let drag = null;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("mousedown", (e) => {
  if (!S.st) return;
  if (e.button === 2) { drag = { x: e.clientX, y: e.clientY, turn: true, moved: true }; return; }
  const p = pawnAt(e.clientX, e.clientY);
  drag = { x: e.clientX, y: e.clientY, moved: false, pawn: p && S.st.heroes[p - 1].realm === S.st.player ? p : 0, hit: p,
    anchor: view.ground(e.clientX, e.clientY) };
  canvas.style.cursor = "grabbing";
});
addEventListener("mousemove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (drag.turn) {
    view.cam.yaw += dx * 0.006;
    drag.x = e.clientX;
    draw();
    return;
  }
  if (!drag.moved && Math.abs(dx) + Math.abs(e.clientY - drag.y) > 4) drag.moved = true;
  if (drag.pawn) { drag.mx = e.clientX; drag.my = e.clientY; }
  else if (drag.anchor) {
    const g = view.ground(e.clientX, e.clientY);
    if (g) { view.cam.tx += drag.anchor[0] - g[0]; view.cam.tz += drag.anchor[1] - g[1]; view.clamp(); }
  }
  draw();
});
addEventListener("mouseup", (e) => {
  canvas.style.cursor = "grab";
  const d = drag;
  drag = null;
  if (!d || !S.st || d.turn) return;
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
  view.zoomAt(e.clientX, e.clientY, Math.exp(e.deltaY * 0.0012));
  draw();
}, { passive: false });
addEventListener("keydown", (e) => {
  if (!S.st || document.getElementById("modal").style.display === "flex") return;
  const k = e.key.toLowerCase();
  if (e.key === "Enter") endTurn();
  else if (k === "d") toggleRealm();
  else if (k === "f") { S.fogOn = !S.fogOn; repaint(); }
  else if (k === "b") { view.cam.ortho = !view.cam.ortho; showPanel(); draw(); }
  else if (k === "q") { view.cam.yaw -= 15 * DEG; draw(); }
  else if (k === "e") { view.cam.yaw += 15 * DEG; draw(); }
  else if (k === "n") { view.cam.yaw = 0; draw(); }
  else if (e.key === "Escape") { S.county = -1; S.why = ""; repaint(); }
});
addEventListener("resize", () => { if (view) { fitView(); draw(); } });

load().catch((e) => { info.textContent = "Błąd: " + e.message; console.error(e); });
