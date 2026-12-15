// A Heroes IV map in the browser (data: tools/make_web_terrain.py) and the hexes of a battle
// laid over it. World: cell (row, column) covers x = column..column+1, z = row..row+1.
"use strict";

const TERRAIN_PL = ["woda", "trawa", "trudny teren", "bagno", "lawa", "śnieg", "piach", "ziemia",
  "podziemia", "rzeka", "rzeka lawy", "lodowa rzeka", "magiczne równiny", "pole życia", "zaklęta skała",
  "przeklęta ziemia", "wypalona ziemia", "magiczny ogród", "pole chwały"];
const TERRAIN_BASE = ["water", "grass", "rough", "swamp", "lava", "snow", "sand", "dirt", "subterranean"];
const TERRAIN_SINGLE = { 9: "river.water", 10: "river.lava", 11: "river.ice", 12: "magic.all", 13: "magic.life",
  14: "magic.order", 15: "magic.death", 16: "magic.chaos", 17: "magic.nature", 18: "magic.all" };
const TWO_PATCHES = new Set(["river.water", "river.lava", "river.ice", "magic.death", "magic.chaos", "magic.nature"]);
const ROAD_FILE = { 1: "road.gravel", 2: "road.dirt", 3: "road.cobblestone" };
const WET = new Set([0, 3, 9]);                   // soft shores: water, swamp, river

// hex kinds of combat/hex.lua, as codes for the shader
const HEX = { out: 0, open: 1, rough: 2, forest: 3, water: 4, blocked: 5 };
const HEX_PL = ["poza mapą", "wolny", "trudny", "las (osłona)", "woda", "zablokowany"];
// what a step costs on the terrains above: Heroes IV's, the game's manual, page 30 (rivers: as a
// swamp); nobody is slowed on the ground of his home, or on a road
const GROUND_COST = { 2: 1.25, 3: 2, 4: 1.25, 5: 1.75, 6: 1.5, 9: 2, 10: 2, 11: 2 };
const HOME = { life: 1, nature: 1, order: 5, chaos: 3, might: 2, death: 4 };

// the same choices as tools/h4mapview.py: terrain_file, overlay_set
const patchAlt = (r, c) => (Math.floor(r / 10) + Math.floor(c / 10)) % 2 + 1;

function terrainFile(t, v, r, c) {
  if (t < 9) return `${TERRAIN_BASE[t]}.${Math.min(v, 1) + 1}.${patchAlt(r, c)}`;
  const s = TERRAIN_SINGLE[t];
  return TWO_PATCHES.has(s) ? `${s}.${patchAlt(r, c)}` : s;
}

function overlaySet(base, over, r, c) {
  const n = (r * 3 + c * 5) % 3 + 1;
  if (WET.has(base) === WET.has(over)) return WET.has(over) ? `water ${Math.min(n, 2)}` : `land ${n}`;
  return WET.has(over) ? `water_to_land ${n}` : `land_to_water ${n}`;
}

class H4Map {
  constructor(data) {
    Object.assign(this, data);
    const n = this.size, mid = (n - 1) / 2, corner = new Set();
    this.at = new Map(); this.order = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
      if (Math.abs(r - mid) + Math.abs(c - mid) <= n / 2) {
        this.at.set(r * 1000 + c, this.order.length);
        this.order.push([r, c]);
        for (const k of [r * 1000 + c, r * 1000 + c + 1, (r + 1) * 1000 + c, (r + 1) * 1000 + c + 1]) corner.add(k);
      }
    this.h = new Map([...corner].sort((a, b) => a - b).map((k, i) => [k, this.heights[i]]));
    this.trees = new Set();
    for (const o of this.objects) {
      if (!/tree|forest|wood/i.test(o.name) || o.type !== "decorative") continue;
      const p = this.pictures[o.name] || { rows: 1, cols: 1 };
      for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) {
        const i = this.at.get((o.row + r) * 1000 + o.col + c);
        if (i !== undefined && this.solid[i] === "#") this.trees.add(i);
      }
    }
  }

  // what stands there but stops nobody: men walk between the trees; logs and the stones of a wood too
  soft(i) {
    if (!this.softs) {
      this.softs = new Set(this.trees);
      const near = (r, c) => { for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (this.trees.has(this.at.get((r + a) * 1000 + c + b))) return true; return false; };
      for (const o of this.objects) {
        if (o.type !== "decorative" || !(o.subtype === "log" || (o.subtype === "rock" && near(o.row, o.col)))) continue;
        const p = this.pictures[o.name] || { rows: 1, cols: 1 };
        for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) {
          const j = this.at.get((o.row + r) * 1000 + o.col + c);
          if (j !== undefined && this.solid[j] === "#") this.softs.add(j);
        }
      }
    }
    return this.softs.has(i);
  }

  corner(r, c) { return this.h.get(r * 1000 + c) || 0; }

  // brightness of a corner from the slope, as h4mapview.corner_light (sun from the right)
  light(r, c) {
    return Math.max(0.5, Math.min(1.4, 1 - (this.corner(r, c + 1) - this.corner(r, c - 1)) / 128));
  }

  cell(x, z) { return this.at.get(Math.floor(z) * 1000 + Math.floor(x)); }

  // height (H4 units) at a world point: the same two triangles as the mesh, cut from the
  // cell's left corner to the right one
  heightAt(x, z) {
    const c = Math.floor(x), r = Math.floor(z), fx = x - c, fz = z - r;
    const t = this.corner(r, c), ri = this.corner(r, c + 1), b = this.corner(r + 1, c + 1), l = this.corner(r + 1, c);
    return fx + fz <= 1 ? t + (ri - t) * fx + (l - t) * fz : b + (l - b) * (1 - fx) + (ri - b) * (1 - fz);
  }

  // the terrain of a cell (TERRAIN_PL), -1 a road
  groundAt(i) { return this.cells[i * 3 + 2] ? -1 : this.cells[i * 3]; }

  // what a point of the ground is for a battle
  kindAt(x, z) {
    const i = this.cell(x, z);
    if (i === undefined) return HEX.out;
    const s = this.solid[i];
    if (s === "~") return HEX.water;
    if (this.trees.has(i)) return HEX.forest;
    if (s === "#" || s === "!") return HEX.blocked;
    return this.groundAt(i) in GROUND_COST ? HEX.rough : HEX.open;
  }
}

// Hexes over the ground: pointy-topped odd-r rows along the screen (combat/hex.lua), u to the
// right and v towards the viewer, counted from the map's top left corner
class HexGrid {
  constructor(map, width) {
    this.map = map; this.width = width; this.step = width * Math.sqrt(3) / 2;
    const side = map.size / Math.SQRT2;
    this.u0 = -side / 2; this.v0 = side / 2;
    this.cols = Math.ceil(side / width) + 1; this.rows = Math.ceil(side / this.step) + 1;
    this.kinds = new Uint8Array(this.cols * this.rows);
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) this.kinds[y * this.cols + x] = this.judge(x, y);
    // an object smaller than a hex still takes the hex its footprint's middle is in
    for (const o of map.objects) {
      const p = map.pictures[o.name] || { rows: 1, cols: 1 };
      let solid = false, tree = false;
      for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) {
        const i = map.at.get((o.row + r) * 1000 + o.col + c);
        if (i !== undefined && "#!".includes(map.solid[i])) { solid = true; tree = tree || map.trees.has(i); }
      }
      const h = solid && this.find(o.col + p.cols / 2, o.row + p.rows / 2);
      if (h && (h[2] === HEX.open || h[2] === HEX.rough)) this.kinds[h[1] * this.cols + h[0]] = tree ? HEX.forest : HEX.blocked;
    }
  }

  centre(x, y) {
    const u = this.u0 + (x + (y & 1) / 2) * this.width, v = this.v0 + y * this.step;
    return [(v + u) / Math.SQRT2, (v - u) / Math.SQRT2];
  }

  // the terrain most of a hex has, -1 a road
  ground(x, y) {
    const [cx, cz] = this.centre(x, y), count = new Map();
    for (let i = -1; i < 6; i++) {
      const a = (i * 60 + 30) * Math.PI / 180, d = i < 0 ? 0 : this.width / Math.sqrt(3) * 0.6, u = Math.cos(a) * d, v = Math.sin(a) * d;
      const j = this.map.cell(cx + (v + u) / Math.SQRT2, cz + (v - u) / Math.SQRT2), t = j === undefined ? null : this.map.groundAt(j);
      if (t !== null) count.set(t, (count.get(t) || 0) + (i < 0 ? 2 : 1));
    }
    return count.size ? [...count].sort((a, b) => b[1] - a[1])[0][0] : 1;
  }

  // seven points: the middle (counts twice) and six more than half way to the corners; a hex
  // is closed when at least half of the weight is
  judge(x, y) {
    const [cx, cz] = this.centre(x, y), count = [0, 0, 0, 0, 0, 0];
    count[this.map.kindAt(cx, cz)] += 2;
    for (let i = 0; i < 6; i++) {
      const a = (i * 60 + 30) * Math.PI / 180, d = this.width / Math.sqrt(3) * 0.6;
      const u = Math.cos(a) * d, v = Math.sin(a) * d;
      count[this.map.kindAt(cx + (v + u) / Math.SQRT2, cz + (v - u) / Math.SQRT2)]++;
    }
    if (count[HEX.out] >= 4) return HEX.out;
    if (count[HEX.water] + count[HEX.blocked] >= 4) return count[HEX.water] >= count[HEX.blocked] ? HEX.water : HEX.blocked;
    if (count[HEX.forest] >= 2) return HEX.forest;
    return count[HEX.rough] >= 4 ? HEX.rough : HEX.open;
  }

  // the hex at a world point: [column, row, kind] or null
  find(wx, wz) {
    const u = (wx - wz) / Math.SQRT2 - this.u0, v = (wx + wz) / Math.SQRT2 - this.v0;
    const r = v / this.step, q = u / this.width - r / 2, s = -q - r;
    let rq = Math.round(q), rr = Math.round(r);
    const rs = Math.round(s), eq = Math.abs(rq - q), er = Math.abs(rr - r), es = Math.abs(rs - s);
    if (eq > er && eq > es) rq = -rr - rs; else if (er > es) rr = -rq - rs;
    const x = rq + (rr - (rr & 1)) / 2;
    return x >= 0 && rr >= 0 && x < this.cols && rr < this.rows ? [x, rr, this.kinds[rr * this.cols + x]] : null;
  }
}
