// HeroesDS in the browser, step 1: the political map as the 3DS showed it (main.c of
// M3/m3z): the paper texture tinted by the owners' colours, fog of war, a province
// chosen by a click, names. Data: ./data/ = the romfs of a 3DS build.
"use strict";

// ?data=<folder>: another map (make_m3.py --out html/<folder>); default data/
const DATA = (new URLSearchParams(location.search).get("data") || "data").replace(/\/?$/, "/");
const KIND_LAND = 0, KIND_SEA = 1, KIND_NEUTRAL = 2;
const canvas = document.getElementById("map"), ctx = canvas.getContext("2d");
const info = document.getElementById("info");

const S = {
  map: null, scen: null, style: null, realms: [], owner: [], N: 0,
  paper: null, ids: null, image: null, img: null,
  player: 0, fogOn: true, fog: null, known: null, selected: -1, county: -1,
  cam: { x: 0, y: 0, scale: 1 },
};

async function fetchBuf(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error("Brak pliku " + path);
  return r.arrayBuffer();
}
async function fetchText(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error("Brak pliku " + path);
  return r.text();
}

function rgb565(c) { return [((c >> 11) & 31) << 3, ((c >> 5) & 63) << 2, (c & 31) << 3]; }

async function load() {
  S.map = parseMap3d(await fetchBuf(DATA + "map3d.bin"));
  S.scen = parseLuaData(await fetchText(DATA + "scenario.lua"));
  S.style = parseLuaData(await fetchText(DATA + "style.lua"));
  const { h, regions } = S.map;

  // realms and owners from the scenario (over map3d.bin's factions, as main.c does)
  S.realms = S.scen.realms.map((r) => ({ id: r.id, name: r.name, color: r.color, city: !!r.city }));
  const realmIndex = new Map(S.realms.map((r, i) => [r.id, i]));
  const provById = new Map(S.scen.provinces.map((p) => [p.id, p]));
  S.owner = regions.map((r) => {
    if (r.kind !== KIND_LAND) return -1;
    const p = provById.get(r.id);
    return p && p.owner ? realmIndex.get(p.owner) ?? -1 : r.owner;
  });
  regions.forEach((r) => { const p = provById.get(r.id); if (p && p.name) r.name = p.name; });
  S.player = realmIndex.get(S.scen.player) ?? 0;
  S.fogOn = S.scen.fog !== false;

  // the whole map at full detail: tiles x tiles textures of h.tex pixels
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
  S.known = new Uint8Array(regions.length);
  S.image = new ImageData(S.N, S.N);
  S.img = document.createElement("canvas");
  S.img.width = S.img.height = S.N;
  fitView();
  repaint();
}

// main.c regionTint: the colour a region's paper is multiplied by
function regionTint(i) {
  const g = S.map.regions[i], v = S.style.view;
  if (g.kind === KIND_SEA) return [255, 255, 255];
  const o = S.owner[i];
  if (g.kind === KIND_NEUTRAL || o < 0) return v.neutral;
  const c = S.realms[o].color, k = v.tint;
  return c.map((x) => k * x + (1 - k) * 255);
}

// main.c fogUpdate: own provinces and their neighbours are seen; once seen stays known
function fogUpdate() {
  const R = S.map.regions;
  S.fog = new Uint8Array(R.length).fill(S.fogOn ? 0 : 2);
  if (!S.fogOn) return;
  R.forEach((g, i) => {
    if (g.kind !== KIND_LAND || S.owner[i] !== S.player) return;
    S.fog[i] = 2;
    for (const id of g.neigh) { const k = S.map.byId.get(id); if (k !== undefined) S.fog[k] = 2; }
  });
  for (let i = 0; i < R.length; i++) {
    if (S.fog[i] === 2) S.known[i] = 1;
    else if (S.known[i]) S.fog[i] = 1;
  }
}

function repaint() {
  fogUpdate();
  const { counties } = S.map, v = S.style.view;
  const tint = counties.map((c) => regionTint(c.region));
  const fogOf = counties.map((c) => S.fog[c.region]);
  const sel = counties.map((c, k) => (k === S.county ? 2 : c.region === S.selected ? 1 : 0));
  const un = v.fog.unseen, se = v.fog.seen, fill = 1 + (v.select.fill || 0.3);
  const out = S.image.data;
  for (let k = 0; k < S.paper.length; k++) {
    const c = S.paper[k], id = S.ids[k];
    let r = ((c >> 11) & 31) << 3, g = ((c >> 5) & 63) << 2, b = (c & 31) << 3;
    if (id < counties.length) {
      const t = tint[id];
      r = r * t[0] >> 8; g = g * t[1] >> 8; b = b * t[2] >> 8;
      if (sel[id]) { const f2 = sel[id] === 2 ? fill * 1.15 : fill; r = Math.min(255, r * f2); g = Math.min(255, g * f2); b = Math.min(255, b * f2); }
      const f = fogOf[id];
      if (f < 2) {
        const fc = f === 0 ? un : se, a = fc[3] / 255;
        r = r * (1 - a) + fc[0] * a; g = g * (1 - a) + fc[1] * a; b = b * (1 - a) + fc[2] * a;
      }
    }
    const o = k * 4;
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
  }
  S.img.getContext("2d").putImageData(S.image, 0, 0);
  showInfo();
  draw();
}

// world (x, z; centre 0, 0; a cell = 1) <-> map pixel
const toPx = (x) => (x / S.map.h.world + 0.5) * S.N;
const toWorld = (px) => (px / S.N - 0.5) * S.map.h.world;

function fitView() {
  canvas.width = innerWidth; canvas.height = innerHeight;
  S.cam.scale = Math.min(canvas.width, canvas.height) / S.N;
  S.cam.x = (canvas.width - S.N * S.cam.scale) / 2;
  S.cam.y = (canvas.height - S.N * S.cam.scale) / 2;
}

function draw() {
  const v = S.style.view, bg = v.background;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = `rgb(${bg})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = S.cam.scale < 1;
  ctx.setTransform(S.cam.scale, 0, 0, S.cam.scale, S.cam.x, S.cam.y);
  ctx.drawImage(S.img, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  labels();
}

function labels() {
  const v = S.style.view, pxPerCell = S.cam.scale * S.N / S.map.h.world;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const place = (x, z) => [S.cam.x + toPx(x) * S.cam.scale, S.cam.y + toPx(z) * S.cam.scale];
  // county names once a county is big enough on the screen (as K_COUNTY on the 3DS)
  if (pxPerCell > 14) {
    ctx.font = "italic 12px Georgia";
    ctx.fillStyle = `rgb(${v.labels.county})`;
    for (const c of S.map.counties) {
      if (!c.vcount || S.fog[c.region] === 0) continue;
      const [sx, sy] = place(c.cx, c.cz);
      ctx.fillText(c.name, sx, sy + 14);
    }
  }
  ctx.font = `bold ${Math.max(10, Math.min(20, pxPerCell * 1.6))}px Georgia`;
  S.map.regions.forEach((g, i) => {
    if (g.kind === KIND_NEUTRAL || S.fog[i] === 0) return;
    if (g.kind === KIND_SEA && pxPerCell < 3) return;
    const [sx, sy] = place(g.cx, g.cz);
    ctx.fillStyle = i === S.selected ? `rgb(${v.labels.selected})` : `rgb(${v.labels.province})`;
    if (i === S.selected) { ctx.strokeStyle = `rgb(${v.labels.shadow})`; ctx.lineWidth = 3; ctx.strokeText(g.name, sx, sy); }
    ctx.fillText(g.kind === KIND_SEA ? g.name : g.name.toUpperCase(), sx, sy);
  });
}

function showInfo() {
  const pl = S.realms[S.player];
  let s = `<b>Widok:</b> ${pl.name} · mgła ${S.fogOn ? "wł." : "wył."}<br>`;
  if (S.selected >= 0) {
    const g = S.map.regions[S.selected], o = S.owner[S.selected];
    const cs = S.map.counties.filter((c) => c.region === S.selected).map((c) => c.name);
    const nb = g.neigh.map((id) => S.map.regions[S.map.byId.get(id)]).filter(Boolean).map((r) => r.name);
    s += `<h2>${g.name}</h2>` +
      (S.county >= 0 && S.map.counties[S.county].vcount ? `<b>powiat ${S.map.counties[S.county].name}</b><br>` : "") +
      `${g.kind === KIND_SEA ? "morze" : "właściciel: " + (o >= 0 ? S.realms[o].name : "niczyja")}<br>` +
      (cs.length > 1 ? `<span class="dim">powiaty: ${cs.join(", ")}</span><br>` : "") +
      `<span class="dim">sąsiedzi: ${nb.join(", ")}</span>`;
  } else s += `<span class="dim">${S.scen.title}</span>`;
  info.innerHTML = s;
}

// input: drag to pan, wheel to zoom, click to choose, F fog, R next realm's view
let drag = null;
canvas.addEventListener("mousedown", (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; canvas.style.cursor = "grabbing"; });
addEventListener("mousemove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
  S.cam.x += dx; S.cam.y += dy; drag.x = e.clientX; drag.y = e.clientY;
  draw();
});
addEventListener("mouseup", (e) => {
  canvas.style.cursor = "grab";
  if (drag && !drag.moved) pick(e.clientX, e.clientY);
  drag = null;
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
function pick(cx, cy) {
  const px = Math.floor((cx - S.cam.x) / S.cam.scale), py = Math.floor((cy - S.cam.y) / S.cam.scale);
  let r = -1, c = -1;
  if (px >= 0 && py >= 0 && px < S.N && py < S.N) {
    const id = S.ids[py * S.N + px];
    if (id < S.map.counties.length) { c = id; r = S.map.counties[id].region; }
  }
  // a click picks a county and its province; the same county again: nothing chosen
  if (c === S.county) { r = -1; c = -1; }
  S.selected = r; S.county = c;
  repaint();
}
addEventListener("keydown", (e) => {
  if (e.key === "f" || e.key === "F") { S.fogOn = !S.fogOn; repaint(); }
  if (e.key === "r" || e.key === "R") {
    S.player = (S.player + 1) % S.realms.length; S.known.fill(0); repaint();
  }
});
addEventListener("resize", () => { if (S.img) { fitView(); draw(); } });

load().catch((e) => { info.textContent = "Błąd: " + e.message; console.error(e); });
