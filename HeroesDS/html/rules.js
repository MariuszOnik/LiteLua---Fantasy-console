// Two sets of battle rules and mixes of them: Heroes IV's own and ours, chosen one by one in
// the sandbox (piaskownica.html) and used by battle.js, turns.js, hexbattle.js (battle.mix).
// The H4 numbers are combat/damage.lua and battle.lua again (docs/MECHANICS.md 4-8), to the
// digit: tests/test_rules_js.py compares them.
"use strict";

// [key, name, { choice: [label, what it means] }]; the first choice is ours
const OPTIONS = [
  ["damage", "Obrażenia", { men: ["żołnierz po żołnierzu", "Każdy bije swojego przeciwnika. Nadmiar obrażeń przepada."],
    stack: ["cały oddział (H4)", "Siła ciosu = rzut × liczebność × atak / obrona. Nadmiar zabija następnych. Działa na heksach i w turach."] }],
  ["tactics", "Taktyka", { ours: ["flanki, tył, szarża, wysokość", "Liczy się, skąd i z jakiego rozpędu bijesz."],
    h4: ["bez nich (H4)", "Kierunek i wysokość nic nie znaczą. Z rozpędu mocniej biją tylko jednostki z umiejętnością Szarża."] }],
  ["shooting", "Strzał", { ours: ["ma zasięg", "Tylko na tyle heksów, ile ma jednostka. Wzgórze po drodze zasłania."],
    h4: ["przez całe pole (H4)", "Od {40} heksów połowa obrażeń. Krótki zasięg: od {20} połowa, od {40} ćwierć. Wzgórze po drodze: jeszcze o połowę mniej."] }],
  ["shotback", "Odpowiedź na strzał", { none: ["nie ma", "Ostrzelany nie odpowiada."],
    h4: ["ostrzelany strzelec oddaje (H4)", "Raz na rundę, wspólnie z odwetem wręcz. Działa na heksach i w turach."] }],
  ["morale", "Morale", { fear: ["pułk się łamie i ucieka", "Spada od strat, szarży i ciosów z boku."],
    order: ["zmienia kolejność (H4)", "Od −10 do 10: dobre daje szansę na wcześniejszy ruch, złe na późniejszy. Psują je straty i mieszanie charakterów w armii."],
    both: ["jedno i drugie", "Strach i kolejność naraz."], none: ["wyłączone", "Nikt nie ucieka, kolejność wyznacza szybkość."] }],
  ["luck", "Szczęście", { none: ["wyłączone", "Obrażenia zależą tylko od rzutu i siły."],
    h4: ["działa (H4)", "Pechowiec dostaje czasem ×1,5 obrażeń, szczęściarz ×⅔. Ile kto ma szczęścia, ustawiasz przy jednostce."] }],
  ["ambush", "Las i zasadzka", { ours: ["bandyci znikają w lesie", "Bandyta, który skończy turę w lesie i nie ma wroga obok, jest niewidoczny. Innym las daje tylko osłonę. Atak z ukrycia: mocniejszy, bez odwetu. Działa na heksach."],
    h4: ["nie ma (H4)", "Las tylko spowalnia i osłania od strzałów."] }],
];
const H4_CHOICE = { damage: "stack", morale: "order" };
const usualOptions = (h4) => Object.fromEntries(OPTIONS.map(([key, , choices]) => [key, h4 ? H4_CHOICE[key] || "h4" : Object.keys(choices)[0]]));
// rules: what the sliders are moved to (creatures.js, RULES)
const MIXES = { "Nasze zasady": { options: usualOptions(false), rules: {} }, "Heroes IV": { options: usualOptions(true), rules: { guard: 2, cover: 1, cells: 4, wood: 0, climb: 0 } } };
const mixOf = (m) => ({ ...MIXES["Nasze zasady"].options, ...(m || {}) });

const able = (c, ...keys) => !!c.abilities && keys.some((k) => c.abilities.has(k));
const fr = Math.fround;

const H4 = {
  // one roll for each man; from ten men on ten rolls, scaled
  roll([lo, hi], count, random = Math.random) {
    const n = Math.min(count, 10);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += lo + Math.floor(random() * (hi - lo + 1));
    return count >= 10 ? Math.floor(sum * count / 10) : sum;
  },

  // what a's blow with a rolled base does to b. cells: walked before it; guard: what defending
  // multiplies defence by (H4: 2)
  blow(a, b, base, { ranged = false, cells = 0, guard = 1 } = {}) {
    const points = cells * 100;
    if (!ranged && able(a, "charging") && points > 500) base = Math.floor(base * (Math.floor(points * 10 / 350) + 85) / 100);
    if (b.level === 4 && able(a, "giantslayer", ranged ? "ranged_giantslayer" : "melee_giantslayer")) base *= 2;
    let attack = fr(a.attack), defense = fr(Math.max(1, b.defense) * guard);
    if (!ranged && a.shy) attack = fr(attack * 0.5);
    if (a.magic) attack = fr(attack * a.magic[ranged ? "ranged" : "melee"] * (b.level === 4 ? a.magic.slayer : 1));       // spells.js
    if (b.magic && ranged) defense = fr(defense * b.magic.missiles);
    if (able(b, "insubstantial")) defense = fr(defense * 2);
    if (ranged && able(b, "skeletal")) defense = fr(defense * 2);
    const ratio = Math.max(fr(0.05), Math.min(20, fr(attack / defense)));
    let d = Math.floor(fr(base * ratio) + 0.5);
    if (able(b, a.alignment + "_protection")) d = Math.floor(d * 100 / 150);
    if (able(a, "fire_attack", "breath_attack", "arc_breath_attack") && able(b, "fire_resistance")) d >>= 1;
    if (able(a, "cold_attack") && able(b, "cold_resistance")) d >>= 1;
    return Math.max(1, d);
  },

  // of a shot over so many of the game's cells
  divisor(c, way, obstructed) {
    const far = able(c, "long_range") ? 1 : able(c, "short_range") ? (way >= 40 ? 4 : way >= 20 ? 2 : 1) : way >= 40 ? 2 : 1;
    return far * (obstructed && !able(c, "siege_machine") ? 2 : 1);
  },

  // luck -10..10 of who is struck, roll 0..9: what is left of the damage
  lucky(luck, dmg, roll) {
    if (roll < luck) return Math.max(1, Math.floor(2 * dmg / 3));
    return roll < -luck ? dmg + (dmg >> 1) : dmg;
  },

  // morale a creature has from who it fights beside: +1, less for every other alignment
  armyMorale(own, army) {
    const names = ["life", "order", "death", "chaos", "nature", "might"], me = Math.max(0, names.indexOf(own.alignment));
    let m = 1;
    for (const a of new Set(army.map((c) => names.indexOf(c.alignment)))) {
      if (a < 0 || a === me) continue;
      m -= a === 5 || me === 5 ? 2 : [1, 4].includes((me - a + 5) % 5) ? 1 : 5;
    }
    return m - (me !== 2 && army.some((c) => able(c, "undead")) ? 2 : 0);
  },

  first: (a, b) => able(a, "first_strike") && !able(b, "first_strike", "first_strike_immunity"),

  // the same abilities man by man, as one multiplier (breath: battle.js, breathe)
  passive(a, b, ranged) {
    let k = 1;
    if (a.magic) k *= a.magic[ranged ? "ranged" : "melee"] * (b.level === 4 ? a.magic.slayer : 1);
    if (b.magic && ranged) k /= b.magic.missiles;
    if (able(b, "insubstantial")) k /= 2;
    if (ranged && able(b, "skeletal")) k /= 2;
    if (b.level === 4 && able(a, "giantslayer", ranged ? "ranged_giantslayer" : "melee_giantslayer")) k *= 2;
    if (able(b, a.alignment + "_protection")) k /= 1.5;
    if (able(a, "fire_attack") && able(b, "fire_resistance")) k /= 2;
    if (able(a, "cold_attack") && able(b, "cold_resistance")) k /= 2;
    return k;
  },
};
