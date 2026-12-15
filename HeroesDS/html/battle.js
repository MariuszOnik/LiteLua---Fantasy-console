// Regiments fighting without a grid (prototype): every soldier looks for a foe of his own,
// comes within the reach of his weapon and strikes; who has a comrade in front of him waits
// his turn and steps up when that one falls. Nothing is drawn here -- html/starcie.html shows
// it, tests/battle_test.js runs it.
//
// A blow, simply: the creature's damage in Heroes IV times attack / defence, dealt on the hit
// frame of the swing; the struck man flinches or dies. Tactics multiply it (class Battle, odds):
// a charge with a run-up, a flank or the rear, higher ground.
"use strict";

// Heroes IV's own numbers (tools/make_rules.py); reach in picture pixels, off the pictures
const CREATURES = {
  pikeman: { one: "pikinier", many: "Pikinierzy", hp: 30, dmg: [6, 8], attack: 12, defense: 14, reach: 112, brace: true },
  orc: { one: "ork", many: "Orkowie", hp: 12, dmg: [1, 3], attack: 11, defense: 9, reach: 80 },
};
// man for man: to look at fights, whatever the creature (a level 2 pikeman with the game's
// numbers goes through any crowd of level 1 orcs unhurt)
const EVEN = { hp: 30, dmg: [5, 11], attack: 10, defense: 10 };
const ENGAGE = 2.4;                               // men this near (ground units) start a fight
const SIGHT = 9;                                  // a regiment left to itself charges from here
const GUARD = 1.5;                                // defence of a regiment told to defend (turns)
const TACTICS = {
  run: 3, charge: 1.6,                            // the first blow after so long a run
  flank: 1.5, rear: 2,                            // against where the struck regiment looks
  high: 0.3, hill: 40,                            // at most, reached with so much height (H4 units)
  turn: 0.1,                                      // a fighting regiment turns its front, radians a second
};
const STRIKE = new Set(["melee", "melee_up", "melee_down"]);

class Battle {
  constructor(nav, even = false, tactics = true) {
    this.tactics = tactics;
    this.even = even;
    this.nav = nav; this.map = nav.map;
    this.regiments = []; this.fallen = []; this.events = [];
  }

  add(regiment, side, creature) {
    const c = { ...CREATURES[creature], ...(this.even ? EVEN : {}) };
    Object.assign(regiment, { side, creature: c, prey: null, free: 0, run: 0, began: regiment.soldiers.length, alone: side > 0 });
    for (const a of regiment.soldiers) { a.hp = c.hp; a.rest = Math.random(); a.foe = null; a.r = regiment; }
    this.regiments.push(regiment);
  }

  reach(r) { return r.creature.reach * r.look.size / 45.25; }
  foes(r) { return this.regiments.filter((q) => q.side !== r.side && q.soldiers.length); }

  // orders: go to a place (out of a fight too), or at a regiment; false when there is no way
  march(r, x, z) {
    const fighting = r.state === "fight";
    if (!r.march(x, z)) return false;
    r.prey = null; r.run = 0;
    if (fighting) r.free = 2.5;                   // leaves the fight, not caught again at once
    return true;
  }
  attack(r, prey) { r.prey = prey; r.free = 0; r.again = 0; }

  centre(r) {
    let x = 0, z = 0;
    for (const a of r.soldiers) { x += a.x / r.soldiers.length; z += a.z / r.soldiers.length; }
    return [x, z];
  }

  near(r, q) {
    let best = Infinity;
    for (const a of r.soldiers) for (const b of q.soldiers) best = Math.min(best, (a.x - b.x) ** 2 + (a.z - b.z) ** 2);
    return Math.sqrt(best);
  }

  // the nearest enemy regiment and how near
  closest(r) {
    let best = null, gap = Infinity;
    for (const q of this.foes(r)) { const d = this.near(r, q); if (d < gap) { gap = d; best = q; } }
    return [best, gap];
  }

  update(dt) {
    this.events.length = 0;
    const alive = this.regiments.filter((r) => r.soldiers.length);
    this.decide(alive, dt);
    const all = alive.flatMap((r) => r.soldiers);
    for (const a of all) a.crowd = 0;
    for (const a of all) if (a.foe && a.r.state === "fight") a.foe.crowd++;
    for (const r of alive) if (r.state === "fight") this.fight(r, dt);
    for (const r of alive) {
      r.update(dt, all);
      if (r.state === "march") r.run += r.v * dt; else if (r.state !== "fight") r.run = 0;
    }
    for (const a of all) this.land(a);
    for (const r of alive) r.soldiers = r.soldiers.filter((a) => a.hp > 0);
    for (const a of this.fallen) a.since += dt;
  }

  // r and q meet. Who has had a run-up strikes his first blow harder -- but not at pikes that
  // stood and waited for him: those do.
  engage(r, q) {
    r.state = "fight"; r.route = null; r.against = q;
    const stopped = (a, b) => b.creature.brace && b.run === 0 && this.side(a, b) === "front";
    const charge = this.tactics && r.run >= TACTICS.run && !stopped(r, q);
    const brace = this.tactics && q.run >= TACTICS.run && stopped(q, r);
    for (const a of r.soldiers) { a.foe = null; a.think = Math.random() * 0.2; a.rush = charge || brace; }
    this.events.push({ kind: "engage", r, q });
    const tell = (name) => this.events.push({ kind: "tactic", r, name });
    if (charge) tell("charge");
    if (brace) tell("brace");
    if (this.tactics && r.run > 0 && this.side(r, q) !== "front") tell(this.side(r, q));
  }

  // from where r comes at q: "front", "flank" or "rear"
  side(r, q) {
    const a = this.centre(r), b = this.centre(q), dx = a[0] - b[0], dz = a[1] - b[1];
    const t = (dx * q.dx + dz * q.dz) / (Math.hypot(dx, dz) || 1);
    return t > 0.5 ? "front" : t > -0.5 ? "flank" : "rear";
  }
  height(from, to) {
    const d = (this.map.heightAt(...from) - this.map.heightAt(...to)) / TACTICS.hill;
    return 1 + Math.max(-1, Math.min(1, d)) * TACTICS.high;
  }

  // what an attack of r on q from where it is now would be worth: { side, height, charge:
  // true | false | "stopped", all }
  odds(r, q) {
    if (!this.tactics) return { side: "front", height: 1, charge: false, all: 1 };
    const side = this.side(r, q), height = this.height(this.centre(r), this.centre(q));
    let charge = this.near(r, q) - ENGAGE >= TACTICS.run;
    if (charge && q.creature.brace && q.run === 0 && side === "front") charge = "stopped";
    return { side, height, charge, all: (TACTICS[side] || 1) * height * (charge === true ? 1.3 : charge ? 0.8 : 1) };
  }

  // what the regiments do, all at once (html/turns.js: one after another)
  decide(alive, dt) {
    for (const r of alive) {
      r.free = Math.max(0, r.free - dt);
      const [closest, gap] = this.closest(r);
      if (r.alone && !r.prey && closest && gap < (r.sight || SIGHT)) this.attack(r, closest);
      if (r.prey && !r.prey.soldiers.length) r.prey = null;
      if (closest && gap < ENGAGE && !r.free) {
        if (r.state !== "fight") this.engage(r, closest);
        // its front turns, slowly, to the one it met first
        if (!r.against.soldiers.length) r.against = closest;
        const a = this.centre(r), b = this.centre(r.against), now = Math.atan2(r.dz, r.dx);
        let by = Math.atan2(b[1] - a[1], b[0] - a[0]) - now;
        by = Math.atan2(Math.sin(by), Math.cos(by));
        const to = now + Math.max(-TACTICS.turn * dt, Math.min(TACTICS.turn * dt, by));
        r.dx = Math.cos(to); r.dz = Math.sin(to);
      } else if (r.state === "fight" && gap > ENGAGE * 1.8) {   // nobody left here: dress the ranks
        [r.x, r.z] = this.centre(r);
        r.form();
      }
      // after its prey, the way looked up again when that one has moved
      if (r.prey && r.state !== "fight") {
        r.again = (r.again || 0) - dt;
        const to = this.centre(r.prey);
        if (r.again <= 0 && (!r.route || !r.aim || Math.hypot(r.aim[0] - to[0], r.aim[1] - to[1]) > 1.5)) {
          r.again = 0.7; r.aim = to;
          r.march(...to);
        }
      }
    }
  }

  // every man of a fighting regiment: whom, where to, and the blow itself
  fight(r, dt) {
    const reach = this.reach(r), enemies = this.foes(r).flatMap((q) => q.soldiers), gap = r.gap;
    for (const a of r.soldiers) {
      a.rest -= dt; a.think = (a.think || 0) - dt;
      if (a.foe && a.foe.hp <= 0) { a.foe = null; a.think = 0; }
      if (a.think <= 0) {
        // the nearest one, rather not one that has three on him already
        a.think = 0.3 + Math.random() * 0.3;
        let best = Infinity;
        for (const b of enemies) {
          const others = b.crowd - (a.foe === b ? 1 : 0);
          const d = Math.hypot(a.x - b.x, a.z - b.z) + Math.max(0, others - 1) * gap * 0.8 - (a.foe === b ? gap * 0.5 : 0);
          if (d < best) { best = d; a.foe = b; }
        }
      }
      const b = a.foe;
      a.tx = a.x; a.tz = a.z;
      if (!b) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-3;
      a.fx = dx / d; a.fz = dz / d;
      if (d > reach * 0.92 && !this.behind(a, r, gap)) {
        a.tx = b.x - a.fx * reach * 0.85; a.tz = b.z - a.fz * reach * 0.85;
      }
      if (d <= reach && a.rest <= 0 && a.blows !== 0 && !Regiment.busy(a)) {
        if (a.blows) a.blows--;                  // in turns only so many
        const up = this.map.heightAt(b.x, b.z) - this.map.heightAt(a.x, a.z);
        r.play(a, up > 10 ? "melee_up" : up < -10 ? "melee_down" : "melee");
        a.struck = false;
        a.rest = r.length(a.anim) + 0.5 + Math.random() * 1.5;
        this.events.push({ kind: "melee", r, a });
      }
    }
  }

  // a comrade stands between the man and his foe
  behind(a, r, gap) {
    for (const b of r.soldiers) {
      if (b === a) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d < gap * 0.95 && dx * a.fx + dz * a.fz > d * 0.8) return true;
    }
    return false;
  }

  land(a) {
    if (a.hp <= 0 || a.struck !== false || !STRIKE.has(a.anim) || a.since < a.r.hitTime(a.anim)) return;
    a.struck = true;
    const b = a.foe, r = a.r;
    if (!b || b.hp <= 0 || Math.hypot(a.x - b.x, a.z - b.z) > this.reach(r) * 1.3) return;
    const [lo, hi] = r.creature.dmg, q = b.r;
    let more = 1;
    if (this.tactics) {
      more = (TACTICS[this.side(r, q)] || 1) * this.height([a.x, a.z], [b.x, b.z]) * (a.rush ? TACTICS.charge : 1);
      a.rush = false;
    }
    b.hp -= more * (lo + Math.random() * (hi - lo)) * r.creature.attack / (q.creature.defense * (q.guard ? GUARD : 1));
    if (b.hp <= 0) {
      q.play(b, "die");
      this.fallen.push(b);
      this.events.push({ kind: "die", r: q, a: b });
    } else if (!STRIKE.has(b.anim)) {             // who is swinging himself does not stop
      q.play(b, "flinch");
      this.events.push({ kind: "flinch", r: q, a: b });
    }
  }
}
