// The game's creatures (html/data/creatures.json, tools/make_web_creatures.py) as creatures of
// battle.js, the armies of the sandbox (piaskownica.html) and the rules it can change.
"use strict";

const START_COUNT = [0, 30, 20, 8, 3];            // men in a regiment by the creature's level
const ICON = (key) => `data/icons/${key.replace(/ /g, "_")}.png`;
// the game's little pictures: abilities, numbers (by the key in FIELDS), morale
const ABILITY_ICON = (key) => `data/icons/ability/${key}.png`;
const SPELL_ICON = (key) => `data/icons/spell/${key.replace(/ /g, "_")}.png`;
const STAT_ICON = { hp: "hit_points", dmg0: "damage", dmg1: "damage", attack: "melee_attack", defense: "melee_defense", go: "combat_movement", speed: "speed", shots: "shots", far: "ranged_attack", morale: "", luck: "" };
const statIcon = (key) => (STAT_ICON[key] ? `data/icons/stat/${STAT_ICON[key]}.png` : `data/icons/${key}/0.png`);
// of 0..100: the game's -10..10
const moraleIcon = (morale) => `data/icons/morale/${Math.max(-10, Math.min(10, Math.round(morale / 5 - 10)))}.png`;
const capital = (s) => s[0].toUpperCase() + s.slice(1);

// abilities the battle knows, and what they do in it
const ABILITY_WORKS = {
  flying: "przelatuje nad wodą, przeszkodami i pułkami", ranged: "strzela", normal_melee: "wręcz bije pełną siłą",
  first_strike: "bije pierwszy, wróg oddaje tym, co mu zostało", first_strike_immunity: "wróg nie ma nad nim pierwszego uderzenia",
  ranged_first_strike: "strzela pierwszy, gdy wróg odpowiada na strzał", block: "trzy ciosy na dziesięć nic mu nie robią",
  insubstantial: "obrona ×2", skeletal: "obrona ×2 przed pociskami", giantslayer: "obrażenia ×2 przeciw jednostkom 4. poziomu", fire_attack: "odporni na ogień dostają połowę",
  cold_attack: "odporni na zimno dostają połowę", cold_resistance: "połowa obrażeń od atakujących zimnem", death_protection: "o jedną trzecią mniej od jednostek Śmierci",
  life_protection: "o jedną trzecią mniej od jednostek Życia", order_protection: "o jedną trzecią mniej od jednostek Porządku",
  chaos_protection: "o jedną trzecią mniej od jednostek Chaosu", nature_protection: "o jedną trzecią mniej od jednostek Natury",
  strength: "wliczona w liczby jednostki", toughness: "wliczona w liczby jednostki", stone_skin: "wliczona w liczby jednostki",
  short_range: "strzela o połowę bliżej", long_range: "strzela dalej, z daleka bez kary", no_ranged_penalties: "strzela dalej", siege_machine: "strzela dalej, przeszkody mu nie wadzą",
  no_retaliation: "uderzony nie oddaje", unlimited_retaliation: "oddaje każdemu, nie raz na rundę", strikes_twice: "bije dwa razy więcej",
  shoots_twice: "strzela dwa razy więcej", long_weapon: "stojąc przodem, zatrzymuje szarżę", charging: "szarża o 0,6 mocniejsza",
  spellcaster: "czaruje zamiast walczyć (na heksach)", magic_resistance: "czary działają słabiej albo wcale", magic_immunity: "wrogie czary nic mu nie robią",
  undead: "nie zna strachu, nie ucieka", mechanical: "nie zna strachu, nie ucieka", elemental: "nie zna strachu, nie ucieka",
  stealth: "kończąc turę w lesie, znika; bije z zasadzki (na heksach)",
  unlimited_shots: "nie kończą się pociski",
  // after a blow and by spells, on hexes (spells.js)
  poison: "jego ciosy zatruwają: ofiara traci życie co turę (na heksach)", vampire: "jego ciosy leczą go i wskrzeszają poległych: połowa obrażeń (na heksach)", fire_shield: "kto go uderzy, sam się parzy (na heksach)",
  weakness: "jego ciosy osłabiają atak ofiary (na heksach)", aging: "jego ciosy postarzają ofiarę (na heksach)", curse: "jego ciosy rzucają Klątwę: najmniejsze obrażenia (na heksach)", stunning: "jego ciosy mogą ogłuszyć na turę (na heksach)",
  blinding: "jego ciosy mogą oślepić: 30% szans (na heksach)", freeze: "jego ciosy mogą zamrozić na 2 tury (na heksach)", lightning: "jego cios ściąga jeszcze błyskawicę (na heksach)", regeneration: "co turę leczy wszystkie rany (na heksach)",
  rebirth: "raz w bitwie wstaje z popiołów, gdy padnie cały pułk (na heksach)", magic_mirror: "połowa wrogiego czaru wraca do rzucającego (na heksach)", mind_immunity: "czary na umysł nic mu nie robią", spell_vulnerability: "żadna osłona nie chroni go przed czarami",
  resurrection: "czar Wskrzeszenie (na heksach)", summons_demons: "czar: przywołuje demony lodu (na heksach)", terror: "czar Groza: wróg traci tury (na heksach)", bloodlust: "czar Żądza Krwi (na heksach)", fortune: "czar Szczęście (na heksach)", mirth: "czar podnoszący morale (na heksach)",
  breath_attack: "ogień ogarnia kilku żołnierzy naraz i pułk na heksie za celem — także swój", arc_breath_attack: "ogień ogarnia kilku żołnierzy naraz i pułk na heksie za celem — także swój",
  fire_resistance: "od zionięcia połowa obrażeń, a stojąc za celem — żadne",
};

// numbers that can be changed: [key, label, min, max]; on / off: [key, label]
const FIELDS = [["count", "ilu w pułku", 1, 60], ["hp", "życie", 1, 999], ["dmg0", "obrażenia od", 0, 500], ["dmg1", "obrażenia do", 0, 500], ["attack", "atak", 1, 99],
  ["defense", "obrona", 1, 99], ["go", "ruch (pola H4)", 1, 150], ["speed", "szybkość (kolejność)", 0, 20], ["shots", "strzały", 0, 100], ["far", "zasięg (pola H4)", 0, 150],
  ["morale", "premia morale", -10, 10], ["luck", "szczęście", -10, 10], ["mana", "punkty czarów", 0, 200], ["power", "siła czarów", 0, 500]];
const SWITCHES = [["fly", "lata"], ["brace", "zatrzymuje szarżę"], ["fearless", "nie ucieka"], ["noAnswer", "bez odwetu"], ["shy", "strzelec (słaby wręcz)"], ["twice", "bije dwa razy"], ["breath", "zieje ogniem"], ["sneaks", "kryje się w lesie"]];

// what the sandbox shows and keeps of a creature: the numbers above, as the game has them
function gameNumbers(c) {
  const has = (...a) => a.some((k) => c.abilities.includes(k)), shoots = has("ranged") || c.shots > 0;
  return {
    count: START_COUNT[c.level] || 10, hp: c.hp, dmg0: c.dmg[0], dmg1: c.dmg[1], attack: c.attack, defense: c.defense,
    go: c.move, speed: c.speed, shots: shoots ? c.shots || 10 : 0,
    morale: 0, luck: 0, mana: c.spell_points || 0, power: c.spell_power || 0,
    far: !shoots ? 0 : has("short_range") ? 14 : 28 + (has("long_range", "no_ranged_penalties") ? 7 : 0) + (has("siege_machine") ? 7 : 0),
    fly: has("flying"), brace: has("long_weapon"), fearless: has("undead", "mechanical", "elemental"), noAnswer: has("no_retaliation"),
    shy: shoots && !has("normal_melee"), twice: has("strikes_twice"), breath: has("breath_attack", "arc_breath_attack"), sneaks: has("stealth"),
  };
}

// a hero's numbers that can be changed, by what he is: [key, label, min, max]
const HERO_FIELDS = [["hp", "życie", 1, 999], ["dmg0", "obrażenia od", 0, 500], ["dmg1", "obrażenia do", 0, 500], ["attack", "atak", 1, 99], ["defense", "obrona", 1, 99],
  ["shots", "strzały", 0, 100], ["range", "zasięg (heksy)", 1, 20], ["mana", "punkty czarów", 0, 500], ["magic", "siła czarów, %", 10, 1000]];
// those he has by his level: { hp, ... }, only what his kind uses
function heroUsual(h) {
  const n = heroNumbers(h.kind, h.level), dmg = (n.shoot || n).dmg, out = { hp: n.hp, attack: n.attack, defense: n.defense };
  if (h.kind !== "mage") { out.dmg0 = dmg[0]; out.dmg1 = dmg[1]; }
  if (n.shoot) { out.shots = n.shoot.shots; out.range = HERO.range; }
  if (h.kind === "mage") { out.mana = heroMana("mage", h.level); out.magic = 100 + 20 * magicSkill(h.level); }
  return out;
}

// a creature for Battle.add: n = the numbers, perhaps changed
const MISSILE_LOOK = { arrow: "bolt", heavy_bolt: "bolt", spear: "bolt", thorn: "bolt", axe: "axe", boulder: "#5a5048", pebble: "#6a6058", spittle: "#70c030",
  fire_bolt: "#ff8020", magic: "#80b0ff", beam: "#e070ff", lightning: "#c0e0ff" };
// the game's cells in hexes of the size chosen (HEXES.cells, after setRules)
const inHexes = (cells, size = HEXES.cells) => (cells > 0 ? Math.max(1, Math.round(cells / size)) : 0);
function battleCreature(key, c, n) {
  const abilities = new Set(c.abilities), has = (a) => abilities.has(a), dmg = [n.dmg0, Math.max(n.dmg0, n.dmg1)];
  if (!n.breath) { abilities.delete("breath_attack"); abilities.delete("arc_breath_attack"); } else if (!has("arc_breath_attack")) abilities.add("breath_attack");
  const out = { key, abilities, level: c.level, alignment: c.alignment, dice: dmg, spirit: n.morale, luck: n.luck, mana: n.mana, power: n.power, resist: c.magic_resistance || 0, xp: c.xp, spells: n.spells, one: c.name, many: capital(c.plural), hp: n.hp, dmg: n.shy && n.shots ? dmg.map((v) => v / 2) : dmg, attack: n.attack, defense: n.defense,
    reach: 80, move: Math.min(12, inHexes(n.go)), speed: n.speed, hexes: inHexes(n.far), fly: n.fly, brace: n.brace, fearless: n.fearless, noAnswer: n.noAnswer, shy: n.shy && n.shots > 0,
    twice: n.twice, breath: n.breath, sneaks: n.sneaks, fireproof: has("fire_resistance"), shootsTwice: has("shoots_twice"), always: has("unlimited_retaliation"), charging: has("charging"), short: c.short, long: c.long };
  if (n.shots > 0 && n.far > 0) out.shoot = { range: n.far / 7 * 5.7, dmg, shots: has("unlimited_shots") ? Infinity : n.shots, salvo: n.shy ? Infinity : 2,
    speed: c.missile === "axe" ? 8 : 15, reload: n.shy ? 2.6 : 1, look: MISSILE_LOOK[c.missile] || "bolt" };
  return out;
}

// ---- the rules: [object, key, label, min, max, step]
const RULES = [
  [HEXES, "cells", "pól H4 na jeden heks", 3, 12, 1],
  [TACTICS, "charge", "szarża ×", 1, 4, 0.1], [TACTICS, "flank", "flanka ×", 1, 4, 0.1], [TACTICS, "rear", "tył ×", 1, 5, 0.1],
  [TACTICS, "backFlank", "odwet po ciosie z boku ×", 0, 1, 0.05], [TACTICS, "backRear", "odwet po ciosie od tyłu ×", 0, 1, 0.05],
  [TACTICS, "high", "wysokość ±", 0, 1, 0.05], [BLOW, "blows", "ciosów w starciu", 1, 5, 1], [BLOW, "guard", "obrona przy „broń się” ×", 1, 4, 0.1],
  [MORALE, "death", "strach od strat", 0, 300, 10], [MORALE, "flank", "strach z flanki", 0, 100, 1], [MORALE, "rear", "strach od tyłu", 0, 100, 1],
  [MORALE, "rout", "strach, gdy ucieka sąsiad", 0, 100, 1], [HEXES, "ground", "kary terenu (H4) ×", 0, 2, 0.25], [HEXES, "wood", "las: + ruchu", 0, 3, 0.25], [HEXES, "climb", "stromizna: + ruchu", 0, 3, 0.25], [HEXES, "cover", "pociski w lesie ×", 0, 1, 0.05], [HEXES, "ambush", "cios z zasadzki ×", 1, 4, 0.1], [MORALE, "ambush", "strach z zasadzki", 0, 100, 1],
  [HERO, "near", "bohater dowodzi na (heksy)", 0, 6, 1], [HERO, "hit", "cios z boku trafia bohatera", 0, 1, 0.05], [HERO, "fear", "strach, gdy ucieka bohater", 0, 100, 5],
  [MAGIC, "range", "zasięg czarów (heksy)", 1, 12, 1],
];
for (const r of RULES) r.usual = r[0][r[1]];
const ruleName = (r) => r[1] + (r[0] === MORALE ? "Morale" : "");
const ruleValue = (box, r) => box.rules[ruleName(r)] ?? r.usual;
function setRules(values) { for (const r of RULES) r[0][r[1]] = (values && values[ruleName(r)]) ?? r.usual; }

// ---- the sandbox's armies: { armies: [[{ key, numbers, hero }, ...] x 2], rules, spells (changed: { key: { cost, ... } }) }; hero: none or
// one of data/heroes.json with a level (heroes.js)
const SANDBOX = "heroesds.piaskownica";
// saved before the size of a hex was a number
function oldMove(m) {
  if (m.options && m.options.move === "h4" && m.rules.cells === undefined) m.rules.cells = 4;
  if (m.options) delete m.options.move;
  return m;
}
function loadSandbox(creatures) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SANDBOX)); } catch { /* as if there were none */ }
  const regiment = (key) => ({ key, numbers: gameNumbers(creatures[key]) });
  if (!s || !Array.isArray(s.armies) || s.armies.length !== 2) s = { armies: [["pikeman", "pikeman", "crossbowman"].map(regiment), ["orc", "orc", "orc"].map(regiment)], rules: {} };
  s.rules = s.rules || {}; s.spells = s.spells || {}; oldMove(s); s.options = mixOf(s.options); s.mix = s.mix || "";
  for (const army of s.armies) for (const r of army) if (creatures[r.key]) r.numbers = { ...gameNumbers(creatures[r.key]), ...r.numbers };
  for (const army of s.armies) army.filter((r) => r.hero).slice(1).forEach((r) => delete r.hero);       // one in an army
  s.armies = s.armies.map((army) => army.filter((r) => creatures[r.key]).slice(0, 4));
  return s;
}
// mixes of rules saved under a name: { name: { options, rules, spells } }
const SAVED_MIXES = "heroesds.zasady";
function savedMixes() { try { const all = JSON.parse(localStorage.getItem(SAVED_MIXES)) || {}; Object.values(all).forEach(oldMove); return all; } catch { return {}; } }
const allMixes = () => ({ ...savedMixes(), ...MIXES });
// changed spells as a text, to compare
const spellKey = (all) => Object.keys(all || {}).sort().map((k) => k + SPELL_FIELDS.map(([f]) => all[k][f] ?? "")).join("|");
// the name of the set that says the same as the box, "" when none does
function mixName(box) {
  const same = (m) => OPTIONS.every(([k]) => mixOf(m.options)[k] === box.options[k]) && RULES.every((r) => (m.rules[ruleName(r)] ?? r.usual) === ruleValue(box, r)) && spellKey(m.spells) === spellKey(box.spells);
  const all = allMixes();
  return all[box.mix] && same(all[box.mix]) ? box.mix : Object.keys(all).find((n) => same(all[n])) || "";
}
const saveSandbox = (s) => localStorage.setItem(SANDBOX, JSON.stringify(s));
