// The battle in turns on hexes (html/starcie.html, mode "hexes"): one regiment, one hex, its
// front to one of the six sides. The three hexes before it are its front, the two behind them
// its flanks, the last one its rear. The men still walk, strike and shoot one by one
// (battle.js); the hexes say who may go where, and from where he strikes.
//
// - the ground costs what it does in Heroes IV (h4map.js, GROUND_COST), forest and a steep climb
//   a point more; who steps before a foe stops;
// - a run of two hexes is a charge; pikes that did not move stop one from the front;
// - the struck regiment strikes back once a round, then turns to face who struck it;
// - a dragon's fire reaches the hex behind the one it strikes, whoever stands there;
// - bandits (creature.sneaks) who end their turn in a forest with no foe beside them are hidden (mix.ambush): the other side
//   does not know where it is, only where it went in. Who walks next to it finds it and stops.
//   Its next blow or shot is an ambush: harder, frightening and not answered. The computer
//   plays by the same rules, and looks for the hidden where it saw them last;
// - a shooter with a foe beside it cannot shoot; forest covers from missiles.
"use strict";

const HEXES = {
  cells: 7,                                       // of Heroes IV in a hex: moves and ranges are divided by it
  move: 3, flight: 4, steep: 30,                  // points a turn; H4 height units between two middles
  ground: 1, wood: 1, climb: 1,                   // how much of the terrain's cost counts; more for a forest, for a climb
  run: 2,                                         // hexes to a charge
  shoot: { crossbowman: 5, orc: 2 },
  higher: 25, highest: 60,                        // one and two hexes further from so much higher
  cover: 0.6,                                     // of a missile's harm in a forest
  ambush: 1.5,
};
// neighbours by the side: e, se, sw, w, nw, ne -- [even row, odd row]
const HEX_STEPS = [[[1, 0], [1, 0]], [[0, 1], [1, 1]], [[-1, 1], [0, 1]], [[-1, 0], [-1, 0]], [[-1, -1], [0, -1]], [[0, -1], [1, -1]]];
const HEX_WAYS = [0, 1, 2, 3, 4, 5].map((d) => {  // the same as vectors on the ground
  const u = Math.cos(d * Math.PI / 3), v = Math.sin(d * Math.PI / 3);
  return [(v + u) / Math.SQRT2, (v - u) / Math.SQRT2];
});
const hexFiles = (count) => (count < 2 ? 1 : count < 5 ? 2 : Math.max(3, Math.ceil(Math.sqrt(count * 1.5))));
// size: of the men, times their bulk (Regiment.gap)
const hexWidth = (count, size) => size * (hexFiles(count) * 1.3 + 0.6);

// A piece of the hex grid, cols x rows, where a battle is fought. Hexes are numbered y * grid.cols + x.
class HexBoard {
  constructor(nav, grid, x0, y0, cols, rows) {
    Object.assign(this, { nav, grid, x0, y0, cols, rows });
    this.kinds = new Uint8Array(grid.kinds.length);
    for (let y = y0; y < y0 + rows; y++) for (let x = x0; x < x0 + cols; x++) this.kinds[y * grid.cols + x] = grid.kinds[y * grid.cols + x];
  }

  // the place near (wx, wz) with a few obstacles but both ends free
  static choose(nav, grid, cols, rows, wx, wz) {
    const here = grid.find(wx, wz) || [grid.cols >> 1, grid.rows >> 1];
    let best = null;
    for (let y0 = 0; y0 + rows <= grid.rows; y0++) for (let x0 = 0; x0 + cols <= grid.cols; x0++) {
      const far = Math.hypot(x0 + cols / 2 - here[0], y0 + rows / 2 - here[1]);
      if (far > 12) continue;
      let shut = 0, bad = far * 0.5;
      for (let y = y0; y < y0 + rows; y++) for (let x = x0; x < x0 + cols; x++) {
        const k = grid.kinds[y * grid.cols + x], closed = k === HEX.water || k === HEX.blocked;
        if (k === HEX.out) bad += 5;
        if (closed) { shut++; if (x < x0 + 3 || x >= x0 + cols - 2) bad += 3; }
      }
      bad += Math.abs(shut - 6) * 0.6;
      if (!best || bad < best.bad) best = { bad, x0, y0 };
    }
    if (!best) throw new Error("Na tej mapie nie ma miejsca na heksy tej wielkości.");
    return new HexBoard(nav, grid, best.x0, best.y0, cols, rows);
  }

  // its terrain (HexGrid.ground), worked out once
  ground(i) {
    this.grounds = this.grounds || new Map();
    if (!this.grounds.has(i)) this.grounds.set(i, this.grid.ground(...this.xy(i)));
    return this.grounds.get(i);
  }
  index(x, y) { return (this.y0 + y) * this.grid.cols + this.x0 + x; }
  xy(i) { return [i % this.grid.cols, Math.floor(i / this.grid.cols)]; }
  centre(i) { return this.grid.centre(...this.xy(i)); }
  height(i) { return this.nav.map.heightAt(...this.centre(i)); }
  at(wx, wz) { const h = this.grid.find(wx, wz), i = h && h[1] * this.grid.cols + h[0]; return h && this.kinds[i] ? i : -1; }
  open(i) {
    if (!(this.kinds[i] >= HEX.open && this.kinds[i] <= HEX.forest)) return false;
    return this.nav.room(...this.centre(i)) > 0.3;
  }

  next(i, dir) {
    const [x, y] = this.xy(i), [dx, dy] = HEX_STEPS[(dir + 6) % 6][y & 1], X = x + dx, Y = y + dy;
    return X < this.x0 || Y < this.y0 || X >= this.x0 + this.cols || Y >= this.y0 + this.rows ? -1 : Y * this.grid.cols + X;
  }
  around(i) { return [0, 1, 2, 3, 4, 5].map((d) => this.next(i, d)).filter((j) => j >= 0); }

  far(a, b) {
    const [x, y] = this.xy(a), [u, w] = this.xy(b);
    const q = x - (y - (y & 1)) / 2 - (u - (w - (w & 1)) / 2), r = y - w;
    return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
  }
  // the side (0-5) of a that looks at b
  dir(a, b) {
    const p = this.centre(a), q = this.centre(b), dx = q[0] - p[0], dz = q[1] - p[1];
    const t = Math.atan2((dx + dz) / Math.SQRT2, (dx - dz) / Math.SQRT2);
    return (Math.round(t / (Math.PI / 3)) + 6) % 6;
  }
}

// Ranges in hexes instead of a way on the ground.
class HexShots extends Shots {
  loaded(r) { return !this.battle.under(r, "unshot") && super.loaded(r); }       // spells.js
  hexes(r, q) { return this.battle.board.far(r.hex, q.hex); }
  reach(r, a, b) {
    if (this.battle.mix.shooting === "h4") return 99;
    const up = this.battle.tactics ? this.battle.board.height(a) - this.battle.board.height(b) : 0;
    return (r.creature.shoot ? r.creature.hexes ?? HEXES.shoot[r.kind] : HERO.range) + (up >= HEXES.highest ? 2 : up >= HEXES.higher ? 1 : up <= -HEXES.higher ? -1 : 0);
  }
  look(r, q) {
    const { board } = this.battle;
    if (!this.loaded(r) || !q.soldiers.length || this.battle.unseen(q, r.side)) return null;
    if (this.battle.foesBeside(r.hex, r.side).length || this.battle.forbids(r, q)) return null;
    if (board.far(r.hex, q.hex) > this.reach(r, r.hex, q.hex)) return "far";
    return this.blocked(r, board.centre(r.hex), board.centre(q.hex)) ? "hill" : "ready";
  }
}

class HexBattle extends TurnBattle {
  constructor(nav, board, even, tactics, morale) {
    super(nav, even, tactics, morale);
    this.board = board;
    this.shots = new HexShots(this);
  }

  // a regiment as it should be for a hex: new Regiment(...) with HexBattle.look
  put(r, side, creature, hex, dir) {
    this.add(r, side, creature);
    r.hex = hex; r.dir = dir;
  }

  at(i) { return this.regiments.find((r) => r.hex === i && r.soldiers.length); }
  foesBeside(i, side) { return this.standing(1 - side).filter((q) => this.board.far(i, q.hex) === 1); }

  // ---- hidden in a forest. hidden: not seen by the foes; trap: its blow this turn is an ambush;
  // last: the hex where it was seen last
  unseen(q, side) { return q.side !== side && !!q.hidden; }
  hides(r, hex = r.hex) { return this.mix.ambush === "ours" && !!r.creature.sneaks && this.board.kinds[hex] === HEX.forest; }
  bonus(r, ranged) { return super.bonus(r, ranged) * (r === this.current && r.trap ? HEXES.ambush : 1); }
  apart(r, q) { return this.board.far(r.hex, q.hex) <= HERO.near; }
  reveal(q) { if (q.hidden) { q.hidden = false; this.events.push({ kind: "tactic", r: q, name: "found" }); } }
  lurkers(hex, side) { return this.foesBeside(hex, side).filter((q) => q.hidden); }
  // r's turn is over
  ended(r) {
    this.wane(r);                                 // spells.js
    const hide = !this.loud && !r.routing && r.soldiers.length > 0 && this.hides(r) && !this.foesBeside(r.hex, r.side).length;
    if (hide && !r.hidden) { r.last = r.entered ?? r.hex; this.events.push({ kind: "tactic", r, name: "hide" }); }
    r.hidden = r.trap = hide; r.entered = null;
  }
  next() {
    if (this.current && !this.waited) this.ended(this.current);
    // nobody left but those the other side has charmed: they come to
    for (const side of [0, 1]) if (!this.standing(side).length) for (const q of this.regiments) if (q.own === side && q.soldiers.length) for (const k of [...q.charms.keys()]) if (SPELLS[k].rules) this.uncharm(q, k);
    this.waited = this.loud = false; this.found = null;
    super.next();
    const r = this.current, near = this.phase === "order" ? this.lurkers(r.hex, r.side) : [];
    if (near.length) { near.forEach((q) => this.reveal(q)); this.reachable = this.field(r); }
    if (this.phase === "order") this.dawn(r);      // spells.js
  }
  numb(r) { return this.under(r, "held"); }
  wait(r) { this.waited = true; const done = super.wait(r); this.waited = false; return done; }
  begin(phase) {
    super.begin(phase);
    if (phase !== "flee") for (const k of [...(this.current.charms || new Map()).keys()]) if (SPELLS[k].safe) this.uncharm(this.current, k);       // out of the sanctuary
    if (phase !== "strike" && phase !== "shoot") return;
    const r = this.current, q = this.target, behind = phase === "strike" && r.creature.breath && this.beyond(r, q);
    this.loud = true; r.hidden = q.hidden = q.trap = false; r.lurk = 0;
    if (behind) this.reveal(behind);
    if (r.trap) { this.events.push({ kind: "tactic", r, name: "ambush" }); this.scare(q, MORALE.ambush); }
  }
  // the foes of a side by what it knows: { hex } of the hidden ones is where they went in, until
  // somebody has looked there
  known(r) {
    return this.standing(1 - r.side).map((q) => (q.hidden && this.board.far(r.hex, q.last) > 1 ? { hex: q.last } : q));
  }

  // spells.js: what a blow does besides, whom a spell keeps alive or wakes
  clash() { const r = this.current, q = this.target; r.taken = q.taken = 0; this.pair = { r, q, melee: true }; super.clash(); }
  shootAt(r, q) { r.taken = q.taken = 0; this.pair = { r, q, melee: false }; super.shootAt(r, q); }
  after() { const p = this.pair; this.pair = null; if (p) this.riders(p); super.after(); }
  fall(b) {
    const q = b.r, angel = q.charms && q.charms.get("guardian angel");
    if (angel) {
      b.hp = q.creature.hp;
      if (--angel.power <= 0) this.uncharm(q, "guardian angel");
      this.events.push({ kind: "tactic", r: q, name: "angel" });
      return;
    }
    this.roused(q);
    super.fall(b);
  }
  flinch(b, missile) { this.roused(b.r); super.flinch(b, missile); }
  roused(q) { if (q.charms) for (const k of [...q.charms.keys()]) if (SPELLS[k].wakes) this.uncharm(q, k); }

  // ---- ground
  groundCost(r, hex) {
    if (this.under(r, "treads")) return 1;
    if (this.board.sand && this.board.sand.has(hex)) return 99;       // quicksand: one hex a turn
    const t = this.board.ground(hex);
    return HOME[r.creature.alignment] === t ? 1 : 1 + ((GROUND_COST[t] || 1) - 1) * HEXES.ground;
  }
  cost(i, j, r) {
    return this.groundCost(r, j) + (this.board.kinds[j] === HEX.forest ? HEXES.wood : 0) + (this.board.height(j) - this.board.height(i) > HEXES.steep ? HEXES.climb : 0);
  }
  // a hex a standing foe of `side` looks at
  watched(i, side) {
    return this.foesBeside(i, side).some((q) => !q.hidden && this.sideOf(i, q) === "front");
  }
  // hexes in reach: Map hex -> { cost, from, steps }
  field(r, points = r.creature.move ?? HEXES.move, free = false) {
    const taken = (i) => { const p = this.at(i); return p && (free || !this.unseen(p, r.side)); };
    if (r.creature.fly) return this.airborne(r, points, taken);
    const out = new Map([[r.hex, { cost: 0, from: -1, steps: 0 }]]), open = [r.hex];
    while (open.length) {
      open.sort((a, b) => out.get(b).cost - out.get(a).cost);
      const i = open.pop(), h = out.get(i);
      if (i !== r.hex && !free && this.watched(i, r.side)) continue;
      for (const j of this.board.around(i)) {
        if (!this.board.open(j) || taken(j)) continue;
        // always one hex at least, whatever the ground
        const cost = h.cost + this.cost(i, j, r);
        if ((cost > points && !(i === r.hex && points >= 1)) || (out.has(j) && out.get(j).cost <= cost)) continue;
        out.set(j, { cost, from: i, steps: h.steps + 1 });
        if (!open.includes(j)) open.push(j);
      }
    }
    return out;
  }
  // over everything, down on an open hex
  airborne(r, points, taken) {
    const all = new Map([[r.hex, { cost: 0, from: -1, steps: 0 }]]), list = [r.hex];
    for (const i of list) for (const j of this.board.around(i)) if (!all.has(j) && this.board.kinds[j]) {
      const n = all.get(i).steps + 1;
      if (n <= points) { all.set(j, { cost: n, from: i, steps: n }); list.push(j); }
    }
    const out = new Map([...all].filter(([i]) => i === r.hex || (this.board.open(i) && !taken(i))));
    out.over = all;                               // the way there, for go()
    return out;
  }
  // how far every hex is from a hex, others' places left out
  ways(to) {
    const out = new Map([[to, 0]]), list = [to];
    for (const i of list) for (const j of this.board.around(i)) if (!out.has(j) && this.board.open(j)) { out.set(j, out.get(i) + 1); list.push(j); }
    return out;
  }

  // ---- who stands how
  sideOf(hex, q) {
    const c = this.board.centre(q.hex), p = this.board.centre(hex), d = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1;
    const t = ((p[0] - c[0]) * HEX_WAYS[q.dir][0] + (p[1] - c[1]) * HEX_WAYS[q.dir][1]) / d;
    return t > 0.25 ? "front" : t > -0.8 ? "flank" : "rear";
  }
  side(r, q) { return this.sideOf(r.hex, q); }
  // the regiment right behind q, seen from r (or from a hex it would strike from)
  beyond(r, q, hex = r.hex) {
    const i = this.board.next(q.hex, this.board.dir(hex, q.hex)), p = i >= 0 && this.at(i);
    return p && p !== r ? p : null;
  }

  // the hexes to strike q from, with what each is worth, the best first
  seats(r, q) {
    if (this.unseen(q, r.side) || this.forbids(r, q)) return [];
    const reach = this.phase === "order" && r === this.current ? this.reachable : this.field(r);
    return this.board.around(q.hex).filter((i) => i === r.hex || reach.has(i)).map((hex) => this.judge(r, q, hex, reach.get(hex).steps)).sort((a, b) => b.all - a.all);
  }
  judge(r, q, hex, steps) {
    if (!this.tactics) return { hex, side: "front", height: 1, charge: false, all: 1 - steps * 0.01 };
    const side = this.sideOf(hex, q), height = this.height(this.board.centre(hex), this.board.centre(q.hex));
    const charge = steps < HEXES.run ? false : q.creature.brace && side === "front" ? "stopped" : true;
    return { hex, side, height, charge, all: (TACTICS[side] || 1) * height * (charge === true ? 1.3 : charge ? 0.6 : 1) };
  }
  canStrike(q) { return this.seats(this.current, q).length > 0; }
  odds(r, q) { return this.seats(r, q)[0] || this.judge(r, q, r.hex, 0); }

  turn(r, dir) {
    r.dir = dir; [r.dx, r.dz] = HEX_WAYS[dir];
    [r.x, r.z] = this.board.centre(r.hex);
    r.form();
  }
  nearest(r) { return this.known(r).sort((a, b) => this.board.far(r.hex, a.hex) - this.board.far(r.hex, b.hex))[0]; }
  watch(r) { const q = this.nearest(r); if (q) this.turn(r, this.board.dir(r.hex, q.hex)); }
  face(r, q) {                                    // shooting
    if (this.side(q, r) !== "front") this.turn(r, this.board.dir(r.hex, q.hex));
  }

  // ---- orders
  go(r, hex, field) {
    const path = [], ways = field.over || field, wood = (i) => this.board.kinds[i] === HEX.forest;
    for (let i = hex; i >= 0; i = ways.get(i).from) path.unshift(i);
    if (this.phase === "order") {
      // somebody hidden on the way: it ends there
      const free = (i) => i === r.hex || (this.board.open(i) && !this.at(i));
      let end = path.length - 1;
      if (r.creature.fly) while (!free(path[end])) end--;
      else { const i = path.findIndex((h, n) => n && this.lurkers(h, r.side).length); if (i > 0) end = i; }
      if (end < path.length - 1) { path.length = end + 1; hex = path[end]; this.target = null; }
      this.found = this.lurkers(hex, r.side);
    }
    if (!path.every(wood)) r.hidden = false;
    let i = path.length - 1;
    while (i > 0 && wood(path[i - 1])) i--;
    r.entered = path[i];
    const points = path.map((h) => this.board.centre(h));
    points[0] = this.centre(r).slice();
    if (points.length < 2) points.push(this.board.centre(hex));
    r.steps = ways.get(hex).steps; r.hex = hex;
    r.follow(points);
  }
  // dir: the side to look at there; without one, at the nearest foe
  march(r, x, z, dir = null) {
    const i = this.board.at(x, z);
    if (this.phase !== "order" || r !== this.current || i < 0 || i === r.hex || !this.reachable.has(i)) return false;
    this.go(r, i, this.reachable);
    this.heading = dir;
    this.begin("move");
    return true;
  }
  // in place, free, as often as one likes
  rotate(r, dir) {
    if (this.phase !== "order" || r !== this.current) return false;
    if (dir !== r.dir) this.turn(r, dir);
    return true;
  }
  // seat: the hex to strike from; without one the best.
  // how: "melee" or "shoot", or what suits the regiment
  attack(r, prey, seat, how) {
    if (this.phase !== "order" || r !== this.current) return false;
    const seats = this.seats(r, prey), from = (seats.find((s) => s.hex === seat) || seats[0] || {}).hex;
    if (how === "shoot") return this.throws(r, prey);
    if (how !== "melee" && (r.creature.shy || from === undefined) && this.throws(r, prey)) return true;
    if (from === undefined) return how !== "melee" && this.approach(r, [prey]);
    this.target = prey;
    if (from === r.hex) { r.steps = 0; this.meet(); return true; }
    this.go(r, from, this.reachable);
    this.begin("move");
    return true;
  }
  throws(r, prey) {
    if (this.shots.look(r, prey) !== "ready") return false;
    this.target = prey;
    this.shootAt(r, prey);
    return true;
  }
  approach(r, foes) {
    const wood = (r.lurk || 0) < 3 ? 1.3 : 0;     // rather through a wood, and it may stay there for some turns
    // a hero goes behind his army, not before it
    const front = foes.length && r.hero ? Math.min(...this.standing(r.side).filter((p) => p !== r).map((p) => Math.min(...foes.map((q) => this.board.far(p.hex, q.hex))))) : 0;
    const ahead = (i) => (front < Infinity && front && Math.min(...foes.map((q) => this.board.far(i, q.hex))) <= front ? 4 : 0);
    let best = null;
    for (const q of foes) {
      const ways = this.ways(q.hex);
      for (const [i, h] of this.reachable) {
        const d = ways.has(i) ? ways.get(i) + h.cost * 0.01 - (this.hides(r, i) ? wood : 0) + ahead(i) : Infinity;
        if (d < Infinity && (!best || d < best.d)) best = { d, i };
      }
    }
    if (best && best.i === r.hex) r.lurk = (r.lurk || 0) + 1;
    if (!best || best.i === r.hex) return false;
    this.go(r, best.i, this.reachable);
    this.heading = null;
    this.begin("move");
    return true;
  }
  defend(r) {
    if (this.phase !== "order" || r !== this.current) return false;
    if (this.computer[r.side]) this.watch(r);                   // the player's keep the front they were given
    return super.defend(r);
  }

  // at the foe's side: turned to him, and the exchange
  meet() {
    const r = this.current, q = this.target;
    r.dir = this.board.dir(r.hex, q.hex); [r.dx, r.dz] = HEX_WAYS[r.dir];
    r.run = r.steps >= HEXES.run ? 99 : 1; q.run = 0;
    this.clash();
  }

  settle(r, other) {
    if (!r.soldiers.length) { r.state = "stand"; return; }
    for (const a of r.crew) a.blows = 0;
    this.turn(r, other.soldiers.length ? this.board.dir(r.hex, other.hex) : r.dir);
  }

  // ---- running away
  canRally(r) {
    return !r.rallied && r.soldiers.length >= r.began * MORALE.men && this.standing(r.side).length > 0 &&
      this.standing(1 - r.side).every((q) => this.board.far(r.hex, q.hex) > 2);
  }
  rally(r) { super.rally(r); r.flights = 0; this.watch(r); }
  run(list) {
    this.runners = list; this.begin("flee");
    for (const r of list) {
      r.hidden = r.trap = false;
      r.flights = (r.flights || 0) + 1;
      const field = this.field(r, HEXES.flight, true), foes = this.standing(1 - r.side);
      const safe = (i) => Math.min(...foes.map((q) => this.board.far(i, q.hex))) * 2 + foes.reduce((n, q) => n + this.board.far(i, q.hex), 0) / (foes.length || 1);
      const to = [...field.keys()].sort((a, b) => safe(b) - safe(a))[0];
      r.ownPace = r.look.pace;
      if (to !== r.hex) { r.look.pace *= 1.6; this.go(r, to, field); }
    }
  }

  decide(alive, dt) {
    const r = this.current, q = this.target;
    if (this.phase === "cast") { this.casting(dt); return; }
    if (this.phase === "held") { this.holding(dt); return; }
    if (this.phase !== "move" && this.phase !== "flee") { super.decide(alive, dt); return; }
    this.time += dt;
    if (this.phase === "move") {
      if (r.state === "march" && this.time < 25) return;
      if (this.found && this.found.length) {
        const f = this.found[0];
        this.found.forEach((p) => this.reveal(p));
        this.deeds[this.deeds.length - 1].found = f; this.found = null;
        if (!q) this.heading = this.board.dir(r.hex, f.hex);
      }
      if (q && q.soldiers.length) { this.meet(); return; }
      if (!this.turned) { this.turned = true; if (this.heading === null) this.watch(r); else this.turn(r, this.heading); return; }
      if (r.state === "stand" || this.time > 28) { this.turned = false; this.next(); }
      return;
    }
    const on = this.runners.filter((p) => p.soldiers.length);
    if (on.some((p) => p.state === "march" || p.state === "form") && this.time < 20) return;
    for (const p of on) {
      p.look.pace = p.ownPace;
      p.dir = this.board.dir(...(this.nearest(p) ? [this.nearest(p).hex, p.hex] : [p.hex, p.hex]));   // its back to them
      this.turn(p, p.dir);
    }
    this.next();
  }

  // r: who shoots; smoke on the way takes half
  cover(q, r = null) { return (this.board.kinds[q.hex] === HEX.forest ? HEXES.cover : 1) * (r && this.smoky(r.hex, q.hex) ? 0.5 : 1); }
  smoky(a, b) {
    if (!this.board.smoke) return false;
    const p = this.board.centre(a), q = this.board.centre(b), n = this.board.far(a, b) * 3;
    for (let i = 0; i <= n; i++) if (this.board.smoke.has(this.board.at(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n))) return true;
    return false;
  }
  hurt(b, r, from, dmg, missile, more = 1, who = r.creature) {
    super.hurt(b, r, from, dmg, missile, more * (missile ? this.cover(b.r, r) : 1), who);
  }

  // the computer's order: the best blow or shot there is, otherwise nearer
  think(r) {
    const foes = this.standing(1 - r.side).filter((q) => !q.hidden);
    let best = null;
    for (const q of foes) {
      // a hero few men guard is worth more than they are
      const weak = Math.sqrt(30 / Math.max(q.hero ? 12 : 1, q.soldiers.length)) * (this.morale && q.morale < 40 ? 1.4 : 1) * (q.hero ? 1.3 : 1);
      const open = (side) => (q.hero && side !== "front" ? 1.25 : 1);
      const take = (score, act) => { if (!best || score > best.score) best = { score, act }; };
      if (this.shots.look(r, q) === "ready")
        // who also fights throws rather than strike from the front without a charge: nobody strikes back
        take((TACTICS[this.side(r, q)] || 1) * open(this.side(r, q)) * (r.creature.shy ? 1.3 : q.answered || this.mix.shotback === "h4" ? 0.8 : 1.15) * weak / this.shots.divisor(r, q), () => this.throws(r, q));
      // fire: rather where it burns two foes, not where it burns a friend
      const fire = (s) => { const p = r.creature.breath && this.beyond(r, q, s.hex); return !p || p.creature.fireproof ? 1 : p.side === r.side ? 0.5 : 1.7; };
      const s = this.seats(r, q).map((p) => ({ ...p, all: p.all * fire(p) * open(p.side) })).sort((a, b) => b.all - a.all)[0];
      if (s) take(s.all * weak * (q.answered ? 1.3 : 1) * (r.creature.shy ? 0.3 : 1), () => this.attack(r, q, s.hex));
    }
    const magic = this.bestSpell(r);              // spells.js
    if (magic && magic.score > (best ? best.score : 0.3)) best = { score: magic.score, act: () => this.cast(r, magic.key, magic.hex) };
    if (best && best.act()) return;
    // hidden and somebody is coming: it waits for him, not for ever
    const near = foes.length && Math.min(...foes.map((q) => this.board.far(r.hex, q.hex)));
    if (r.hidden && near && near <= (r.creature.move ?? HEXES.move) + 3 && (r.lurk = (r.lurk || 0) + 1) <= 2) { this.defend(r); return; }
    if (!r.alone || (r.creature.shy && this.foesBeside(r.hex, r.side).length) || !this.approach(r, this.known(r))) this.defend(r);
  }

  // what to paint on the hexes: HexBoard.kinds with a mark in the upper half of each byte.
  // 1 in reach, 2 to strike, 3 to shoot at, 4 the one whose turn it is, 5 the hex chosen,
  // 6 others to strike from
  marks(r, chosen = -1, seats = null) {
    const out = this.board.kinds.slice(), mark = (i, m) => { out[i] = (out[i] & 15) | m << 4; };
    if (this.current && this.current.soldiers.length) mark(this.current.hex, 4);
    if (!r) return out;
    for (const i of this.reachable.keys()) if (i !== r.hex) mark(i, 1);
    for (const q of this.foes(r)) if (!q.routing && !q.hidden) {
      if (this.shots.look(r, q) === "ready") mark(q.hex, 3); else if (this.seats(r, q).length) mark(q.hex, 2);
    }
    for (const s of seats || []) mark(s.hex, 6);
    if (chosen >= 0) mark(chosen, 5);
    return out;
  }
}
