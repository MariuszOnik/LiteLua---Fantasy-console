// Tests of html/battle.js on a made-up meadow (no game data): node HeroesDS/tests/battle_test.js
// Arguments "pikemen orcs rounds [even]" instead: how such battles end (for balance).
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const html = path.join(__dirname, "..", "html");
const ctx = vm.createContext({ console, Math });
for (const f of ["h4map.js", "regiment.js", "battle.js"]) vm.runInContext(fs.readFileSync(path.join(html, f), "utf8"), ctx);
const { H4Map, NavGrid, Regiment, Battle } = vm.runInContext("({ H4Map, NavGrid, Regiment, Battle })", ctx);

function meadow(closed) {
  const size = 48, mid = 23.5, order = [], corners = new Set();
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (Math.abs(r - mid) + Math.abs(c - mid) <= size / 2) order.push([r, c]);
  for (const [r, c] of order) for (const a of [0, 1]) for (const b of [0, 1]) corners.add((r + a) * 1000 + c + b);
  return new H4Map({ size, cells: order.flatMap(() => [1, 0, 0]), overlays: [], roads: [], objects: [], pictures: {},
    heights: [...corners].map(() => 0), solid: order.map(([r, c]) => (closed(r, c) ? "~" : ".")).join("") });
}

function setup(pikemen, orcs, closed = () => false, even = true) {
  const map = meadow(closed), nav = new NavGrid(map), b = new Battle(nav, even);
  const look = (count) => ({ count, files: 10, size: 0.5, pace: 1, loose: 1 });
  b.add(new Regiment(nav, 15, 24, look(pikemen), [1, 0]), 0, "pikeman");
  b.add(new Regiment(nav, 33, 24, look(orcs), [-1, 0]), 1, "orc");
  return { map, b, p: b.regiments[0], o: b.regiments[1] };
}

function run(t, seconds, each) {
  for (let i = 0; i < seconds * 60; i++) {
    t.b.update(1 / 60);
    for (const r of t.b.regiments) for (const a of r.soldiers) {
      assert(Number.isFinite(a.x + a.z), "a man out of the world");
      assert(t.map.solid[t.map.cell(a.x, a.z)] === ".", "a man in a box");
    }
    if (each && each(i / 60)) return i / 60;
  }
  return seconds;
}
const over = (t) => () => !t.p.soldiers.length || !t.o.soldiers.length;

if (process.argv.length > 3) {
  const [n, m, rounds] = process.argv.slice(2, 5).map(Number);
  let won = 0, left = 0, time = 0;
  for (let i = 0; i < (rounds || 10); i++) {
    const t = setup(n, m, undefined, process.argv[5] === "even");
    t.b.attack(t.p, t.o);
    time += run(t, 400, over(t));
    if (t.p.soldiers.length) { won++; left += t.p.soldiers.length; } else left -= t.o.soldiers.length;
  }
  console.log(`${n} pikemen : ${m} orcs -- pikemen won ${won}/${rounds || 10}, left on average ${(left / (rounds || 10)).toFixed(1)}, ${(time / (rounds || 10)).toFixed(0)} s`);
  process.exit(0);
}

{ // nobody fights before anybody comes near
  const t = setup(30, 30);
  run(t, 5);
  assert.strictEqual(t.b.fallen.length, 0);
  assert.strictEqual(t.o.state, "stand");
}
{ // a battle to the end: all accounted for, the winner back in ranks
  const t = setup(30, 60), seen = new Set();
  t.b.attack(t.p, t.o);
  const s = run(t, 400, () => { for (const e of t.b.events) seen.add(e.kind); return over(t)(); });
  assert(s < 400, "no end");
  assert.strictEqual(t.p.soldiers.length + t.o.soldiers.length + t.b.fallen.length, 90);
  for (const k of ["melee", "flinch", "die"]) assert(seen.has(k), k);
  const w = t.p.soldiers.length ? t.p : t.o;
  run(t, 20);
  assert.strictEqual(w.state, "stand", "the winner did not form up");
  console.log(`30 : 60 over in ${s.toFixed(0)} s, left ${t.p.soldiers.length} : ${t.o.soldiers.length}`);
}
{ // round a wall to the foe
  const t = setup(20, 20, (r, c) => c === 24 && r > 14 && r < 34);
  t.b.attack(t.p, t.o);
  assert(run(t, 400, over(t)) < 400, "did not get round the wall");
}
{ // out of a fight on order
  const t = setup(30, 30);
  t.b.attack(t.p, t.o);
  run(t, 60, () => t.p.state === "fight");
  run(t, 2);
  assert(t.b.march(t.p, 10, 26), "no way back");
  assert.strictEqual(t.p.state, "march");
  run(t, 1);
  assert.strictEqual(t.p.state, "march", "caught at once");
}
console.log("ok");
