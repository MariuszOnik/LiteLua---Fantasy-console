// Bolts and axes of the battle (html/battle.js): who can shoot at whom, the men loosing, the
// flight. A missile flies an arc to where its target will be, give or take, and strikes
// whoever stands there -- a comrade too. A hill in the way stops it. From higher ground it
// carries further.
"use strict";

const SHOT = {
  high: 0.35,                                     // longer range at most, with TACTICS.hill of height
  arc: 5,                                         // the arc's top, H4 height units for a unit of way
  scatter: 0.025,                                 // of the way, to each side
  wide: 0.6,                                      // a man's width to a missile, size 1
};

class Shots {
  constructor(battle) { this.battle = battle; this.map = battle.map; this.flying = []; this.stuck = []; }

  // how far a regiment shoots from one point at another
  range(r, from, to) {
    if (this.battle.mix.shooting === "h4") return 1e6;
    const d = (this.map.heightAt(...from) - this.map.heightAt(...to)) / TACTICS.hill;
    return (r.creature.shoot || r.hero.creature.shoot).range * r.look.size * (this.battle.tactics ? 1 + Math.max(-1, Math.min(1, d)) * SHOT.high : 1);
  }
  // who shoots: the men, an archer who leads them, or he alone
  men(r) { return [...(r.creature.shoot ? r.soldiers : []), ...(r.hero && r.hero.creature.shoot ? [r.hero] : [])]; }
  loaded(r) { return this.men(r).some((a) => a.shots > 0); }

  // "ready", "far" or "hill" (in the way), null for who cannot shoot
  look(r, q) {
    if (!this.loaded(r) || !q.soldiers.length) return null;
    const from = this.battle.centre(r), to = this.battle.centre(q);
    let d = Infinity;
    for (const b of q.soldiers) d = Math.min(d, Math.hypot(b.x - from[0], b.z - from[1]));
    if (d > this.range(r, from, to)) return "far";
    return this.blocked(r, from, to) ? "hill" : "ready";
  }
  // by how much distance and a hill in the way divide a shot (Heroes IV's rule)
  divisor(r, q) {
    if (this.battle.mix.shooting !== "h4") return 1;
    const from = this.battle.centre(r), to = this.battle.centre(q);
    return H4.divisor(r.creature, this.hexes(r, q, from, to) * HEXES.cells, this.covered(r, from, to));
  }
  hexes(r, q, from, to) { return Math.hypot(to[0] - from[0], to[1] - from[1]) / (5.7 * r.look.size); }
  blocked(r, from, to) { return this.battle.mix.shooting !== "h4" && this.covered(r, from, to); }
  covered(r, from, to) {
    const way = this.path(r, from, to);
    for (let i = 2; i < 12; i++) { const [x, h, z] = this.at(way, i / 12); if (h < this.map.heightAt(x, z)) return true; }
    return false;
  }

  path(r, from, to) {
    const k = r.look.size;
    return { x: from[0], z: from[1], h: this.map.heightAt(...from) + 78 * k, u: to[0], w: to[1], g: this.map.heightAt(...to) + 40 * k,
      top: Math.hypot(to[0] - from[0], to[1] - from[1]) * SHOT.arc };
  }
  at(p, t) { return [p.x + (p.u - p.x) * t, p.h + (p.g - p.h) * t + 4 * t * (1 - t) * p.top, p.z + (p.w - p.z) * t]; }

  // the men of r loose at q, each in his own time
  volley(r, q, dt) {
    for (const a of this.men(r)) {
      const s = (a.creature || r.creature).shoot;
      a.rest -= dt;
      if (a.rest > 0 || !(a.shots > 0) || a.blows === 0 || Regiment.busy(a)) continue;
      const b = q.soldiers[Math.floor(Math.random() * q.soldiers.length)], d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      a.mark = b; a.loosed = false; a.fx = (b.x - a.x) / d; a.fz = (b.z - a.z) / d;
      a.shots--; a.salvo--;
      if (a.blows) a.blows--;
      r.play(a, "ranged");
      a.rest = r.length("ranged", a.unit) + s.reload * (0.7 + Math.random() * 0.6);
      this.battle.events.push({ kind: "ranged", r, a });
    }
  }

  // on the frame the string goes
  loose(a) {
    if (a.anim !== "ranged" || a.loosed !== false || a.since < a.r.hitTime("ranged", a.unit)) return;
    a.loosed = true;
    const b = a.mark, s = (a.creature || a.r.creature).shoot;
    const off = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
    const d = Math.hypot(b.x - a.x, b.z - a.z), time = d / s.speed, miss = d * SHOT.scatter, led = Math.min(time, 1.5);
    const to = [b.x + b.vx * led + off() * miss, b.z + b.vz * led + off() * miss];
    this.flying.push({ ...this.path(a.r, [a.x, a.z], to), r: a.r, a, look: s.look, t: 0, time: Math.max(0.1, time) });
  }

  update(dt, all) {
    for (const a of all) if (a.hp > 0) this.loose(a);
    this.flying = this.flying.filter((m) => {
      m.t += dt / m.time;
      const [x, h, z] = this.at(m, Math.min(1, m.t));
      if (m.t < 1) {
        if (m.t < 0.1 || this.battle.mix.shooting === "h4" || h > this.map.heightAt(x, z)) return true;
        this.rest(m, x, z);
        return false;
      }
      let hit = null, best = SHOT.wide * m.r.look.size;
      for (const b of all) if (b.hp > 0 && b !== m.a && !b.hero) { const d = Math.hypot(b.x - x, b.z - z); if (d < best) { best = d; hit = b; } }
      const who = m.a.creature || m.r.creature;
      if (hit) this.battle.hurt(hit, m.r, [m.x, m.z], who.shoot.dmg, true, 1, who); else this.rest(m, x, z);
      return false;
    });
  }

  rest(m, x, z) {
    this.stuck.push({ x, z, dx: m.u - m.x, dz: m.w - m.z, look: m.look });
    if (this.stuck.length > 500) this.stuck.shift();
  }
}
