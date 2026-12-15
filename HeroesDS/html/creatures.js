// The game's creatures (html/data/creatures.json, tools/make_web_creatures.py) as creatures of
// battle.js, the armies of the sandbox (piaskownica.html) and the rules it can change.
"use strict";

const START_COUNT = [0, 30, 20, 8, 3];            // men in a regiment by the creature's level
const ICON = (key) => `data/icons/${key.replace(/ /g, "_")}.png`;
// the game's little pictures: abilities, numbers (by the key in FIELDS), morale
const ABILITY_ICON = (key) => `data/icons/ability/${key}.png`;
const STAT_ICON = { hp: "hit_points", dmg0: "damage", dmg1: "damage", attack: "melee_attack", defense: "melee_defense", move: "combat_movement", speed: "speed", shots: "shots", range: "ranged_attack" };
const statIcon = (key) => `data/icons/stat/${STAT_ICON[key]}.png`;
// of 0..100: the game's -10..10
const moraleIcon = (morale) => `data/icons/morale/${Math.max(-10, Math.min(10, Math.round(morale / 5 - 10)))}.png`;
const capital = (s) => s[0].toUpperCase() + s.slice(1);

// abilities the battle knows, and what they do in it
const ABILITY_WORKS = {
  flying: "przelatuje nad wodą, przeszkodami i pułkami", ranged: "strzela", normal_melee: "wręcz bije pełną siłą",
  short_range: "strzela na 2 heksy", long_range: "strzela o 1 heks dalej", no_ranged_penalties: "strzela o 1 heks dalej", siege_machine: "strzela o 2 heksy dalej",
  no_retaliation: "uderzony nie oddaje", unlimited_retaliation: "oddaje każdemu, nie raz na rundę", strikes_twice: "bije dwa razy więcej",
  shoots_twice: "strzela dwa razy więcej", long_weapon: "stojąc przodem, zatrzymuje szarżę", charging: "szarża o 0,6 mocniejsza",
  undead: "nie zna strachu, nie ucieka", mechanical: "nie zna strachu, nie ucieka", elemental: "nie zna strachu, nie ucieka",
  unlimited_shots: "nie kończą się pociski",
  breath_attack: "ogień ogarnia kilku żołnierzy naraz i pułk na heksie za celem — także swój", arc_breath_attack: "ogień ogarnia kilku żołnierzy naraz i pułk na heksie za celem — także swój",
  fire_resistance: "od zionięcia połowa obrażeń, a stojąc za celem — żadne",
};

// numbers that can be changed: [key, label, min, max]; on / off: [key, label]
const FIELDS = [["count", "ilu w pułku", 1, 60], ["hp", "życie", 1, 999], ["dmg0", "obrażenia od", 0, 500], ["dmg1", "obrażenia do", 0, 500], ["attack", "atak", 1, 99],
  ["defense", "obrona", 1, 99], ["move", "ruch (heksy)", 1, 9], ["speed", "szybkość (kolejność)", 0, 20], ["shots", "strzały", 0, 100], ["range", "zasięg (heksy)", 0, 10]];
const SWITCHES = [["fly", "lata"], ["brace", "zatrzymuje szarżę"], ["fearless", "nie ucieka"], ["noAnswer", "bez odwetu"], ["shy", "strzelec (słaby wręcz)"], ["twice", "bije dwa razy"], ["breath", "zieje ogniem"]];

// what the sandbox shows and keeps of a creature: the numbers above, as the game has them
function gameNumbers(c) {
  const has = (...a) => a.some((k) => c.abilities.includes(k)), shoots = has("ranged") || c.shots > 0;
  return {
    count: START_COUNT[c.level] || 10, hp: c.hp, dmg0: c.dmg[0], dmg1: c.dmg[1], attack: c.attack, defense: c.defense,
    move: Math.max(1, Math.min(7, Math.round(c.move / 7))), speed: c.speed, shots: shoots ? c.shots || 10 : 0,
    range: !shoots ? 0 : has("short_range") ? 2 : 4 + (has("long_range", "no_ranged_penalties") ? 1 : 0) + (has("siege_machine") ? 1 : 0),
    fly: has("flying"), brace: has("long_weapon"), fearless: has("undead", "mechanical", "elemental"), noAnswer: has("no_retaliation"),
    shy: shoots && !has("normal_melee"), twice: has("strikes_twice"), breath: has("breath_attack", "arc_breath_attack"),
  };
}

// a creature for Battle.add: n = the numbers, perhaps changed
const MISSILE_LOOK = { arrow: "bolt", heavy_bolt: "bolt", spear: "bolt", thorn: "bolt", axe: "axe", boulder: "#5a5048", pebble: "#6a6058", spittle: "#70c030",
  fire_bolt: "#ff8020", magic: "#80b0ff", beam: "#e070ff", lightning: "#c0e0ff" };
function battleCreature(key, c, n) {
  const has = (a) => c.abilities.includes(a), dmg = [n.dmg0, Math.max(n.dmg0, n.dmg1)];
  const out = { key, one: c.name, many: capital(c.plural), hp: n.hp, dmg: n.shy && n.shots ? dmg.map((v) => v / 2) : dmg, attack: n.attack, defense: n.defense,
    reach: 80, move: n.move, speed: n.speed, hexes: n.range, fly: n.fly, brace: n.brace, fearless: n.fearless, noAnswer: n.noAnswer, shy: n.shy && n.shots > 0,
    twice: n.twice, breath: n.breath, fireproof: has("fire_resistance"), shootsTwice: has("shoots_twice"), always: has("unlimited_retaliation"), charging: has("charging"), short: c.short, long: c.long };
  if (n.shots > 0 && n.range > 0) out.shoot = { range: n.range * 5.7, dmg, shots: has("unlimited_shots") ? Infinity : n.shots, salvo: n.shy ? Infinity : 2,
    speed: c.missile === "axe" ? 8 : 15, reload: n.shy ? 2.6 : 1, look: MISSILE_LOOK[c.missile] || "bolt" };
  return out;
}

// ---- the rules: [object, key, label, min, max, step]
const RULES = [
  [TACTICS, "charge", "szarża ×", 1, 4, 0.1], [TACTICS, "flank", "flanka ×", 1, 4, 0.1], [TACTICS, "rear", "tył ×", 1, 5, 0.1],
  [TACTICS, "high", "wysokość ±", 0, 1, 0.05], [BLOW, "blows", "ciosów w starciu", 1, 5, 1], [BLOW, "guard", "obrona przy „broń się” ×", 1, 4, 0.1],
  [MORALE, "death", "strach od strat", 0, 300, 10], [MORALE, "flank", "strach z flanki", 0, 100, 1], [MORALE, "rear", "strach od tyłu", 0, 100, 1],
  [MORALE, "rout", "strach, gdy ucieka sąsiad", 0, 100, 1], [HEXES, "cover", "pociski w lesie ×", 0, 1, 0.05],
];
for (const r of RULES) r.usual = r[0][r[1]];
const ruleName = (r) => r[1] + (r[0] === MORALE ? "Morale" : "");
function setRules(values) { for (const r of RULES) r[0][r[1]] = (values && values[ruleName(r)]) ?? r.usual; }

// ---- the sandbox's armies: { armies: [[{ key, numbers }, ...] x 2], rules }
const SANDBOX = "heroesds.piaskownica";
function loadSandbox(creatures) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SANDBOX)); } catch { /* as if there were none */ }
  const regiment = (key) => ({ key, numbers: gameNumbers(creatures[key]) });
  if (!s || !Array.isArray(s.armies) || s.armies.length !== 2) s = { armies: [["pikeman", "pikeman", "crossbowman"].map(regiment), ["orc", "orc", "orc"].map(regiment)], rules: {} };
  for (const army of s.armies) for (const r of army) if (creatures[r.key]) r.numbers = { ...gameNumbers(creatures[r.key]), ...r.numbers };
  s.armies = s.armies.map((army) => army.filter((r) => creatures[r.key]).slice(0, 4));
  return s;
}
const saveSandbox = (s) => localStorage.setItem(SANDBOX, JSON.stringify(s));
