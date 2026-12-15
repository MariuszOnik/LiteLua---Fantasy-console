"""Exports Heroes IV combat creatures for the browser (HeroesDS/html): every state's
frames and shadows in the six hex directions, full colour and alpha, as atlases, plus the
states' sounds as WAV. From the player's own copy of the game (H17): the output goes to
html/data/units/, which is never in git.

  python HeroesDS/tools/make_web_units.py "C:/gog/HoMM 4 Complete/Data" [creature ...]
                                          [--out HeroesDS/html/data/units] [--scale 1]

Without creatures: every creature of the armies in world/world.lua (W.ARMIES) and the
scenario. Per creature <key> (spaces -> "_"):
With "heroes": the heroes' figures (hero.<alignment>_<fighter|archer|mage>_<sex>; "." -> "_").
  <key>/<state>.png     one atlas: the frames and shadows of the state, all directions
  <key>/<state>.wav     the state's sound (sound.<actor>.<state>), when the game has one
  <key>/actor.json      { footprint, states = { <state> = { fps, hit, sound, rects =
                          [[x, y, w, h, ox, oy], ...], dirs = { e = { frames = [r, ...],
                          shadows = [r, ...], seam = true | absent }, ... } } } }
                          (r: rect index, -1 none; ox, oy: the rect's top left
                          relative to the ground point; seam: the last frame is the
                          first one's pose again -- the game's loops end where they
                          begin, so looping shows that pose twice in a row, a halt the
                          browser skips)

Sounds (sound.<name>.h4d): u8[3] 0, u8 bits, u8 channels, u32 rate, u32 PCM bytes,
u16 1, then the PCM (the header is 15 bytes; the same layout homm4-mac's Sound.swift
reads). Timing (homm4-mac CombatScreen.framePeriod): a frame lasts 100 / (fps x 150) s
at the game's default animation speed; a state's sound starts with it; a blow lands on
its hit frame.
"""
import argparse
import json
import os
import re
import struct
import sys

from PIL import Image, ImageChops

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import h4actor  # noqa: E402
import h4atlas  # noqa: E402
import h4d  # noqa: E402
import h4r  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DIRS = ("e", "se", "sw", "w", "nw", "ne")          # the hex board's six facings
STATES = ("wait", "fidget", "prewalk", "walk", "postwalk", "melee", "melee_up", "melee_down",
          "ranged", "cast_spell", "flinch", "die")
LOOPS = ("wait", "walk")                             # states that repeat
SOUNDS = {"walk": "walk", "melee": "melee", "melee_up": "melee", "melee_down": "melee",
          "ranged": "ranged", "cast_spell": "cast_spell", "flinch": "flinch", "die": "die"}


# the heroes' battle figures, two sexes of each ("heroes" on the command line: them all); Might has no mage
HEROES = [f"hero.{a}_{k}_{s}" for a in ("life", "order", "death", "chaos", "nature", "might")
          for k in ("fighter", "archer", "mage") if (a, k) != ("might", "mage") for s in ("male", "female")]


def army_creatures():
    """The creature keys of W.ARMIES (world.lua) and the scenarios' battle armies."""
    keys = set()
    for path in (os.path.join(HERE, "..", "world", "world.lua"),
                 *[os.path.join(HERE, "..", "scenarios", f) for f in os.listdir(os.path.join(HERE, "..", "scenarios"))
                   if f.endswith(".lua")]):
        text = open(path, encoding="utf-8").read()
        for block in re.findall(r"armies\s*=\s*\{(.*?)\n\s*\}", text, re.S) + re.findall(r"W\.ARMIES\s*=\s*\{(.*?)\n\}", text, re.S):
            keys.update(re.findall(r'\{\s*"([a-z ]+)"\s*,\s*\d+\s*\}', block))
    return sorted(keys)


def wav(raw):
    """sound.*.h4d -> WAV bytes (PCM), or None for anything else (MP3 music)."""
    if len(raw) < 15:
        return None
    bits, ch = raw[3], raw[4]
    rate, size = struct.unpack_from("<II", raw, 5)
    pcm = raw[15:15 + size]
    if bits not in (8, 16) or ch not in (1, 2) or len(pcm) != size:
        return None
    return (b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " +
            struct.pack("<IHHIIHH", 16, 1, ch, rate, rate * ch * bits // 8, ch * bits // 8, bits) +
            b"data" + struct.pack("<I", len(pcm)) + pcm)


def same_pose(a, b):
    """Two frames (img, ox, oy) show the same pose: the same image, or under 1 % of the
    pixels' worth of difference (the halfling's wait ends on a redrawn first frame)."""
    if a is None or b is None:
        return False
    if a is b:
        return True
    ia, ib = a[0], b[0]
    w, h = max(ia.width + a[1], ib.width + b[1]) - min(a[1], b[1]), max(ia.height + a[2], ib.height + b[2]) - min(a[2], b[2])
    ca, cb = Image.new("RGBA", (w, h)), Image.new("RGBA", (w, h))
    ca.paste(ia, (a[1] - min(a[1], b[1]), a[2] - min(a[2], b[2])))
    cb.paste(ib, (b[1] - min(a[1], b[1]), b[2] - min(a[2], b[2])))
    hist = ImageChops.difference(ca, cb).convert("L").histogram()
    return sum(i * n for i, n in enumerate(hist)) < 0.01 * 255 * w * h


def state_pieces(lib, actor, act, state, direction, scale):
    """Frames and shadows of one sequence: ([(img, ox, oy) or None per frame], same for shadows)."""
    seq_name = act["states"][state]["dirs"][direction]
    seq = h4d.parse(lib.read(f"actor_sequence.{seq_name}.h4d"))
    dx, dy = act.get("draw_offset", (0, 0))
    pivot = (-seq.origin[0] - dx, -seq.origin[1] - dy)
    out = []
    for prefix in ("frame", "shadow"):
        keys, images = h4atlas.frame_images(seq, prefix)
        canvas = h4atlas.union([box for _, box in images.values()]) if images else None
        done = {}
        for key, (img, box) in images.items():
            done[key] = h4atlas.scaled(img, box, canvas, pivot, scale, lambda i: i)
        out.append([done[k] if k in done and done[k][0] is not None else None for k in keys])
    return out


def pack(sizes, pad=4):
    """Shelf packing into the narrowest power-of-two width that keeps the atlas square-ish
    (pad: clear pixels between pieces, so a picture drawn at half size takes nothing of the next)."""
    order = sorted(range(len(sizes)), key=lambda i: -sizes[i][1])
    best = None
    for W in (64, 128, 256, 512, 1024, 2048, 4096):
        if any(w + pad > W for w, h in sizes):
            continue
        pos, x, y, row = [None] * len(sizes), 0, 0, 0
        for i in order:
            w, h = sizes[i]
            if x + w > W:
                x, y, row = 0, y + row + pad, 0
            pos[i] = (x, y)
            x += w + pad
            row = max(row, h)
        H = y + row
        if H <= 4096 and (best is None or max(W, H) < max(best[0], best[1])):
            best = (W, H, pos)
    if best is None:
        raise ValueError("state does not fit a 4096 atlas")
    return best


def export(lib, key, out_dir, scale):
    actor = key
    res = f"combat_actor.{actor}.h4d"
    act = h4actor.parse(lib.read(res), res)
    folder = os.path.join(out_dir, key.replace(" ", "_").replace(".", "_"))
    os.makedirs(folder, exist_ok=True)
    meta = {"actor": actor, "footprint": act.get("footprint"), "states": {}}
    for state in STATES:
        st = act["states"].get(state)
        if not st or not st["dirs"]:
            continue
        pieces, rects, dirs = [], [], {}
        for d in DIRS:
            if d not in st["dirs"]:
                continue
            frames, shadows = state_pieces(lib, actor, act, state, d, scale)
            idx = {}
            def add(p):
                if p is None:
                    return -1
                pid = id(p[0])
                if pid not in idx:
                    idx[pid] = len(pieces)
                    pieces.append(p)
                return idx[pid]
            dirs[d] = {"frames": [add(p) for p in frames], "shadows": [add(p) for p in shadows]}
            if state in LOOPS and len(frames) > 2 and same_pose(frames[0], frames[-1]):
                dirs[d]["seam"] = True
        if not pieces:
            continue
        W, H, pos = pack([(p[0].width, p[0].height) for p in pieces])
        atlas = Image.new("RGBA", (W, H))
        for (img, ox, oy), (x, y) in zip(pieces, pos):
            atlas.paste(img, (x, y))
            rects.append([x, y, img.width, img.height, ox, oy])
        atlas.save(os.path.join(folder, f"{state}.png"), optimize=True)
        entry = {"fps": st["fps"], "hit": st["hit_frame"], "rects": rects, "dirs": dirs}
        snd = SOUNDS.get(state)
        name = f"sound.{actor}.{snd}.h4d" if snd else None
        if name and name in lib:
            data = wav(lib.read(name))
            if data:
                with open(os.path.join(folder, f"{snd}.wav"), "wb") as f:
                    f.write(data)
                entry["sound"] = snd
        meta["states"][state] = entry
    with open(os.path.join(folder, "actor.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, separators=(",", ":"))
    return meta


def main(argv):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("data")
    p.add_argument("creatures", nargs="*")
    p.add_argument("--out", default=os.path.join(HERE, "..", "html", "data", "units"))
    p.add_argument("--scale", type=float, default=1.0)
    a = p.parse_args(argv)
    lib = h4r.Library(a.data)
    keys = a.creatures or army_creatures()
    if keys == ["heroes"]:
        keys = HEROES
    for key in keys:
        try:
            m = export(lib, key, a.out, a.scale)
            print(f"{key}: {', '.join(m['states'])}; sounds: {', '.join(sorted({s.get('sound') for s in m['states'].values()} - {None}))}")
        except Exception as e:   # a creature the game names differently: say so, go on
            print(f"{key}: SKIPPED ({e})")


if __name__ == "__main__":
    main(sys.argv[1:])
