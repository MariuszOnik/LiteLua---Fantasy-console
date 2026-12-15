// The same battle in turns, still without a grid: regiments act one after another, as in
// Heroes IV -- march within reach, or march and strike; the struck one strikes back at the
// same time, but only once a round. Wait = later in the same round, defend = harder to kill
// until the next order.
//
// battle.current: whose order is awaited or carried out; battle.phase: "order" (an order is
// awaited), "move", "strike", "over".
"use strict";

const REACH = 14;                                 // a turn's way for soldiers of size 1, world units
const BLOWS = 2;                                  // of each man in an exchange

class TurnBattle extends Battle {
  constructor(nav, even, tactics) {
    super(nav, even, tactics);
    this.round = 0; this.queue = []; this.current = null; this.phase = "start"; this.target = null; this.pause = 0;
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
    if (!sides[0].length || !sides[1].length) { this.phase = "over"; this.current = null; return; }
    this.queue = this.queue.filter((r) => r.soldiers.length);
    if (!this.queue.length) {
      this.round++;
      for (let i = 0; i < Math.max(sides[0].length, sides[1].length); i++) for (const s of sides) if (s[i]) this.queue.push(s[i]);
      for (const r of this.queue) { r.answered = false; r.later = false; }
    }
    this.current = this.queue.shift();
    this.current.guard = false;
    this.reachable = this.field(this.current);
    this.phase = "order"; this.pause = this.current.side ? 0.5 : 0;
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

  begin(phase) { this.phase = phase; this.time = 0; this.quiet = 0; }

  clash() {
    const r = this.current, q = this.target;
    this.begin("strike");
    for (const a of r.soldiers) a.blows = BLOWS;
    for (const a of q.soldiers) a.blows = q.answered ? 0 : BLOWS;
    q.answered = true;
    for (const p of [r, q]) { for (const a of p.soldiers) a.rest = Math.random() * 0.7; }
    this.engage(r, q); this.engage(q, r);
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
      if (r.side && (this.pause -= dt) < 0) this.think(r);
    } else if (this.phase === "move") {
      const far = REACH * r.look.size, late = this.time > far / r.speed * 2.5 + 4;
      if (q && this.near(r, q) < ENGAGE && (r.state === "march" || r.state === "form")) this.clash();
      else if (q && r.state === "march" && (late || (this.full && r.s >= far))) { [r.x, r.z] = this.centre(r); r.form(); this.target = null; }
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
        this.next();
      }
    }
  }

  // the computer's order: at who is within reach, best from behind, the weakest; otherwise towards the nearest
  think(r) {
    const foes = super.foes(r), near = foes.filter((q) => this.canStrike(q))
      .sort((a, b) => a.soldiers.length / this.odds(r, a).all - b.soldiers.length / this.odds(r, b).all)[0];
    const to = near || (r.alone ? this.closest(r)[0] : null);
    if (!to || !this.attack(r, to)) this.defend(r);
  }
}
TurnBattle.STEPS = [];
for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) if (Math.max(Math.abs(x), Math.abs(z)) === 1 || Math.abs(x) + Math.abs(z) === 3) TurnBattle.STEPS.push([x, z]);
