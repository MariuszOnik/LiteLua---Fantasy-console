// A regiment walking freely over a Heroes IV map (prototype; no hexes): many soldiers in
// ranks and files. Fights are in battle.js. No drawing here -- html/pulk.html shows it, tests/regiment_test.js runs it.
//
// Collisions are boxes: every closed cell of the map (water, objects) is a 1 x 1 box in world
// units, a soldier a small circle pushed out of them. The regiment finds its way over a grid
// of half cells, keeps off the boxes when it can, marches as a column no wider than the
// tightest place on its way and opens its ranks again where it stops.
"use strict";

const NAV = 2;                                    // nodes a cell side
const BODY = 0.16;                                // a soldier's radius against boxes
const SLOW = { 2: 0.65, 3: 0.5 };                 // pace on rough ground and in swamp
const SEXTANT = Math.PI / 3;

class NavGrid {
  constructor(map) {
    this.map = map;
    const n = (this.n = map.size * NAV), clear = (this.clear = new Float32Array(n * n));
    this.pace = new Float32Array(n * n).fill(1);
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const wx = (x + 0.5) / NAV, wz = (z + 0.5) / NAV;
      clear[z * n + x] = this.closed(wx, wz) ? 0 : 1e6;
      const i = map.cell(wx, wz);
      if (i !== undefined) this.pace[z * n + x] = (SLOW[map.cells[i * 3]] || 1) * (map.soft(i) ? 0.8 : 1);
    }
    // distance to the nearest closed node: two sweeps
    const at = (x, z) => (x < 0 || z < 0 || x >= n || z >= n ? 0 : clear[z * n + x]);
    const D = Math.SQRT2;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++)
      clear[z * n + x] = Math.min(at(x, z), at(x - 1, z) + 1, at(x, z - 1) + 1, at(x - 1, z - 1) + D, at(x + 1, z - 1) + D);
    for (let z = n - 1; z >= 0; z--) for (let x = n - 1; x >= 0; x--)
      clear[z * n + x] = Math.min(at(x, z), at(x + 1, z) + 1, at(x, z + 1) + 1, at(x + 1, z + 1) + D, at(x - 1, z + 1) + D);
    // from node to node -> from the point to the box's side, world units
    for (let i = 0; i < clear.length; i++) clear[i] = Math.max(0, (clear[i] - 0.5) / NAV);
  }

  // is the point in a box (or off the map)?
  closed(x, z) {
    const m = this.map, i = m.cell(x, z), half = m.size / 2 - 0.3;
    return i === undefined || (m.solid[i] !== "." && !m.soft(i)) || Math.abs(x - z) > half || Math.abs(x + z - m.size) > half;
  }

  node(x, z) {
    const c = (v) => Math.max(0, Math.min(this.n - 1, Math.floor(v * NAV)));
    return c(z) * this.n + c(x);
  }
  point(i) { return [(i % this.n + 0.5) / NAV, (Math.floor(i / this.n) + 0.5) / NAV]; }
  room(x, z) { return this.clear[this.node(x, z)]; }

  // the open node nearest to a point
  nearest(x, z, room) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < this.clear.length; i++) if (this.clear[i] >= room) {
      const p = this.point(i), d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  // the way from a to b ([x, z]) for a body that likes `want` of room each side but can do
  // with a soldier's: corner points, or null; when b cannot be reached, to the nearest place
  path(a, b, want) {
    const n = this.n, MIN = 0.3;
    const from = this.nearest(a[0], a[1], MIN), to = this.nearest(b[0], b[1], MIN);
    if (from < 0 || to < 0) return null;
    const cost = new Float32Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1);
    const heap = [], tx = to % n, tz = Math.floor(to / n);
    const guess = (i) => Math.hypot(i % n - tx, Math.floor(i / n) - tz);
    const push = (f, i) => {
      let k = heap.length; heap.push([f, i]);
      while (k && heap[(k - 1) >> 1][0] > f) { heap[k] = heap[(k - 1) >> 1]; k = (k - 1) >> 1; }
      heap[k] = [f, i];
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[k] = heap[c]; k = c;
        }
        heap[k] = last;
      }
      return top;
    };
    cost[from] = 0; push(guess(from), from);
    const done = new Uint8Array(n * n);
    let best = from;
    while (heap.length) {
      const i = pop()[1];
      if (done[i]) continue;
      done[i] = 1;
      if (guess(i) < guess(best)) best = i;
      if (i === to) break;
      const x = i % n, z = Math.floor(i / n);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz, j = nz * n + nx;
        if ((!dx && !dz) || nx < 0 || nz < 0 || nx >= n || nz >= n || done[j] || this.clear[j] < MIN) continue;
        const tight = Math.max(0, 1 - this.clear[j] / want);
        const c = cost[i] + Math.hypot(dx, dz) * (1 + 2 * tight) / this.pace[j];
        if (c < cost[j]) { cost[j] = c; prev[j] = i; push(c + guess(j), j); }
      }
    }
    const nodes = [];
    for (let i = best; i >= 0; i = prev[i]) nodes.push(this.point(i));
    nodes.reverse();
    if (best === to && !this.closed(b[0], b[1]) && this.room(b[0], b[1]) >= MIN) nodes[nodes.length - 1] = [b[0], b[1]];
    return this.pulled(nodes, want);
  }

  // the string pulled tight: corners dropped where the straight line has as much room
  pulled(nodes, want) {
    const out = [nodes[0]];
    let i = 0;
    while (i < nodes.length - 1) {
      let j = i + 1, room = Infinity;
      for (let k = i + 1; k < nodes.length; k++) {
        room = Math.min(room, this.room(...nodes[k]), want);
        if (this.lineRoom(nodes[i], nodes[k]) >= room - 0.15) j = k; else if (k - j > 24) break;
      }
      out.push(nodes[j]); i = j;
    }
    return out;
  }

  lineRoom(a, b) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.ceil(d / 0.25) + 1;
    let room = Infinity;
    for (let i = 0; i <= steps; i++) room = Math.min(room, this.room(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps));
    return room;
  }

  // a soldier's circle pushed out of the boxes around it (p is changed)
  pushOut(p) {
    for (let round = 0; round < 2; round++) {
      const cx = Math.floor(p.x), cz = Math.floor(p.z);
      for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) {
        const i = this.map.at.get(z * 1000 + x);
        if (i !== undefined && (this.map.solid[i] === "." || this.map.soft(i))) continue;
        const qx = Math.max(x, Math.min(x + 1, p.x)), qz = Math.max(z, Math.min(z + 1, p.z));
        const dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz);
        if (d >= BODY) continue;
        if (d > 1e-6) { p.x = qx + dx / d * BODY; p.z = qz + dz / d * BODY; continue; }
        // the middle itself is inside: out through the nearest side
        const out = [[x - BODY - p.x, 0], [x + 1 + BODY - p.x, 0], [0, z - BODY - p.z], [0, z + 1 + BODY - p.z]]
          .sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]))[0];
        p.x += out[0]; p.z += out[1];
      }
    }
  }
}

// A line of corner points walked by its length; before its start and past its end it goes
// straight on.
class Route {
  constructor(points) {
    this.p = points; this.at = [0];
    for (let i = 1; i < points.length; i++)
      this.at.push(this.at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    this.length = this.at[this.at.length - 1];
  }
  raw(s) {
    const { p, at } = this;
    let i = 1;
    while (i < p.length - 1 && at[i] < s) i++;
    const l = at[i] - at[i - 1] || 1e-6, t = (s - at[i - 1]) / l;
    return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t];
  }
  // the point at s and the direction there, the corners rounded
  get(s, round = 1.2) {
    const a = this.raw(s - round), b = this.raw(s + round), m = this.raw(s);
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1e-6;
    return { x: (a[0] + b[0] + 2 * m[0]) / 4, z: (a[1] + b[1] + 2 * m[1]) / 4, dx: dx / l, dz: dz / l };
  }
}

class Regiment {
  // look: { count, files, size (1 = the game's picture), pace, loose (0 = all as one) }
  // facing: a unit vector on the ground; without one, the screen's right in H4's view
  constructor(nav, x, z, look, facing = [Math.SQRT1_2, -Math.SQRT1_2], unit = null) {
    this.nav = nav; this.map = nav.map; this.look = look;
    const p = nav.point(nav.nearest(x, z, 1));
    this.x = p[0]; this.z = p[1];
    [this.dx, this.dz] = facing;
    this.unit = unit;                              // { states } of actor.json: the pictures' times
    this.clock = 0; this.route = null; this.state = "stand"; this.soldiers = [];
    this.resize();
  }

  // between neighbours, world units; bulk: of a creature larger than a man
  get gap() { return 1.3 * this.look.size * (this.look.bulk || 1); }
  get speed() { return 120 * Math.SQRT2 / 64 * this.look.size * this.look.pace; }   // units a second

  // everybody to be moved: the men, and the hero in their middle (heroes.js)
  get crew() { return this.hero ? [...this.soldiers, this.hero] : this.soldiers; }

  // the look changed: men added or taken away, ranks dressed again
  resize() {
    const s = this.soldiers, want = this.look.count;
    while (s.length < want) {
      const back = s.length ? s[s.length - 1] : this;
      s.push({ x: back.x - this.dx * 0.1, z: back.z - this.dz * 0.1, vx: 0, vz: 0, hx: this.dx, hz: this.dz,
        phase: Math.random(), jx: Math.random() - 0.5, jz: Math.random() - 0.5, zeal: 0.9 + Math.random() * 0.2,
        anim: "wait", since: 0, still: 0, fidget: 4 + Math.random() * 16, dir: -1 });
    }
    s.length = want;
    const fresh = s.every((a) => a.slot === undefined);
    if (this.state !== "march") this.form();
    if (fresh) for (const a of s) { a.x = a.tx; a.z = a.tz; this.nav.pushOut(a); }
  }

  // where the men of a standing regiment stand: ranks of `files` from the front, places in
  // boxes left out (the men go to a further rank)
  places() {
    const count = this.crew.length, files = Math.max(1, Math.min(this.look.files, count)), gap = this.gap, out = [];
    const front = (Math.ceil(count / files) - 1) / 2;
    for (let rank = 0; out.length < count && rank < 200; rank++) {
      const left = Math.min(files, count - out.length);
      for (let f = 0; f < files && out.length < count; f++) {
        const side = (f - (rank ? Math.max(left, 1) - 1 : files - 1) / 2) * gap, ahead = (front - rank) * gap;
        if (f >= left) break;
        const x = this.x + this.dx * ahead - this.dz * side, z = this.z + this.dz * ahead + this.dx * side;
        if (this.nav.room(x, z) >= BODY && this.nav.lineRoom([this.x, this.z], [x, z]) > 0) out.push([x, z]);
      }
    }
    while (out.length < count) out.push([this.x, this.z]);
    return out;
  }

  // men to places, few crossings: both sorted from the front, then from side to side; the
  // place nearest to the middle is the hero's
  assign(places, dx, dz, files) {
    if (this.hero) {
      const x = places.reduce((n, p) => n + p[0], 0) / places.length, z = places.reduce((n, p) => n + p[1], 0) / places.length, off = (p) => Math.hypot(p[0] - x, p[1] - z);
      this.hero.slot = places.reduce((a, b) => (off(b) < off(a) - 1e-6 ? b : a));
      places = places.filter((p) => p !== this.hero.slot);
    }
    const order = (list, x, z) => {
      const key = list.map((q) => ({ q, a: x(q) * dx + z(q) * dz, s: -x(q) * dz + z(q) * dx })).sort((p, q) => q.a - p.a);
      const out = [];
      for (let i = 0; i < key.length; i += files) out.push(...key.slice(i, i + files).sort((p, q) => p.s - q.s));
      return out.map((k) => k.q);
    };
    const men = order(this.soldiers, (a) => a.x, (a) => a.z), to = order(places, (p) => p[0], (p) => p[1]);
    men.forEach((a, i) => { a.slot = to[i]; });
  }

  form() {
    this.route = null; this.state = "form"; this.waited = 0;
    const crew = this.crew;
    this.assign(this.places(), this.dx, this.dz, Math.min(this.look.files, crew.length));
    for (const a of crew) [a.tx, a.tz] = a.slot;
  }

  // everybody stays where he is, turned (dx, dz)
  halt(dx, dz) {
    this.route = null; this.state = "stand"; this.x = this.z = 0; this.dx = dx; this.dz = dz;
    for (const a of this.soldiers) {
      this.x += a.x / this.soldiers.length; this.z += a.z / this.soldiers.length;
    }
    for (const a of this.crew) { a.slot = [a.tx, a.tz] = [a.x, a.z]; a.way = null; }
  }

  // march to a place: false when there is no way at all
  march(x, z) {
    let cx = 0, cz = 0;
    for (const a of this.soldiers) { cx += a.x / this.soldiers.length; cz += a.z / this.soldiers.length; }
    const gap = this.gap, wide = this.look.files * gap / 2;
    const points = this.nav.path([cx, cz], [x, z], Math.max(0.8, wide));
    if (!points || points.length < 2 || Math.hypot(points[0][0] - points[points.length - 1][0], points[0][1] - points[points.length - 1][1]) < 0.3) return false;
    this.follow(points);
    return true;
  }

  // march along given corner points
  follow(points) {
    const gap = this.gap, wide = this.look.files * gap / 2, crew = this.crew;
    this.route = new Route(points); this.s = 0; this.v = this.state === "march" ? this.v : 0; this.state = "march";
    let room = Infinity;
    // the tightest place on the way; near its ends the men slide aside on their own
    for (let s = wide; s <= this.route.length - wide; s += 0.5) room = Math.min(room, this.nav.room(...this.route.raw(s)));
    const files = (this.files = Math.max(1, Math.min(this.look.files, crew.length, Math.max(2, Math.floor(2 * room / gap) + 1))));
    const ranks = Math.ceil(crew.length / files), d = this.route.get(0);
    // slots here: [behind the middle, to the side]
    const slots = [];
    for (let i = 0; i < crew.length; i++) {
      const rank = Math.floor(i / files), left = Math.min(files, crew.length - rank * files);
      slots.push([(rank - (ranks - 1) / 2) * gap, (i % files - (left - 1) / 2) * gap]);
    }
    const world = slots.map(([b, s]) => Object.assign([d.x - d.dx * b - d.dz * s, d.z - d.dz * b + d.dx * s], { slot: [b, s] }));
    this.assign(world, d.dx, d.dz, files);
    for (const a of crew) a.slot = a.slot.slot;
  }

  // the regiment's pace at a point of its route: slower on bad ground and uphill
  ground(s) {
    const a = this.route.get(s), i = this.nav.node(a.x, a.z);
    const climb = (this.map.heightAt(a.x + a.dx, a.z + a.dz) - this.map.heightAt(a.x, a.z)) / 39;
    return this.nav.pace[i] * (climb > 0 ? Math.max(0.45, 1 - climb) : Math.min(1.15, 1 - climb * 0.3));
  }

  // all: everybody on the field, nobody stands in anybody
  update(dt, all = this.soldiers) {
    this.clock += dt;
    const gap = this.gap, men = this.crew, loose = this.look.loose, top = this.speed;
    if (this.state === "march") {
      let lag = 0;
      for (const a of men) lag += Math.hypot(a.x - a.tx, a.z - a.tz) / men.length;
      const want = top * this.ground(this.s) * Math.max(0.12, Math.min(1, 1.6 - lag / gap));
      this.v += (want - this.v) * Math.min(1, dt * 3);
      this.s += this.v * dt;
      for (const a of men) {
        const s = this.s - a.slot[0], p = this.route.get(s);
        // a place in a box slides along the rank to the middle of the way
        for (const k of [1, 0.75, 0.5, 0.25, 0]) {
          a.tx = p.x - p.dz * a.slot[1] * k; a.tz = p.z + p.dx * a.slot[1] * k;
          if (this.flies || this.nav.room(a.tx, a.tz) > BODY) break;
        }
        a.fx = p.dx; a.fz = p.dz;
      }
      const m = this.route.get(Math.min(this.s, this.route.length));
      this.x = m.x; this.z = m.z; this.dx = m.dx; this.dz = m.dz;
      if (this.s >= this.route.length) {
        [this.x, this.z] = this.route.p[this.route.p.length - 1];
        this.form();
      }
    }
    const fighting = this.state === "fight" || this.state === "flee", marching = this.state === "march", pace = marching ? this.v : 0;
    let moving = 0;
    this.searched = false;
    // of everybody only those near the regiment count below
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const a of men) { x0 = Math.min(x0, a.x); x1 = Math.max(x1, a.x); z0 = Math.min(z0, a.z); z1 = Math.max(z1, a.z); }
    const by = gap + 0.5;
    all = all.filter((b) => b.x > x0 - by && b.x < x1 + by && b.z > z0 - by && b.z < z1 + by);
    men.forEach((a, i) => {
      const held = Regiment.busy(a);
      const ox = fighting ? 0 : marching ? a.jx * gap * 0.35 * loose : a.jx * gap * 0.2 * loose, oz = fighting ? 0 : marching ? a.jz * gap * 0.35 * loose : a.jz * gap * 0.2 * loose;
      const way = this.heading(a, dt);
      const dx = (way ? way[0] : a.tx + ox) - a.x, dz = (way ? way[1] : a.tz + oz) - a.z, d = way ? 9 : Math.hypot(dx, dz);
      const eager = way ? top * 1.3 / (Math.hypot(dx, dz) || 1) : 2.5;
      let wx = dx * eager, wz = dz * eager;
      if (marching && !way) { wx += a.fx * pace; wz += a.fz * pace; }
      const limit = top * 1.35 * (1 + (a.zeal - 1) * loose), l = Math.hypot(wx, wz);
      if (l > limit) { wx *= limit / l; wz *= limit / l; }
      if (held || (!marching && d < 0.04)) wx = wz = 0;
      const near = gap * 0.6, push = top * (held ? 0.3 : 0.9);
      for (const b of all) if (b !== a) {
        const sx = a.x - b.x, sz = a.z - b.z, q = sx * sx + sz * sz;
        if (q >= near * near) continue;
        const r = Math.sqrt(q) || 1e-3, f = (near - r) / near * push;
        wx += (q ? sx / r : Math.cos(i)) * f; wz += (q ? sz / r : Math.sin(i)) * f;
      }
      const k = Math.min(1, dt * 9);
      a.vx += (wx - a.vx) * k; a.vz += (wz - a.vz) * k;
      const px = a.x, pz = a.z;
      a.x += a.vx * dt; a.z += a.vz * dt;
      if (!this.flies) this.nav.pushOut(a);       // set by Battle.add
      const v = dt > 0 ? Math.hypot(a.x - px, a.z - pz) / dt : 0;
      this.animate(a, v, top, dt);
      if (v > top * 0.1 || way) moving++;
      // looks where it goes; with its regiment when in its place
      let hx = this.dx, hz = this.dz;
      if (v > top * 0.35 && (d > gap * 0.8 || !marching)) { hx = a.vx / v; hz = a.vz / v; } else if (marching || (fighting && a.foe) || a.anim === "ranged") { hx = a.fx; hz = a.fz; }
      const t = Math.min(1, dt * 8);
      a.hx += (hx - a.hx) * t; a.hz += (hz - a.hz) * t;
    });
    if (this.state === "form") {
      this.waited = moving ? this.waited : this.waited + dt;
      if (this.waited > 0.3) this.state = "stand";
    }
  }

  // Where a soldier heads for now: his place, or, when boxes stand between (the tail of a
  // column behind a gate its head has passed), the next corner of his own way to it. Looked
  // at now and then, one search a step at most.
  heading(a, dt) {
    if (this.flies) return null;
    a.look = (a.look === undefined ? Math.random() * 0.4 : a.look) - dt;
    if (a.look < 0 && !this.searched) {
      a.look = 0.4;
      a.way = null;
      if (this.nav.lineRoom([a.x, a.z], [a.tx, a.tz]) <= 0) {
        this.searched = true;
        a.way = this.nav.path([a.x, a.z], [a.tx, a.tz], 0.5);
        if (a.way) a.way.shift();
      }
    }
    if (!a.way) return null;
    while (a.way.length && Math.hypot(a.way[0][0] - a.x, a.way[0][1] - a.z) < 0.35) a.way.shift();
    return a.way[0] || null;
  }

  // wait -> prewalk -> walk ... -> postwalk -> wait; a bored soldier fidgets (not in step)
  animate(a, v, top, dt) {
    const go = (anim) => this.play(a, anim);
    a.since += dt;
    a.still = v > top * 0.12 ? 0 : a.still + dt;
    const ended = (s) => a.since >= this.length(s, a.unit);
    if (Regiment.busy(a)) { if (a.anim !== "die" && ended(a.anim)) go("wait"); return; }
    if (a.anim === "wait" || a.anim === "fidget") {
      if (v > top * 0.25) return go("prewalk");
      if (a.anim === "fidget" && ended("fidget")) { go("wait"); a.fidget = 8 + Math.random() * 20; }
      else if (a.anim === "wait" && this.look.loose && (a.fidget -= dt) < 0) go("fidget");
    } else if (a.anim === "prewalk") { if (ended("prewalk")) go("walk"); }
    else if (a.anim === "walk") { if (a.still > 0.12) go("postwalk"); }
    else if (ended("postwalk")) go(v > top * 0.25 ? "walk" : "wait");
  }

  play(a, anim) { a.anim = anim; a.since = 0; }
  // a blow, a flinch or a fall: played to its end, the man stays where he is
  static busy(a) { return a.anim.startsWith("melee") || a.anim === "ranged" || a.anim === "cast_spell" || a.anim === "flinch" || a.anim === "die"; }

  // Seconds a frame, as the game at its animation speed 150, the walk quicker with the pace;
  // of a state played once; and until a blow lands.
  // unit: of a hero, whose pictures are his own
  period(state, unit = this.unit) {
    const st = unit && unit.states[state];
    return 100 / ((st ? st.fps : 9) * 150) / (state.endsWith("walk") ? this.look.pace : 1);
  }
  frames(state, unit = this.unit) { const st = unit && unit.states[state]; return st ? st.dirs.e.frames.length : state.endsWith("e") ? 9 : 2; }
  length(state, unit = this.unit) { return this.frames(state, unit) * this.period(state, unit); }
  hitTime(state, unit = this.unit) {
    const st = unit && unit.states[state];
    return Math.max(1, Math.min(st ? st.hit : 4, this.frames(state, unit) - 1)) * this.period(state, unit);
  }

  // which of the six pictured directions a soldier shows to a camera whose right and near
  // sides on the ground are the unit vectors r and n ([x, z]): 0 e, 1 se, 2 sw, 3 w, 4 nw, 5 ne
  static direction(a, r, n) {
    const t = Math.atan2(a.hx * n[0] + a.hz * n[1], a.hx * r[0] + a.hz * r[1]);
    const off = (d) => Math.abs(Math.atan2(Math.sin(t - d * SEXTANT), Math.cos(t - d * SEXTANT)));
    if (a.dir < 0 || off(a.dir) > SEXTANT * 0.62) a.dir = ((Math.round(t / SEXTANT) % 6) + 6) % 6;
    return a.dir;
  }
}
