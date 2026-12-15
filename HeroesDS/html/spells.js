// Magic in the battle on hexes: a mage in the middle of his guard, or a regiment of a casting
// creature, casts in place of walking and striking. Points last a battle; a foe beside the
// caster hinders, as with shooting. Fire burns whoever stands there, friends too and the
// hidden. What is put on a regiment stays on it till the end, or till its opposite comes.
// The numbers are Heroes IV's (docs/MECHANICS.md 14). The computer casts by the same rules.
"use strict";

// on: "foe", "friend" or "hex"; not: abilities it does nothing to (undead may still be burnt).
// Cost, base and increase as in the game's table (tools/make_web_spells.py takes words and
// pictures from there)
const SPELLS = {
  fireball: { on: "hex", cost: 5, base: 40, increase: 4, school: "chaos", fire: true },
  lightning: { on: "foe", cost: 5, base: 70, increase: 7, school: "chaos" },
  fist: { on: "foe", cost: 2, base: 20, increase: 2, school: "order" },
  ice: { on: "foe", cost: 3, base: 40, increase: 4, school: "order", cold: true },
  slow: { on: "foe", cost: 3, school: "order", off: "haste", not: ["mechanical"] },
  haste: { on: "friend", cost: 2, school: "chaos", off: "slow" },
  bless: { on: "friend", cost: 2, school: "life", not: ["undead"] },
  heal: { on: "friend", cost: 3, base: 50, increase: 5, school: "life", not: ["undead", "mechanical", "elemental"] },
};
const MAGIC = {
  range: 6,                                       // hexes
  beside: 0.5,                                    // of a ball of fire on the hexes round the middle
  haste: 9,                                       // of the game's cells more
  flight: 16,                                     // world units a second
  hero: ["fireball", "lightning", "slow", "haste", "bless", "heal"],
  creatures: { mage: ["fist"], genie: ["ice", "slow"], "faerie dragon": ["fireball", "lightning"], "water elemental": ["ice", "slow"], "evil sorceress": ["slow"] },
};

// a mage's skill in magic grows with every second level, to 5: more points and power
const magicSkill = (level) => Math.min(5, 1 + Math.floor(level / 2));
const heroMana = (kind, level) => (kind === "mage" ? 10 + 10 * magicSkill(level) : 0);

Object.assign(HexBattle.prototype, {
  // ---- who casts what
  spells(r) {
    if (r.hero && r.hero.kind === "mage") return MAGIC.hero;
    return (able(r.creature, "spellcaster") && MAGIC.creatures[r.kind]) || [];
  },
  mana(r) {
    if (r.mana === undefined || r.manaOf !== (r.hero || null)) { r.manaOf = r.hero || null; r.mana = r.hero && r.hero.kind === "mage" ? heroMana("mage", r.hero.level) : r.creature.mana || 0; }
    return r.mana;
  },
  power(r, key) {
    const s = SPELLS[key];
    if (r.hero && r.hero.kind === "mage") return Math.floor((s.base + s.increase * r.hero.level) * (100 + 20 * magicSkill(r.hero.level)) / 100);
    return Math.floor((r.creature.power || 0) * s.base / 100 * r.soldiers.length);
  },
  // why r cannot cast it now, or ""
  hinders(r, key) {
    if (!this.spells(r).includes(key)) return "nie zna tego czaru";
    if (this.mana(r) < SPELLS[key].cost) return "za mało punktów czarów";
    return this.foesBeside(r.hex, r.side).length ? "wróg obok, nie da się czarować" : "";
  },
  // why it cannot be cast on a hex, or ""
  spellBars(r, key, hex) {
    const s = SPELLS[key], there = this.at(hex), q = there && !this.unseen(there, r.side) ? there : null;
    if (hex < 0 || !this.board.kinds[hex]) return "poza polem";
    if (this.board.far(r.hex, hex) > MAGIC.range) return "za daleko na czar";
    if (s.on === "hex") return hex === r.hex ? "nie pod własne nogi" : "";
    if (!q || (s.on === "foe") !== (q.side !== r.side)) return s.on === "foe" ? "wskaż wroga" : "wskaż swój pułk";
    if (s.not && able(q.creature, ...s.not)) return "na nich nie działa";
    if (s.base === undefined && q.charms && q.charms.has(key)) return "już pod tym czarem";
    if (s.on === "foe" && (q.creature.resist || 0) >= 100) return "odporni na magię";
    if (key === "heal" && !this.hurtOf(q)) return "nie mają ran";
    return "";
  },
  // the wounds of a regiment and its hero
  hurtOf(q) { return (this.stacked() ? q.wounds : q.soldiers.reduce((n, a) => n + q.creature.hp - a.hp, 0)) + (q.hero ? q.hero.full - q.hero.hp : 0); },

  // a spell's harm to q after what protects it
  harm(q, key, power) {
    const s = SPELLS[key], c = q.creature;
    let d = power * (100 - Math.min(100, c.resist || 0)) / 100;
    if (able(c, s.school + "_protection")) d /= 2;
    if ((s.fire && c.fireproof) || (s.cold && able(c, "cold_resistance"))) d /= 2;
    return Math.ceil(d);
  },
  // whom it strikes and how hard: [{ q, harm }]; side: as that one sees the field
  struck(r, key, hex, side = -1) {
    const power = this.power(r, key), out = [];
    for (const [i, part] of [[hex, 1], ...(SPELLS[key].on === "hex" ? this.board.around(hex).map((j) => [j, MAGIC.beside]) : [])]) {
      const q = this.at(i), harm = q && this.harm(q, key, power * part);
      if (harm > 0 && !(side >= 0 && this.unseen(q, side))) out.push({ q, harm });
    }
    return out;
  },
  // how many fall: the men one after another, from the middle
  order(q) { const c = this.board.centre(q.hex), off = (a) => Math.hypot(a.x - c[0], a.z - c[1]); return q.soldiers.filter((a) => a.hp > 0).sort((a, b) => off(a) - off(b)); },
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
    if (this.stacked()) { this.wound(men[0], harm); q.wounds = Math.round(q.wounds); } else for (const a of men) {
      const dose = Math.min(harm, a.hp);
      if (dose <= 1e-3) break;
      a.hp -= dose; harm -= dose;
      if (a.hp <= 1e-3) this.fall(a); else this.flinch(a, false);
    }
    if (q.alone && !q.routing) q.lurk = 0;
  },
  heal(q, power) {
    if (q.hero) { const n = Math.min(power, q.hero.full - q.hero.hp); q.hero.hp += n; power -= n; }
    if (this.stacked()) { q.wounds = Math.max(0, q.wounds - power); return; }
    for (const a of q.soldiers.slice().sort((x, y) => x.hp - y.hp)) { const n = Math.min(power, q.creature.hp - a.hp); a.hp += n; power -= n; }
  },
  // puts a lasting spell on, takes its opposite off; the creature's numbers follow
  charm(q, key) {
    const own = (c) => ({ dmg: c.dmg, dice: c.dice, shoot: c.shoot, move: c.move, speed: c.speed });
    q.charms = q.charms || new Set();
    if (!q.plain) q.plain = own(q.creature);
    q.charms.delete(SPELLS[key].off); q.charms.add(key);
    const on = (k) => q.charms.has(k), c = Object.assign(q.creature, q.plain), most = (d) => d && [d[1], d[1]];
    if (on("haste")) { c.move = (c.move ?? HEXES.move) + Math.max(1, Math.round(MAGIC.haste / HEXES.cells)); c.speed = (c.speed || 0) + 3; }
    if (on("slow")) { c.move = Math.max(1, Math.floor((c.move ?? HEXES.move) / 2)); c.speed = Math.floor((c.speed || 0) / 2); }
    if (on("bless")) { c.dmg = most(c.dmg); c.dice = most(c.dice); if (c.shoot) c.shoot = { ...c.shoot, dmg: most(c.shoot.dmg) }; }
    if (q.hero) {
      const h = q.hero;
      if (!h.plain) h.plain = own(h.creature);
      Object.assign(h.creature, h.plain);
      if (on("bless")) { h.creature.dmg = most(h.creature.dmg); if (h.creature.shoot) h.creature.shoot = { ...h.creature.shoot, dmg: most(h.creature.shoot.dmg) }; }
    }
  },

  // what to paint on the hexes while a spell is being aimed (marks() of hexbattle.js): where it
  // may go, and whom it would strike on the one under the mouse
  spellMarks(r, key, hex) {
    const out = this.board.kinds.slice(), mark = (i, m) => { out[i] = (out[i] & 15) | m << 4; }, on = SPELLS[key].on;
    if (!this.hinders(r, key)) for (let i = 0; i < out.length; i++) if (this.board.kinds[i] && !this.spellBars(r, key, i)) mark(i, on === "foe" ? 3 : on === "friend" ? 6 : 1);
    mark(r.hex, 4);
    if (hex >= 0) { if (on === "hex") for (const i of this.board.around(hex)) if (this.board.kinds[i]) mark(i, 3); mark(hex, on === "hex" ? 2 : 5); }
    return out;
  },

  // ---- the order, and what follows
  cast(r, key, hex) {
    if (this.phase !== "order" || r !== this.current || this.hinders(r, key) || this.spellBars(r, key, hex)) return false;
    const s = SPELLS[key], there = this.at(hex), q = there && !this.unseen(there, r.side) ? there : null;
    r.mana = this.mana(r) - s.cost;
    this.target = q; this.loud = true; r.hidden = r.trap = false; r.lurk = 0;
    if (hex !== r.hex) this.turn(r, this.board.dir(r.hex, hex));
    this.begin("cast");
    const d = this.deed("cast", r, q);
    d.spell = key; d.caster = r.hero && r.hero.kind === "mage" ? r.hero : null;
    const who = r.hero && r.hero.kind === "mage" ? [r.hero] : r.soldiers;
    this.spell = { key, hex, r, q, who, stage: "wait", deed: d, at: 0 };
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
      const way = ["fireball", "fist", "ice"].includes(s.key) ? Math.hypot(to[0] - from.x, to[1] - from.z) / MAGIC.flight : 0;
      s.flight = way;
      this.events.push({ kind: "spell", key: s.key, from: [from.x, from.z], to, flight: way, q: s.q });
      go("flight");
    } else if (s.stage === "flight" && this.time - s.at >= s.flight + 0.15) {
      const spell = SPELLS[s.key];
      if (spell.on === "foe" && !spell.base && Math.random() * 100 < (s.q.creature.resist || 0)) { s.deed.resisted = true; this.events.push({ kind: "tactic", r: s.q, name: "resisted" }); }
      else if (s.key === "heal") this.heal(s.q, this.power(r, "heal"));
      else if (!spell.base) this.charm(s.q, s.key);
      else {
        const list = this.struck(r, s.key, s.hex);
        s.deed.struck = list.map(({ q }) => [q, this.living(q)]);
        for (const { q, harm } of list) { this.reveal(q); this.blast(q, harm); }
      }
      go("after");
    } else if (s.stage === "after" && this.time - s.at > 1.6) {
      if (s.deed.struck) s.deed.struck = s.deed.struck.map(([q, men]) => [q, men - this.living(q)]);
      for (const p of this.regiments) p.soldiers = p.soldiers.filter((a) => a.hp > 0);
      this.phase = "settle";
      this.after();
    }
  },

  // ---- the computer: every spell on every hex it may be cast on, weighed against its other orders
  // (think(): an even blow from the front is worth about 1)
  bestSpell(r) {
    let best = null;
    const take = (score, key, hex) => { if (score > 0 && (!best || score > best.score)) best = { score, key, hex }; };
    const strength = (q) => q.soldiers.length * (q.creature.dmg[0] + q.creature.dmg[1]) / 2 * q.creature.attack / 12 / 100;
    for (const key of this.spells(r)) {
      if (this.hinders(r, key)) continue;
      const s = SPELLS[key];
      const hexes = s.on === "hex" ? new Set(this.standing(1 - r.side).filter((q) => !q.hidden).flatMap((q) => [q.hex, ...this.board.around(q.hex)]))
        : this.standing(s.on === "foe" ? 1 - r.side : r.side).map((q) => q.hex);
      for (const hex of hexes) {
        if (this.spellBars(r, key, hex)) continue;
        const q = this.at(hex), foes = q ? this.standing(1 - q.side).filter((p) => !this.unseen(p, r.side)) : [], gap = Math.min(...foes.map((p) => this.board.far(p.hex, hex)));
        if (s.base && key !== "heal") {
          let score = 0;
          for (const { q: p, harm } of this.struck(r, key, hex, r.side)) score += (p.side === r.side ? -2 : p.hero ? 1.3 : 1) * Math.min(harm, this.stacked() ? this.health(p) : p.soldiers.reduce((n, a) => n + a.hp, 0)) / 110;
          take(score, key, hex);
        } else if (key === "heal") take(Math.min(this.power(r, "heal"), this.hurtOf(q)) / 130 + (q.hero && q.hero.hp < q.hero.full * 0.4 ? 0.8 : 0), key, hex);
        else if (key === "slow") take(gap > 1 ? Math.min(1.1, 0.35 + strength(q) * 0.3) : 0, key, hex);
        else if (key === "haste") take(gap > 2 ? Math.min(0.9, 0.2 + strength(q) * 0.3) : 0, key, hex);
        else if (key === "bless") { const [lo, hi] = q.creature.dmg; take((q === r ? 0.5 : 1) * Math.min(1.1, strength(q) * (2 * hi / (lo + hi) - 1) * 2.5), key, hex); }
      }
    }
    return best;
  },
});
