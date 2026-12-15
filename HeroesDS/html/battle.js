// Regiments fighting without a grid (prototype): every soldier looks for a foe of his own,
// comes within the reach of his weapon and strikes; who has a comrade in front of him waits
// his turn and steps up when that one falls. Nothing is drawn here -- html/starcie.html shows
// it, tests/battle_test.js runs it.
//
// A blow, simply: the creature's damage in Heroes IV times attack / defence, dealt on the hit
// frame of the swing; the struck man flinches or dies. Tactics multiply it (class Battle, odds):
// a charge with a run-up, a flank or the rear, higher ground.
"use strict";

// Heroes IV's own numbers (tools/make_rules.py); reach in picture pixels, off the pictures.
// shoot: range in world units for men of size 1; salvo: so many throws, then at them.
// even: man for man, to look at fights whatever the creature (a level 2 pikeman with the
// game's numbers goes through any crowd of level 1 orcs unhurt).
const CREATURES = {
  pikeman: { one: "pikinier", many: "Pikinierzy", hp: 30, dmg: [6, 8], attack: 12, defense: 14, reach: 112, brace: true,
    even: { hp: 30, dmg: [5, 11], attack: 10, defense: 10 } },
  orc: { one: "ork", many: "Orkowie", hp: 12, dmg: [1, 3], attack: 11, defense: 9, reach: 80,
    shoot: { range: 13, dmg: [1, 3], shots: 6, salvo: 2, speed: 8, reload: 1, look: "axe" },
    even: { hp: 30, dmg: [5, 11], attack: 10, defense: 10, shot: [2, 5] } },
  crossbowman: { one: "kusznik", many: "Kusznicy", hp: 10, dmg: [2, 3], attack: 9, defense: 11, reach: 75, shy: true,
    shoot: { range: 28, dmg: [2, 3], shots: 10, salvo: Infinity, speed: 15, reload: 2.6, look: "bolt" },
    even: { hp: 22, dmg: [2, 5], attack: 10, defense: 9, shot: [4, 7] } },
};
const ENGAGE = 2.4;                               // men this near (ground units) start a fight
const SIGHT = 9;                                  // a regiment left to itself charges from here
const BLOW = { blows: 2, guard: 1.5 };             // in turns: of each man in an exchange; defence of who defends
const TACTICS = {
  run: 3, charge: 1.6,                            // the first blow after so long a run
  backFlank: 0.75, backRear: 0.5,                 // how hard one struck from there strikes back (in turns)
  flank: 1.5, rear: 2,                            // against where the struck regiment looks
  high: 0.3, hill: 40,                            // at most, reached with so much height (H4 units)
  turn: 0.1,                                      // a fighting regiment turns its front, radians a second
};
const MORALE = {                                  // 100 = full, at 0 the regiment runs
  death: 130,                                     // lost with all the men, so much a man
  flank: 10, rear: 25, charge: 8, ambush: 15,     // struck so
  near: 12, rout: 12, cheer: 8,                   // so near: a regiment runs, its friends lose, its foes gain
  rest: 3, low: 30,                               // back in a second of calm; wavering under this
  flight: 14, rally: 40, men: 0.3,                // seconds of running; comes back once, with so many men left
};
const STRIKE = new Set(["melee", "melee_up", "melee_down"]);

class Battle {
  constructor(nav, even = false, tactics = true, morale = true) {
    this.tactics = tactics; this.morale = morale;
    this.mix = mixOf(); this.told = 0;            // rules.js, useMix; events the page has had
    this.even = even;
    this.nav = nav; this.map = nav.map;
    this.regiments = []; this.fallen = []; this.fled = 0; this.events = [];
    this.gone = []; this.heroless = [0, 0];       // heroes that ran, all and by the side
    this.runaways = [];                           // those still on their way
    this.shots = new Shots(this);
  }

  // the rules, before the first regiment comes
  useMix(mix) {
    this.mix = mixOf(mix);
    this.tactics = this.mix.tactics === "ours"; this.morale = this.mix.morale === "fear" || this.mix.morale === "both";
  }

  // creature: a key of CREATURES, or one like them (creatures.js)
  add(regiment, side, creature) {
    const own = typeof creature === "object", c = { ...(own ? creature : CREATURES[creature]) };
    if (this.even && !own) { Object.assign(c, c.even); if (c.shoot) c.shoot = { ...c.shoot, dmg: c.shot }; }
    Object.assign(regiment, { side, creature: c, prey: null, free: 0, run: 0, began: regiment.soldiers.length, wounds: 0, due: null, fortune: 1, alone: side > 0,
      morale: 100, calm: 0, routing: false, rallied: false, kind: own ? creature.key : creature, flies: !!c.fly });
    for (const a of regiment.soldiers) { a.hp = c.hp; a.rest = Math.random(); a.foe = null; a.r = regiment; a.shots = c.shoot ? c.shoot.shots : 0; a.salvo = 0; }
    this.regiments.push(regiment);
  }
  // a hero for a regiment that has been added: { name, kind, level, ... }, his pictures
  lead(r, spec, unit = null) {
    r.hero = makeHero(r, spec, unit);
    r.form();
    for (const a of r.crew) { a.x = a.tx; a.z = a.tz; if (!r.flies) this.nav.pushOut(a); }
  }

  // ---- heroes (heroes.js)
  apart(r, q) { const a = this.centre(r), b = this.centre(q); return Math.hypot(a[0] - b[0], a[1] - b[1]) <= HERO.free * r.look.size; }
  // the hero near enough to command r
  leader(r) {
    const q = this.regiments.find((p) => p.hero && p.side === r.side && p.soldiers.length && r.soldiers.length && !p.routing && (p === r || this.apart(p, r)));
    return q ? q.hero : null;
  }
  // can a blow of r reach the hero of q?
  bares(r, q) { return !!q.hero && this.tactics && (r.trap || this.side(r, q) !== "front"); }
  hurtHero(q, harm) {
    const h = q.hero;
    if (!h || h.hp <= 0) return;
    h.hp = Math.max(0, h.hp - harm);
    if (!Regiment.busy(h)) q.play(h, "flinch");
    this.events.push({ kind: "tactic", r: q, name: "heroHurt" });
  }
  // he runs from the field: "guard" (has none left), "wounded" or "rout" (with his regiment)
  heroLeaves(r, why) {
    const h = r.hero;
    r.hero = null; h.why = why; h.foe = null;
    this.gone.push(h); this.heroless[r.side]++;
    this.events.push({ kind: "hero", r, hero: h, x: h.x, z: h.z });
    if (this.deed) this.deed("hero", r).hero = h;
    for (const q of this.standing(r.side)) this.scare(q, HERO.fear);
    for (const q of this.standing(1 - r.side)) this.cheer(q, MORALE.cheer);
    const { p } = this.refuge(r, [h.x, h.z]), way = this.nav.path([h.x, h.z], p, 0.5);
    h.route = way && way.length > 1 ? new Route(way) : null;
    h.s = 0; h.clock = 0; h.pace = r.speed * 1.5; r.play(h, "walk");
    if (h.route) this.runaways.push(h);
  }
  heroes(dt) {
    for (const r of this.regiments) if (r.hero) {
      if (!r.soldiers.length) this.heroLeaves(r, r.fled ? "rout" : "guard");
      else if (r.hero.hp <= 0 && !Regiment.busy(r.hero)) this.heroLeaves(r, "wounded");
    }
    this.runaways = this.runaways.filter((h) => {
      h.clock += dt; h.s += h.pace * dt;
      const p = h.route.get(h.s);
      h.x = p.x; h.z = p.z; h.hx = p.dx; h.hz = p.dz;
      return h.s < h.route.length;
    });
  }

  reach(r) { return r.creature.reach * r.look.size / 45.25; }
  foes(r) { return this.regiments.filter((q) => q.side !== r.side && q.soldiers.length); }
  // regiments of a side that still fight
  standing(side) { return this.regiments.filter((r) => r.side === side && r.soldiers.length && !r.routing); }

  // orders: go to a place (out of a fight too), or at a regiment; false when there is no way
  march(r, x, z) {
    if (r.routing) return false;
    const fighting = r.state === "fight";
    if (!r.march(x, z)) return false;
    r.prey = null; r.run = 0;
    if (fighting) r.free = 2.5;                   // leaves the fight, not caught again at once
    return true;
  }
  attack(r, prey) {
    if (r.routing) return false;
    r.prey = prey; r.free = 0; r.again = 0; r.aim = null;
    if (r.creature.shoot) for (const a of r.soldiers) a.salvo = r.creature.shoot.salvo;
    return true;
  }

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

  // the nearest enemy regiment (of `among`) and how near
  closest(r, among = this.foes(r)) {
    let best = null, gap = Infinity;
    for (const q of among) { const d = this.near(r, q); if (d < gap) { gap = d; best = q; } }
    return [best, gap];
  }

  update(dt) {
    this.events.splice(0, this.told);             // an order given since then may have added some
    const alive = this.regiments.filter((r) => r.soldiers.length);
    this.decide(alive, dt);
    const all = alive.flatMap((r) => r.crew);
    for (const a of all) a.crowd = 0;
    for (const a of all) if (a.foe && a.r.state === "fight") a.foe.crowd++;
    for (const r of alive) if (r.state === "fight") this.fight(r, dt);
    for (const r of alive) {
      r.update(dt, all);
      if (r.state === "march") r.run += r.v * dt; else if (r.state !== "fight") r.run = 0;
    }
    for (const a of all) this.land(a);
    this.shots.update(dt, all);
    for (const r of alive) if (!r.routing && r.morale <= 0) this.breaks(r);
    for (const r of alive) r.soldiers = r.soldiers.filter((a) => a.hp > 0);
    this.heroes(dt);
    for (const a of this.fallen) a.since += dt;
    this.told = this.events.length;
  }

  // r and q meet. Who has had a run-up strikes his first blow harder -- but not at pikes that
  // stood and waited for him: those do.
  engage(r, q) {
    r.state = "fight"; r.route = null; r.against = q; r.told = false;
    const stopped = (a, b) => b.creature.brace && b.run === 0 && this.side(a, b) === "front";
    const charge = this.tactics && r.run >= TACTICS.run && !stopped(r, q);
    const brace = this.tactics && q.run >= TACTICS.run && stopped(q, r);
    r.rush = charge || brace;
    for (const a of r.soldiers) { a.foe = null; a.think = Math.random() * 0.2; a.rush = r.rush; }
    this.events.push({ kind: "engage", r, q });
    const tell = (name) => this.events.push({ kind: "tactic", r, name });
    if (charge) tell("charge");
    if (brace) tell("brace");
    if (this.tactics && r.run > 0 && this.side(r, q) !== "front") { tell(this.side(r, q)); this.scare(q, MORALE[this.side(r, q)]); }
    if (charge) this.scare(q, MORALE.charge);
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
      if (r.routing) { this.flight(r, dt); continue; }
      r.free = Math.max(0, r.free - dt); r.calm += dt;
      if (r.calm > 3 && r.state !== "fight") this.cheer(r, MORALE.rest * dt);
      const [closest, gap] = this.closest(r);
      if (r.prey && (!r.prey.soldiers.length || (r.alone && r.prey.routing))) r.prey = null;
      if (r.alone && !r.prey) {
        const [q, d] = this.closest(r, this.standing(1 - r.side));
        if (q && d < (r.sight || SIGHT)) this.attack(r, q);
      }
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
      if (r.state !== "fight" && this.shoots(r, dt)) continue;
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

  // Shooting instead of marching, when there is whom to shoot at: the one it was sent at, or,
  // standing without orders, the nearest -- not one in a fight, there are friends there.
  shoots(r, dt) {
    if (!this.shots.loaded(r)) return false;
    let q = r.prey;
    if (q) {
      if (!this.shots.men(r).some((a) => a.salvo > 0 && a.shots > 0) || this.shots.look(r, q) !== "ready") return false;
    } else {
      r.scan = (r.scan || 0) - dt;
      if (r.scan < 0) {
        r.scan = 0.4;
        r.mark = this.foes(r).filter((p) => p.state !== "fight" && this.shots.look(r, p) === "ready")
          .sort((a, b) => a.routing - b.routing || this.near(r, a) - this.near(r, b))[0] || null;
      }
      q = r.mark;
      if (!q || !q.soldiers.length || r.state !== "stand") return false;
    }
    this.face(r, q);
    if (r.state === "stand") this.shots.volley(r, q, dt);
    return true;
  }

  // stops and turns its ranks to q
  face(r, q) {
    if (r.state !== "march" && this.side(q, r) === "front") return;
    if (r.state === "form") return;
    const a = this.centre(r), b = this.centre(q), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    r.dx = (b[0] - a[0]) / d; r.dz = (b[1] - a[1]) / d; [r.x, r.z] = a;
    r.form();
  }

  scare(r, n) { if (!r.creature.fearless) r.morale -= n * (this.leader(r) ? HERO.brave : 1) * (r.creature.nerve ?? 1); }
  cheer(r, n) { r.morale = Math.max(r.morale, Math.min(100 * (0.3 + 0.7 * r.soldiers.length / r.began), r.morale + n)); }

  // the regiment has had enough; its friends see it, and its foes
  breaks(r) {
    if (!this.morale) return;
    r.routing = true; r.prey = null; r.mark = null; r.fleeing = 0; r.guard = false;
    this.events.push({ kind: "tactic", r, name: "rout" });
    for (const q of this.regiments) if (q !== r && q.soldiers.length && !q.routing && this.near(r, q) < MORALE.near) {
      if (q.side === r.side) this.scare(q, MORALE.rout); else this.cheer(q, MORALE.cheer);
    }
  }

  // where to run: far from all the foes, an open place
  refuge(r, c = this.centre(r)) {
    const foes = this.standing(1 - r.side).map((q) => this.centre(q));
    let best = null;
    for (const far of [18, 9]) for (let i = 0; i < 24; i++) {
      const t = i * Math.PI / 12, p = [c[0] + Math.cos(t) * far, c[1] + Math.sin(t) * far];
      if (this.nav.closed(...p) || this.nav.room(...p) < 0.5) continue;
      let worth = far * 0.3;
      for (const f of foes) {
        const d = Math.hypot(f[0] - c[0], f[1] - c[1]) || 1;
        worth += Math.min(25, Math.hypot(f[0] - p[0], f[1] - p[1])) / foes.length - ((f[0] - c[0]) * Math.cos(t) + (f[1] - c[1]) * Math.sin(t)) / d * 12 / d;
      }
      if (!best || worth > best.worth) best = { worth, p, from: c };
    }
    return best ? { p: best.p, from: c } : { p: c, from: c };
  }

  // everybody runs for the refuge, as loosely as they stood
  flight(r, dt) {
    r.fleeing += dt;
    if (r.state !== "flee") { r.state = "flee"; r.route = null; r.refuge = this.refuge(r); }
    const { p, from } = r.refuge, c = this.centre(r), dx = p[0] - c[0], dz = p[1] - c[1], d = Math.hypot(dx, dz);
    if (d < 2 && r.fleeing < MORALE.flight - 2) r.refuge = this.refuge(r);
    if (d > 1) { r.dx = dx / d; r.dz = dz / d; }
    for (const a of r.crew) { a.tx = p[0] + (a.x - c[0]) * 0.9; a.tz = p[1] + (a.z - c[1]) * 0.9; a.foe = null; }
    if (r.fleeing > 4 && this.canRally(r, 8)) this.rally(r);
    else if (r.fleeing > MORALE.flight) this.leaves(r);
  }
  canRally(r, far) {
    const foes = this.standing(1 - r.side);
    return !r.rallied && r.soldiers.length >= r.began * MORALE.men && this.standing(r.side).length > 0 && this.closest(r, foes)[1] > far;
  }
  rally(r) {
    r.routing = false; r.rallied = true; r.morale = MORALE.rally; r.calm = 0;
    const [q] = this.closest(r, this.standing(1 - r.side)), a = this.centre(r);
    if (q) { const b = this.centre(q), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; r.dx = (b[0] - a[0]) / d; r.dz = (b[1] - a[1]) / d; }
    [r.x, r.z] = a;
    r.form();
    this.events.push({ kind: "tactic", r, name: "rally" });
  }
  leaves(r) {
    this.fled += r.soldiers.length; r.fled = r.soldiers.length;
    r.soldiers = []; r.state = "stand";
  }

  // every man of a fighting regiment: whom, where to, and the blow itself
  fight(r, dt) {
    const reach = this.reach(r), enemies = this.foes(r).flatMap((q) => q.soldiers), gap = r.gap;
    for (const a of r.crew) {
      if (a.hero && a.kind === "mage") { a.foe = null; a.tx = a.x; a.tz = a.z; continue; }       // keeps behind his guard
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
        a.rest = r.length(a.anim, a.unit) + 0.5 + Math.random() * 1.5;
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
    if (a.hp <= 0 || a.struck !== false || !STRIKE.has(a.anim) || a.since < a.r.hitTime(a.anim, a.unit)) return;
    a.struck = true;
    const b = a.foe, r = a.r;
    if (!b || b.hp <= 0 || Math.hypot(a.x - b.x, a.z - b.z) > this.reach(r) * 1.3) return;
    const rush = a.rush;
    a.rush = false;
    if (r.due) { this.deliver(r, b); return; }    // turns.js: the stack's blow, reckoned already
    const more = this.tactics && rush ? TACTICS.charge + (r.creature.charging ? 0.6 : 0) : 1;
    if (a.hero) this.cleave(a, b, more); else if (r.creature.breath) this.breathe(a, b, more); else this.hurt(b, r, [a.x, a.z], r.creature.dmg, false, more);
  }

  // a hero's blow does not stop at one man: what is left of its harm goes on to the next
  cleave(a, b, more) {
    const [lo, hi] = a.creature.dmg, men = b.r.soldiers.filter((c) => c.hp > 0).sort((c, d) => Math.hypot(c.x - b.x, c.z - b.z) - Math.hypot(d.x - b.x, d.z - b.z));
    let harm = lo + Math.random() * (hi - lo);
    for (const c of men) {
      const dose = Math.min(harm, c.hp / (more * this.force(a.r, [a.x, a.z], c, a.creature)) + 1e-6);
      this.hurt(c, a.r, [a.x, a.z], [dose, dose], false, more, a.creature);
      if ((harm -= dose) <= 1e-3) return;
    }
  }

  // Fire does not stop at one man: what is left of its harm goes on to those next to him. The
  // regiment behind the struck one burns as much, a friend too (Heroes IV's rule); what is
  // proof against fire takes half, or nothing when it is only behind.
  breathe(a, b, more) {
    const r = a.r, [lo, hi] = r.creature.dmg, behind = this.beyond(r, b.r);
    const burn = (q, first, harm) => {
      const men = q.soldiers.filter((c) => c.hp > 0).sort((c, d) => Math.hypot(c.x - first.x, c.z - first.z) - Math.hypot(d.x - first.x, d.z - first.z));
      for (const c of men) {
        const k = more * this.force(r, [a.x, a.z], c), dose = Math.min(harm, c.hp / k + 1e-6);
        this.events.push({ kind: "fire", r, x: c.x, z: c.z });
        this.hurt(c, r, [a.x, a.z], [dose, dose], false, more);
        if ((harm -= dose) <= 1e-3) return;
      }
    };
    const roll = () => lo + Math.random() * (hi - lo);
    burn(b.r, b, roll() * (b.r.creature.fireproof ? 0.5 : 1));
    if (!behind || behind.creature.fireproof || !behind.soldiers.some((c) => c.hp > 0)) return;
    if (!a.r.told) { a.r.told = true; this.events.push({ kind: "tactic", r: behind, name: "fire" }); }
    burn(behind, behind.soldiers.filter((c) => c.hp > 0).sort((c, d) => Math.hypot(c.x - a.x, c.z - a.z) - Math.hypot(d.x - a.x, d.z - a.z))[0], roll());
  }
  beyond() { return null; }                       // known on hexes only

  // of a hero near: a warrior's for blows, an archer's for shots (and of an ambush, on hexes)
  bonus(r, ranged = false) {
    const h = this.leader(r), k = r.dazed || 1;
    return k * (h && h.kind === (ranged ? "archer" : "fighter") ? 1 + HERO.skill * h.level : 1);
  }
  // what multiplies the damage of r, from a place, to b. who: the numbers of who strikes
  force(r, from, b, who = r.creature, missile = false) {
    const q = b.r, k = this.bonus(r, missile) * q.fortune * who.attack / (q.creature.defense * this.wall(q));
    return this.tactics ? k * (TACTICS[this.side(r, q)] || 1) * this.height(from, [b.x, b.z]) : k;
  }

  // what defending multiplies the defence of q by
  wall(q) { return q.guard ? BLOW.guard * ((q.creature.magic || {}).guard || 1) : 1; }
  // what is left of a harm for q's men (spells.js); taken: in the exchange going on
  soak(q, harm) { q.taken = (q.taken || 0) + harm; return harm; }

  // a man of r, from a place, has hit b
  hurt(b, r, from, [lo, hi], missile, more = 1, who = r.creature) {
    const q = b.r;
    if (r.due) { if (q === r.due[0].q) this.deliver(r, b); return; }
    if (q.side !== r.side && this.bares(r, q) && Math.random() < HERO.hit) {       // past the guard
      this.hurtHero(q, more * (lo + Math.random() * (hi - lo)) * this.force(r, from, b, who, missile) * q.creature.defense / q.hero.creature.defense);
      return;
    }
    if (able(q.creature, "block") && Math.random() < 0.3) return;
    more *= H4.passive(who, q.creature, missile) / (missile ? this.shots.divisor(r, q) : 1);
    const harm = this.soak(q, Math.min(b.hp, more * (lo + Math.random() * (hi - lo)) * this.force(r, from, b, who, missile)));
    // missiles fall on anybody: wounds spread over a regiment would kill nobody for long, so
    // one kills outright as often as its harm is a part of a life, or does nothing
    if (!missile) b.hp -= harm; else if (Math.random() * b.hp < harm) b.hp = 0;
    if (missile && q.alone && !q.prey && !q.routing && r.side !== q.side) this.attack(q, r);   // not to be shot at for nothing
    if (b.hp <= 0) this.fall(b); else this.flinch(b, missile);
  }
  fall(b) {
    const q = b.r;
    b.hp = 0;
    this.scare(q, MORALE.death / q.began); q.calm = 0; q.hit = true;
    q.play(b, "die");
    this.fallen.push(b);
    this.events.push({ kind: "die", r: q, a: b });
  }
  flinch(b, missile) {
    const q = b.r;
    if (!STRIKE.has(b.anim) && !(missile && q.state === "march")) {   // who is swinging himself does not stop
      q.play(b, "flinch");
      this.events.push({ kind: "flinch", r: q, a: b });
    }
  }
}
