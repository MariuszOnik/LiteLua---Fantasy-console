// Regiments fighting without a grid (prototype): every soldier looks for a foe of his own,
// comes within the reach of his weapon and strikes; who has a comrade in front of him waits
// his turn and steps up when that one falls. Nothing is drawn here -- html/starcie.html shows
// it, tests/battle_test.js runs it.
//
// A blow, simply: the creature's damage in Heroes IV times attack / defence, dealt on the hit
// frame of the swing; the struck man flinches or dies.
"use strict";

// Heroes IV's own numbers (tools/make_rules.py); reach in picture pixels, off the pictures
const CREATURES = {
  pikeman: { one: "pikinier", many: "Pikinierzy", hp: 30, dmg: [6, 8], attack: 12, defense: 14, reach: 112 },
  orc: { one: "ork", many: "Orkowie", hp: 12, dmg: [1, 3], attack: 11, defense: 9, reach: 80 },
};
// man for man: to look at fights, whatever the creature (a level 2 pikeman with the game's
// numbers goes through any crowd of level 1 orcs unhurt)
const EVEN = { hp: 30, dmg: [5, 11], attack: 10, defense: 10 };
const ENGAGE = 2.4;                               // men this near (ground units) start a fight
const SIGHT = 9;                                  // a regiment left to itself charges from here
const STRIKE = new Set(["melee", "melee_up", "melee_down"]);

class Battle {
  constructor(nav, even = false) {
    this.even = even;
    this.nav = nav; this.map = nav.map;
    this.regiments = []; this.fallen = []; this.events = [];
  }

  add(regiment, side, creature) {
    const c = { ...CREATURES[creature], ...(this.even ? EVEN : {}) };
    Object.assign(regiment, { side, creature: c, prey: null, free: 0, began: regiment.soldiers.length, alone: side > 0 });
    for (const a of regiment.soldiers) { a.hp = c.hp; a.rest = Math.random(); a.foe = null; a.r = regiment; }
    this.regiments.push(regiment);
  }

  reach(r) { return r.creature.reach * r.look.size / 45.25; }
  foes(r) { return this.regiments.filter((q) => q.side !== r.side && q.soldiers.length); }

  // orders: go to a place (out of a fight too), or at a regiment; false when there is no way
  march(r, x, z) {
    const fighting = r.state === "fight";
    if (!r.march(x, z)) return false;
    r.prey = null;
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

  update(dt) {
    this.events.length = 0;
    const alive = this.regiments.filter((r) => r.soldiers.length);
    for (const r of alive) {
      r.free = Math.max(0, r.free - dt);
      let closest = null, gap = Infinity;
      for (const q of this.foes(r)) { const d = this.near(r, q); if (d < gap) { gap = d; closest = q; } }
      if (r.alone && !r.prey && closest && gap < SIGHT) this.attack(r, closest);
      if (r.prey && !r.prey.soldiers.length) r.prey = null;
      if (closest && gap < ENGAGE && !r.free) {
        if (r.state !== "fight") { r.state = "fight"; r.route = null; for (const a of r.soldiers) { a.foe = null; a.think = Math.random() * 0.2; } }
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
    const all = alive.flatMap((r) => r.soldiers);
    for (const a of all) a.crowd = 0;
    for (const a of all) if (a.foe && a.r.state === "fight") a.foe.crowd++;
    for (const r of alive) if (r.state === "fight") this.fight(r, dt);
    for (const r of alive) r.update(dt, all);
    for (const a of all) this.land(a);
    for (const r of alive) r.soldiers = r.soldiers.filter((a) => a.hp > 0);
    for (const a of this.fallen) a.since += dt;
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
      if (d <= reach && a.rest <= 0 && !Regiment.busy(a)) {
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
    b.hp -= (lo + Math.random() * (hi - lo)) * r.creature.attack / q.creature.defense;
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
