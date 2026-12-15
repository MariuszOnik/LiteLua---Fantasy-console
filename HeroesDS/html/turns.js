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
  }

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
    this.target = null;
    if (!this.standing(0).length || !this.standing(1).length) { this.phase = "over"; this.current = null; return; }
    this.queue = this.queue.filter((r) => r.soldiers.length);
    if (!this.queue.length) {
      this.round++;
      for (let i = 0; i < Math.max(sides[0].length, sides[1].length); i++) for (const s of sides) if (s[i]) this.queue.push(s[i]);
      // the quicker first, when it is known how quick they are
      this.queue.sort((a, b) => (b.creature.speed || 0) - (a.creature.speed || 0));
      for (const r of this.queue) { r.answered = false; r.later = false; }
    }
    const r = (this.current = this.queue.shift());
    r.guard = false;
    if (r.routing) {
      if (this.canRally(r, 5)) { this.rally(r); this.next(); }
      else if (r.flights > 1) { this.leaves(r); this.next(); }
      else this.run([r]);
      return;
    }
    if (!r.hit) this.cheer(r, 12);
    r.hit = false;
    this.reachable = this.field(this.current);
    this.phase = "order"; this.pause = 0.5;
  }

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
      this.load(r);
      this.begin("shoot");
      return true;
    }
    if (!r.march(...this.centre(prey))) { this.target = null; return false; }
    this.begin("move");
    return true;
  }
  wait(r) {
    if (this.phase !== "order" || r !== this.current || r.later || !this.queue.length) return false;
    r.later = true;
    this.queue.push(r);
    this.next();
    return true;
  }
  defend(r) {
    if (this.phase !== "order" || r !== this.current) return false;
    r.guard = true;
    this.next();
    return true;
  }

  load(r) { for (const a of r.soldiers) { a.blows = BLOW.blows * (r.creature.shootsTwice ? 2 : 1); a.rest = Math.random() * 0.8; } }
  begin(phase) { this.phase = phase; this.time = 0; this.quiet = 0; }

  clash() {
    const r = this.current, q = this.target;
    this.begin("strike");
    const blows = (p) => BLOW.blows * (p.creature.twice ? 2 : 1), back = (!q.answered || q.creature.always) && !r.creature.noAnswer;
    for (const a of r.soldiers) a.blows = blows(r);
    for (const a of q.soldiers) a.blows = back ? blows(q) : 0;
    if (back) this.events.push({ kind: "tactic", r: q, name: "answer" });
    if (back) q.answered = true;
    for (const p of [r, q]) { for (const a of p.soldiers) a.rest = Math.random() * 0.7; }
    this.engage(r, q); this.engage(q, r);
  }

  // the broken ones run
  run(list) { this.runners = list; this.begin("flee"); for (const r of list) { r.flights = (r.flights || 0) + 1; r.state = "stand"; } }

  // after an exchange: who broke runs, then the next one
  after() {
    const broken = this.regiments.filter((r) => r.routing && !r.flights && r.soldiers.length);
    if (broken.length) this.run(broken); else this.next();
  }

  // after an exchange: in contact all stay where they are, otherwise they dress their ranks
  settle(r, other) {
    if (!r.soldiers.length) { r.state = "stand"; return; }
    for (const a of r.soldiers) a.blows = 0;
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
      const men = [...r.soldiers, ...q.soldiers], reach = (a) => this.reach(a.r);
      const going = men.some((a) => Regiment.busy(a) || (a.blows && a.foe && a.foe.hp > 0 &&
        (Math.hypot(a.x - a.foe.x, a.z - a.foe.z) <= reach(a) || Math.hypot(a.vx, a.vz) > r.speed * 0.2)));
      this.quiet = going ? 0 : this.quiet + dt;
      if (!r.soldiers.length || !q.soldiers.length || this.quiet > 0.5 || this.time > 14) {
        this.phase = "settle";
        this.settle(r, q); this.settle(q, r);
        this.after();
      }
    } else if (this.phase === "shoot") {
      if (q.soldiers.length) { this.face(r, q); if (r.state === "stand") this.shots.volley(r, q, dt); }
      const going = this.shots.flying.length || r.soldiers.some((a) => Regiment.busy(a) || (q.soldiers.length && a.blows && a.shots > 0));
      this.quiet = going ? 0 : this.quiet + dt;
      if (this.quiet > 0.7 || this.time > 16) {
        for (const a of r.soldiers) a.blows = 0;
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
