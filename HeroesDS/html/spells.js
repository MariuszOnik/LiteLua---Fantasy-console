// Magic in the battle on hexes: a mage in the middle of his guard, or a regiment of a casting
// creature, casts in place of walking and striking. Points last a battle; a foe beside the
// caster hinders, as with shooting. What each spell does is a line of spelltable.js; here is how
// a line is read: whom it touches, what protects from it, what it leaves, what the computer
// thinks of it. The rules are Heroes IV's (docs/MECHANICS.md 14, ported in combat/magic.lua and
// casting.lua from Anbrose/homm4-mac, MIT, (c) 2026 Anton Ozhigin), its cells counted in hexes.
"use strict";

const MAGIC = {
  range: 6,                                       // hexes
  flight: 16,                                     // world units a second
  crowd: 80,                                      // men called at once at most
  // who casts what (Heroes IV's; tools/exe_tables.py)
  creatures: { mage: ["magic fist", "curse", "poison", "raise skeletons", "blur"], genie: ["ice bolt", "order slow", "cowardice", "illusionary ally", "song of peace", "spiritual fervor"],
    "faerie dragon": ["lightning", "confusion", "fire ring", "fireball"], "water elemental": ["ice bolt", "quicksand", "slow", "weakness"],
    "evil sorceress": ["implosion", "mass cancellation", "banish", "mass slow"], archangel: ["resurrection"], archdevil: ["summon demon"], leprechaun: ["fortune"],
    nightmare: ["terror"], "dark champion": ["terror"], "ogre mage": ["bloodlust"], satyr: ["spiritual fervor"] },
};

// ---- the table as the sandbox has changed it; a mass spell follows the one it is made of
const GAME_SPELLS = JSON.parse(JSON.stringify(SPELLS));
function setSpells(changes) {
  for (const k in GAME_SPELLS) SPELLS[k] = { ...GAME_SPELLS[k], ...((changes || {})[k] || {}) };
  for (const k in SPELLS) if (SPELLS[k].all) {
    const s = SPELLS[k], one = SPELLS[s.all];
    SPELLS[k] = { ...one, ...s, on: one.on === "foe" ? "foes" : "friends", as: s.all, item: s.item };
  }
}
setSpells();
const isHarm = (s) => !!s.base && !s.do && !s.hits && !s.soaks && !s.lives;
const isBad = (s) => s.on === "foe" || s.on === "foes" || !!s.bad || !!s.foes || s.pct < 0;       // a curse
const isWhole = (s) => ["self", "foes", "friends", "all"].includes(s.on);                          // needs no aim

// a mage's skill in magic grows with every second level, to 5: more points and power
const magicSkill = (level) => Math.min(5, 1 + Math.floor(level / 2));
const heroMana = (kind, level) => (kind === "mage" ? 10 + 10 * magicSkill(level) : 0);
// what a mage knows by himself: his school as far as his skill goes
const schoolSpells = (school, level) => Object.keys(SPELLS).filter((k) => SPELLS[k].school === school && !SPELLS[k].item && SPELLS[k].level <= magicSkill(level));
const byBook = (a, b) => Object.keys(SCHOOLS).indexOf(SPELLS[a].school) - Object.keys(SCHOOLS).indexOf(SPELLS[b].school) || SPELLS[a].level - SPELLS[b].level;

Object.assign(HexBattle.prototype, {
  // ---- who casts what
  mage(r) { return r.hero && r.hero.kind === "mage" ? r.hero : null; },
  spells(r) {
    const h = this.mage(r);
    if (!h && !(r.creature.mana > 0)) return [];
    return ((h ? h.spells || schoolSpells(h.alignment, h.level) : r.creature.spells || MAGIC.creatures[r.kind]) || []).filter((k) => SPELLS[k]);
  },
  mana(r) {
    const h = this.mage(r);
    if (r.mana === undefined || r.manaOf !== h) { r.manaOf = h; r.mana = h ? h.mana ?? heroMana("mage", h.level) : r.creature.mana || 0; }
    return r.mana;
  },
  power(r, key) {
    const s = SPELLS[key], h = this.mage(r), level = h ? h.level : 0;
    if (!s.base) return 0;
    // a creature's grows with its number where it harms or calls somebody
    const pct = h ? h.magic ?? 100 + 20 * magicSkill(level) : s.do === "heal" || s.do === "mana" || s.soaks || s.hits === "healed" ? 100 : Math.floor((r.creature.power || 0) * r.soldiers.length);
    if (s.lives || s.do === "kill") return Math.floor((s.base * 10 + level) * pct / 1000);
    return Math.floor((s.base + s.increase * level) * pct / 100);
  },
  // why r cannot cast it now, or ""
  hinders(r, key) {
    const s = SPELLS[key];
    if (!this.spells(r).includes(key)) return "nie zna tego czaru";
    if (this.mana(r) < this.price(r, key)) return "za mało punktów czarów";
    if (s.unit && this.recruit && !this.recruit(s.unit)) return "przybysze jeszcze się wczytują";
    return !s.close && this.foesBeside(r.hex, r.side).length ? "wróg obok, nie da się czarować" : "";
  },
  price(r, key) {
    let n = SPELLS[key].cost;
    for (const s of this.over(r)) n += (s.dearer ? SPELLS[key].cost * s.dearer : 0) - (s.cheaper || 0);
    return Math.max(1, n);
  },

  // ---- what lies on a regiment: r.charms, Map key -> { power, turns (0: to the end), by }
  over(r) { return r.charms ? [...r.charms.keys()].map((k) => SPELLS[k]) : []; },
  // the spell on r that has that property, or undefined
  under(r, what) { return this.over(r).find((s) => s[what]); },
  charmed(r, hits) { for (const [k, c] of r.charms || []) if (SPELLS[k].hits === hits) return { key: k, ...c }; return null; },
  // why r may not raise its hand against q, or ""
  forbids(r, q) {
    if (this.under(q, "safe")) return "chroni ich sanktuarium";
    if (this.under(r, "peace")) return "Pieśń Pokoju nie pozwala im atakować";
    return this.under(r, "coward") && this.health(q) >= this.health(r) ? "boją się silniejszych" : "";
  },
  // so much of a spell is lost on q, %
  ward(q, key) {
    const c = q.creature;
    if (able(c, "spell_vulnerability")) return 0;
    if (able(c, "magic_immunity")) return 100;
    let k = 100 - Math.min(100, c.resist || 0);
    for (const s of this.over(q)) if (s.ward) k -= Math.floor(k * s.ward / 100);
    if (able(c, SPELLS[key].school + "_protection")) k -= Math.floor(k / 2);
    return k > 0 ? 100 - k : 100;
  },
  // why a spell does nothing to q whoever casts it, or ""
  proof(q, key) {
    const s = SPELLS[key], c = q.creature;
    if (this.under(q, "safe")) return "chroni ich sanktuarium";
    if (able(c, "magic_immunity") || this.over(q).some((p) => p.ward >= 100) || ((isHarm(s) || (s.resisted && isBad(s))) && (c.resist || 0) >= 100)) return "odporni na magię";
    if ((s.not && able(c, ...s.not)) || (s.mind && able(c, "mind_immunity"))) return "na nich nie działa";
    if (s.fire && (c.fireproof || able(c, "fire_resistance"))) return "odporni na ogień";
    if (s.cold && able(c, "cold_resistance")) return "odporni na zimno";
    if (s.only && !s.only.includes(c.alignment) && !(s.only.includes("death") && able(c, "undead"))) return `działa tylko na: ${s.only.map((a) => SCHOOLS[a]).join(", ")}`;
    if ((s.casters || s.do === "mana") && !this.spells(q).length) return "oni nie czarują";
    if (s.shooters && !this.shots.men(q).length) return "oni nie strzelają";
    if (s.flyers && !c.fly) return "oni nie latają";
    if (s.fly && c.fly) return "już latają";
    if (s.best && c.dmg[0] === c.dmg[1]) return "nic by nie zmieniło";
    return "";
  },
  // ... and why it would change nothing now
  idle(r, key, q) {
    const s = SPELLS[key], on = q.charms || new Map(), good = (k) => !SPELLS[k].stays && !isBad(SPELLS[k]);
    if (s.do === "heal") return this.hurtOf(q) || (s.cures && (on.has("poison") || on.has("stun"))) || (s.frees && [...on.keys()].some((k) => isBad(SPELLS[k]))) ? "" : "nie mają ran";
    if (s.do === "dispel") return [...on.keys()].some((k) => !SPELLS[k].stays && (s.kind === "all" || (s.kind === "good") === good(k))) ? "" : "nie ma czego zdjąć";
    if (s.do === "steal") return [...on.keys()].some(good) ? "" : "nie ma czego ukraść";
    if (s.do === "banish") return q.summonedBy ? "" : "to nie są przywołani";
    if (s.do) return "";
    if (s.rules && q.hero) return "z bohaterem się nie da";
    if (s.rules && q.own === undefined && this.standing(q.side).length < 2) return "to ich ostatni pułk";
    return !isHarm(s) && on.has(s.as || key) ? "już pod tym czarem" : "";
  },
  // why it cannot be cast on a hex, or ""; first: the first aim, when this is the second
  spellBars(r, key, hex, first = -1) {
    const s = SPELLS[key], there = hex >= 0 && this.at(hex), q = there && !this.unseen(there, r.side) ? there : null, free = hex >= 0 && this.board.open(hex) && !q;
    if (isWhole(s)) {
      if (s.do === "summon") return this.room(r.hex) < 0 ? "nie ma miejsca" : "";
      if (this.touched(r, key, r.hex, r.side).length) return "";
      return s.on !== "self" || s.area ? "nie ma na kogo" : this.mage(r) ? "już pod tym czarem" : "tylko dla bohatera";
    }
    if (hex < 0 || !this.board.kinds[hex]) return "poza polem";
    if (first >= 0) {
      if (s.then === "friend") return !q || q.side !== r.side || hex === first ? "wskaż drugi swój pułk" : "";
      if (s.then === "beside" && this.board.far(first, hex) !== 1) return "wskaż wolny heks tuż obok nich";
      return free ? "" : "wskaż wolny heks";
    }
    if (this.board.far(r.hex, hex) > MAGIC.range) return "za daleko na czar";
    if (s.on === "hex") return s.do ? (free ? "" : "wskaż wolny heks") : hex === r.hex && s.area[0] && !s.foes ? "nie pod własne nogi" : "";
    if (s.on === "body") {
      const p = this.corpse(hex, key);
      if (!p) return "nie ma tu poległych, na których to działa";
      return s.do === "raise" && this.over(p).some((c) => c.calm) ? "ziemia jest poświęcona" : q && q !== p ? "ktoś na nich stoi" : "";
    }
    if (!q || (s.on === "foe" && q.side === r.side) || (s.on === "friend" && q.side !== r.side)) return s.on === "foe" ? "wskaż wroga" : s.on === "friend" ? "wskaż swój pułk" : "wskaż pułk";
    return this.proof(q, key) || this.idle(r, key, q);
  },

  // ---- whom it touches: [{ q, part }]; side: as that one sees the field
  touched(r, key, hex, side = -1) {
    const s = SPELLS[key], out = [], seen = (q) => !(side >= 0 && this.unseen(q, side));
    const add = (q, part) => { if (q && q.soldiers.length && part > 0 && seen(q) && !(s.foes && q.side === r.side) && !this.proof(q, key)) out.push({ q, part }); };
    if (s.area) {
      for (let i = 0; i < this.board.kinds.length; i++) if (this.board.kinds[i]) {
        const far = this.board.far(hex, i);
        if (far < s.area.length) add(this.at(i), s.area[far]);
      }
    } else if (s.on === "self") { if (this.mage(r) && !this.idle(r, key, r)) add(r, 1); } else if (isWhole(s)) {
      for (const q of this.regiments) if (q.soldiers.length && (s.on === "all" ? !(isHarm(s) && q === r) : (s.on === "foes") === (q.side !== r.side)) && !this.idle(r, key, q)) add(q, 1);
    } else {
      add(this.at(hex), 1);
      // the next one struck: the nearest, half as hard
      for (let part = 0.5, n = 1; s.chain && out.length && n < s.chain; n++, part /= 2) {
        const from = out[out.length - 1].q.hex, list = this.regiments.filter((q) => q !== r && q.soldiers.length && seen(q) && !out.some((o) => o.q === q) && !this.proof(q, key));
        if (!list.length) break;
        add(list.sort((a, b) => this.board.far(from, a.hex) - this.board.far(from, b.hex))[0], part);
      }
    }
    return out.sort((a, b) => b.part - a.part);
  },
  // a spell's harm to q after what protects it
  harm(q, key, power) { return Math.ceil(power * (100 - this.ward(q, key)) / 100 - 1e-6); },
  // whom it strikes and how hard: [{ q, harm }]
  struck(r, key, hex, side = -1) {
    const power = this.power(r, key);
    return this.touched(r, key, hex, side).map(({ q, part }) => ({ q, harm: this.harm(q, key, power * part) })).filter((o) => o.harm > 0);
  },

  // ---- wounds
  hurtOf(q) { return (this.stacked() ? q.wounds : q.soldiers.reduce((n, a) => n + Math.max(0, q.creature.hp - a.hp), 0)) + (q.hero ? q.hero.full - q.hero.hp : 0); },
  // the men one after another, from the middle
  order(q) { const c = this.board.centre(q.hex), off = (a) => Math.hypot(a.x - c[0], a.z - c[1]); return q.soldiers.filter((a) => a.hp > 0).sort((a, b) => off(a) - off(b)); },
  // how many fall
  toll(q, harm) {
    if (q.hero) harm *= 1 - HERO.hit;
    if (this.stacked()) return Math.min(q.soldiers.length, Math.floor((q.wounds + harm) / q.creature.hp + 1e-6));
    let n = 0;
    for (const a of this.order(q)) { if (harm < a.hp) break; harm -= a.hp; n++; }
    return n;
  },
  blast(q, harm) {
    if (q.hero) { this.hurtHero(q, harm * HERO.hit); harm *= 1 - HERO.hit; }
    const men = this.order(q);
    if (!men.length) return;
    if (this.stacked()) { this.wound(men[0], harm); q.wounds = Math.round(q.wounds); } else {
      harm = this.soak(q, harm);
      for (const a of men) {
        const dose = Math.min(harm, a.hp);
        if (dose <= 1e-3) break;
        a.hp -= dose; harm -= dose;
        if (a.hp <= 1e-3) this.fall(a); else this.flinch(a, false);
      }
    }
    if (q.alone && !q.routing) q.lurk = 0;
  },
  // what is left of a harm for q's men after a shield and a martyr
  soak(q, harm) {
    q.taken = (q.taken || 0) + harm;
    if (!q.charms || !q.charms.size) return harm;
    const shield = [...q.charms].find(([k]) => SPELLS[k].soaks), m = q.charms.get("martyr"), p = m && m.who;
    if (shield) { const n = Math.min(shield[1].power, harm); harm -= n; shield[1].power -= n; if (shield[1].power < 1) this.uncharm(q, shield[0]); }
    if (p && p !== q && p.soldiers.length && harm > 0) { m.who = null; this.blast(p, harm); m.who = p; return 0; }       // no martyr for a martyr
    return harm;
  },
  heal(q, power) {
    if (q.hero) { const n = Math.min(power, q.hero.full - q.hero.hp); q.hero.hp += n; power -= n; }
    if (this.stacked()) { q.wounds = Math.max(0, q.wounds - power); return; }
    for (const a of q.soldiers.slice().sort((x, y) => x.hp - y.hp)) { const n = Math.max(0, Math.min(power, q.creature.hp - a.hp)); a.hp += n; power -= n; }
  },

  // ---- the dead
  dead(q) { return Math.max(0, q.began - this.living(q) - (q.ashes || 0) - (q.fled || 0)); },
  corpse(hex, key) {
    const s = SPELLS[key];
    return this.regiments.filter((q) => q.hex === hex && this.dead(q) > 0 && !q.phantom && !(s.undead && !able(q.creature, "undead")) && !(s.do === "revive" && able(q.creature, "mechanical", "undead", "elemental")))
      .sort((a, b) => b.soldiers.length - a.soldiers.length || this.dead(b) - this.dead(a))[0] || null;
  },
  // so many hit points of them back, whole men and the last one wounded; how many rose
  revive(q, power) {
    const { hp } = q.creature, gone = this.dead(q);
    if (this.stacked()) {
      const n = this.living(q), all = Math.min(n * hp - q.wounds + power, (n + gone) * hp), now = Math.ceil(all / hp - 1e-6);
      this.rise(q, now - n); q.wounds = Math.round(now * hp - all);
      return now - n;
    }
    const was = q.soldiers.reduce((n, a) => n + Math.max(0, hp - a.hp), 0), left = power - was;
    if (left <= 0) { for (const a of q.soldiers.slice().sort((x, y) => x.hp - y.hp)) { const n = Math.max(0, Math.min(power, hp - a.hp)); a.hp += n; power -= n; } return 0; }
    for (const a of q.soldiers) a.hp = Math.max(a.hp, hp);
    const n = Math.min(gone, Math.ceil(left / hp - 1e-6)), risen = this.rise(q, n);
    if (risen.length) risen[risen.length - 1].hp = Math.max(1, Math.min(hp, left - (n - 1) * hp));
    return risen.length;
  },
  // men of q that fell stand up again
  rise(q, n) {
    const mine = n > 0 ? this.fallen.filter((a) => a.r === q).slice(-n) : [], fresh = !q.soldiers.length;
    if (!mine.length) return mine;
    this.fallen = this.fallen.filter((a) => !mine.includes(a));
    for (const a of mine) { a.hp = q.creature.hp; a.foe = null; a.blows = 0; q.play(a, "wait"); if (!q.soldiers.includes(a)) q.soldiers.push(a); }
    if (fresh) {
      const other = this.at(q.hex);
      if (other && other !== q) q.hex = this.room(q.hex);
      q.routing = false; q.flights = 0; q.morale = 60; q.charms = null; q.hidden = q.trap = false; q.answered = true;
      if (q.plain) this.renumber(q);
    }
    this.turn(q, q.dir);
    return mine;
  },
  // so many of the dead are used up
  bury(q, n) {
    const mine = this.fallen.filter((a) => a.r === q).slice(0, n);
    this.fallen = this.fallen.filter((a) => !mine.includes(a));
    q.ashes = (q.ashes || 0) + n;
  },
  // the free hex nearest to one
  room(hex) { return [...this.board.kinds.keys()].filter((i) => this.board.open(i) && !this.at(i)).sort((a, b) => this.board.far(a, hex) - this.board.far(b, hex))[0] ?? -1; },

  // ---- who is called: more men for the regiment this spell has brought already, or a new one.
  // It has its first turn in the next round. who: { creature, unit, bulk } (the page gives it:
  // battle.recruit(kind), null while its pictures load)
  muster(r, key, kind, who, count, hex) {
    count = Math.max(1, Math.min(MAGIC.crowd, Math.round(count)));
    const old = this.regiments.find((q) => q.summonedBy === key && q.side === r.side && q.kind === kind && q.soldiers.length && !q.routing);
    if (old) {
      const was = old.soldiers.length;
      old.look.count = was + count; old.look.files = hexFiles(was + count);
      old.resize();
      for (const a of old.soldiers.slice(was)) Object.assign(a, { hp: old.creature.hp, rest: 1, foe: null, r: old, shots: old.creature.shoot ? old.creature.shoot.shots : 0, salvo: 0, blows: 0 });
      old.began += count;
      this.turn(old, old.dir);
      return old;
    }
    if (hex < 0) return null;
    const q = new Regiment(this.nav, ...this.board.centre(hex), { ...r.look, pace: r.ownPace || r.look.pace, count, files: hexFiles(count), bulk: who.bulk || 1 }, HEX_WAYS[r.dir], who.unit);
    this.put(q, r.side, { ...who.creature, key: kind }, hex, r.dir);
    const n = this.regiments.filter((p) => p.side === r.side).length;
    q.name = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][n] || String(n);
    q.summonedBy = key; q.alone = r.alone; q.answered = false;
    return q;
  },
  // a regiment's own numbers, before any spell
  kin(q) { const c = { ...q.creature, ...(q.plain || {}) }; return { creature: { ...c, abilities: new Set(c.abilities || []) }, unit: q.unit, bulk: q.look.bulk }; },

  // ---- what lasts: puts a spell on, takes its opposites off; the creature's numbers follow
  charm(q, key, power = 0, by = null) {
    const s = SPELLS[key], on = (q.charms = q.charms || new Map());
    if (s.rules && q.own !== undefined) { for (const k of [...on.keys()]) if (SPELLS[k].rules) this.uncharm(q, k); return; }
    if (s.clears) for (const k of [...on.keys()]) this.uncharm(q, k);
    for (const k of s.off || []) if (on.has(k)) this.uncharm(q, k);
    on.delete(key);
    on.set(key, { power, turns: s.turns ? s.turns + (q === this.current ? 1 : 0) : 0, by });
    this.renumber(q);
    if (s.scare) this.scare(q, s.scare);
    if (s.mood > 0) this.cheer(q, 60);
    if (s.held) q.answered = true;
    if (s.rules) this.sway(q, 1 - q.side);
  },
  uncharm(q, key) {
    if (!q.charms || !q.charms.delete(key)) return;
    if (SPELLS[key].rules) this.sway(q, q.own);
    this.renumber(q);
  },
  // it changes sides, or comes back
  sway(q, side) {
    if (side === undefined || side === q.side) return;
    if (q.own === undefined) { q.own = q.side; q.wasAlone = q.alone; } else q.own = undefined;
    q.side = side; q.hidden = q.trap = false;
    q.alone = q.own === undefined ? q.wasAlone : this.regiments.some((p) => p.side === side && p !== q && p.alone);
  },
  renumber(q) {
    const own = (c) => ({ mood: undefined, spirit: 0, fate: undefined, nerve: 1, magic: null, twice: false, shootsTwice: false, noAnswer: false, fireproof: false, fly: false, hexes: undefined, move: undefined, dice: undefined, ...c, abilities: new Set(c.abilities || []) });
    const was = q.creature.hp, list = this.over(q), times = (d, k) => d && d.map((v) => Math.round(v * k * 100) / 100);
    // men: of the regiment, not of its hero
    const set = (c, plain, men) => {
      const m = { melee: 1, ranged: 1, missiles: 1, guard: 1, slayer: 1 };
      Object.assign(c, plain, { abilities: new Set(plain.abilities), shoot: plain.shoot && { ...plain.shoot } });
      for (const s of list) {
        const k = 1 + (s.pct || 0) / 100;
        for (const w of s.what || []) {
          if (w === "attack" || w === "defense") c[w] = Math.round(c[w] * k * 10) / 10;
          else if (w === "hp") { if (men) c.hp = Math.round(c.hp * k); }
          else if (w === "dmg") { c.dmg = times(c.dmg, k); c.dice = times(c.dice, k); if (c.shoot) c.shoot.dmg = times(c.shoot.dmg, k); } else m[w] *= k;
        }
        for (const a of s.gives || []) { c.abilities.add(a); if (a === "fire_resistance") c.fireproof = true; if (a === "long_range" && men && c.shoot) c.hexes = (c.hexes ?? HEXES.shoot[q.kind] ?? 5) + 1; }
        if (s.twice) { c.twice = true; c.shootsTwice = true; }
        if (s.noAnswer) c.noAnswer = true;
        if (!men) continue;
        if (s.move) c.move = (c.move ?? HEXES.move) + Math.max(1, Math.round(s.move / HEXES.cells));
        if (s.speed) c.speed = (c.speed || 0) + s.speed;
        if (s.fly !== undefined) c.fly = s.fly;
        if (s.mood) { c.mood = s.mood; c.nerve = s.mood > 0 ? 0.5 : 1.5; }
        if (s.spirit) c.spirit += s.spirit;
        if (s.fate) c.fate = s.fate;
      }
      if (men && list.some((s) => s.half)) { c.move = Math.max(1, Math.floor((c.move ?? HEXES.move) / 2)); c.speed = Math.floor((c.speed || 0) / 2); }
      const best = list.find((s) => s.best), one = (d) => d && (best.best === "most" ? [d[1], d[1]] : [d[0], d[0]]);
      if (best) { c.dmg = one(c.dmg); c.dice = one(c.dice); if (c.shoot) c.shoot.dmg = one(c.shoot.dmg); }
      c.magic = Object.values(m).some((v) => v !== 1) ? m : null;
    };
    if (!q.plain) q.plain = own(q.creature);
    set(q.creature, q.plain, true);
    q.flies = !!q.creature.fly;
    const now = q.creature.hp;
    if (now !== was) {
      for (const a of q.soldiers) if (a.hp > 0) a.hp = now > was ? a.hp + now - was : Math.min(a.hp, now);
      q.wounds = Math.min(q.wounds, now - 1);
    }
    if (q.hero) { const h = q.hero; if (!h.plain) h.plain = own(h.creature); set(h.creature, h.plain, false); }
  },
  // kind: "good", "bad" or "all"
  dispel(q, kind) {
    let n = 0;
    for (const k of q.charms ? [...q.charms.keys()] : []) {
      const s = SPELLS[k];
      if (s.stays || (kind !== "all" && (kind === "bad") !== isBad(s))) continue;
      this.uncharm(q, k); n++;
    }
    return n;
  },

  // ---- a turn begins under spells: poison and healing, then those who lose it, then the mad
  dawn(r) {
    if (r.woke !== this.round) {
      r.woke = this.round;
      const was = this.living(r), cured = this.charmed(r, "healed"), ill = this.charmed(r, "turn");
      const well = Math.max(cured ? cured.power : 0, able(r.creature, "regeneration") ? 1e6 : 0);
      if (well && this.hurtOf(r)) { this.heal(r, well); this.tell(r, "healed"); }
      const harm = ill ? this.harm(r, ill.key, ill.power) : 0;
      if (harm > 0) {
        this.blast(r, harm); this.tell(r, "poison");
        this.events.push({ kind: "loss", r, n: was - this.living(r) });
        this.hold(1.1);
        return;
      }
    }
    if (this.under(r, "held")) { this.tell(r, "held"); this.hold(0.9); return; }
    if (this.under(r, "rage")) this.frenzy(r);
  },
  tell(r, name) { this.events.push({ kind: "tactic", r, name }); },
  hold(time) { this.phase = "held"; this.time = 0; this.rests = time; },
  // decide() of the phase "held"
  holding(dt) {
    const r = this.current;
    if ((this.time += dt) < this.rests) return;
    if (!r.soldiers.length || r.routing) { this.phase = "settle"; this.after(); return; }
    if (this.under(r, "held")) { this.loud = true; this.deed("held"); this.next(); return; }
    this.phase = "order"; this.pause = 0.3; this.reachable = this.field(r);
    if (this.under(r, "rage")) this.frenzy(r);
  },
  // at the nearest one, whoever that is, till it has struck once
  frenzy(r) {
    const q = this.regiments.filter((p) => p !== r && p.soldiers.length && !p.routing && !this.unseen(p, r.side) && !this.under(p, "safe")).sort((a, b) => this.board.far(r.hex, a.hex) - this.board.far(r.hex, b.hex))[0];
    if (q && (this.throws(r, q) || this.attack(r, q, undefined, "melee"))) { for (const k of [...r.charms.keys()]) if (SPELLS[k].rage) this.uncharm(r, k); return; }
    if (!q || !this.approach(r, [q])) this.defend(r);
  },
  // its turn is over: what lasts a number of turns
  wane(r) { for (const [k, c] of [...(r.charms || [])]) if (c.turns && --c.turns === 0) this.uncharm(r, k); },

  // ---- after an exchange: what spells and abilities add to the blows
  riders({ r, q, melee }) {
    const roll = (n) => Math.random() * 100 < n;
    const clear = () => { for (const p of this.regiments) p.soldiers = p.soldiers.filter((a) => a.hp > 0); };
    const lay = (t, key, power = 0) => {
      if (!t.soldiers.length || this.proof(t, key) || (t.charms && t.charms.has(key)) || (SPELLS[key].resisted && roll(this.ward(t, key)))) return;
      this.charm(t, key, power); this.tell(t, SPELLS[key].held ? "held" : key);
    };
    const burn = (who, key, n, name) => { if (!who.soldiers.length || n <= 0 || this.proof(who, key)) return; this.blast(who, this.harm(who, key, n)); this.tell(who, name); clear(); };
    clear();
    for (const [a, t, dealt] of [[r, q, q.taken || 0], [q, r, r.taken || 0]]) {
      if (dealt <= 0) continue;
      const on = (who, hits) => this.charmed(who, hits), has = (x) => able(a.creature, x), left = this.health(t) + dealt;
      if (melee) {
        const answer = on(t, "answer"), fire = on(a, "harm"), venom = on(a, "poison"), ill = t.charms && t.charms.get("poison");
        if (answer) burn(a, answer.key, answer.power, "burnt");
        if (fire && !t.creature.fireproof) burn(t, fire.key, fire.power, "burnt");
        const dose = Math.floor((venom ? venom.power : 0) + (has("poison") ? dealt / 4 : 0));
        if (dose >= 1) { if (ill) ill.power = Math.max(ill.power, dose); else lay(t, "poison", dose); }
        if (on(t, "back") || able(t.creature, "fire_shield")) burn(a, "fire shield", dealt * SPELLS["fire shield"].pct / 100, "burnt");
        if (has("weakness")) lay(t, "weakness");
        if (has("stunning") && roll(dealt * 100 / Math.max(1, left) - 5)) lay(t, "stun");
        if (has("aging")) lay(t, "aging");
        if (has("curse")) lay(t, "curse");
        if (has("blinding") && roll(30)) lay(t, "blind");
        if (has("lightning")) burn(t, "lightning", 30 * a.soldiers.length, "burnt");
        if ((on(a, "freeze") || has("freeze")) && roll(SPELLS.freeze.pct)) lay(t, "frozen");
        if ((on(a, "drain") || has("vampire")) && a.soldiers.length && !able(t.creature, "undead", "mechanical", "elemental") && (this.dead(a) || this.hurtOf(a))) { this.revive(a, Math.ceil(dealt * SPELLS["vampiric touch"].pct / 100)); this.tell(a, "drain"); }
      }
      const mirror = on(t, "mirror");
      if (mirror) burn(a, mirror.key, dealt * SPELLS[mirror.key].pct / 100, "mirror");
    }
    this.reborn();
  },
  // a phoenix rises from its ashes, once
  reborn() {
    for (const q of this.regiments) if (!q.soldiers.some((a) => a.hp > 0) && able(q.creature, "rebirth") && !q.risen && !q.phantom && this.dead(q) && (this.at(q.hex) ? this.room(q.hex) >= 0 : true)) {
      q.risen = true; q.soldiers = [];
      if (this.revive(q, 55 * q.began)) this.tell(q, "reborn");
    }
  },

  // what to paint on the hexes while a spell is being aimed (marks() of hexbattle.js): where it
  // may go, and whom it would touch on the one under the mouse
  spellMarks(r, key, hex, first = -1) {
    const out = this.board.kinds.slice(), mark = (i, m) => { if (out[i]) out[i] = (out[i] & 15) | m << 4; }, s = SPELLS[key], whole = isWhole(s);
    const tone = (i) => (s.on === "hex" || first >= 0 ? 1 : s.on === "body" ? 2 : s.on === "any" ? (this.at(i).side === r.side ? 6 : 3) : isBad(s) ? 3 : 6);
    if (!whole && !this.hinders(r, key)) for (let i = 0; i < out.length; i++) if (this.board.kinds[i] && !this.spellBars(r, key, i, first)) mark(i, tone(i));
    mark(r.hex, 4);
    if (first >= 0) mark(first, 5);
    if (whole) { for (const { q } of this.touched(r, key, r.hex, r.side)) if (q !== r) mark(q.hex, q.side === r.side ? 6 : 3); return out; }
    if (hex >= 0) {
      if (s.area && first < 0) for (let i = 0; i < out.length; i++) { const far = this.board.far(hex, i); if (out[i] && far && far < s.area.length) mark(i, 3); }
      if (s.chain) for (const { q } of this.touched(r, key, hex, r.side)) mark(q.hex, 3);
      mark(hex, s.on === "hex" ? 2 : 5);
    }
    return out;
  },

  // ---- the order, and what follows. second: the second aim, of those that have one
  cast(r, key, hex, second = -1) {
    const s = SPELLS[key];
    if (this.phase !== "order" || r !== this.current || this.hinders(r, key) || this.spellBars(r, key, hex) || (s.then && this.spellBars(r, key, second, hex))) return false;
    if (isWhole(s)) hex = r.hex;
    const there = this.at(hex), q = s.on === "body" ? this.corpse(hex, key) : isWhole(s) || !there || this.unseen(there, r.side) ? null : there;
    const paid = this.price(r, key), leech = [...(r.charms || [])].find(([k]) => SPELLS[k].leech);
    r.mana = this.mana(r) - paid;
    if (leech && leech[1].by && leech[1].by.soldiers.length) leech[1].by.mana = this.mana(leech[1].by) + Math.floor(paid * SPELLS[leech[0]].leech);
    this.target = q; this.loud = true; r.hidden = r.trap = false; r.lurk = 0;
    if (hex !== r.hex) this.turn(r, this.board.dir(r.hex, hex));
    this.begin("cast");
    const d = this.deed("cast", r, q);
    d.spell = key; d.caster = this.mage(r);
    this.spell = { key, hex, second, r, q, paid, who: d.caster ? [r.hero] : r.soldiers, stage: "wait", deed: d, at: 0 };
    return true;
  },
  // decide() of the phase "cast": they turn and lift their hands, it flies, it strikes, it dies away
  casting(dt) {
    const s = this.spell, r = s.r, to = this.board.centre(s.hex), from = s.who[0];
    this.time += dt;
    const go = (stage) => { s.stage = stage; s.at = this.time; };
    if (s.stage === "wait" && (r.state === "stand" || this.time > 2)) {
      for (const a of s.who) r.play(a, "cast_spell");
      this.events.push({ kind: "cast_spell", r, a: from });
      go("hands");
    } else if (s.stage === "hands" && this.time - s.at >= r.hitTime("cast_spell", from.unit)) {
      const spell = SPELLS[s.key], aims = isWhole(spell) || spell.chain ? this.touched(r, s.key, s.hex).map(({ q }) => this.board.centre(q.hex)) : [to];
      s.flight = spell.flies ? Math.hypot(to[0] - from.x, to[1] - from.z) / MAGIC.flight : 0;
      this.events.push({ kind: "spell", key: s.key, from: [from.x, from.z], to, all: aims.length ? aims : [to], flight: s.flight, q: s.q });
      go("flight");
    } else if (s.stage === "flight" && this.time - s.at >= s.flight + 0.15) {
      this.lands(s);
      go("after");
    } else if (s.stage === "after" && this.time - s.at > 1.6) {
      if (s.deed.struck) s.deed.struck = s.deed.struck.map(([q, men]) => [q, men - this.living(q)]);
      for (const p of this.regiments) p.soldiers = p.soldiers.filter((a) => a.hp > 0);
      this.reborn();
      this.phase = "settle";
      this.after();
    }
  },
  // it has come to where it was sent
  lands({ key, hex, second, r, q, paid, deed: d }) {
    const s = SPELLS[key], as = s.as || key, power = this.power(r, key), list = this.touched(r, key, hex), landed = [];
    const hit = (p) => (d.struck = d.struck || []).push([p, this.living(p)]);
    const raised = (p, n) => { if (p) d.raised = { r: p, n: Math.min(MAGIC.crowd, n) }; };
    const missed = (p) => {
      if (!s.resisted || (p.side === r.side && !isBad(s)) || Math.random() * 100 >= this.ward(p, key)) return false;
      (d.resisted = d.resisted || []).push(p); this.tell(p, "resisted");
      return true;
    };
    if (isHarm(s)) {
      const hits = this.struck(r, key, hex), drunk = s.drains ? hits.reduce((n, o) => n + Math.min(o.harm, this.health(o.q)), 0) * s.drains : 0;
      d.struck = [];
      for (const o of hits) {
        const was = this.living(o.q);
        hit(o.q); this.reveal(o.q); this.blast(o.q, o.harm);
        if (s.ash) o.q.ashes = (o.q.ashes || 0) + was - this.living(o.q);
        landed.push(o.q);
      }
      if (drunk) this.heal(r, drunk);
    } else if (!s.do) for (const o of list) { if (!missed(o.q)) { if (isBad(s)) this.reveal(o.q); this.charm(o.q, as, power, r); landed.push(o.q); } }
    else if (s.do === "heal") for (const o of list) {
      this.heal(o.q, power);
      if (s.cures || s.frees) for (const k of ["poison", "stun"]) this.uncharm(o.q, k);
      if (s.frees) this.dispel(o.q, "bad");
    } else if (s.do === "dispel") { for (const o of list) if (o.q.side === r.side || !missed(o.q)) this.dispel(o.q, s.kind); }
    else if (s.do === "steal") for (const o of list) {
      const good = [...(o.q.charms || [])].filter(([k]) => !SPELLS[k].stays && !isBad(SPELLS[k])).sort(() => Math.random() - 0.5);
      for (const [k, c] of s.whole ? good : good.slice(0, 1)) {
        const ours = this.standing(r.side).filter((p) => !this.proof(p, k) && !(p.charms && p.charms.has(k)));
        this.uncharm(o.q, k);
        if (ours.length) this.charm(ours[Math.floor(Math.random() * ours.length)], k, c.power, r);
      }
    } else if (s.do === "kill" || s.do === "banish") for (const o of list) {
      if (s.do === "kill" && missed(o.q)) continue;
      const n = s.do === "kill" ? power : Math.floor(this.harm(o.q, key, power) / o.q.creature.hp);
      hit(o.q); this.reveal(o.q);
      for (const a of this.order(o.q).slice(0, n)) this.fall(a);
    } else if (s.do === "mana") for (const o of list) o.q.mana = this.mana(o.q) + power;
    else if (s.do === "summon") {
      const who = this.recruit && this.recruit(s.unit), n = Math.max(1, Math.floor(power / ((who && who.creature.xp) || 10)));
      if (who) raised(this.muster(r, key, s.unit, who, n, this.room(r.hex)), n);
    } else if (s.do === "copy") for (const { q: t } of list) {
      const who = this.kin(t), n = Math.ceil(power / who.creature.hp);
      who.creature.abilities.add("mechanical"); who.creature.fearless = true; who.creature.mana = 0;
      const p = this.muster(r, key, t.kind, who, n, this.room(t.hex));
      if (p) { p.phantom = true; raised(p, n); }
    } else if (s.do === "raise" && q) {
      const who = s.unit ? this.recruit && this.recruit(s.unit) : this.kin(q), gone = this.dead(q), life = q.creature.hp;
      if (who) {
        const { hp } = who.creature, made = s.unit ? Math.min(power, gone, Math.ceil(gone * life / hp)) : Math.min(gone, Math.ceil(power / hp));
        this.bury(q, Math.min(gone, Math.ceil(made * hp / life)));
        if (!s.unit) { who.creature.abilities.add("undead"); who.creature.fearless = true; }
        raised(this.muster(r, key, s.unit || q.kind, who, made, this.at(hex) ? this.room(hex) : hex), made);
      }
    } else if (s.do === "revive" && q) raised(q, this.revive(q, power));
    else if (s.do === "sacrifice" && q) {
      const to = this.at(second), hp = this.health(q);
      hit(q);
      for (const a of this.order(q)) this.fall(a);
      if (to) raised(to, this.revive(to, 2 * hp));
    } else if (s.do === "martyr" && q) { const to = this.at(second); if (to) { this.charm(to, "martyr", 0, r); to.charms.get("martyr").who = q; } }
    else if (s.do === "move" && q) {
      if ((q.side === r.side || !missed(q)) && !this.at(second)) { q.hex = second; this.turn(q, q.dir); for (const a of q.crew) { a.x = a.tx; a.z = a.tz; } q.hidden = q.trap = false; }
    } else if (s.do === "sand" || s.do === "smoke") {
      const set = (this.board[s.do] = this.board[s.do] || new Set()), n = s.do === "smoke" ? 1 : Math.max(1, Math.round(power / 10));
      // as many hexes as its cells come to, the nearest first
      for (const i of [...this.board.kinds.keys()].filter((j) => this.board.open(j) && (j === hex || !this.at(j))).sort((a, b) => this.board.far(a, hex) - this.board.far(b, hex)).slice(0, n)) set.add(i);
    }
    // a mirror sends half of it back
    for (const p of landed) {
      const m = this.under(p, "mirror") || (able(p.creature, "magic_mirror") && SPELLS["magic mirror"]);
      if (!m || p.side === r.side || !(isBad(s) || isHarm(s)) || this.proof(r, key) || !r.soldiers.length) continue;
      this.tell(p, "mirror");
      if (isHarm(s)) { hit(r); this.blast(r, this.harm(r, key, power * m.mirror)); } else if (!s.rules && !(r.charms && r.charms.has(as))) this.charm(r, as, Math.floor(power * m.mirror), p);
    }
    const shackle = this.under(r, "burns");
    if (shackle && r.soldiers.length) { hit(r); this.blast(r, this.harm(r, "spell shackle", shackle.burns * paid)); this.tell(r, "burnt"); }
  },

  // ---- the computer: every spell everywhere it may be cast, weighed against its other orders
  // (think(): an even blow from the front is worth about 1)
  strength(q) { const c = q.creature, [lo, hi] = c.shy && c.shoot ? c.shoot.dmg : c.dmg; return q.soldiers.length * (lo + hi) / 2 * c.attack / 12 / 100; },
  // what a lasting spell on q weighs, for or against it
  worth(key, q, power) {
    const s = SPELLS[key], c = q.creature, it = this.strength(q), foes = this.standing(1 - q.side), gap = Math.min(...foes.map((p) => this.board.far(p.hex, q.hex)));
    if (s.rules) return Math.min(1.6, it * s.turns * 0.6);
    if (s.held) return Math.min(1.5, it * 0.8 * Math.min(2, s.turns));
    if (s.rage) return this.standing(q.side).some((p) => p !== q && this.board.far(p.hex, q.hex) <= 2) ? it : it * 0.3;
    if (s.best) { const [lo, hi] = c.dmg; return Math.min(1.1, it * (s.best === "most" ? 2 * hi / (lo + hi) - 1 : 1 - 2 * lo / (lo + hi)) * 2.5); }
    if (s.half) return gap > 1 ? Math.min(1.1, 0.3 + it * 0.4) : 0.1;
    if (s.move) return gap > 2 && !c.shy ? Math.min(0.9, 0.2 + it * 0.3) : 0;
    if (s.twice) return gap <= (c.move ?? 3) + 1 || c.shy ? Math.min(1.4, it * 1.1) : it * 0.3;
    if (s.what) {
      const use = s.what.filter((w) => !(w === "melee" && c.shy) && !(w === "ranged" && !c.shoot) && !(w === "missiles" && !foes.some((p) => p.creature.shoot)) && w !== "guard" && !(w === "slayer" && !foes.some((p) => p.creature.level === 4)));
      return Math.min(1.2, use.length * Math.abs(s.pct) / 100 * (0.15 + it) * 1.8);
    }
    if (s.hits === "turn") return power * (1 - this.ward(q, key) / 100) * 3 / 110;
    if (s.hits === "healed") return this.hurtOf(q) ? 0.3 : 0;
    if (s.hits) return gap <= 4 && !c.shy ? Math.min(1, power ? power / 80 : it * 0.5) : 0;
    if (s.unshot) return Math.min(1.2, it * 0.9);
    if (s.lives) return Math.min(1.2, power * c.hp / 130);
    if (s.mood || s.spirit) return this.ordered() || this.morale ? it * 0.35 : 0;
    if (s.fate) return it * 0.35;
    if (s.gives && s.gives.includes("first_strike")) return it * 0.4;
    if (s.gives) return foes.some((p) => s.gives.includes(p.creature.alignment + "_protection")) ? 0.3 : 0;
    if (s.peace || s.coward || s.noAnswer) return gap <= 4 ? it * 0.5 : 0.1;
    return s.ward ? (foes.some((p) => this.spells(p).length && this.mana(p) > 1) ? 0.35 : 0) : 0;
  },
  // what a cast is worth to r's side
  value(r, key, hex) {
    const s = SPELLS[key], power = this.power(r, key), life = (p) => (this.stacked() ? this.health(p) : p.soldiers.reduce((n, a) => n + a.hp, 0));
    if (isHarm(s)) return this.struck(r, key, hex, r.side).reduce((n, { q: p, harm }) => n + (p.side === r.side ? -2 : p.hero ? 1.3 : 1) * Math.min(harm, life(p)) / 110, 0);
    if (s.do === "summon") return this.recruit ? Math.min(1.5, 0.3 + power / 160) : 0;
    if (s.do === "raise" || s.do === "revive") {
      const q = this.corpse(hex, key);
      if (!q || (s.do === "raise" ? s.unit && !this.recruit : q.side !== r.side)) return 0;
      return Math.min(1.6, Math.min(s.unit ? power * 12 : power, this.dead(q) * q.creature.hp) / 130);
    }
    let sum = 0;
    for (const { q } of this.touched(r, key, hex, r.side)) {
      const own = q.side === r.side, sure = s.resisted && !own ? 1 - this.ward(q, key) / 100 : 1;
      if (s.do === "heal") sum += Math.min(power, this.hurtOf(q)) / 130 + (q.hero && q.hero.hp < q.hero.full * 0.4 ? 0.8 : 0);
      else if (s.do === "kill") sum += sure * Math.min(power, q.soldiers.length) * q.creature.hp / 110;
      else if (s.do === "banish") sum += Math.min(this.harm(q, key, power), life(q)) / 110;
      else if (s.do === "copy") sum += own ? Math.min(1.2, power / 110) : 0;
      else if (s.do === "mana") sum += own && this.mana(q) < 6 ? 0.5 : 0;
      else if (s.do === "dispel" || s.do === "steal") { for (const k of (q.charms || new Map()).keys()) { const bad = isBad(SPELLS[k]); if (!SPELLS[k].stays && (s.kind === "all" || (s.kind === "bad") === bad)) sum += own === bad ? 0.4 : -0.4; } }
      else if (!s.do) sum += (own === isBad(s) ? -1.5 : 1) * sure * this.worth(key, q, power);
    }
    return Math.min(2.2, sum);
  },
  bestSpell(r) {
    let best = null;
    const foes = this.standing(1 - r.side).filter((q) => !q.hidden);
    for (const key of this.spells(r)) {
      const s = SPELLS[key];
      if (s.then || s.do === "sand" || s.do === "smoke" || this.hinders(r, key)) continue;
      const hexes = isWhole(s) ? [r.hex] : s.on === "hex" ? new Set(foes.flatMap((q) => [q.hex, ...this.board.around(q.hex)])) : new Set(this.regiments.filter((q) => s.on === "body" || (q.soldiers.length && !q.routing)).map((q) => q.hex));
      for (const hex of hexes) {
        if (this.spellBars(r, key, hex)) continue;
        const score = this.value(r, key, hex) - this.price(r, key) * 0.02;
        if (score > 0 && (!best || score > best.score)) best = { score, key, hex };
      }
    }
    return best;
  },
});
