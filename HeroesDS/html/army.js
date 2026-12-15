// Regiments on the screen and in the loudspeakers: soldiers as sprites of the terrain view,
// the way they go, their steps and blows. Used by pulk.html and starcie.html.
"use strict";

const UNIT_DIRS = ["e", "se", "sw", "w", "nw", "ne"];

// a creature's pictures (tools/make_web_units.py): { name, base, states, tex }
async function loadUnit(view, name) {
  const base = `data/units/${name}/`, res = await fetch(base + "actor.json");
  if (!res.ok) throw new Error(`Brak jednostki ${name} — uruchom tools/make_web_units.py`);
  const actor = await res.json(), u = { name, base, states: actor.states, tex: {}, scale: actor.scale || 1, round: !!actor.round };
  await Promise.all(Object.keys(u.states).map(async (s) => { u.tex[s] = await view.loadTexture(base + s + ".png", 2); }));
  // what a creature lacks is played with the nearest it has
  for (const [s, like] of [["walk", "wait"], ["melee", "wait"], ["melee_up", "melee"], ["melee_down", "melee"], ["ranged", "melee"], ["cast_spell", "ranged"], ["prewalk", "walk"], ["postwalk", "walk"],
    ["fidget", "wait"], ["flinch", "wait"], ["die", "flinch"]]) if (!u.states[s]) { u.states[s] = u.states[like]; u.tex[s] = u.tex[like]; }
  for (const st of Object.values(u.states)) for (const d of UNIT_DIRS) st.dirs[d] = st.dirs[d] || Object.values(st.dirs)[0];
  // off the pictures: how wide and tall it stands, how far its blow goes (picture pixels)
  const rect = (s, i) => u.states[s].rects[u.states[s].dirs.e.frames[i]] || [0, 0, 80, 90, -40, -90], still = rect("wait", 0), blow = rect("melee", u.states.melee.hit);
  u.wide = still[2] * u.scale; u.tall = -still[5] * u.scale;
  u.reach = Math.max(60, (blow[4] + blow[2]) * u.scale);
  return u;
}

// the camera's right and near sides on the ground
function groundSides(view) {
  return view.sides(view.turn + (view.cam.ortho ? H4_YAW : view.cam.yaw));
}

// Pictures of sixteen directions (make_web_cossacks.py): 0 looks at the viewer, 4 to the left, 8
// away, the others are these mirrored. [picture, mirrored?]; keeps to one until well past it
function roundWay(a, [right, near]) {
  const t = (Math.atan2(a.hx * near[0] + a.hz * near[1], a.hx * right[0] + a.hz * right[1]) / Math.PI * 8 - 4 + 16) % 16;
  const off = a.way16 === undefined ? 9 : Math.abs((t - a.way16 + 24) % 16 - 8);
  if (off > 0.65) a.way16 = Math.round(t) % 16;
  return a.way16 <= 8 ? [a.way16, false] : [16 - a.way16, true];
}

// one soldier of a regiment as a sprite (TerrainView.drawSprites)
function soldierSprite(map, r, a, sides) {
  const unit = a.unit || r.unit, k = r.look.size * (unit.scale || 1), st = unit.states[a.anim], tex = unit.tex[a.anim];
  const [way, mirrored] = unit.round ? roundWay(a, sides) : [UNIT_DIRS[Regiment.direction(a, ...sides)], false], d = st.dirs[way];
  const loop = a.anim === "wait" || a.anim === "walk", n = d.frames.length - (loop && d.seam ? 1 : 0);
  // in step: one clock for all; otherwise everybody a bit off it
  const f = loop ? Math.floor((a.clock ?? r.clock) / r.period(a.anim, unit) + a.phase * n * r.look.loose) % n
    : Math.min(n - 1, Math.floor(a.since / r.period(a.anim, unit)));
  const part = (i) => {
    if (i === undefined || i < 0) return null;
    const [x, y, w, h, ox, oy] = st.rects[i];
    if (mirrored) return { box: [-(ox + w) * k, oy * k, w * k, h * k], uv: [(x + w) / tex.w, y / tex.h, x / tex.w, (y + h) / tex.h] };
    return { box: [ox * k, oy * k, w * k, h * k], uv: [x / tex.w, y / tex.h, (x + w) / tex.w, (y + h) / tex.h] };
  };
  const body = part(d.frames[f]), shade = part(d.shadows[f]);
  return { at: [a.x, map.heightAt(a.x, a.z) * UP, a.z], tex: body && tex, box: body && body.box, uv: body && body.uv,
    shade: shade && tex, shadeBox: shade && shade.box, shadeUv: shade && shade.uv };
}

// a 2D layer over the picture, in CSS pixels, cleared
function layer(view, cv) {
  const g = cv.getContext("2d");
  if (cv.width !== view.canvas.width || cv.height !== view.canvas.height) { cv.width = view.canvas.width; cv.height = view.canvas.height; }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  g.setTransform(cv.width / view.w, 0, 0, cv.height / view.h, 0, 0);
  return g;
}

// the way a regiment still has to go, and a flag where it ends
function drawRoute(view, g, map, r) {
  if (!r.route) return;
  const put = (x, z) => view.project(x, map.heightAt(x, z) * UP, z);
  g.fillStyle = "#ffe9a0"; g.strokeStyle = "#4a2c10"; g.lineWidth = 1;
  for (let s = Math.ceil(r.s + 1); s < r.route.length; s++) {
    const q = r.route.get(s), p = put(q.x, q.z);
    if (p) { g.beginPath(); g.ellipse(p[0], p[1], 3, 2, 0, 0, 7); g.fill(); g.stroke(); }
  }
  const e = put(...r.route.p[r.route.p.length - 1]);
  if (!e) return;
  g.fillStyle = "#b3261e"; g.strokeStyle = "#3a2210"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(e[0], e[1] - 30); g.stroke();
  g.beginPath(); g.moveTo(e[0], e[1] - 30); g.lineTo(e[0] + 18, e[1] - 24); g.lineTo(e[0], e[1] - 18); g.fill();
}

// The game's sounds. Steps: a loop for each creature, as loud as the regiment of it that walks most, a little more for others; not in
// step = a few loops, each off the others. Blows and cries: only so many at a time, or a
// battle would be one roar. Browsers give sound only after a click: start() in one.
class Sounds {
  constructor(units) { this.units = units; this.ctx = null; this.loops = []; this.one = {}; this.playing = 0; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    this.ctx = new AudioContext();
    for (const u of this.units) this.load(u).catch((e) => console.warn("sound", u.name, e));
  }

  async load(u) {
    const kinds = new Set(Object.values(u.states).map((s) => s.sound).filter(Boolean)), bufs = (this.one[u.name] = {});
    await Promise.all([...kinds].map(async (k) => {
      bufs[k] = await this.ctx.decodeAudioData(await (await fetch(`${u.base}${k}.wav`)).arrayBuffer());
    }));
    if (!bufs.walk) return;
    const all = this.ctx.createGain(), rest = this.ctx.createGain();
    all.gain.value = 0; all.connect(this.ctx.destination); rest.connect(all);
    [0, 0.31, 0.64].forEach((at, i) => {
      const src = this.ctx.createBufferSource();
      src.buffer = bufs.walk; src.loop = true; src.playbackRate.value = i ? 0.94 + i * 0.04 : 1;
      src.connect(i ? rest : all); src.start(0, at * bufs.walk.duration);
    });
    // the recordings differ: a man's step is five times as quiet as a dragon's
    const wave = bufs.walk.getChannelData(0);
    let sum = 0;
    for (const v of wave) sum += v * v;
    this.loops.push({ name: u.name, all, rest, level: Math.min(4, 0.022 / (Math.sqrt(sum / wave.length) || 1)) });
  }

  steps(regiments, on) {
    for (const l of this.loops) {
      let most = 0, sum = 0, loose = 0;
      for (const r of regiments) if (r.unit.name === l.name && r.soldiers.length) {
        const part = r.soldiers.filter((a) => a.anim === "walk").length / r.soldiers.length;
        most = Math.max(most, part); sum += part; loose = Math.max(loose, r.look.loose);
      }
      l.all.gain.setTargetAtTime(on ? (most + (sum - most) * 0.2) * l.level : 0, this.ctx.currentTime, 0.08);
      l.rest.gain.setTargetAtTime(loose * 0.8, this.ctx.currentTime, 0.1);
    }
  }

  // who: the regiment; each = false: one sound of a kind at a time for a regiment
  play(unit, kind, who = null, each = true) {
    if (!each && who) {
      const now = this.ctx ? this.ctx.currentTime : 0, until = (who.heard = who.heard || {});
      if (until[kind] > now) return;
      const b = this.one[unit.name] && this.one[unit.name][kind];
      until[kind] = now + (b ? b.duration : 0.5) * (kind === "die" ? 0.6 : 1);
    }
    const buf = this.one[unit.name] && this.one[unit.name][kind];
    if (!buf || this.playing >= (kind === "die" ? 14 : 9)) return;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf; src.playbackRate.value = 0.92 + Math.random() * 0.16;
    g.gain.value = { die: 0.4, melee: 0.28, flinch: 0.18, ranged: 0.22, cast_spell: 0.4 }[kind] || 0.25;
    src.connect(g); g.connect(this.ctx.destination);
    this.playing++; src.onended = () => { this.playing--; };
    src.start();
  }
}
