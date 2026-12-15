// The map as a flat textured plane in 3D (WebGL): a camera gliding over it as in Imperial
// Glory (perspective, tilting down as it comes closer) or Heroes IV's own view (B:
// orthographic, tilted 30 degrees -- its 64x32 tiles). World units: a map cell = 1, the
// map's middle at (0, 0, 0), north = -z, the plane y = 0.
"use strict";

const M4 = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  },
  ortho(l, r, b, t, n, f) {
    return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
      -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);
  },
  lookAt(e, c, u) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
    let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
    l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  },
  invert(m) {
    const a = m, o = new Float32Array(16);
    const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4];
    const b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
    const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12];
    const b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
    const det = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * det; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * det;
    o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * det; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * det;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * det; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * det;
    o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * det; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * det;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * det; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * det;
    o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * det; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * det;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * det; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * det;
    o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * det; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * det;
    return o;
  },
};

const DEG = Math.PI / 180;

class MapView3D {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.world = world;
    this.cam = { tx: 0, tz: 0, dist: 110, yaw: 0, ortho: true };
    this.FOV = 35 * DEG;
    this.DMIN = 5; this.DMAX = Math.max(150, world * 1.6);
    const gl = (this.gl = canvas.getContext("webgl2", { antialias: true }) || canvas.getContext("webgl", { antialias: true }));
    if (!gl) throw new Error("Brak WebGL w tej przeglądarce");
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = (this.prog = gl.createProgram());
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `
      attribute vec2 pos; uniform mat4 vp; uniform float halfSize; varying vec2 uv;
      void main() { uv = pos * 0.5 + 0.5; gl_Position = vp * vec4(pos.x * halfSize, 0.0, pos.y * halfSize, 1.0); }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `
      precision mediump float; uniform sampler2D tex; varying vec2 uv;
      void main() { gl_FragColor = texture2D(tex, uv); }`));
    gl.linkProgram(p);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.tex = gl.createTexture();
    this.aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  }

  // the picture (ImageData, power of two) as the map's texture, with mipmaps
  upload(image) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT,
      gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT));
  }

  resize(w, h) {
    const dpr = window.devicePixelRatio || 1;
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + "px"; this.canvas.style.height = h + "px";
  }

  // how the camera looks down: perspective tilts from steep (far) to low (near), as in
  // Imperial Glory; H4's view is always 30 degrees
  pitch() {
    if (this.cam.ortho) return 30 * DEG;
    const t = Math.min(1, Math.max(0, (this.cam.dist - this.DMIN) / (this.DMAX - this.DMIN)));
    return (32 + Math.sqrt(t) * 38) * DEG;
  }

  matrices() {
    const c = this.cam, p = this.pitch(), aspect = this.w / this.h;
    const dir = [Math.sin(c.yaw) * Math.cos(p), Math.sin(p), Math.cos(c.yaw) * Math.cos(p)];
    let proj, eye;
    if (c.ortho) {
      const hh = c.dist * Math.tan(this.FOV / 2), back = 400;
      eye = [c.tx + dir[0] * back, dir[1] * back, c.tz + dir[2] * back];
      proj = M4.ortho(-hh * aspect, hh * aspect, -hh, hh, 1, back * 2);
    } else {
      eye = [c.tx + dir[0] * c.dist, dir[1] * c.dist, c.tz + dir[2] * c.dist];
      proj = M4.perspective(this.FOV, aspect, c.dist * 0.05, c.dist * 20);
    }
    const view = M4.lookAt(eye, [c.tx, 0, c.tz], [0, 1, 0]);
    this.vp = M4.mul(proj, view);
    this.inv = M4.invert(this.vp);
    this.eye = eye;
    return this.vp;
  }

  draw(bg) {
    const gl = this.gl;
    this.matrices();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(bg[0] / 255, bg[1] / 255, bg[2] / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const loc = gl.getAttribLocation(this.prog, "pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, "vp"), false, this.vp);
    gl.uniform1f(gl.getUniformLocation(this.prog, "halfSize"), this.world / 2);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // a world point on the screen (CSS pixels): [x, y, depth w] or null behind the camera
  project(x, y, z) {
    const m = this.vp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 1e-6) return null;
    return [(cx / cw * 0.5 + 0.5) * this.w, (0.5 - cy / cw * 0.5) * this.h, cw];
  }

  // screen pixels per world unit at a point (for sizes of names and shields)
  scaleAt(x, z) {
    const a = this.project(x, 0, z), r = [Math.cos(this.cam.yaw), -Math.sin(this.cam.yaw)];
    const b = this.project(x + r[0], 0, z + r[1]);
    return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
  }

  // the point of the map's plane under a screen point (CSS pixels), or null
  ground(sx, sy) {
    const nx = sx / this.w * 2 - 1, ny = 1 - sy / this.h * 2, m = this.inv;
    const un = (z) => {
      const x = m[0] * nx + m[4] * ny + m[8] * z + m[12], y = m[1] * nx + m[5] * ny + m[9] * z + m[13];
      const zz = m[2] * nx + m[6] * ny + m[10] * z + m[14], w = m[3] * nx + m[7] * ny + m[11] * z + m[15];
      return [x / w, y / w, zz / w];
    };
    const a = un(-1), b = un(1);
    if (Math.abs(b[1] - a[1]) < 1e-9) return null;
    const t = -a[1] / (b[1] - a[1]);
    if (t < 0) return null;
    return [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t];
  }

  clamp() {
    const h = this.world / 2;
    this.cam.tx = Math.max(-h, Math.min(h, this.cam.tx));
    this.cam.tz = Math.max(-h, Math.min(h, this.cam.tz));
    this.cam.dist = Math.max(this.DMIN, Math.min(this.DMAX, this.cam.dist));
  }

  // zoom by a factor keeping the ground point under (sx, sy) where it is
  zoomAt(sx, sy, k) {
    const before = this.ground(sx, sy);
    this.cam.dist *= k;
    this.clamp();
    this.matrices();
    const after = this.ground(sx, sy);
    if (before && after) { this.cam.tx += before[0] - after[0]; this.cam.tz += before[1] - after[1]; }
    this.clamp();
  }
}
