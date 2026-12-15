// Every spell of html/spelltable.js cast in a small battle (html/spells.js): that it can be, that
// something comes of it and the battle goes on; then what the special ones do, and battles of
// the computer with mages of every school. Quicker than battle_test.js.
//   node tests/spells_test.js [spell | all]     by turns with one set of rules and the other; all, or one spell: with both
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const html = path.join(__dirname, "..", "html"), ctx = vm.createContext({ console });
for (const f of ["h4map.js", "regiment.js", "heroes.js", "rules.js", "shots.js", "battle.js", "turns.js", "hexbattle.js", "spelltable.js", "spells.js"]) vm.runInContext(fs.readFileSync(path.join(html, f), "utf8"), ctx);
const { H4Map, NavGrid, Regiment, HexGrid, HexBoard, HexBattle, HEX_WAYS, hexFiles, hexWidth, MIXES, SPELLS, GAME_SPELLS, SCHOOLS, MAGIC, setSpells, isWhole, isHarm, isBad } =
  vm.runInContext("({ H4Map, NavGrid, Regiment, HexGrid, HexBoard, HexBattle, HEX_WAYS, hexFiles, hexWidth, MIXES, SPELLS, GAME_SPELLS, SCHOOLS, MAGIC, setSpells, isWhole, isHarm, isBad })", ctx);

const size = 100, mid = (size - 1) / 2, cells = [], corners = new Set();
for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (Math.abs(r - mid) + Math.abs(c - mid) <= size / 2) cells.push([r, c]);
for (const [r, c] of cells) for (const a of [0, 1]) for (const b of [0, 1]) corners.add((r + a) * 1000 + c + b);
const map = new H4Map({ size, cells: cells.flatMap(() => [1, 0, 0]), overlays: [], roads: [], objects: [], pictures: {}, heights: [...corners].map(() => 0), solid: ".".repeat(cells.length) });
const nav = new NavGrid(map), grid = new HexGrid(map, hexWidth(40, 0.4));

const man = (more = {}) => ({ key: "man", many: "Ludzie", hp: 20, dmg: [2, 4], dice: [2, 4], attack: 12, defense: 12, reach: 80, move: 4, speed: 5, level: 1, alignment: "might", abilities: new Set(), resist: 0, mana: 0, power: 0, ...more });
// army: [side, creature, x, y, count]; a mage leads the first one of each side that says so
function field(army, mix = "Nasze zasady") {
  const board = HexBoard.choose(nav, grid, 10, 7, 50, 50), b = new HexBattle(nav, board, true);
  b.useMix(MIXES[mix].options);
  for (const [side, c, x, y, count, hero] of army) {
    const hex = board.index(x, y), dir = side ? 3 : 0, r = new Regiment(nav, ...board.centre(hex), { count, files: hexFiles(count), size: 0.4, pace: 1, loose: 1 }, HEX_WAYS[dir]);
    b.put(r, side, man(c), hex, dir);
    r.name = String(b.regiments.length);
    if (hero) b.lead(r, { name: "Mag", kind: "mage", level: 6, alignment: "life", ...hero });
  }
  b.recruit = (kind) => ({ creature: man({ key: kind, many: kind, xp: 12 }), unit: null, bulk: 1 });
  b.computer = [false, false];
  b.update(1 / 60);
  return b;
}
const settled = (b) => { for (let i = 0; i < 60 * 60 && !["order", "over"].includes(b.phase); i++) b.update(1 / 60); assert(["order", "over"].includes(b.phase), "stuck in " + b.phase); };
const turn = (b, r) => { for (let i = 0; i < 20 && b.current !== r; i++) { b.defend(b.current); settled(b); } assert(b.current === r && b.phase === "order", "not its turn"); };
const lose = (b, q, n) => { for (const a of q.soldiers.slice(0, n)) b.fall(a); q.soldiers = q.soldiers.filter((a) => a.hp > 0); };
const men = (b) => b.regiments.map((r) => r.soldiers.length);

const only = process.argv[2];
let count = 0;
for (const mix of ["Nasze zasady", "Heroes IV"]) for (const key of Object.keys(SPELLS)) {
  if (only && only !== "all" && key !== only) continue;
  if (!only && Object.keys(SPELLS).indexOf(key) % 2 === (mix === "Heroes IV" ? 0 : 1)) continue;
  const s = SPELLS[key], one = SPELLS[s.as] || s;
  // the foe is what the spell works on
  const align = one.only ? one.only[0] : "might", c = { alignment: align, abilities: new Set(align === "death" ? ["undead"] : []), shoot: { range: 20, dmg: [2, 4], shots: 10, salvo: Infinity, speed: 15, reload: 1, look: "bolt" }, mana: one.casters || one.do === "mana" ? 20 : 0, power: 3, spells: ["fireball"] };
  if (one.flyers) c.fly = true;
  const b = field([[0, {}, 1, 3, 12, { mana: 200, spells: [key] }], [0, { ...c, ...(s.undead ? { abilities: new Set(["undead"]) } : {}) }, 3, 1, 20], [1, c, s.close ? 2 : 5, 3, 20], [1, c, 6, 3, 20], [1, c, 8, 5, 20]], mix);
  const [m, p, o] = b.regiments, why = `${key} (${mix})`;
  turn(b, m);
  const whom = s.do === "banish" ? (o.summonedBy = "x", o) : s.on === "foe" || s.on === "hex" || s.on === "any" ? o : p;
  if (s.do === "heal" || s.hits === "healed") { for (const q of [p, m]) if (b.stacked()) q.wounds = 10; else q.soldiers[0].hp = 5; }
  if (s.on === "body") lose(b, p, 8);
  if (s.do === "dispel" || s.do === "steal") for (const q of [p, o]) { b.charm(q, "stoneskin"); b.charm(q, "weakness"); }
  if (s.do === "sacrifice") lose(b, m, 4);
  let hex = isWhole(s) ? m.hex : s.do === "sand" || s.do === "smoke" ? b.board.index(4, 4) : whom.hex, second = -1;
  if (s.then === "friend") second = m.hex; else if (s.then) second = b.board.around(o.hex).find((i) => b.board.open(i) && !b.at(i));
  const before = JSON.stringify([men(b), b.regiments.map((q) => [q.side, q.hex, Math.round(b.hurtOf(q)), b.mana(q), [...(q.charms || new Map()).keys()]])]), n = b.regiments.length, numbers = JSON.stringify(b.regiments.map((q) => q.creature));
  assert.strictEqual(b.hinders(m, key), "", why); assert.strictEqual(b.spellBars(m, key, hex), "", why);
  if (s.then) assert.strictEqual(b.spellBars(m, key, second, hex), "", why);
  b.spellMarks(m, key, hex); assert(Number.isFinite(b.value(m, key, hex)), why);
  // what is foretold of a harm is what comes
  const hits = isHarm(s) ? b.struck(m, key, hex, 0).map(({ q, harm }) => [q, q.soldiers.length - b.toll(q, harm)]) : [];
  const mana = m.mana, cost = b.price(m, key);
  assert(b.cast(m, key, hex, second), why); assert.strictEqual(m.mana, mana - cost + 0);
  for (let i = 0; i < 60 * 30 && b.phase === "cast"; i++) b.update(1 / 60);
  for (const [q, left] of hits) assert.strictEqual(q.soldiers.length, left, why);
  if (isHarm(s)) assert(hits.length, why);
  const after = JSON.stringify([men(b), b.regiments.map((q) => [q.side, q.hex, Math.round(b.hurtOf(q)), q === m ? 200 : b.mana(q), [...(q.charms || new Map()).keys()]])]);
  assert(after !== before || b.regiments.length > n || s.do === "sand" || s.do === "smoke" || JSON.stringify(b.regiments.map((q) => q.creature)) !== numbers, `${why}: nothing came of it`);
  // the battle goes on, by the computer, and the dead do not count below nothing
  b.computer = [true, true]; for (const r of b.regiments) r.alone = true;
  for (let i = 0; i < 60 * 4 && b.phase !== "over"; i++) b.update(1 / 60);
  for (const q of b.regiments) assert(b.dead(q) >= 0 && q.soldiers.every((a) => a.hp > 0 && Number.isFinite(a.x)), why);
  const on = b.regiments.filter((q) => q.soldiers.length).map((q) => q.hex);
  assert.strictEqual(new Set(on).size, on.length, `${why}: two on one hex`);
  count++;
}
console.log(`${count} casts`);
if (only && only !== "all") process.exit();

const usual = (hero = {}, c = {}) => field([[0, {}, 1, 3, 12, { mana: 300, spells: Object.keys(SPELLS), ...hero }], [0, {}, 3, 1, 20], [1, c, 5, 3, 20], [1, {}, 6, 1, 20]]);
const cast = (b, ...a) => { turn(b, b.regiments[0]); assert(b.cast(b.regiments[0], ...a), a[0]); settled(b); };
{ // turns lost, and no longer than said; a blow wakes the blind
  let b = usual(), [m, p, o] = b.regiments;
  cast(b, "terror", o.hex);
  let held = () => b.deeds.filter((d) => d.what === "held" && d.r === o).length;
  for (let i = 0; i < 30 && b.round < 5; i++) { if (b.current === o) assert(!b.under(o, "held")); b.defend(b.current); settled(b); }
  assert.strictEqual(held(), 2); assert(!o.charms.size);
  cast(b, "blind", o.hex); assert(b.under(o, "held")); b.blast(o, 5); assert(!b.under(o, "held"));
}
{ // hypnosis: it fights for the other side, then comes back; the last one of a side cannot be taken
  const b = usual(), [m, p, o, o2] = b.regiments;
  cast(b, "hypnotize", o.hex); assert.strictEqual(o.side, 0); assert.strictEqual(o.own, 1);
  assert(b.spellBars(m, "hypnotize", o2.hex).includes("ostatni"));
  for (let i = 0; i < 40 && o.side === 0; i++) { b.defend(b.current); settled(b); }
  assert.strictEqual(o.side, 1); assert.strictEqual(o.own, undefined); assert(b.round <= 5);
}
{ // numbers follow a spell and come back; opposites; a mass spell follows the one it is made of
  const b = usual(), [m, p, o] = b.regiments, was = JSON.stringify(p.creature);
  b.charm(p, "dragon strength"); assert.strictEqual(p.creature.hp, 40); assert.strictEqual(p.creature.dmg[1], 8); assert(p.soldiers.every((a) => a.hp === 40));
  b.uncharm(p, "dragon strength"); assert.strictEqual(p.creature.hp, 20); assert(p.soldiers.every((a) => a.hp === 20)); assert.strictEqual(p.creature.attack, 12);
  b.charm(p, "bless"); b.charm(p, "curse"); assert(!p.charms.has("bless")); assert.strictEqual(p.creature.dmg[1], 2);
  b.charm(p, "anti magic"); assert.strictEqual(p.charms.size, 1); assert(b.spellBars(m, "bless", p.hex));
  assert.strictEqual(SPELLS["mass slow"].on, "foes"); assert.strictEqual(SPELLS["mass slow"].as, "order slow");
  setSpells({ stoneskin: { pct: 60 }, "holy armor": { pct: 50 } }); assert.strictEqual(SPELLS["divine aura"].pct, 50); assert.strictEqual(SPELLS.stoneskin.pct, 60);
  setSpells(); assert.strictEqual(SPELLS["divine aura"].pct, 25);
}
{ // resistance, wards, the mirror, the shackle
  const b = usual({}, { resist: 50 }), [m, p, o, o2] = b.regiments;
  assert.strictEqual(b.harm(o, "lightning", 100), 50); b.charm(o, "protection from chaos"); assert.strictEqual(b.harm(o, "lightning", 100), 25);
  b.charm(o2, "magic mirror"); const hp = b.hurtOf(m);
  cast(b, "implosion", o2.hex); assert(b.hurtOf(m) + (12 - m.soldiers.length) * 20 > hp, "no mirror");
  const b2 = usual(), m2 = b2.regiments[0]; b2.charm(m2, "spell shackle"); b2.charm(m2, "magic leech", 0, b2.regiments[1]);
  assert.strictEqual(b2.price(m2, "haste"), 4); cast(b2, "haste", b2.regiments[1].hex); assert(m2.hero.hp < m2.hero.full && m2.soldiers.length < 12);
}
{ // the dead: raised, revived, and not twice; the called join their own
  const b = usual(), [m, p, o] = b.regiments;
  lose(b, p, 10);
  cast(b, "raise skeletons", p.hex);
  const s = b.regiments[b.regiments.length - 1]; assert.strictEqual(s.summonedBy, "raise skeletons"); assert.strictEqual(s.side, 0);
  assert.strictEqual(s.soldiers.length, 10); assert.strictEqual(b.dead(p), 0); assert(b.spellBars(m, "resurrection", p.hex));
  cast(b, "summon wolf", -1); const n = b.regiments.length, w = b.regiments[n - 1], k = w.soldiers.length; assert(k >= 5);
  cast(b, "summon wolf", -1); assert.strictEqual(b.regiments.length, n); assert.strictEqual(w.soldiers.length, 2 * k); assert.strictEqual(w.began, 2 * k);
  lose(b, p, 5); cast(b, "resurrection", p.hex); assert.strictEqual(p.soldiers.length, 10);
  lose(b, p, 10); cast(b, "resurrection", p.hex); assert(p.soldiers.length >= 7 && b.at(p.hex) === p, "a regiment that had fallen");
  assert(b.banished === undefined);
}
{ // a shield, an angel, a martyr
  const b = usual(), [m, p, o] = b.regiments;
  b.charm(p, "guardian angel", 3); b.blast(p, 200); p.soldiers = p.soldiers.filter((a) => a.hp > 0); assert(p.soldiers.length >= 12 && !p.charms.has("guardian angel"));
  cast(b, "martyr", p.hex, m.hex); const n = p.soldiers.length; b.blast(m, 100); p.soldiers = p.soldiers.filter((a) => a.hp > 0); assert.strictEqual(m.soldiers.length, 12); assert(p.soldiers.length < n);
  const c = usual(), q = c.regiments[0]; cast(c, "celestial armor", -1); c.blast(q, 30); assert.strictEqual(q.soldiers.length, 12);
}
for (const mix of ["Nasze zasady", "Heroes IV"]) { // what a blow does besides: poison every turn, drained life, a shield of fire
  const b = field([[0, {}, 4, 3, 20], [1, {}, 5, 3, 20]], mix), [p, o] = b.regiments;
  b.morale = false;
  turn(b, p); b.charm(p, "poison attack", 25); b.charm(p, "vampiric touch"); b.charm(o, "fire shield"); lose(b, p, 6);
  assert(b.attack(p, o, p.hex, "melee")); settled(b);
  assert(o.charms.has("poison"), "no poison"); assert(b.dead(p) < 6 + b.deeds.find((d) => d.what === "strike").lost[0] + 1);
  const left = b.health(o) - (b.stacked() ? 0 : o.soldiers.reduce((n, a) => n + 20 - a.hp, 0)), r = b.round;
  for (let i = 0; i < 6 && b.round === r; i++) { b.defend(b.current); settled(b); }
  if (b.current !== o) { b.defend(b.current); settled(b); }
  assert(b.health(o) - (b.stacked() ? 0 : o.soldiers.reduce((n, a) => n + 20 - a.hp, 0)) < left, "poison does nothing");
}
for (const mix of ["Nasze zasady", "Heroes IV"]) { // a phoenix rises once
  const b = field([[0, {}, 4, 3, 30], [1, { abilities: new Set(["rebirth"]), hp: 100 }, 5, 3, 1]], mix), [p, o] = b.regiments;
  b.morale = false; turn(b, p); p.creature.dmg = p.creature.dice = [90, 90];
  assert(b.attack(p, o, p.hex, "melee")); settled(b);
  assert(o.risen && o.soldiers.length === 1 && b.phase !== "over", "no phoenix: " + mix);
  turn(b, p); assert(b.attack(p, o, p.hex, "melee")); settled(b); assert.strictEqual(o.soldiers.length, 0); assert.strictEqual(b.phase, "over");
}
{ // the mad strike who is nearest, a friend too; those in a sanctuary are left alone; quicksand and smoke
  const b = field([[0, {}, 1, 3, 12, { mana: 300, spells: Object.keys(SPELLS) }], [1, {}, 5, 3, 20], [1, {}, 6, 3, 20]]), [m, o, o2] = b.regiments;
  cast(b, "berserk", o.hex);
  for (let i = 0; i < 10 && o.charms.has("berserk"); i++) { b.defend(b.current); settled(b); }
  assert(b.deeds.some((d) => d.what === "strike" && d.r === o && d.q === o2), "the mad one struck nobody");
  const c = usual(), [k, p, q] = c.regiments;
  cast(c, "sanctuary", -1); turn(c, q); assert.strictEqual(c.seats(q, p).length, 0); assert(c.forbids(q, p)); turn(c, p); c.march(p, ...c.board.centre([...c.reachable.keys()].find((i) => i !== p.hex))); settled(c); assert(!c.under(p, "safe"));
  const hex = c.board.index(4, 3); cast(c, "quicksand", hex); assert(c.board.sand.has(hex) && c.groundCost(q, hex) > 10); b.charm(o2, "terrain walk"); b.board.sand = new Set([hex]); assert.strictEqual(b.groundCost(o2, hex), 1);
  cast(c, "smoke", c.board.index(3, 3)); assert.strictEqual(c.cover(q, k), 0.5);
}
// battles of the computer with a mage of every school on both sides
const kinds = new Set(), long = [];
for (const [i, school] of Object.keys(SCHOOLS).entries()) for (const mix of ["Nasze zasady", "Heroes IV"]) {
  if (only !== "all" && i % 2 === (mix === "Heroes IV" ? 0 : 1)) continue;
  const other = Object.keys(SCHOOLS)[(i + 2) % 5], b = field([[0, {}, 1, 1, 12, { level: 9, alignment: school }], [0, { alignment: "life" }, 2, 3, 25], [0, { alignment: "death", abilities: new Set(["undead"]) }, 2, 5, 25],
    [1, {}, 8, 1, 12, { level: 9, alignment: other }], [1, { alignment: "chaos" }, 7, 3, 25], [1, { alignment: "nature", fly: true }, 7, 5, 25]], mix);
  b.computer = [true, true]; for (const r of b.regiments) r.alone = true;
  let s = 0;
  for (; s < 60 * 1500 && b.phase !== "over"; s++) { b.update(1 / 60); for (const r of b.regiments) r.alone = true; for (const d of b.deeds) if (d.spell) kinds.add(d.spell); }
  assert.strictEqual(b.phase, "over", `no end: ${school} against ${other}`);
  long.push(b.round);
}
console.log(`the computer cast ${kinds.size} different spells, rounds ${long.join(",")}:`, [...kinds].sort().join(", "));
assert(kinds.size > 5);
console.log("ok");
