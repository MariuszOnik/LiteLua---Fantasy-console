// What main.c worked out at start for world.lua (m3z-pawn6): every county's neighbours,
// its middle, the realms' first heroes; the map as a Lua table for W.new; and the Lua
// state (fengari) running game.lua -> world/world.lua -> combat/*.lua unchanged.
"use strict";

// counties side by side: two counties meet where their pixels touch (county index texture)
function countyNeighbours(ids, N, ncounties) {
  const sets = Array.from({ length: ncounties }, () => new Set());
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const a = ids[y * N + x];
      if (a >= ncounties) continue;
      const r = x + 1 < N ? ids[y * N + x + 1] : 0xffff;
      const d = y + 1 < N ? ids[(y + 1) * N + x] : 0xffff;
      if (r < ncounties && r !== a) { sets[a].add(r); sets[r].add(a); }
      if (d < ncounties && d !== a) { sets[a].add(d); sets[d].add(a); }
    }
  }
  return sets.map((s) => [...s].sort((p, q) => p - q));
}

// a county's middle: the pixel of it farthest from its border (where a pawn stands), in
// map pixels -- two passes of a chamfer distance over the county index
function countyMiddles(ids, N, ncounties) {
  const dist = new Float32Array(N * N);
  const INF = 1e9;
  for (let k = 0; k < N * N; k++) dist[k] = ids[k] < ncounties ? INF : 0;
  const same = (k, j) => ids[k] === ids[j];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = y * N + x;
      if (!dist[k]) continue;
      let v = dist[k];
      if (x > 0) v = Math.min(v, same(k, k - 1) ? dist[k - 1] + 1 : 1);
      else v = 1;
      if (y > 0) v = Math.min(v, same(k, k - N) ? dist[k - N] + 1 : 1);
      else v = 1;
      dist[k] = v;
    }
  }
  const best = new Float32Array(ncounties), at = new Int32Array(ncounties).fill(-1);
  for (let y = N - 1; y >= 0; y--) {
    for (let x = N - 1; x >= 0; x--) {
      const k = y * N + x;
      if (!dist[k]) continue;
      let v = dist[k];
      v = Math.min(v, x + 1 < N && same(k, k + 1) ? dist[k + 1] + 1 : 1);
      v = Math.min(v, y + 1 < N && same(k, k + N) ? dist[k + N] + 1 : 1);
      dist[k] = v;
      const c = ids[k];
      if (v > best[c]) { best[c] = v; at[c] = k; }
    }
  }
  return Array.from(at, (k) => (k < 0 ? null : [k % N, Math.floor(k / N)]));
}

const KIND_NAMES = ["land", "sea", "neutral"];

// a JS value as a Lua literal (tables, strings, numbers, booleans)
function toLua(v) {
  if (v === null || v === undefined) return "nil";
  if (typeof v === "boolean") return String(v);
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  if (typeof v === "string") return JSON.stringify(v).replace(/\\u([0-9a-f]{4})/g, (m, h) => "\\u{" + h + "}");
  if (Array.isArray(v)) return "{" + v.map(toLua).join(",") + "}";
  return "{" + Object.entries(v).filter(([, x]) => x !== undefined)
    .map(([k, x]) => (/^[A-Za-z_]\w*$/.test(k) ? k : /^\d+$/.test(k) ? `[${k}]` : "[" + JSON.stringify(k) + "]") + "=" + toLua(x)).join(",") + "}";
}

// the map for W.new (world.lua's header) and a hero per realm in its capital: the county
// under its first province's capital point (scenario order)
function worldSetup(map, scen, owner, next, countyAt) {
  const m = {
    regions: map.regions.map((g, i) => ({ kind: KIND_NAMES[g.kind] || "land", owner: owner[i], name: g.name })),
    counties: map.counties.map((c, i) => ({ region: c.region, next: next[i] })),
    realms: scen.realms.map((r) => ({ id: r.id, name: r.name, city: r.city || undefined })),
    player: scen.realms.findIndex((r) => r.id === scen.player),
    relations: scen.relations, battle: scen.battle, diplomacy: scen.diplomacy,
  };
  const starts = [];
  scen.realms.forEach((r, f) => {
    const p = scen.provinces.find((p) => p.owner === r.id);
    const ri = p ? map.byId.get(p.id) : undefined;
    if (ri === undefined) return;
    const g = map.regions[ri];
    let c = countyAt(g.cx, g.cz);
    if (c < 0 || map.counties[c].region !== ri) c = map.counties.findIndex((k) => k.region === ri);
    if (c >= 0) starts.push([f, c]);
  });
  return { m, starts };
}

// Lua modules as `package.preload` entries, in long brackets that the source never closes
function preloadLua(name, src) {
  let eq = "";
  while (src.includes("]" + eq + "]")) eq += "=";
  return `package.preload[${JSON.stringify(name)}] = assert(load([${eq}[${src}]${eq}], ${JSON.stringify("@" + name)}))\n`;
}
