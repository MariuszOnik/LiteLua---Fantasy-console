// A Heroes IV map as real 3D ground (WebGL2): the heights are a mesh, every cell is drawn as
// the game does it -- its terrain, then other terrains and roads through transition masks --
// but the layers are put together on the GPU, so a changed cell needs no new picture.
//
// H4's view is a camera turned 45 degrees and tilted 30 without perspective: a cell is then
// 64x32 pixels and a height unit one pixel.
"use strict";

const PX = 64 / Math.SQRT2;                       // pixels of a ground unit at 100%
const H4_PITCH = Math.PI / 6, H4_YAW = Math.PI / 4;
const UP = 1 / (PX * Math.cos(H4_PITCH));         // world height of one H4 height unit
const PATCH_W = 672, PATCH_H = 176, BOX_W = 68, BOX_H = 36;   // as make_web_terrain.py

const GROUND_VS = `#version 300 es
  layout(location=0) in vec3 pos; layout(location=1) in vec2 uv; layout(location=2) in vec2 muv;
  layout(location=3) in vec4 what;                     // patch, mask set (-1 none), inverted, light
  uniform mat4 vp; out vec2 vuv, vmuv, ground; flat out vec3 vwhat; out float lum;
  void main() { vuv = uv; vmuv = muv; vwhat = what.xyz; lum = what.w; ground = pos.xz; gl_Position = vp * vec4(pos, 1.0); }`;
// the map's edge goes through the middle of its outer cells, as in the editor
const CLIP = `uniform float size;
  void clipMap(vec2 g) { if (abs(g.x - g.y) > size * 0.5 || abs(g.x + g.y - size) > size * 0.5) discard; }`;
const GROUND_FS = `#version 300 es
  precision highp float; precision highp sampler2DArray;
  in vec2 vuv, vmuv, ground; flat in vec3 vwhat; in float lum; out vec4 color;
  uniform sampler2DArray tiles, masks; ${CLIP}
  void main() {
    float a = vwhat.y >= 0.0 ? texture(masks, vec3(vmuv, max(vwhat.y, 0.0))).r : 1.0;
    vec3 c = texture(tiles, vec3(vuv, vwhat.x)).rgb;
    clipMap(ground);
    if (vwhat.z > 0.5) a = 1.0 - a;
    color = vec4(min(c * lum, 1.0), a);
  }`;
const GRID_FS = `#version 300 es
  precision highp float; precision highp usampler2D;
  in vec2 ground; out vec4 color;
  uniform usampler2D solid, hexes; uniform ivec3 show; // cells, collisions, hexes
  uniform vec4 hexGrid;                                // u0, v0, width, row step
  uniform ivec2 hexSize, hover; ${CLIP}
  void over(vec3 c, float a) {
    float o = a + color.a * (1.0 - a);
    if (o > 0.0) color = vec4((c * a + color.rgb * color.a * (1.0 - a)) / o, o);
  }
  void main() {
    vec2 w = fwidth(ground);
    vec2 p = vec2(ground.x - ground.y, ground.x + ground.y) * 0.70710678 - hexGrid.xy;
    vec2 du = vec2(dFdx(p.x), dFdy(p.x)), dv = vec2(dFdx(p.y), dFdy(p.y));
    clipMap(ground);
    color = vec4(0.0);
    if (show.y == 1 && show.z == 0) {
      uint k = texelFetch(solid, ivec2(floor(ground)), 0).r;
      if (k == 1u) over(vec3(0.05, 0.1, 0.95), 0.6);
      if (k == 2u) over(vec3(1.0, 0.0, 0.0), 0.6);
      if (k == 3u) over(vec3(1.0, 0.9, 0.0), 0.65);
    }
    if (show.x == 1) {
      vec2 d = (0.5 - abs(fract(ground) - 0.5)) / w;
      over(vec3(0.0), 0.7 * clamp(1.2 - min(d.x, d.y), 0.0, 1.0));
    }
    if (show.z == 1) {
      float r = p.y / hexGrid.w, q = p.x / hexGrid.z - r * 0.5;
      vec3 c = vec3(q, r, -q - r), n = floor(c + 0.5), e = abs(n - c);
      if (e.x > e.y && e.x > e.z) n.x = -n.y - n.z; else if (e.y > e.z) n.y = -n.x - n.z;
      ivec2 h = ivec2(int(n.x) + (int(n.y) - (int(n.y) & 1)) / 2, int(n.y));
      uint k = 0u;
      if (h.x >= 0 && h.y >= 0 && h.x < hexSize.x && h.y < hexSize.y) k = texelFetch(hexes, h, 0).r;
      if (k > 0u) {
        // distance in screen pixels to the nearest of the three pairs of sides
        vec2 m = p - vec2((n.x + n.y * 0.5) * hexGrid.z, n.y * hexGrid.w);
        float px = 1e9;
        for (int i = 0; i < 3; i++) {
          vec2 s = vec2(cos(float(i) * 1.0471976), sin(float(i) * 1.0471976));
          px = min(px, (hexGrid.z * 0.5 - abs(dot(m, s))) / max(length(du * s.x + dv * s.y), 1e-5));
        }
        // the ground keeps its own colours; what a hex is shows only with the collisions on
        if (show.y == 1) {
        if (k == 2u) over(vec3(1.0, 0.65, 0.1), 0.28);
        if (k == 3u) over(vec3(0.1, 0.6, 0.1), 0.35);
        if (k == 4u) over(vec3(0.1, 0.25, 1.0), 0.38);
        if (k == 5u) over(vec3(0.95, 0.1, 0.05), 0.42);
        }
        if (h == hover) over(vec3(1.0), 0.25);
        over(vec3(1.0, 0.97, 0.8), (k >= 4u ? 0.2 : 0.7) * clamp(1.5 - px, 0.0, 1.0));   // closed: faint
      }
    }
    if (color.a == 0.0) discard;
  }`;
// pictures: a sprite turned to the camera, its depth that of the object's front corner; a
// shadow lies on the ground, its depth pulled a little to the camera
const SPRITE_VS = `#version 300 es
  layout(location=0) in vec3 pos; layout(location=1) in vec2 uv; layout(location=2) in vec3 depthAt;
  uniform mat4 vp; out vec2 vuv;
  void main() { vuv = uv; gl_Position = vp * vec4(pos, 1.0); vec4 d = vp * vec4(depthAt, 1.0); gl_Position.z = d.z / d.w * gl_Position.w; }`;
const SPRITE_FS = `#version 300 es
  precision highp float; in vec2 vuv; out vec4 color; uniform sampler2D pic;
  void main() { color = texture(pic, vuv); if (color.a < 0.004) discard; }`;

const QUAD = [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]];

async function imagePixels(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Brak ${url} — uruchom tools/make_web_terrain.py`);
  const img = await createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const cv = document.createElement("canvas");
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, img.width, img.height);
}

class TerrainView {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = (this.gl = canvas.getContext("webgl2", { antialias: true, alpha: false }));
    if (!gl) throw new Error("Ta przeglądarka nie ma WebGL2");
    this.cam = { x: 76, z: 76, scale: 1, yaw: H4_YAW, pitch: 38 * Math.PI / 180, ortho: true };
    this.show = { cells: false, solid: false, hexes: false };
    this.hexWidth = 128 / PX; this.hover = [-1, -1];
    this.FOV = 35 * Math.PI / 180;
    this.ground = this.program(GROUND_VS, GROUND_FS);
    this.grid = this.program(GROUND_VS, GRID_FS);
    this.sprite = this.program(SPRITE_VS, SPRITE_FS);
    this.pictures = new Map();
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram(), u = {};
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  async loadTerrain(base) {
    const gl = this.gl;
    const [tiles, masks] = await Promise.all([imagePixels(base + "tiles.png"), imagePixels(base + "masks.png")]);
    const names = await (await fetch(base + "terrain.json")).json();
    const red = new Uint8Array(masks.width * masks.height);
    for (let i = 0; i < red.length; i++) red[i] = masks.data[i * 4];
    const array = (inner, format, w, h, layers, data, lod) => {
      const t = gl.createTexture(), T = gl.TEXTURE_2D_ARRAY;
      gl.bindTexture(T, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(T, 0, inner, w, h, layers, 0, format, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(T, gl.TEXTURE_MAX_LEVEL, lod);
      gl.generateMipmap(T);
      gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.tiles = array(gl.RGBA8, gl.RGBA, PATCH_W, PATCH_H, names.tiles.length, new Uint8Array(tiles.data.buffer), 4);
    this.masks = array(gl.R8, gl.RED, 10 * BOX_W, 10 * BOX_H, names.masks.length, red, 1);
    this.tileLayer = new Map(names.tiles.map((n, i) => [n, i]));
    this.maskLayer = new Map(names.masks.map((n, i) => [n, i]));
  }

  async loadPicture(base, file) {
    if (this.pictures.has(file)) return;
    const gl = this.gl, res = await fetch(base + encodeURIComponent(file) + ".png");
    if (!res.ok) { console.warn("no picture", file); return; }
    const img = await createImageBitmap(await res.blob(), { premultiplyAlpha: "premultiply" });
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.pictures.set(file, t);
  }

  async setMap(map, base) {
    const files = Object.values(map.pictures).flatMap((p) => [p.file, p.file + ".shadow"]);
    await Promise.all(files.map((f) => this.loadPicture(base, f)));
    this.map = map;
    this.buildGround();
    const n = map.size, data = new Uint8Array(n * n);
    map.order.forEach(([r, c], i) => { data[r * n + c] = ".~#!".indexOf(map.solid[i]); });
    this.solidTex = this.bytes(this.solidTex, n, n, data);
    this.setHexWidth(this.hexWidth);
  }

  // the cells' own terrain first, then every layer over it in the file's order
  buildGround() {
    const gl = this.gl, m = this.map, v = [], idx = [], items = new Map();
    const layer = (i, name, set, mask, inverted) => {
      const [r, c] = m.order[i], t = this.tileLayer.get(name);
      if (t === undefined) { console.warn("no terrain", name); return; }
      const row = r + c, col = Math.floor((c - r - row % 2) / 2);
      const px = (((col % 6) + 6) % 6 + 2) * 64 + (row % 2) * 32, py = (row % 6 + 2) * 16 - 0.5;
      const s = set === null ? -1 : this.maskLayer.get(set);
      const mx = mask % 10 * BOX_W + 2, my = Math.floor(mask / 10) * BOX_H + 1.5;
      const first = v.length / 11;
      for (const [dr, dc, x, y] of [[0, 0, 32, 0], [0, 1, 64, 16], [1, 1, 32, 32], [1, 0, 0, 16]])
        v.push(c + dc, m.corner(r + dr, c + dc) * UP, r + dr, (px + x) / PATCH_W, (py + y) / PATCH_H,
          (mx + x) / (10 * BOX_W), (my + y) / (10 * BOX_H), t, s, inverted ? 1 : 0, m.light(r + dr, c + dc));
      idx.push(first + 3, first, first + 1, first + 3, first + 1, first + 2);
    };
    m.order.forEach(([r, c], i) => layer(i, terrainFile(m.cells[i * 3], m.cells[i * 3 + 1], r, c), null, 0, false));
    this.baseCount = idx.length;
    const put = (i, order, f) => { if (!items.has(i)) items.set(i, []); items.get(i).push([order, f]); };
    for (const [i, t, va, mask, order] of m.overlays) {
      const [r, c] = m.order[i];
      put(i, order, () => layer(i, terrainFile(t, va, r, c), overlaySet(m.cells[i * 3], t, r, c), mask, false));
    }
    for (const [i, kind, mask, order] of m.roads) {
      const [r, c] = m.order[i], file = ROAD_FILE[kind || m.cells[i * 3 + 2]];
      if (file && mask < 93) put(i, order, () => layer(i, `${file}.${patchAlt(r, c)}`, mask < 0 ? null : "road 1", Math.max(mask, 0), kind === 0));
    }
    for (const list of items.values()) list.sort((a, b) => a[0] - b[0]).forEach((e) => e[1]());
    this.count = idx.length;
    if (!this.vao) { this.vao = gl.createVertexArray(); this.vbo = gl.createBuffer(); this.ibo = gl.createBuffer(); }
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    [[0, 3, 0], [1, 2, 12], [2, 2, 20], [3, 4, 28]].forEach(([loc, n, at]) => {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 44, at);
    });
    gl.bindVertexArray(null);
  }

  bytes(old, w, h, data) {
    const gl = this.gl, t = old || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, w, h, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }

  setHexWidth(w) {
    this.hexWidth = w;
    this.hexes = new HexGrid(this.map, w);
    this.hexTex = this.bytes(this.hexTex, this.hexes.cols, this.hexes.rows, this.hexes.kinds);
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    this.w = this.canvas.clientWidth; this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
  }

  // scale 1 = one picture pixel on one screen pixel, in both views (at the camera's target)
  matrices() {
    const c = this.cam, W = this.canvas.width, H = this.canvas.height;
    const yaw = c.ortho ? H4_YAW : c.yaw, p = c.ortho ? H4_PITCH : c.pitch;
    const dir = [Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p)];
    const dist = c.ortho ? 400 : H / 2 / Math.tan(this.FOV / 2) / (PX * c.scale);
    const ty = c.ortho ? 0 : this.map.heightAt(c.x, c.z) * UP;
    this.eye = [c.x + dir[0] * dist, ty + dir[1] * dist, c.z + dir[2] * dist];
    const hw = W / 2 / (PX * c.scale), hh = H / 2 / (PX * c.scale);
    const proj = c.ortho ? M4.ortho(-hw, hw, -hh, hh, 1, 800)
      : M4.perspective(this.FOV, W / H, Math.max(0.2, dist * 0.05), dist + 500);
    const view = M4.lookAt(this.eye, [c.x, ty, c.z], [0, 1, 0]);
    this.right = [view[0], view[4], view[8]]; this.up = [view[1], view[5], view[9]];
    this.back = [view[2], view[6], view[10]];
    this.vp = M4.mul(proj, view); this.inv = M4.invert(this.vp);
  }

  draw() {
    const gl = this.gl, m = this.map, s = this.show, h = this.hexes;
    if (!m) return;
    this.matrices();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.02, 0.02, 0.04, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const bind = (unit, target, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tex); };
    let u = this.ground.u;
    gl.useProgram(this.ground.p);
    gl.uniformMatrix4fv(u.vp, false, this.vp); gl.uniform1f(u.size, m.size);
    bind(0, gl.TEXTURE_2D_ARRAY, this.tiles); bind(1, gl.TEXTURE_2D_ARRAY, this.masks);
    gl.uniform1i(u.tiles, 0); gl.uniform1i(u.masks, 1);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    if (s.cells || s.solid || s.hexes) {
      u = this.grid.u;
      gl.useProgram(this.grid.p);
      gl.uniformMatrix4fv(u.vp, false, this.vp); gl.uniform1f(u.size, m.size);
      bind(2, gl.TEXTURE_2D, this.solidTex); bind(3, gl.TEXTURE_2D, this.hexTex);
      gl.uniform1i(u.solid, 2); gl.uniform1i(u.hexes, 3);
      gl.uniform3i(u.show, s.cells ? 1 : 0, s.solid ? 1 : 0, s.hexes ? 1 : 0);
      gl.uniform4f(u.hexGrid, h.u0, h.v0, h.width, h.step);
      gl.uniform2i(u.hexSize, h.cols, h.rows); gl.uniform2i(u.hover, this.hover[0], this.hover[1]);
      gl.drawElements(gl.TRIANGLES, this.baseCount, gl.UNSIGNED_INT, 0);
    }
    this.drawObjects();
  }

  // a point moved d towards the camera
  pulled(p, d) {
    if (this.cam.ortho) return p.map((v, i) => v + this.back[i] * d);
    const e = this.eye, k = Math.min(d / Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]), 0.5);
    return p.map((v, i) => v + (e[i] - v) * k);
  }

  drawObjects() {
    const gl = this.gl, m = this.map, verts = [], draws = [], N = 8;
    const list = m.objects.filter((o) => m.pictures[o.name]).map((o) => {
      const p = m.pictures[o.name], front = [o.col + p.cols, o.row + p.rows];
      return { o, p, front, near: front[0] * this.back[0] + front[1] * this.back[2] };
    }).sort((a, b) => a.near - b.near);
    for (const { o, p } of list) {                     // the shadow unrolled on the ground
      const at = verts.length / 8;
      const point = (i, j) => {
        const sx = (p.x + p.w * i / N) / 64, sy = (p.y + p.h * j / N) / 32;
        const x = o.col + sy + sx, z = o.row + sy - sx, y = m.heightAt(x, z) * UP;
        return [x, y, z, i / N, j / N, ...this.pulled([x, y, z], 0.15)];
      };
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++)
        for (const [a, b] of QUAD) verts.push(...point(i + a, j + b));
      draws.push([p.file + ".shadow", at, verts.length / 8 - at]);
    }
    for (const { o, p, front } of list) {              // the picture stands in the footprint's middle
      const at = verts.length / 8, base = m.corner(o.row, o.col) * UP;
      const mid = [o.col + p.cols / 2, base, o.row + p.rows / 2];
      const ax = (p.cols - p.rows) * 16, ay = (p.cols + p.rows) * 8;
      const depth = this.pulled([front[0], base, front[1]], 1.2);
      for (const [i, j] of QUAD) {
        const rx = (p.x + p.w * i - ax) / PX, ry = (ay - p.y - p.h * j) / PX;
        verts.push(...mid.map((v, k) => v + this.right[k] * rx + this.up[k] * ry), i, j, ...depth);
      }
      draws.push([p.file, at, 6]);
    }
    if (!draws.length) return;
    if (!this.svao) { this.svao = gl.createVertexArray(); this.svbo = gl.createBuffer(); }
    gl.bindVertexArray(this.svao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.svbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
    [[0, 3, 0], [1, 2, 12], [2, 3, 20]].forEach(([loc, n, off]) => {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 32, off);
    });
    gl.useProgram(this.sprite.p);
    gl.uniformMatrix4fv(this.sprite.u.vp, false, this.vp); gl.uniform1i(this.sprite.u.pic, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);      // premultiplied pictures
    gl.depthMask(false);
    gl.activeTexture(gl.TEXTURE0);
    for (const [file, at, n] of draws) {
      const t = this.pictures.get(file);
      if (!t) continue;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.drawArrays(gl.TRIANGLES, at, n);
    }
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  // where the line under a screen point (CSS pixels) meets the plane y = h: [x, z] or null
  plane(sx, sy, h = 0) {
    const nx = sx / this.w * 2 - 1, ny = 1 - sy / this.h * 2, m = this.inv;
    const [a, b] = [-1, 1].map((z) => {
      const o = [0, 1, 2, 3].map((i) => m[i] * nx + m[4 + i] * ny + m[8 + i] * z + m[12 + i]);
      return [o[0] / o[3], o[1] / o[3], o[2] / o[3]];
    });
    const t = (h - a[1]) / (b[1] - a[1]);
    return a[1] > h && b[1] < h ? [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t] : null;
  }

  // the ground under a screen point: steps down the line from above the highest hill
  pick(sx, sy) {
    const top = this.plane(sx, sy, 256 * UP), low = this.plane(sx, sy, 0);
    if (!top || !low) return null;
    const steps = Math.min(2000, Math.ceil(Math.hypot(low[0] - top[0], low[1] - top[1]) / 0.1) + 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, x = top[0] + (low[0] - top[0]) * t, z = top[1] + (low[1] - top[1]) * t;
      if (256 * (1 - t) <= this.map.heightAt(x, z)) return [x, z];
    }
    return low;
  }

  clamp() {
    const c = this.cam, n = this.map.size;
    const u = Math.max(-n / 2, Math.min(n / 2, c.x - c.z)), v = Math.max(n / 2, Math.min(n * 1.5, c.x + c.z));
    c.x = (v + u) / 2; c.z = (v - u) / 2;
    c.scale = Math.max(0.1, Math.min(6, c.scale));
    c.yaw = Math.max(H4_YAW - 0.6, Math.min(H4_YAW + 0.6, c.yaw));
    c.pitch = Math.max(0.3, Math.min(1.2, c.pitch));
  }
}
