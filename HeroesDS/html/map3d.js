// Readers of the 3DS political map files (docs/FORMATS.md: "map3d.bin + kafle mapy"),
// made by tools/make_m3.py: the same files the 3DS reads from romfs.
"use strict";

async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

function cstr(bytes, off, len) {
  let e = off;
  while (e < off + len && bytes[e]) e++;
  return new TextDecoder().decode(bytes.subarray(off, e));
}

// map3d.bin version 6
function parseMap3d(buf) {
  const b = new Uint8Array(buf), d = new DataView(buf);
  if (cstr(b, 0, 4) !== "HM3D") throw new Error("map3d.bin: not HM3D");
  const h = {
    version: d.getUint16(4, true), nregions: d.getUint16(6, true), nland: d.getUint16(8, true),
    nfactions: d.getUint16(10, true), nverts: d.getUint32(12, true), nidx: d.getUint32(16, true),
    tex: d.getUint32(20, true), world: d.getFloat32(24, true), tiles: d.getUint16(28, true),
    ncounties: d.getUint16(30, true),
  };
  if (h.version !== 6) throw new Error("map3d.bin: version " + h.version + ", expected 6");
  let p = 32;
  const factions = [];
  for (let f = 0; f < h.nfactions; f++, p += 20)
    factions.push({ r: b[p], g: b[p + 1], b: b[p + 2], name: cstr(b, p + 4, 16) });
  const regions = [];
  for (let r = 0; r < h.nregions; r++, p += 80) {
    regions.push({
      id: d.getInt16(p, true), kind: d.getInt8(p + 2), owner: d.getInt8(p + 3), nneigh: b[p + 4],
      name: cstr(b, p + 8, 24), cx: d.getFloat32(p + 32, true), cz: d.getFloat32(p + 36, true),
      x0: d.getFloat32(p + 40, true), z0: d.getFloat32(p + 44, true),
      x1: d.getFloat32(p + 48, true), z1: d.getFloat32(p + 52, true),
    });
  }
  const counties = [];
  for (let c = 0; c < h.ncounties; c++, p += 52) {
    counties.push({
      region: d.getUint16(p, true), name: cstr(b, p + 4, 20),
      cx: d.getFloat32(p + 24, true), cz: d.getFloat32(p + 28, true), vcount: d.getUint32(p + 36, true),
    });
  }
  const byId = new Map();
  regions.forEach((r, i) => { if (r.id >= 0) byId.set(r.id, i); });
  for (const r of regions) {
    r.neigh = [];
    for (let k = 0; k < r.nneigh; k++, p += 2) r.neigh.push(d.getInt16(p, true));
  }
  return { h, factions, regions, counties, byId };
}

// where flat pixel (row, col) of a size x size picture sits in a 3DS texture
// (8x8 tiles from the bottom row up, Morton order inside a tile; make_m3.py tile_order)
function tileOrder(size) {
  const idx = new Uint32Array(size * size);
  for (let y = 0; y < size; y++) {
    const yf = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const tile = (yf >> 3) * (size >> 3) + (x >> 3);
      const xs = x & 7, ys = yf & 7;
      const m = (xs & 1) | ((ys & 1) << 1) | ((xs & 2) << 1) | ((ys & 2) << 2) | ((xs & 4) << 2) | ((ys & 4) << 3);
      idx[y * size + x] = tile * 64 + m;
    }
  }
  return idx;
}

// overview.bin / tiles/<i>_<j>.bin (HT01): level 0 only -> { paper: Uint16 RGB565, ids: Uint16 county }
async function parseTile(buf, size, order) {
  const b = new Uint8Array(buf), d = new DataView(buf);
  if (cstr(b, 0, 4) !== "HT01") throw new Error("tile: not HT01");
  let p = 4;
  const parts = [];
  for (let k = 0; k < 2; k++) {
    const packed = d.getUint32(p + 4, true);
    const raw = await inflate(b.subarray(p + 8, p + 8 + packed));
    parts.push(new Uint16Array(raw.buffer, 0, size * size));
    p += 8 + packed + ((4 - packed % 4) % 4);
  }
  const paper = new Uint16Array(size * size), ids = new Uint16Array(size * size);
  for (let k = 0; k < size * size; k++) {
    paper[k] = parts[0][order[k]];
    ids[k] = parts[1][order[k]];
  }
  return { paper, ids };
}
