// The same battle in turns, still without a grid: regiments act one after another, as in
// Heroes IV -- march within reach, or march and strike; the struck one strikes back at the
// same time, but only once a round. Wait = later in the same round, defend = harder to kill
// until the next order.
//
// battle.current: whose order is awaited or carried out; battle.phase: "order" (an order is
// awaited), "move", "strike", "shoot", "flee", "over".
// A broken regiment runs at once and again in its turn, unless it rallies there.
"use strict";

const REACH = 14;                                 // a turn's way for soldiers of size 1, world units

class TurnBattle extends Battle {
  constructor(nav, even, tactics, morale) {
    super(nav, even, tactics, morale);
    this.round = 0; this.queue = []; this.current = null; this.phase = "start"; this.target = null; this.pause = 0;
    this.computer = [false, true];                // the sides it gives orders to
    this.heroDue = [];                            // stacks: the harm to heroes of the exchange going on
    this.deeds = [];                              // what has been done, for the page: see deed()
  }

  // { what: "move" | "strike" | "shoot" | "wait" | "defend" | "flee" | "left", r, q, round,
  //   side, charge, ambush, back: q strikes back, secret: done unseen, found: the hidden one met, lost: [of r, of q] once it is over }
  deed(what, r = this.current, q = null) {
    const d = { what, r, q, round: this.round, men: [r, q].map((p) => (p ? this.living(p) : 0)), lost: null, hid: !!r.hidden };
    this.deeds.push(d);
    if (this.deeds.length > 60) this.deeds.shift();
    return d;
  }
  living(r) { return r.soldiers.filter((a) => a.hp > 0).length; }
  closeDeeds() { for (const d of this.deeds) if (!d.lost) { d.secret = d.hid && !!d.r.hidden; d.lost = [d.r, d.q].map((p, i) => (p ? d.men[i] - this.living(p) : 0)); } }

  foes(r) {
    if (this.phase !== "strike") return super.foes(r);
    return (r === this.current ? [this.target] : r === this.target ? [this.current] : []).filter((q) => q.soldiers.length);
  }

  // how far every node of the map is for a regiment, up to its reach: Map node -> way
  field(r) {
    const nav = this.nav, n = nav.n, far = REACH * r.look.size, way = new Map(), start = nav.nearest(...this.centre(r), 0.3);
    const rows = [[start]], STEP = 0.5 / NAV;       // nodes by their way, in steps of half a node
    way.set(start, 0);
    for (let k = 0; k < rows.length; k++) for (const i of rows[k] || []) {
      const d = way.get(i);
      if (Math.round(d / STEP) !== k) continue;     // found nearer since
      const x = i % n, z = Math.floor(i / n);
      for (const [dx, dz] of TurnBattle.STEPS) {
        const nx = x + dx, nz = z + dz, j = nz * n + nx, w = d + Math.hypot(dx, dz) / NAV;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n || w > far || nav.clear[j] < 0.3 || w >= (way.get(j) ?? Infinity) - 1e-6) continue;
        if (Math.abs(dx) + Math.abs(dz) === 3 && (nav.clear[z * n + x + Math.sign(dx)] < 0.3 || nav.clear[(z + Math.sign(dz)) * n + x] < 0.3)) continue;
        way.set(j, w);
        const at = Math.round(w / STEP);
        (rows[at] = rows[at] || []).push(j);
      }
    }
    return way;
  }

  // can the regiment whose turn it is get at that one now?
  canStrike(q) {
    const nav = this.nav, n = nav.n;
    if (this.near(this.current, q) < ENGAGE) return true;
    for (const b of q.soldiers) {
      const c = nav.node(b.x, b.z);
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (this.reachable.has(c + dz * n + dx)) return true;
    }
    return false;
  }

  next() {
    const alive = (side) => this.regiments.filter((r) => r.side === side && r.soldiers.length);
    const sides = [alive(0), alive(1)];
    this.target = null; this.closeDeeds();
    if (!this.standing(0).length || !this.standing(1).length) { this.phase = "over"; this.current = null; return; }
    this.queue = this.queue.filter((r) => r.soldiers.length);
    if (!this.queue.length) {
      this.round++;
      for (let i = 0; i < Math.max(sides[0].length, sides[1].length); i++) for (const s of sides) if (s[i]) this.queue.push(s[i]);
      // the quicker first, when it is known how quick they are
      this.queue.sort((a, b) => (b.creature.speed || 0) - (a.creature.speed || 0));
      for (const r of this.queue) { r.answered = !!this.numb(r); r.later = false; r.roll = Math.floor(Math.random() * 10); r.mood = null; }
      if (this.ordered()) this.line();
    }
    const r = (this.current = this.ordered() ? this.upNext() : this.queue.shift());
    r.guard = false;
    if (r.routing) {
      if (this.canRally(r, 5)) { this.rally(r); this.next(); }
      else if (r.flights > 1) { this.deed("left", r); this.leaves(r); this.next(); }
      else this.run([r]);
      return;
    }
    if (!r.hit) this.cheer(r, 12);
    r.hit = false;
    this.reachable = this.field(this.current);
    this.phase = "order"; this.pause = 0.5;
  }

  numb() { return false; }                        // by a spell, on hexes

  // ---- Heroes IV's morale: who comes sooner or later (MECHANICS.md 3, 4)
  ordered() { return this.mix.morale === "order" || this.mix.morale === "both"; }
  health(r) { return Math.max(0, r.soldiers.length * r.creature.hp - r.wounds); }
  // -10..10: the company it keeps, less when its side has lost more than the other
  spirit(r) {
    if (r.creature.mood !== undefined) return r.creature.mood;       // by a spell
    if (able(r.creature, "undead", "mechanical")) return 0;
    const loss = [0, 1].map((side) => {
      const all = this.regiments.filter((q) => q.side === side), start = all.reduce((n, q) => n + q.began * q.creature.hp, 0);
      return -Math.floor((start - all.reduce((n, q) => n + this.health(q), 0)) * 10 / start);
    });
    const own = this.regiments.filter((q) => q.side === r.side).map((q) => q.creature);
    return Math.max(-10, Math.min(10, H4.armyMorale(r.creature, own) + (r.creature.spirit || 0) + (this.leader(r) ? HERO.spirit : 0) - (this.heroless[r.side] ? HERO.gone : 0) + Math.min(0, loss[r.side] - loss[1 - r.side])));
  }
  line() {
    const key = (r) => {
      const k = (r.creature.speed || 0) + (r.mood === "bad" ? 0 : 1000) + ((r.mood ? r.mood === "good" : r.roll < this.spirit(r)) ? 1000 : 0);
      return r.later ? -k : k;
    };
    const keys = new Map(this.queue.map((r) => [r, key(r)]));
    this.queue.sort((a, b) => keys.get(b) - keys.get(a));
  }
  upNext() {
    for (;;) {
      const r = this.queue[0];
      if (r.mood) return this.queue.shift();
      const m = this.spirit(r);
      r.mood = 9 - r.roll < -m ? "bad" : r.roll < m ? "good" : "calm";
      if (r.mood !== "calm") this.events.push({ kind: "tactic", r, name: r.mood });
      if (r.mood === "bad") this.line();
    }
  }

  // ---- the blow of a whole stack (mix.damage "stack"): reckoned at once, as Heroes IV does,
  // then dealt out as the men's blows land; what is left over, at the end (pay)
  stacked() { return this.mix.damage === "stack"; }
  // what our tactics make of it
  edge(r, q, ranged) {
    if (!this.tactics) return 1;
    return (TACTICS[this.side(r, q)] || 1) * this.height(this.centre(r), this.centre(q)) * (!ranged && r.rush ? TACTICS.charge + (r.creature.charging ? 0.6 : 0) : 1);
  }
  cover() { return 1; }
  // the damage of a to b from a rolled base. way: { edge, steps } of the attack, when it is only a plan
  reckon(a, b, base, ranged, way = { edge: this.edge(a, b, ranged), steps: a === this.current ? a.steps || 0 : 0 }, who = a.creature) {
    const d = H4.blow(who, b.creature, base, { ranged, guard: this.wall(b), cells: this.tactics ? 0 : way.steps * HEXES.cells });
    const left = Math.max(1, Math.floor(d / (ranged ? this.shots.divisor(a, b) : 1)));
    return Math.max(1, Math.floor(left * way.edge * this.bonus(a, ranged) * (ranged ? this.cover(b, a) : 1) + 1e-9));
  }
  exchange(r, q, back, ranged) {
    const left = new Map([[r, this.health(r)], [q, this.health(q)]]), owed = new Map([[r, []], [q, []]]);
    const owe = (a, b, dmg) => { const list = owed.get(a), o = list.find((p) => p.q === b); if (o) o.left += dmg; else list.push({ q: b, left: dmg }); };
    const block = (p) => able(p.creature, "block") && Math.random() < 0.3;
    // health: of a when it strikes
    const hit = (a, b, health, blocked) => {
      const men = Math.ceil(health / a.creature.hp);
      const one = (p) => {
        const guards = this.strikers(a, men, ranged);
        let d = guards ? this.reckon(a, p, H4.roll(a.creature.dice || a.creature.dmg, guards), ranged) : 0;
        if (p === b && this.heroStrikes(a, ranged)) d += this.reckon(a, p, H4.roll(ranged ? a.hero.creature.shoot.dmg : a.hero.creature.dmg.map(Math.ceil), 1), ranged, undefined, a.hero.creature);
        return this.luck(p, d);
      };
      let d = blocked ? 0 : one(b);
      if (d && this.bares(a, b)) { const part = Math.floor(d * HERO.hit); d -= part; this.heroDue.push([b, Math.max(1, Math.floor(part * b.creature.defense / b.hero.creature.defense))]); }
      d = Math.min(left.get(b), d);
      left.set(b, left.get(b) - d); owe(a, b, d);
      const behind = !ranged && a.creature.breath && this.beyond(a, b);
      if (behind && !behind.creature.fireproof) owe(a, behind, one(behind));
    };
    const blocked = block(q), moved = (r.steps || 0) > 0;
    const first = ranged ? able(r.creature, "ranged_first_strike") && !able(q.creature, "ranged_first_strike") : H4.first(r.creature, q.creature) || blocked;
    if (back && !first && !ranged && moved && H4.first(q.creature, r.creature)) {
      hit(q, r, left.get(q));
      if (left.get(r) > 0) hit(r, q, left.get(r), block(q));
    } else {
      const before = left.get(q);
      hit(r, q, left.get(r), blocked);
      if (back && (left.get(q) > 0 || (ranged && !first))) hit(q, r, first ? left.get(q) : before, block(r));
    }
    if (r.creature[ranged ? "shootsTwice" : "twice"] && left.get(r) > 0 && left.get(q) > 0) hit(r, q, left.get(r), block(q));
    for (const p of [r, q]) {
      const blows = p.crew.reduce((n, a) => n + (a.blows || 0), 0);
      p.due = owed.get(p);
      if (!p.due.length) p.due.push({ q: p === r ? q : r, left: 0 });
      for (const o of p.due) o.each = Math.max(1, o.left / Math.max(1, blows * 0.4));
    }
  }
  // how many of r's men take part, and whether its hero does
  strikers(r, men, ranged) { return ranged && !r.creature.shoot ? 0 : men; }
  heroStrikes(r, ranged) { return !!r.hero && r.hero.hp > 0 && (ranged ? r.hero.shots > 0 : r.hero.kind !== "mage"); }
  luck(p, dmg) {
    const luck = p.creature.fate ?? (this.mix.luck === "h4" ? p.creature.luck || 0 : 0);       // fate: by a spell
    if (!luck) return dmg;
    const d = H4.lucky(luck, dmg, Math.floor(Math.random() * 10));
    if (d !== dmg) this.events.push({ kind: "tactic", r: p, name: d < dmg ? "lucky" : "unlucky" });
    return d;
  }
  // man by man: the luck of a regiment for one exchange
  fortunes(...all) { for (const p of all) p.fortune = this.luck(p, 600) / 600; }

  // a man of r has hit b: his part of what is owed, to the regiment behind too (fire)
  deliver(r, b) {
    r.due.forEach((o, i) => {
      const men = o.q.soldiers.filter((c) => c.hp > 0);
      if (!men.length) return;
      const c = i ? men[Math.floor(Math.random() * men.length)] : b, part = Math.min(o.left, o.each);
      o.left -= part;
      if (r.creature.breath && this.phase === "strike") {
        this.events.push({ kind: "fire", r, x: c.x, z: c.z });
        if (i && !o.told) { o.told = true; this.events.push({ kind: "tactic", r: o.q, name: "fire" }); }
      }
      this.wound(c, part);
    });
    // all dealt: no more swinging at nothing
    const pair = [this.current, this.target];
    if (this.phase === "strike" && pair.every((p) => p && p.due && p.due.every((o) => o.left <= 0))) for (const p of pair) for (const m of p.crew) m.blows = 0;
  }
  // the one struck falls first, then those next to him; what does not kill stays as wounds
  wound(b, dmg) {
    dmg = this.soak(b.r, dmg);
    const q = b.r, hp = q.creature.hp, off = (p) => Math.hypot(p.x - b.x, p.z - b.z);
    q.wounds += dmg;
    while (q.wounds >= hp - 1e-6) {
      const c = b.hp > 0 ? b : q.soldiers.filter((p) => p.hp > 0).sort((p, s) => off(p) - off(s))[0];
      if (!c) { q.wounds = 0; return; }
      q.wounds -= hp;
      this.fall(c);
    }
    if (b.hp > 0) this.flinch(b, false);
  }
  pay() {
    for (const r of [this.current, this.target]) if (r && r.due) {
      for (const o of r.due) {
        const men = o.q.soldiers.filter((c) => c.hp > 0);
        if (o.left > 0 && men.length) this.wound(men[Math.floor(Math.random() * men.length)], o.left);
        o.q.wounds = Math.round(o.q.wounds);
      }
      r.due = null;
    }
    for (const [q, harm] of this.heroDue.splice(0)) this.hurtHero(q, harm);
    for (const r of this.regiments) r.soldiers = r.soldiers.filter((a) => a.hp > 0);
  }
  // What an attack would do: { dmg: [least, most], dead: [...], usual }. A stack's blow is exact.
  // Man by man it is what nine fights in ten end with (usual): how many blows land was measured
  // on fights of 5 to 60 men a side -- few against many all get at somebody, many against few
  // stand in each other's way; and much harm is left in men who do not fall.
  // way: { edge, steps, rush: the charge in the edge, only for the first blow }, men: of r
  forecast(r, q, ranged, way, men = r.soldiers.length) {
    const guards = this.strikers(r, men, ranged), lead = this.heroStrikes(r, ranged) ? r.hero.creature : null, whole = this.bares(r, q) ? 1 - HERO.hit : 1;
    if (!this.stacked()) {
      if (!guards) {                              // the hero alone
        const c = lead, k = c.attack / (q.creature.defense * this.wall(q)) * this.bonus(r, ranged) * way.edge * (ranged ? this.cover(q, r) : 1) / this.shots.divisor(r, q) * whole;
        const dmg = c.shoot.dmg.map((v, i) => Math.round(v * k * (i ? 2 : 0))), most = Math.ceil(2 * Math.min(1, dmg[1] / 2 / q.creature.hp));
        return { usual: true, dmg, dead: [0, Math.min(this.living(q), most)] };
      }
      const n = guards, m = q.soldiers.length, c = r.creature, [lo, hi] = ranged ? c.shoot.dmg : c.dmg, rush = way.rush || 1;
      const hits = n * (ranged ? Math.min(1.5, 1.25 - 0.07 * this.shots.hexes(r, q, this.centre(r), this.centre(q))) * Math.min(1, (m / 30) ** 0.35)
        : Math.min(2, 1.1 * (m / n) ** 0.45 * Math.min(1.05, (30 / n) ** 0.2)) * (c.twice ? 1.8 : 1));
      const k = c.attack / (q.creature.defense * this.wall(q)) * H4.passive(c, q.creature, ranged) / (ranged ? this.shots.divisor(r, q) : 1) *
        this.bonus(r, ranged) * whole * way.edge / rush * (1 + (rush - 1) * 0.7) * (ranged ? this.cover(q, r) : 1) * (c.breath && q.creature.fireproof ? 0.5 : 1);
      const one = (lo + hi) / 2 * k, hp = q.creature.hp, all = this.living(q) * hp, part = Math.min(1, one / hp);
      const dead = c.breath && !ranged ? hits * one / hp : hits * part * (ranged ? 1 : 0.62 + 0.08 * part ** 4);
      // the hero's two blows go on from man to man; his shots kill one each
      const own = lead ? [0.5, 1].map((s) => s * (ranged ? 1 : 2) * (ranged ? lead.shoot : lead).dmg.reduce((n, v) => n + v / 2, 0) * k * lead.attack / c.attack) : [0, 0];
      const cap = (v) => Math.max(0, Math.min(m, v));
      return { usual: true, dmg: [0.75, 1.35].map((s) => Math.round(Math.min(all, hits * one * s * (c.breath ? 1 : 1 - 0.35 * part * part) + own[s > 1 ? 1 : 0]))),
        dead: [cap(Math.floor(dead * (ranged ? 0.45 : 0.45 + 0.3 * part) + own[0] / hp * 0.6)), cap(Math.ceil(dead * (ranged ? 1.6 : 1.3 - 0.1 * part) + own[1] / hp))] };
    }
    const dmg = (r.creature.dice || r.creature.dmg).map((v, i) => Math.min(this.health(q), whole * ((guards ? this.reckon(r, q, v * guards, ranged, way) : 0) + (lead ? this.reckon(r, q, (ranged ? lead.shoot : lead).dmg[i], ranged, way, lead) : 0))));
    return { dmg, dead: dmg.map((d) => Math.min(q.soldiers.length, Math.floor((d + q.wounds) / q.creature.hp))) };
  }

  // r looses at q, who may answer (mix.shotback)
  shootAt(r, q) {
    const back = this.mix.shotback === "h4" && (!q.answered || q.creature.always) && !r.creature.noAnswer && !r.trap && !q.routing && this.shots.look(q, r) === "ready";
    if (back) q.dazed = this.dazes(r, q);
    this.load(r); r.steps = 0; this.back = back ? q : null;
    if (back) { this.load(q); q.answered = true; this.events.push({ kind: "tactic", r: q, name: "answer" }); }
    if (this.stacked()) this.exchange(r, q, back, true); else this.fortunes(r, q);
    this.begin("shoot");
  }

  // what is left of the answer of q, struck by r from the side or from behind
  dazes(r, q, side = this.side(r, q)) { return this.tactics ? { flank: TACTICS.backFlank, rear: TACTICS.backRear }[side] || 1 : 1; }

  // Orders, for the current regiment only; false when not possible now.
  march(r, x, z) {
    if (this.phase !== "order" || r !== this.current || !r.march(x, z)) return false;
    const far = REACH * r.look.size;
    if (r.route.length > far) r.march(...r.route.raw(far));
    this.begin("move");
    return true;
  }
  attack(r, prey) {
    if (this.phase !== "order" || r !== this.current) return false;
    this.target = prey;
    this.full = !this.canStrike(prey);              // too far: as near as it gets
    if (this.near(r, prey) < ENGAGE) { this.clash(); return true; }
    if ((r.creature.shy || this.full) && this.shots.look(r, prey) === "ready") {
      this.shootAt(r, prey);
      return true;
    }
    if (!r.march(...this.centre(prey))) { this.target = null; return false; }
    this.begin("move");
    return true;
  }
  wait(r) {
    if (this.phase !== "order" || r !== this.current || r.later || !this.queue.length) return false;
    r.later = true; this.deed("wait");
    this.queue.push(r);
    if (this.ordered()) this.line();              // of those who wait the slowest first
    this.next();
    return true;
  }
  defend(r) {
    if (this.phase !== "order" || r !== this.current) return false;
    r.guard = true; this.deed("defend");
    this.next();
    return true;
  }

  load(r) { for (const a of r.crew) { a.blows = (this.stacked() ? 1 : BLOW.blows) * (r.creature.shootsTwice ? 2 : 1); a.rest = Math.random() * 0.8; } }
  begin(phase) {
    this.phase = phase; this.time = 0; this.quiet = 0;
    if (phase === "move") this.deed(this.target ? "strike" : "move", this.current, this.target);
    if (phase === "shoot") Object.assign(this.deed("shoot", this.current, this.target), { side: this.side(this.current, this.target), back: !!this.back, ambush: !!this.current.trap });
    if (phase === "flee") for (const r of this.runners) this.deed("flee", r);
  }

  clash() {
    const r = this.current, q = this.target;
    this.begin("strike");
    const blows = (p) => BLOW.blows * (p.creature.twice ? 2 : 1), back = (!q.answered || q.creature.always) && !r.creature.noAnswer && !r.trap;
    for (const a of r.crew) a.blows = blows(r);
    for (const a of q.crew) a.blows = back ? blows(q) : 0;
    if (back) this.events.push({ kind: "tactic", r: q, name: "answer" });
    if (back) q.answered = true;
    for (const p of [r, q]) { for (const a of p.crew) a.rest = Math.random() * 0.7; }
    this.engage(r, q); this.engage(q, r);
    q.dazed = this.dazes(r, q);
    const last = this.deeds[this.deeds.length - 1], d = last && !last.lost && last.r === r && last.q === q ? last : this.deed("strike", r, q);
    Object.assign(d, { side: this.tactics ? this.side(r, q) : "front", charge: r.rush, back, ambush: !!r.trap });
    const late = H4.first(r.creature, q.creature) ? q : H4.first(q.creature, r.creature) && r.steps ? r : null;
    if (late) for (const a of late.crew) a.rest += 1.3;        // the first strike is the other's
    if (this.stacked()) this.exchange(r, q, back, false); else this.fortunes(r, q);
  }

  // the broken ones run
  run(list) { this.runners = list; this.begin("flee"); for (const r of list) { r.flights = (r.flights || 0) + 1; r.state = "stand"; } }

  // after an exchange: who broke runs, then the next one
  after() {
    const broken = this.regiments.filter((r) => r.routing && !r.flights && r.soldiers.length);
    for (const r of this.regiments) r.dazed = 1;
    this.closeDeeds();
    if (broken.length) this.run(broken); else this.next();
  }

  // after an exchange: in contact all stay where they are, otherwise they dress their ranks
  settle(r, other) {
    if (!r.soldiers.length) { r.state = "stand"; return; }
    for (const a of r.crew) a.blows = 0;
    const [near, gap] = this.closest(r), q = other.soldiers.length ? other : near, c = this.centre(r);
    if (!q || gap > ENGAGE) { [r.x, r.z] = c; r.form(); return; }
    const to = this.centre(q), dx = to[0] - c[0], dz = to[1] - c[1], d = Math.hypot(dx, dz) || 1;
    r.halt(dx / d, dz / d);
  }

  decide(alive, dt) {
    const r = this.current, q = this.target;
    this.time += dt;
    if (this.phase === "start") this.next();
    else if (this.phase === "order") {
      if (this.computer[r.side] && (this.pause -= dt) < 0) this.think(r);
    } else if (this.phase === "move") {
      const far = REACH * r.look.size, late = this.time > far / r.speed * 2.5 + 4;
      if (q && this.near(r, q) < ENGAGE && (r.state === "march" || r.state === "form")) this.clash();
      else if (q && r.state === "march" && (late || (this.full && (r.s >= far || this.shots.look(r, q) === "ready")))) { [r.x, r.z] = this.centre(r); r.form(); this.target = null; }
      else if (r.state === "stand" || (late && r.state !== "march") || this.time > far / r.speed * 4 + 8) {
        if (r.state === "march") { [r.x, r.z] = this.centre(r); r.form(); }
        this.next();
      }
    } else if (this.phase === "strike") {
      // over when nobody swings or falls, nobody can strike any more and nobody is on his way
      const men = [...r.crew, ...q.crew], reach = (a) => this.reach(a.r);
      const going = men.some((a) => Regiment.busy(a) || (a.blows && a.foe && a.foe.hp > 0 &&
        (Math.hypot(a.x - a.foe.x, a.z - a.foe.z) <= reach(a) || Math.hypot(a.vx, a.vz) > r.speed * 0.2)));
      this.quiet = going ? 0 : this.quiet + dt;
      if (!r.soldiers.length || !q.soldiers.length || this.quiet > 0.5 || this.time > 14) {
        this.pay();
        this.phase = "settle";
        this.settle(r, q); this.settle(q, r);
        this.after();
      }
    } else if (this.phase === "shoot") {
      if (q.soldiers.length) { this.face(r, q); if (r.state === "stand") this.shots.volley(r, q, dt); }
      if (this.back && q.soldiers.length && r.soldiers.length) { this.face(q, r); if (q.state === "stand") this.shots.volley(q, r, dt); }
      const on = (p, foe) => this.shots.men(p).some((a) => Regiment.busy(a) || (foe.soldiers.length && a.blows && a.shots > 0));
      const going = this.shots.flying.length || on(r, q) || (this.back && on(q, r));
      this.quiet = going ? 0 : this.quiet + dt;
      if (this.quiet > 0.7 || this.time > 16) {
        this.pay(); this.back = null;
        for (const p of [r, q]) for (const a of p.crew) a.blows = 0;
        this.phase = "settle";
        this.after();
      }
    } else if (this.phase === "flee") {
      const on = this.runners.filter((p) => p.soldiers.length);
      if (this.time > 5 || !on.length) {
        for (const p of on) p.halt(p.dx, p.dz);
        this.next();
      } else for (const p of on) { p.fleeing = 0; this.flight(p, dt); }
    }
  }

  // the computer's order: at who is within reach, best from behind, the weakest; otherwise towards the nearest
  think(r) {
    const foes = super.foes(r), near = foes.filter((q) => !q.routing && (this.canStrike(q) || this.shots.look(r, q) === "ready"))
      .sort((a, b) => a.soldiers.length / this.odds(r, a).all - b.soldiers.length / this.odds(r, b).all)[0];
    const to = near || (r.alone ? this.closest(r, this.standing(1 - r.side))[0] : null);
    if (!to || !this.attack(r, to)) this.defend(r);
  }
}
TurnBattle.STEPS = [];
for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) if (Math.max(Math.abs(x), Math.abs(z)) === 1 || Math.abs(x) + Math.abs(z) === 3) TurnBattle.STEPS.push([x, z]);
