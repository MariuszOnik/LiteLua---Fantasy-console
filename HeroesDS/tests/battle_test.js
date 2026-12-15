// Tests of html/battle.js on a made-up meadow (no game data): node HeroesDS/tests/battle_test.js
// Arguments "pikemen orcs rounds [even]" instead: how such battles end (for balance).
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const html = path.join(__dirname, "..", "html");
const ctx = vm.createContext({ console, Math });
for (const f of ["h4map.js", "regiment.js", "heroes.js", "rules.js", "shots.js", "battle.js", "turns.js", "hexbattle.js", "spelltable.js", "spells.js"]) vm.runInContext(fs.readFileSync(path.join(html, f), "utf8"), ctx);
const { H4Map, NavGrid, Regiment, Battle, TurnBattle, CREATURES, HexGrid, HexBoard, HexBattle, HEX, HEX_WAYS, HEXES, hexFiles, hexWidth, MIXES, HERO, heroNumbers } = vm.runInContext("({ H4Map, NavGrid, Regiment, Battle, TurnBattle, CREATURES, HexGrid, HexBoard, HexBattle, HEX, HEX_WAYS, HEXES, hexFiles, hexWidth, MIXES, HERO, heroNumbers })", ctx);

function meadow(closed, size = 48) {
  const mid = (size - 1) / 2, order = [], corners = new Set();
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
const over = (t) => () => !t.b.standing(0).length || !t.b.standing(1).length;

if (process.argv.length > 3) {
  const [n, m, rounds] = process.argv.slice(2, 5).map(Number);
  let won = 0, left = 0, time = 0;
  for (let i = 0; i < (rounds || 10); i++) {
    const t = setup(n, m, undefined, process.argv[5] === "even");
    t.b.attack(t.p, t.o);
    time += run(t, 400, over(t));
    if (t.b.standing(0).length) { won++; left += t.p.soldiers.length; } else left -= t.o.soldiers.length;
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
  assert.strictEqual(t.p.soldiers.length + t.o.soldiers.length + t.b.fallen.length + t.b.fled, 90);
  for (const k of ["melee", "flinch", "die"]) assert(seen.has(k), k);
  const w = t.b.standing(0).length ? t.p : t.o;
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
{ // in turns, two regiments a side: one acts at a time, nobody goes further than he may
  const map = meadow((r, c) => r === 24 && c > 20 && c < 27), nav = new NavGrid(map), b = new TurnBattle(nav, true);
  const look = () => ({ count: 30, files: 10, size: 0.5, pace: 1, loose: 1 });
  for (const x of [19, 28]) {
    b.add(new Regiment(nav, x, 17, look(), [0, 1]), 0, "pikeman");
    b.add(new Regiment(nav, x, 31, look(), [0, -1]), 1, "orc");
  }
  let s = 0, from = null, orders = 0, longest = 0, blows = 0;
  for (; s < 1500 && b.phase !== "over"; s += 1 / 60) {
    if (b.phase === "order") from = b.centre(b.current);
    if (b.phase === "order" && !b.current.side) { orders++; if (orders === 1) { assert(b.wait(b.current)); continue; } b.think(b.current); }
    const was = b.phase, r = b.current;
    b.update(1 / 60);
    blows += b.events.filter((e) => e.kind === "melee").length;
    if (was === "move" && b.phase !== "move" && r.soldiers.length) longest = Math.max(longest, Math.hypot(b.centre(r)[0] - from[0], b.centre(r)[1] - from[1]));
    for (const q of b.regiments) if (q !== b.current && q !== b.target) assert(q.state !== "march" && q.state !== "fight" && (q.state !== "flee" || q.routing), "out of turn: " + q.state);
    for (const q of b.regiments) for (const a of q.soldiers) assert(Number.isFinite(a.x) && !nav.closed(a.x, a.z), "lost");
  }
  const left = b.regiments.map((r) => r.soldiers.length);
  console.log(`turns: ${b.round} rounds, ${s.toFixed(0)} s, ${blows} blows, longest way ${longest.toFixed(1)}, left ${left}`);
  assert.strictEqual(b.phase, "over");
  assert(longest < 14 * 0.5 + 1.5, "too far in a turn");
}
{ // tactics: what the same 30 do to 30 who look elsewhere, or are charged, or stand lower
  const hits = (front, from, tactics, side = "orc", other = "orc") => {
    let dead = 0;
    for (let i = 0; i < 12; i++) {
      const nav = new NavGrid(meadow(() => false)), b = new Battle(nav, true, tactics, false);
      const look = () => ({ count: 30, files: 10, size: 0.5, pace: 1, loose: 1 });
      b.add(new Regiment(nav, from, 24, look(), [1, 0]), 0, side);
      b.add(new Regiment(nav, 30, 24, look(), front), 1, other);
      b.regiments[1].alone = false;
      for (const r of b.regiments) delete r.creature.shoot;
      b.attack(...b.regiments);
      for (let k = 0; k < 60 * 14 && b.regiments[0].state !== "fight"; k++) b.update(1 / 60);
      for (let k = 0; k < 60 * 8; k++) b.update(1 / 60);
      dead += b.fallen.filter((a) => a.r.side).length - b.fallen.filter((a) => !a.r.side).length;
    }
    return dead / 12;
  };
  const r = { plain: hits([-1, 0], 22, false), charge: hits([-1, 0], 22, true), flank: hits([0, 1], 22, true), rear: hits([1, 0], 22, true),
    pikes: hits([-1, 0], 22, true, "orc", "pikeman"), pikes_rear: hits([1, 0], 22, true, "orc", "pikeman") };
  console.log("orcs attack, dead foes less own dead in 8 s:", Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(", "));
  assert(r.charge > r.plain && r.rear > r.charge && r.flank > r.plain && r.pikes < r.charge && r.pikes_rear > r.pikes);
}
{ // shooting: further from a hill, not through one; no bolts at a fight with friends unasked
  const duel = (height, x = 34) => {
    const map = meadow(() => false), was = map.heightAt.bind(map);
    map.heightAt = (u, v) => was(u, v) + height(u, v);
    const nav = new NavGrid(map), b = new Battle(nav, true);
    const look = () => ({ count: 30, files: 10, size: 0.5, pace: 1, loose: 1 });
    b.add(new Regiment(nav, 15, 24, look(), [1, 0]), 0, "crossbowman");
    b.add(new Regiment(nav, x, 24, look(), [-1, 0]), 1, "orc");
    return b;
  };
  const says = (b) => b.shots.look(...b.regiments);
  assert.strictEqual(says(duel(() => 0, 27)), "ready");
  assert.strictEqual(says(duel(() => 0)), "far");
  assert.strictEqual(says(duel((x) => (x < 20 ? 40 : 0))), "ready");
  assert.strictEqual(says(duel((x) => (Math.abs(x - 21) < 2 ? 200 : 0), 27)), "hill");
  const b = duel(() => 0);
  b.regiments[1].sight = Infinity;
  let before = 0, axes = 0, s = 0;
  for (; s < 120 && b.standing(0).length && b.standing(1).length; s += 1 / 60) {
    b.update(1 / 60);
    if (b.regiments[0].state !== "fight") before = b.fallen.filter((a) => a.r.side).length;
    axes += b.events.filter((e) => e.kind === "ranged" && e.r.side).length;
  }
  console.log(`30 crossbows : 30 orcs: ${before} orcs dead before the clash, ${axes} axes, ${s.toFixed(0)} s, left ${b.regiments.map((r) => r.soldiers.length)}, fled ${b.fled}`);
  assert(before > 3 && axes > 20 && s < 120);
}
{ // a beaten regiment runs, and comes back when it is left alone and has friends
  const nav = new NavGrid(meadow(() => false)), b = new Battle(nav, true);
  const look = (count) => ({ count, files: 10, size: 0.5, pace: 1, loose: 1 });
  b.add(new Regiment(nav, 20, 24, look(30), [1, 0]), 0, "pikeman");
  b.add(new Regiment(nav, 14, 14, look(30), [1, 0]), 0, "pikeman");
  b.add(new Regiment(nav, 27, 24, look(30), [-1, 0]), 1, "orc");
  const [r] = b.regiments;
  r.morale = -1;
  b.regiments[2].alone = false;
  const x = b.centre(r)[0], seen = [];
  for (let k = 0; k < 60 * 12; k++) { b.update(1 / 60); for (const e of b.events) if (e.r === r && e.kind === "tactic") seen.push(e.name); if (k === 180) assert(b.centre(r)[0] < x - 2, "does not run"); }
  assert.deepStrictEqual(seen, ["rout", "rally"]);
  assert(!r.routing && r.soldiers.length > 20);
}
// ---- on hexes
function hexes(army, closed = () => false, height = null) {
  const map = meadow(closed, 100), size = 0.4;
  if (height) map.heightAt = height;
  const nav = new NavGrid(map), grid = new HexGrid(map, hexWidth(40, size));
  const board = HexBoard.choose(nav, grid, 10, 7, 50, 50), b = new HexBattle(nav, board, true);
  for (const [side, kind, x, y, dir, count] of army) {
    const hex = board.index(x, y), look = { count: count || 30, files: hexFiles(count || 30), size, pace: 1, loose: 1 };
    b.put(new Regiment(nav, ...board.centre(hex), look, HEX_WAYS[dir]), side, kind, hex, dir);
  }
  b.update(1 / 60);
  return b;
}
{ // sides, reach, the hex before a foe, seats
  const b = hexes([[0, "pikeman", 2, 3, 0], [1, "orc", 5, 3, 3], [0, "crossbowman", 0, 3, 0]]), [p, o, c] = b.regiments, { board } = b;
  for (let d = 0; d < 6; d++) {
    const n = board.next(o.hex, d);
    assert.strictEqual(board.dir(o.hex, n), d); assert.strictEqual(board.far(o.hex, n), 1);
    assert.strictEqual(b.sideOf(n, o), ["rear", "flank", "front", "front", "front", "flank"][d]);
  }
  assert.strictEqual(b.current, p);
  for (const [i, h] of b.reachable) assert(h.cost <= HEXES.move && (i === p.hex || !b.at(i)));
  assert(!b.reachable.has(board.next(o.hex, 0)), "walked through the front to the rear");
  const s = b.seats(p, o);
  assert(s.length >= 2 && s.every((q) => q.side === "front"));
  assert.strictEqual(b.shots.look(c, o), "ready");
  assert(!b.march(p, ...board.centre(o.hex)), "onto a foe");
  assert(b.attack(p, o, s[1].hex));
  for (let k = 0; k < 60 * 40 && b.current === p; k++) b.update(1 / 60);
  assert.strictEqual(p.hex, s[1].hex);
  assert(b.fallen.length > 0, "nobody fell");
  assert.strictEqual(b.shots.look(o, c), null, "shoots with a foe beside");
}
{ // the front chosen: in place, after a march, kept in defence; a bowman sent to strike
  const b = hexes([[0, "pikeman", 2, 3, 0], [1, "orc", 8, 3, 3], [0, "crossbowman", 6, 3, 0], [1, "orc", 8, 5, 3]]), [p, o, c] = b.regiments;
  b.regiments[1].alone = b.regiments[3].alone = false;
  p.alone = c.alone = false;
  const until = (r) => { for (let k = 0; k < 60 * 60 && !(b.phase === "order" && b.current === r); k++) b.update(1 / 60); assert.strictEqual(b.current, r); };
  assert(b.rotate(p, 4) && b.phase === "order" && p.dir === 4);
  const to = b.board.next(p.hex, 1);
  assert(b.march(p, ...b.board.centre(to), 2));
  until(c);
  assert(p.hex === to && p.dir === 2, "front after a march");
  assert(b.attack(c, o, undefined, "melee"));
  assert.notStrictEqual(b.phase, "shoot");
  until(p);
  assert(b.defend(p) && p.dir === 2, "front in defence");
}
{ // further from a hill
  const b = hexes([[0, "crossbowman", 1, 3, 0], [1, "orc", 8, 3, 3]]), [c, o] = b.regiments, h = b.board.height;
  assert.strictEqual(b.shots.look(c, o), "far");
  b.board.height = (i) => (i === c.hex ? 70 : h.call(b.board, i));
  assert.strictEqual(b.shots.reach(c, c.hex, o.hex), 7);
  assert.strictEqual(b.shots.look(c, o), "ready");
}
{ // a dragon's fire: several men at a breath, and the regiment behind, a friend too; not who is proof against it
  const dragon = { key: "dragon", many: "Smoki", hp: 400, dmg: [55, 110], attack: 40, defense: 40, reach: 108, breath: true, fly: true, move: 6, fearless: true };
  const man = (fireproof) => ({ key: "man", many: "Ludzie", hp: 30, dmg: [1, 2], attack: 10, defense: 14, reach: 80, fearless: true, fireproof });
  const lost = (behind, side) => {
    const b = hexes([[0, dragon, 3, 3, 0, 3], [1, man(false), 4, 3, 3], [side, man(behind), 5, 3, 3]]), [d, near, far] = b.regiments;
    b.computer = [false, false];
    while (b.current !== d) b.defend(b.current);
    assert.strictEqual(b.beyond(d, near), far);
    assert(b.attack(d, near, d.hex));
    for (let k = 0; k < 60 * 30 && b.phase === "strike"; k++) b.update(1 / 60);
    return [30 - near.soldiers.length, 30 - far.soldiers.length];
  };
  const foe = lost(false, 1), friend = lost(false, 0), proof = lost(true, 1);
  console.log("dragons' fire, dead before and behind:", foe.join(), "friends", friend.join(), "fireproof", proof.join());
  assert(foe[0] > 8 && foe[1] > 8 && friend[1] > 8 && proof[1] === 0);
}
{ // hidden in a forest: out of sight, found by who comes by, and an ambush is harder and not answered
  const calm = (b, r) => { while (b.current !== r) b.defend(b.current); };
  const play = (b) => { for (let k = 0; k < 60 * 60 && !["order", "over"].includes(b.phase); k++) b.update(1 / 60); };
  const wood = (b, ...at) => { for (const [x, y] of at) b.board.kinds[b.board.index(x, y)] = HEX.forest; };
  let b = hexes([[0, "pikeman", 4, 3, 0, 30], [1, "orc", 8, 3, 3, 30], [1, "orc", 8, 0, 3, 30]]), [p, o, o2] = b.regiments;
  b.computer = [false, false]; wood(b, [4, 3]);
  assert(!b.hides(p), "only who can (bandits)"); p.creature.sneaks = true; assert(b.hides(p)); assert.strictEqual(b.cover(p), HEXES.cover);
  calm(b, p); b.defend(p);
  assert(p.hidden && p.trap && p.last === p.hex);
  while (b.round < 2) b.defend(b.current);
  calm(b, o);
  assert.strictEqual(b.seats(o, p).length, 0); assert.notStrictEqual(b.shots.look(o, p), "ready");
  // it walks by, meant to go further: stopped beside the hidden ones
  const to = [6, 3], hex = b.board.index(...to);
  assert(b.march(o, ...b.board.centre(hex))); play(b);
  assert(p.hidden, "two hexes away: not seen");
  calm(b, p); b.defend(p); while (b.current !== o) b.defend(b.current);
  assert(b.reachable.has(b.board.index(4, 2)) || b.reachable.has(b.board.index(5, 3)));
  const past = [...b.reachable.keys()].filter((i) => b.board.far(i, p.hex) === 1)[0];
  assert(b.march(o, ...b.board.centre(past))); play(b);
  assert(!p.hidden && p.trap && b.board.far(o.hex, p.hex) === 1, "found");
  assert(b.deeds.some((d) => d.found === p));
  calm(b, p);
  const f = b.forecast(p, o, false, { edge: 1, steps: 0 }); p.trap = false;
  assert(b.forecast(p, o, false, { edge: 1, steps: 0 }).dmg[1] < f.dmg[1]); p.trap = true;
  assert(b.attack(p, o, p.hex, "melee"));
  assert(b.deeds[b.deeds.length - 1].ambush && !b.deeds[b.deeds.length - 1].back);
  play(b);
  assert(!p.hidden && !p.trap, "loud: not hidden again this turn");
  assert.strictEqual(p.soldiers.length, 30);
  // by Heroes IV's rules nobody hides
  b = hexes([[0, "pikeman", 4, 3, 0, 30], [1, "orc", 8, 3, 3, 30]]); wood(b, [4, 3]); b.useMix({ ambush: "h4" }); b.computer = [false, false];
  b.regiments[0].creature.sneaks = true;
  calm(b, b.regiments[0]); b.defend(b.regiments[0]); assert(!b.regiments[0].hidden);
  // the computer against itself in the woods, flyers too: everything ends, no two on one hex
  for (const k in CREATURES) CREATURES[k].sneaks = true;
  let ambushes = 0, hidden = 0, met = 0, rounds = 0;
  for (let n = 0; n < 3; n++) {
    const bird = { key: "bird", many: "Ptaki", hp: 30, dmg: [5, 9], attack: 10, defense: 10, reach: 80, fly: true, move: 5 };
    const c = hexes([[0, "pikeman", 1, 1, 0, 20], [0, "crossbowman", 0, 3, 0, 20], [0, n % 2 ? bird : "pikeman", 1, 5, 0, 20], [1, "orc", 8, 1, 3, 30], [1, n % 2 ? bird : "orc", 8, 3, 3, 20], [1, "orc", 8, 5, 3, 30]]);
    for (let x = 3; x < 7; x++) for (let y = 0; y < 7; y++) if ((x * 7 + y * 3 + n) % 5 < 3) wood(c, [x, y]);
    c.computer = [true, true]; for (const r of c.regiments) r.alone = true;
    let seen = 0, k = 0;
    for (; k < 60 * 1500 && c.phase !== "over"; k++) {
      c.update(1 / 60);
      if (k % 30) continue;
      hidden += c.regiments.some((r) => r.hidden) ? 1 : 0;
      const on = c.regiments.filter((r) => r.soldiers.length).map((r) => r.hex);
      assert.strictEqual(new Set(on).size, on.length, "two on one hex");
    }
    assert.strictEqual(c.phase, "over", `no end: ${c.round} rounds`);
    ambushes += c.deeds.filter((d) => d.ambush).length; met += c.deeds.filter((d) => d.found).length; rounds += c.round;
  }
  console.log(`woods: ${ambushes} ambushes, ${met} met by walking in, ${(rounds / 3).toFixed(1)} rounds`);
  assert(ambushes && hidden);
  for (const k in CREATURES) delete CREATURES[k].sneaks;
}
{ // what the ground costs: Heroes IV's numbers, nothing at home or on a road, a hex a turn at least
  const b = hexes([[0, "pikeman", 1, 3, 0], [1, "orc", 8, 3, 3]]), p = b.regiments[0], { board } = b, way = [2, 3, 4].map((x) => board.index(x, 3));
  const on = (t) => { for (let i = 0; i < board.kinds.length; i++) board.grounds.set(i, t); return way.map((i) => { const h = b.field(p, 3).get(i); return h ? h.cost : null; }); };
  b.field(p, 3);
  assert.deepStrictEqual(on(1), [1, 2, 3]); assert.deepStrictEqual(on(2), [1.25, 2.5, null]); assert.deepStrictEqual(on(3), [2, null, null]);
  assert.deepStrictEqual(on(6), [1.5, 3, null]); assert.deepStrictEqual(on(-1), [1, 2, 3]);
  p.creature.alignment = "chaos"; assert.deepStrictEqual(on(3), [1, 2, 3]);
  board.kinds[way[0]] = HEX.forest; assert.strictEqual(on(3)[0], 2);
  const map = meadow(() => false); map.cells[map.at.get(24024) * 3] = 5;
  assert.strictEqual(map.kindAt(24.5, 24.5), HEX.rough); assert.strictEqual(new HexGrid(map, 1).ground(...new HexGrid(map, 1).find(24.5, 24.5)), 5);
}
{ // orcs run by the computer throw their axes at who is two hexes before them; deeds are told, forecasts hold
  let held = 0;
  for (let i = 0; i < 8; i++) {
    const b = hexes([[0, "pikeman", 2, 3, 0, 20], [1, "orc", 4, 3, 3, 30]]), [p, o] = b.regiments;
    b.computer = [false, true];
    while (b.current !== p) b.defend(b.current);
    b.defend(p);
    for (let k = 0; k < 60 * 5 && b.phase !== "shoot"; k++) b.update(1 / 60);
    assert.strictEqual(b.phase, "shoot"); assert.strictEqual(b.deeds[b.deeds.length - 1].what, "shoot");
    const f = b.forecast(o, p, true, { edge: 1, steps: 0 });
    for (let k = 0; k < 60 * 30 && b.phase === "shoot"; k++) b.update(1 / 60);
    const d = b.deeds.find((e) => e.what === "shoot");
    assert.strictEqual(d.lost[1], 20 - p.soldiers.length);
    if (d.lost[1] >= f.dead[0] && d.lost[1] <= f.dead[1]) held++;
  }
  assert(held >= 5, `forecast held ${held} of 8`);
}
{ // the rules of Heroes IV: the dead are as many as the damage reckoned, a shot is answered, whole battles end
  const c = (key, more) => ({ key, many: key, hp: 30, dmg: [4, 4], attack: 10, defense: 10, reach: 100, move: 5, speed: 4, level: 1, alignment: "life", abilities: new Set(), luck: 0, spirit: 0, ...more });
  const bow = c("bow", { shy: true, hexes: 5, shoot: { range: 28, dmg: [4, 4], shots: 12, salvo: Infinity, speed: 15, reload: 1, look: "bolt" } });
  const run = (army, act) => {
    const b = hexes(army);
    b.useMix(MIXES["Heroes IV"].options); b.computer = [false, false];
    const [r, q] = b.regiments;
    while (b.current !== r) b.defend(b.current);
    const at = b.phase; act(b, r, q);
    for (let k = 0; k < 60 * 60 && ["strike", "shoot", "move"].includes(b.phase); k++) b.update(1 / 60);
    assert.strictEqual(at, "order");
    return [r.soldiers.length, r.wounds, q.soldiers.length, q.wounds];
  };
  // 30 men x 4 = 120 a side, at once: 4 dead each
  assert.deepStrictEqual(run([[0, c("a"), 3, 3, 0, 30], [1, c("b"), 4, 3, 3, 30]], (b, r, q) => assert(b.attack(r, q, r.hex))), [26, 0, 26, 0]);
  // who strikes first is answered by those left: 26 x 4 = 104
  assert.deepStrictEqual(run([[0, c("a", { abilities: new Set(["first_strike"]) }), 3, 3, 0, 30], [1, c("b"), 4, 3, 3, 30]], (b, r, q) => assert(b.attack(r, q, r.hex))), [27, 14, 26, 0]);
  // over the field, both shoot; 8 hexes of 4 cells: not halved
  const cells = HEXES.cells; HEXES.cells = 4;
  assert.deepStrictEqual(run([[0, bow, 0, 3, 0, 30], [1, { ...bow }, 8, 3, 3, 30]], (b, r, q) => assert(b.attack(r, q, -1, "shoot"))), [26, 0, 26, 0]);
  HEXES.cells = cells;                            // 8 of 7 cells are 56: halved
  assert.deepStrictEqual(run([[0, bow, 0, 3, 0, 30], [1, { ...bow }, 8, 3, 3, 30]], (b, r, q) => assert(b.attack(r, q, -1, "shoot"))), [28, 0, 28, 0]);
  for (let i = 0; i < 2; i++) {
    const b = hexes([[0, c("a"), 2, 1, 0, 20], [0, { ...bow }, 1, 3, 0, 12], [1, c("b", { alignment: "death" }), 7, 2, 3, 20], [1, c("d", { alignment: "life" }), 7, 4, 3, 12]]);
    b.useMix({ ...MIXES["Heroes IV"].options, luck: "h4", morale: i ? "both" : "order" });
    b.computer = [true, true]; for (const r of b.regiments) { r.alone = true; r.creature.luck = 3; }
    let s = 0;
    while (b.phase !== "over" && s < 1500) { b.update(1 / 60); s += 1 / 60; }
    assert.strictEqual(b.phase, "over", "no end by the rules of Heroes IV");
  }
}
{ // struck from behind a regiment strikes back at half
  for (const [x, side, dazed] of [[3, "rear", 0.5], [5, "front", 1]]) {
    const b = hexes([[0, "orc", x, 3, x < 4 ? 0 : 3, 30], [1, "pikeman", 4, 3, 0, 30]]), [r, q] = b.regiments;
    b.computer = [false, false];
    for (let i = 0; i < 8 && b.current !== r; i++) b.defend(b.current);
    assert.strictEqual(b.side(r, q), side); assert(b.attack(r, q, r.hex, "melee"));
    assert.strictEqual(q.dazed, dazed); assert.strictEqual(b.bonus(q), dazed); assert.strictEqual(b.bonus(r), 1);
    for (let i = 0; i < 3600 && !["order", "over"].includes(b.phase); i++) b.update(1 / 60);
    assert.strictEqual(b.bonus(q), 1);
  }
}
{ // a hero with his guard: in the middle, counts for none, commands, is struck past the guard from behind only, runs when it is dead
  const calm = (b, r) => { for (let i = 0; i < 8 && b.current !== r; i++) b.defend(b.current); assert(b.current === r, "not its turn"); };
  const done = (b) => { for (let i = 0; i < 60 * 60 && !["order", "over"].includes(b.phase); i++) b.update(1 / 60); };
  const hero = (kind, level = 5) => ({ name: "Test", kind, level });
  assert.deepStrictEqual({ ...heroNumbers("fighter", 5), dmg: [...heroNumbers("fighter", 5).dmg] }, { hp: 140, dmg: [22, 33], attack: 15, defense: 15, shoot: null });
  for (const mix of ["Nasze zasady", "Heroes IV"]) {
    const b = hexes([[0, "pikeman", 4, 3, 0, 12], [0, "pikeman", 3, 1, 0, 20], [0, "pikeman", 1, 3, 0, 20], [1, "orc", 5, 3, 3, 10]]), [g, near, far, o] = b.regiments;
    b.useMix(MIXES[mix].options); b.computer = [false, false];
    for (const r of b.regiments) { r.creature.dice = r.creature.dmg; r.creature.speed = 5; }
    const before = b.forecast(g, o, false, { edge: 1, steps: 0 });
    b.lead(g, hero("fighter"));
    const h = g.hero, c = b.centre(g);
    assert.strictEqual(g.soldiers.length, 12);
    assert(Math.hypot(h.x - c[0], h.z - c[1]) < g.gap * 1.1, "in the middle");
    assert(b.leader(g) === h && b.leader(near) === h && !b.leader(far) && !b.leader(o));
    assert(Math.abs(b.bonus(near) - 1.1) < 1e-9 && b.bonus(near, true) === 1 && b.bonus(far) === 1);
    assert(b.forecast(g, o, false, { edge: 1, steps: 0 }).dmg[1] > before.dmg[1], "he strikes too");
    const m = near.morale; b.scare(near, 10); assert.strictEqual(near.morale, m - 7); near.morale = m;
    // from the front: never him
    calm(b, o); assert(b.attack(o, g, o.hex, "melee")); done(b);
    assert.strictEqual(h.hp, 140);
    for (let i = 0; i < 60; i++) b.update(1 / 60);
    if (!o.soldiers.length) continue;
    // moves with them
    calm(b, g); const to = b.board.index(4, 4);
    if (b.reachable.has(to)) { assert(b.march(g, ...b.board.centre(to))); done(b); const d = b.centre(g); assert(Math.hypot(h.x - d[0], h.z - d[1]) < g.gap * 1.6, "left behind"); }
  }
  let hurt = 0;
  for (const mix of ["Nasze zasady", "Heroes IV"]) {
    const b = hexes([[0, "pikeman", 4, 3, 0, 12], [1, "orc", 3, 3, 0, 40], [1, "orc", 8, 5, 3, 40]]), [g, o] = b.regiments;
    b.useMix({ ...MIXES[mix].options, tactics: "ours" }); b.computer = [false, false];
    for (const r of b.regiments) { r.creature.dice = r.creature.dmg; r.creature.speed = 5; }
    b.lead(g, hero("mage", 1)); const h = g.hero;
    calm(b, o); assert(b.attack(o, g, o.hex, "melee")); done(b);
    hurt += h.full - h.hp;
    // the guard dead: he runs, alive
    if (g.soldiers.length) { for (const a of g.soldiers) a.hp = 0; b.update(1 / 60); }
    b.update(1 / 60);
    assert(!g.hero && b.gone[0] === h && h.why === "guard" && b.runaways.includes(h) && b.heroless[0] === 1);
    const from = [h.x, h.z];
    assert(b.deeds.some((d) => d.what === "hero" && d.hero === h));
    for (let i = 0; i < 60 * 20; i++) b.update(1 / 60);
    assert(!b.runaways.length && Math.hypot(h.x - from[0], h.z - from[1]) > 5, "has run");
  }
  assert(hurt > 0, "struck from behind he is wounded");
  { // wounded to the end he leaves his guard
    const b = hexes([[0, "pikeman", 4, 3, 0, 12], [1, "orc", 8, 3, 3, 10]]), [g] = b.regiments;
    b.lead(g, hero("fighter")); const m = g.morale;
    b.hurtHero(g, 999); for (let i = 0; i < 120; i++) b.update(1 / 60);
    assert(!g.hero && b.gone[0].why === "wounded" && g.soldiers.length === 12 && g.morale < m);
  }
  { // an archer shoots alone from among pikemen, in both ways of reckoning
    for (const mix of ["Nasze zasady", "Heroes IV"]) {
      const b = hexes([[0, "pikeman", 2, 3, 0, 8], [1, "orc", 6, 3, 3, 30]]), [g, o] = b.regiments;
      b.useMix(MIXES[mix].options); b.computer = [false, false]; b.lead(g, hero("archer", 10)); for (const a of o.soldiers) a.shots = 0;
      for (const r of b.regiments) { r.creature.dice = r.creature.dmg; r.creature.speed = 5; }
      calm(b, g); assert.strictEqual(b.shots.look(g, o), "ready"); assert(b.forecast(g, o, true, { edge: 1, steps: 0 }).dmg[1] > 0);
      assert(b.attack(g, o, -1, "shoot")); done(b);
      assert(g.hero.shots < 12, "has shot"); assert.strictEqual(g.soldiers.length, 8);
    }
  }
  { // live and in turns without hexes; and the computer with heroes on both sides to the end
    const t = setup(12, 30); t.b.lead(t.p, hero("fighter")); t.b.attack(t.p, t.o); run(t, 60, over(t));
    let gone = 0;
    for (let n = 0; n < 4; n++) {
      const b = hexes([[0, "pikeman", 1, 1, 0, 20], [0, "pikeman", 0, 3, 0, 12], [0, "pikeman", 1, 5, 0, 20], [1, "orc", 8, 1, 3, 30], [1, "orc", 9, 3, 3, 12], [1, "orc", 8, 5, 3, 30]]);
      if (n % 2) { b.useMix(MIXES["Heroes IV"].options); for (const r of b.regiments) { r.creature.dice = r.creature.dmg; r.creature.speed = 5; } }
      b.lead(b.regiments[1], hero(["fighter", "archer", "mage"][n % 3])); b.lead(b.regiments[4], hero("mage"));
      b.computer = [true, true]; for (const r of b.regiments) r.alone = true;
      let k = 0;
      for (; k < 60 * 1500 && b.phase !== "over"; k++) b.update(1 / 60);
      assert.strictEqual(b.phase, "over", "no end with heroes"); gone += b.gone.length;
    }
    console.log(`heroes: ${gone} of 8 ran`);
  }
}
{ // magic
  const turn = (b, r) => { for (let i = 0; i < 12 && b.current !== r; i++) b.defend(b.current); assert(b.current === r, "not its turn"); };
  const done = (b) => { for (let i = 0; i < 60 * 60 && !["order", "over"].includes(b.phase); i++) b.update(1 / 60); };
  const field = (mix) => {
    const b = hexes([[0, "pikeman", 1, 3, 0, 12], [0, "pikeman", 4, 2, 0, 20], [1, "orc", 5, 3, 3, 30], [1, "orc", 6, 3, 3, 30], [1, "orc", 9, 6, 3, 30]]);
    b.useMix(MIXES[mix].options); b.computer = [false, false];
    for (const r of b.regiments) { r.creature.dice = r.creature.dmg; r.creature.speed = 5; }
    b.lead(b.regiments[0], { name: "Mag", kind: "mage", level: 5, alignment: "chaos", spells: ["lightning", "fireball", "order slow", "haste", "bless", "heal"] });
    return b;
  };
  for (const mix of ["Nasze zasady", "Heroes IV"]) {
    let b = field(mix), [m, p, o, o2, far] = b.regiments;
    assert.strictEqual(b.mana(m), 40); assert.strictEqual(b.mana(p), 0); assert.strictEqual(b.power(m, "lightning"), 168);
    assert(b.spellBars(m, "lightning", p.hex) && b.spellBars(m, "bless", o.hex) && b.spellBars(m, "heal", p.hex) && b.spellBars(m, "lightning", far.hex));
    turn(b, m);
    // lightning: one regiment, as many dead as foretold, the caster stays and it is the next one's turn
    const n = b.toll(o, b.harm(o, "lightning", 168));
    assert(n >= 5 && b.cast(m, "lightning", o.hex)); assert(!b.cast(m, "lightning", o.hex)); done(b);
    assert.strictEqual(o.soldiers.length, 30 - n); assert.strictEqual(o2.soldiers.length, 30); assert.strictEqual(m.mana, 35); assert(b.current !== m);
    // fire: friends beside too
    turn(b, m);
    const hit = b.struck(m, "fireball", o.hex), dead = new Map(hit.map(({ q, harm }) => [q, b.toll(q, harm)])), was = new Map(b.regiments.map((r) => [r, r.soldiers.length]));
    assert.deepStrictEqual([...dead.keys()].map((q) => b.regiments.indexOf(q)).sort().join(), "1,2,3"); assert(hit[0].harm > hit[1].harm);
    assert(b.cast(m, "fireball", o.hex)); done(b);
    for (const [q, k] of dead) assert.strictEqual(q.soldiers.length, was.get(q) - k);
    assert.strictEqual(b.deeds.filter((d) => d.spell)[1].struck.length, 3);
    // what lasts, and its opposite
    turn(b, m); const { move, speed, dmg } = o.creature, go = move ?? 3; assert(b.cast(m, "order slow", o.hex)); done(b);
    assert(o.creature.move === Math.max(1, Math.floor(go / 2)) && o.creature.speed === 2 && o.charms.has("order slow") && b.spellBars(m, "order slow", o.hex));
    b.charm(o, "haste"); assert(o.creature.move === go + 1 && o.creature.speed === 8 && !o.charms.has("order slow"));
    turn(b, m); const top = p.creature.dmg[1]; assert(b.cast(m, "bless", p.hex)); done(b);
    assert(p.creature.dmg[0] === top && p.creature.dmg[1] === top && String(o.creature.dmg) === String(dmg));
    // wounds, his own too
    if (b.stacked()) p.wounds = 20; else p.soldiers[0].hp = 10;
    m.hero.hp = 100; const before = b.hurtOf(p);
    turn(b, m); assert(b.cast(m, "heal", p.hex)); done(b); assert.strictEqual(b.hurtOf(p), 0); assert(before > 0);
    turn(b, m); if (!b.hinders(m, "heal")) { assert(b.cast(m, "heal", m.hex)); done(b); assert.strictEqual(m.hero.hp, 140); }
    m.mana = 1; assert(b.hinders(m, "haste"));
  }
  { // magic creatures, resistance, and the computer's mages to the end
    const b = hexes([[0, "pikeman", 1, 3, 0, 20], [1, "orc", 5, 3, 3, 30]]), [m, o] = b.regiments;
    m.kind = "mage"; Object.assign(m.creature, { abilities: new Set(["spellcaster"]), mana: 16, power: 24 });
    assert.strictEqual(b.spells(m)[0], "magic fist"); assert.strictEqual(b.power(m, "magic fist"), 96);
    o.creature.resist = 50; assert.strictEqual(b.harm(o, "magic fist", 96), 48); o.creature.resist = 100; assert(b.spellBars(m, "magic fist", o.hex));
    let cast = 0; const kinds = new Set();
    for (let n = 0; n < 1; n++) {          // more of them: spells_test.js
      const c = hexes([[0, "pikeman", 1, 1, 0, 20], [0, "pikeman", 0, 3, 0, 12], [0, "crossbowman", 1, 5, 0, 20], [1, "orc", 8, 1, 3, 30], [1, "orc", 9, 3, 3, 12], [1, "orc", 8, 5, 3, 30]]);
      if (n) { c.useMix(MIXES["Heroes IV"].options); for (const r of c.regiments) { r.creature.dice = r.creature.dmg; r.creature.speed = 5; } }
      for (const i of [1, 4]) c.lead(c.regiments[i], { name: "Mag", kind: "mage", level: 5, alignment: i === 1 ? "chaos" : "life" });
      c.computer = [true, true]; for (const r of c.regiments) r.alone = true;
      for (let k = 0; k < 60 * 1500 && c.phase !== "over"; k++) c.update(1 / 60);
      assert.strictEqual(c.phase, "over", "no end with magic");
      for (const d of c.deeds) if (d.spell) { cast++; kinds.add(d.spell); }
    }
    console.log(`magic: ${cast} spells of the computer (${[...kinds]})`); assert(cast >= 2);
  }
}
{ // whole battles by the computer on both sides
  const won = [0, 0]; let rounds = 0, time = 0, fled = 0;
  for (let i = 0; i < 4; i++) {
    const b = hexes([[0, "pikeman", 2, 1, 0], [0, "pikeman", 2, 4, 0], [0, "crossbowman", 1, 3, 0],
      [1, "orc", 8, 1, 3, 40], [1, "orc", 8, 3, 3, 40], [1, "orc", 8, 5, 3, 40]], (r, c) => Math.hypot(r - 50, c - 50) < 3);
    for (const r of b.regiments) r.alone = r.side === 1 || r.kind === "crossbowman";
    let s = 0;
    for (; s < 2500 && b.phase !== "over"; s += 1 / 60) {
      if (b.phase === "order" && !b.current.side) b.think(b.current);
      b.update(1 / 60);
      const at = b.regiments.filter((r) => r.soldiers.length).map((r) => r.hex);
      assert.strictEqual(new Set(at).size, at.length, "two in a hex");
      if (b.phase === "order") for (const r of b.regiments) if (r.soldiers.length && r.state === "stand") {
        const c = b.centre(r), m = b.board.centre(r.hex);
        assert(Math.hypot(c[0] - m[0], c[1] - m[1]) < 1, "not in its hex");
      }
    }
    assert.strictEqual(b.phase, "over", "no end");
    won[b.standing(0).length ? 0 : 1]++; rounds += b.round / 4; time += s / 4; fled += b.fled / 4;
  }
  console.log(`hexes: people ${won[0]} : ${won[1]} orcs, ${rounds.toFixed(1)} rounds, ${time.toFixed(0)} s, fled ${fled.toFixed(0)}`);
}
console.log("ok");
