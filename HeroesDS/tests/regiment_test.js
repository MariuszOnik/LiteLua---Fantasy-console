// Tests of html/regiment.js on a made-up map (no game data): node HeroesDS/tests/regiment_test.js
// With a map exported by tools/make_web_terrain.py as the argument it marches there too.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const html = path.join(__dirname, "..", "html");
const ctx = vm.createContext({ console, Math });
for (const f of ["h4map.js", "regiment.js"]) vm.runInContext(fs.readFileSync(path.join(html, f), "utf8"), ctx);
const { H4Map, NavGrid, Regiment } = vm.runInContext("({ H4Map, NavGrid, Regiment })", ctx);

// a flat meadow 40 x 40 with a wall (water) across the middle and a gate in it
function meadow(gate) {
  const size = 40, mid = 19.5, order = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (Math.abs(r - mid) + Math.abs(c - mid) <= size / 2) order.push([r, c]);
  const corners = new Set();
  for (const [r, c] of order) for (const a of [0, 1]) for (const b of [0, 1]) corners.add((r + a) * 1000 + c + b);
  const wall = ([r, c]) => c === 20 && !(r >= 20 && r < 20 + gate);
  return new H4Map({ size, cells: order.flatMap(() => [1, 0, 0]), overlays: [], roads: [], objects: [], pictures: {},
    heights: [...corners].map(() => 0), solid: order.map((k) => (wall(k) ? "~" : ".")).join("") });
}

function run(map, from, to, look, seconds = 120) {
  const nav = new NavGrid(map), r = new Regiment(nav, from[0], from[1], { count: 30, files: 10, size: 0.5, pace: 1, loose: 1, ...look });
  assert(r.march(to[0], to[1]), "no way");
  let t = 0, inside = 0;
  for (; t < seconds && r.state !== "stand"; t += 1 / 60) {
    r.update(1 / 60);
    for (const a of r.soldiers) { const i = map.cell(a.x, a.z); if (i === undefined || map.solid[i] !== ".") inside++; }
  }
  let worst = 0, near = 9;
  for (const a of r.soldiers) {
    worst = Math.max(worst, Math.hypot(a.x - a.tx, a.z - a.tz));
    for (const b of r.soldiers) if (a !== b) near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z));
  }
  return { r, t, inside, worst, near, files: r.files };
}

function check(name, o, wantFiles) {
  console.log(`${name}: ${o.t.toFixed(1)} s, files ${o.files}, in boxes ${o.inside}, off place ${o.worst.toFixed(2)}, closest pair ${o.near.toFixed(2)}`);
  assert.strictEqual(o.r.state, "stand", name + ": never formed up");
  assert.strictEqual(o.inside, 0, name + ": a soldier inside a box");
  assert(o.worst < 0.35, name + ": out of place");
  assert(o.near > o.r.gap * 0.45, name + ": men in each other");
  if (wantFiles) assert(wantFiles(o.files), name + ": files " + o.files);
}

check("open ground", run(meadow(40), [14, 20], [27, 20]), (f) => f === 10);
check("through a gate of 2", run(meadow(2), [14, 20], [27, 20]), (f) => f <= 4);
check("in step", run(meadow(2), [14, 20], [27, 20], { loose: 0 }));
check("120 men", run(meadow(4), [13, 20], [28, 20], { count: 120, files: 12 }, 240));
{ // a target in the water: next to it
  const map = meadow(2), o = run(map, [14, 20], [20.5, 14.5]);
  check("into the water", o);
}
if (process.argv[2]) {
  const map = new H4Map(JSON.parse(fs.readFileSync(process.argv[2], "utf8")));
  check("real map: over the hill", run(map, [8, 84], [10, 76]));
  check("real map: round the lake", run(map, [10, 84], [26, 78]));
}
console.log("ok");
