"""Regiments of Cossacks: Back to War for the browser (html/kozacy.html), a trial: how real
soldiers of the 17th and 18th century look on our hexes. From the player's own copy of the
game: the output stays in html/data/, which is never in git.

  python HeroesDS/tools/make_web_cossacks.py "C:/gog/Cossacks - Back To War"

  html/data/units/koz_<unit>_<colour>/actor.json, <state>.png   as of make_web_units.py, but
        scale: the pictures are that many times smaller than Heroes IV's; round: directions "0".."8",
        from the one that looks at the viewer through the left to the back, the right ones mirrored;
        muzzle (of ranged): where the shot comes out, by direction, from the feet
  html/data/units/koz_sounds/*.wav

ALL.GSC: "GSCfmt", u16 version, u16 key, u32 files; a file: u32 hash, name[64], u32 ~offset,
u32 size, u32, u8 scrambled; then the data, scrambled bytes are ~b ^ ~(key >> 8).
*.GP: "GPIO", u16 pictures, u16, u32 dictionary, u16 its length, u32 offsets. A picture is a chain
of pieces: i32 next (from the first; -1), i16 x, y, w, h, u32, u8 kind, u32 length << 14 | offset,
i16 lines, then the runs of each line (skip, draw). Kinds: 0 colours packed with the dictionary,
1 the nation's colours (2 bits), 2-4 soft edges, 5 shadow, 42-44 colours packed with themselves.
Worked out from the files and from notes on the format in public fan projects; no code of theirs is here.
"""
import json
import os
import re
import shutil
import struct
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from make_web_units import pack  # noqa: E402

OUT = os.path.join(HERE, "..", "html", "data", "units")
TURNS = 9
# name: the unit's file; states: [(animation of the file, backwards?)] one after another, frames a second / 1.5
SHOT = [("#PATTACK1", 0), ("#ATTACK1", 0), ("#UATTACK1", 0)]
BLOW = [("#PATTACK", 0), ("#ATTACK", 0), ("#UATTACK", 0)]
MARCH = [("#MOTION_L", 0), ("#MOTION_R", 0)]
UNITS = {
    "muszkieter": ("MUS.MD", {"wait": ([("#STAND", 0)], 9), "walk": (MARCH, 20), "ranged": (SHOT, 11), "melee": (BLOW, 14), "die": ([("#DEATH", 0)], 10)}),
    "grenadier": ("GRE.MD", {"wait": ([("#STAND", 0)], 9), "walk": (MARCH, 20), "ranged": (SHOT, 11), "melee": (BLOW, 14), "die": ([("#DEATH", 0)], 10)}),
    "pikinier": ("PIE.MD", {"wait": ([("#STAND", 0)], 9), "walk": (MARCH, 20), "melee": (BLOW, 11), "die": ([("#DEATH", 0)], 10)}),
    "oficer": ("OFI.MD", {"wait": ([("#STAND", 0)], 9), "walk": (MARCH, 20), "melee": (BLOW, 14), "die": ([("#DEATH", 0)], 10)}),
    "dobosz": ("BAR.MD", {"wait": ([("#STAND", 0)], 9), "walk": (MARCH, 20), "die": ([("#DEATH", 0)], 10)}),
    "huzar": ("GUS.MD", {"wait": ([("#STAND", 0)], 9), "fidget": ([("#REST", 0)], 7), "walk": ([("#MOTION_L0", 0), ("#MOTION_L1", 0), ("#MOTION_R0", 0), ("#MOTION_R1", 0)], 9), "melee": ([("#ATTACK", 0)], 10), "die": ([("#DEATH", 0)], 10)}),
}
# the four shades of a uniform: the game's, or our own
COLOURS = {"niebiescy": 1, "czerwoni": 0, "fioletowi": 3, "zieloni": [(96, 132, 70), (70, 104, 50), (48, 78, 36), (28, 50, 24)]}
SOUNDS = ["Baraban", "Mushket1", "Mushket2", "Mushket3", "Mushket4", "Mushket5", "Pika1", "Pika2", "Pika3", "Sabla1", "Sabla2", "Sabla3", "Kopyta1", "Kopyta2", "OffComanda1"]
EDGE = 96                                        # room round a picture for what sticks out of it


def archive(path):
    d = open(path, "rb").read()
    if d[:6] != b"GSCfmt":
        raise ValueError("not an archive of Cossacks: " + path)
    key, count = struct.unpack_from("<HI", d, 8)
    clear = bytes((~b & 255) ^ (~(key >> 8) & 255) for b in range(256))
    files, data = {}, 14 + 81 * count
    for i in range(count):
        o = 14 + 81 * i
        name = d[o + 4:o + 68].split(b"\0")[0].decode("latin1").strip().replace("\\", "/").upper()
        off, size = struct.unpack_from("<II", d, o + 68)
        at = data + (~off & 0xFFFFFFFF)
        raw = d[at:at + size]
        files[name] = raw.translate(clear) if d[o + 80] else raw
    return files


def by_dictionary(d, o, n, words):
    out = bytearray()
    while len(out) < n:
        flags = d[o]
        o += 1
        for bit in range(7, -1, -1):
            if len(out) >= n:
                break
            if flags >> bit & 1:
                r = d[o] | d[o + 1] << 8
                at = words + (r & 4095)
                out += d[at:at + (r >> 12) + 3]
                o += 2
            else:
                out.append(d[o])
                o += 1
    return bytes(out[:n])


def by_itself(d, o, n):
    out = bytearray()
    while len(out) < n:
        flags = d[o]
        o += 1
        for bit in range(8):
            if len(out) >= n:
                break
            if flags >> bit & 1:
                r = d[o] | d[o + 1] << 8
                at = len(out) - (r & 0x1FFF) - 1
                for j in range((r >> 13) + 3):
                    out.append(out[at + j])
                o += 2
            else:
                out.append(d[o])
                o += 1
    return bytes(out[:n])


class Pictures:
    def __init__(self, data):
        self.d = data
        _, self.count, _, self.words = struct.unpack_from("<IHHI", data)

    def pieces(self, i):
        first = o = struct.unpack_from("<I", self.d, 14 + 4 * i)[0]
        while True:
            h = struct.unpack_from("<ihhhhIBIh", self.d, o)
            yield o, h
            if h[0] == -1:
                return
            o = first + h[0]

    def picture(self, i, palette, uniform):
        """(body, shadow): RGBA arrays, (0, 0) of the picture at (EDGE, EDGE)"""
        body, shade = np.zeros((2, 256 + 2 * EDGE, 256 + 2 * EDGE, 4), np.uint8)
        for o, (_, dx, dy, _, _, _, kind, packed, lines) in self.pieces(i):
            n, at = packed >> 14, o + (packed & 16383) + (16384 if kind & 64 else 0) + (32768 if kind & 128 else 0)
            kind &= 63
            runs, m = [], o + 23
            for y in range(lines):
                b, x = self.d[m], 0
                m += 1
                for _ in range(b & 31 if b & 128 else b):
                    if b & 128:
                        g = self.d[m]
                        m += 1
                        skip, w = g & 15 | (16 if b & 64 else 0), g >> 4 | (16 if b & 32 else 0)
                    else:
                        skip, w = self.d[m], self.d[m + 1]
                        m += 2
                    x += skip
                    runs.append((EDGE + dx + x, EDGE + dy + y, w))
                    x += w
            if kind == 5:
                for x, y, w in runs:
                    shade[y, x:x + w] = (0, 0, 0, 110)
                continue
            total = sum(r[2] for r in runs)
            if kind == 0:
                c = by_dictionary(self.d, at, n, self.words)
            elif kind == 1:
                c = [self.d[at + k // 4] >> 2 * (k % 4) & 3 for k in range(total)]
            elif kind in (2, 3, 4, 41):
                c = self.d[at:at + total]
            elif kind in (42, 43, 44):
                c = by_itself(self.d, at, n + (kind - 42 << 18))
            else:
                raise ValueError(f"unknown kind of a piece: {kind}")
            c = np.array(list(c), np.uint8)
            colours, k = uniform[c] if kind == 1 else palette[c], 0
            for x, y, w in runs:
                body[y, x:x + w, :3] = colours[k:k + w]
                body[y, x:x + w, 3] = {2: 191, 3: 128, 4: 64}.get(kind, 255)
                k += w
        return body, shade


def unit_file(text):
    """({ id: (file, x, y of the feet) }, { animation: [(id, frame)] }, { animation: [x, y, ...] of the muzzle })"""
    files, anims, muzzles = {}, {}, {}
    for line in text.splitlines():
        w = line.split("//")[0].split()
        if len(w) >= 6 and w[0] == "USERLC":
            files[int(w[1])] = (w[2].upper() + ".GP", -int(w[4]), -int(w[5]))
        elif len(w) > 3 and w[0][0] in "#@" and w[1] == str(TURNS):
            n = [int(v) for v in w[2:]]
            if w[0][0] == "#":
                frames = list(zip(n[1::2], n[2::2]))[:n[0]]
            else:
                a, b = n[1], n[2]
                frames = [(n[0], f) for f in (range(a, b + 1) if b >= a else range(a, b - 1, -1))]
            anims["#" + w[0][1:]] = frames
        elif len(w) > 4 and w[0] == "SETACTIVEPOINT":
            muzzles[w[1]] = [int(v) for v in w[3:3 + 2 * TURNS]]
    return files, anims, muzzles


def cut(a, feet):
    """(image, ox, oy) round what is painted"""
    ys, xs = np.nonzero(a[..., 3])
    if not len(ys):
        return None
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return Image.fromarray(a[y0:y1, x0:x1]), int(x0) - EDGE - feet[0], int(y0) - EDGE - feet[1]


def export(files, name, colour):
    md, states = UNITS[name]
    sources, anims, muzzles = unit_file(files[md].decode("latin1"))
    palette = np.frombuffer(files["AGEW_1.PAL"], np.uint8)[:768].reshape(256, 3)
    shades = COLOURS[colour]
    uniform = palette[0xD0 + 4 * shades:][:4] if isinstance(shades, int) else np.array(shades, np.uint8)
    folder = os.path.join(OUT, f"koz_{name}_{colour}")
    os.makedirs(folder, exist_ok=True)
    books, out = {}, {}
    for state, (list_, fps) in states.items():
        frames = [f for a, back in list_ for f in (anims[a][::-1] if back else anims[a])]
        if state == "walk":                      # the halves of a step share their ends
            frames = [f for i, f in enumerate(frames) if f != frames[i - 1]]
        pieces, where, dirs = [], {}, {str(t): {"frames": [], "shadows": []} for t in range(TURNS)}
        for source, f in frames:
            gp, *feet = sources[source]
            book = books.setdefault(gp, Pictures(files[gp]))
            for t in range(TURNS):
                if (source, f, t) not in where:
                    both = [cut(a, feet) for a in book.picture(f * TURNS + t, palette, uniform)]
                    where[source, f, t] = [len(pieces) + sum(p is not None for p in both[:k]) if both[k] else -1 for k in (0, 1)]
                    pieces += [p for p in both if p]
                for key, i in zip(("frames", "shadows"), where[source, f, t]):
                    dirs[str(t)][key].append(i)
        w, h, at = pack([p[0].size for p in pieces])
        sheet = Image.new("RGBA", (w, h))
        for (img, _, _), (x, y) in zip(pieces, at):
            sheet.paste(img, (x, y))
        sheet.save(os.path.join(folder, state + ".png"), optimize=True)
        s = out[state] = {"fps": fps, "hit": 0, "dirs": dirs, "rects": [[x, y, *p[0].size, p[1], p[2]] for p, (x, y) in zip(pieces, at)]}
        if len(list_) > 1 and list_[0][0].startswith("#PATTACK"):
            s["hit"] = len(anims[list_[0][0]]) + (1 if state == "ranged" else len(anims[list_[1][0]]) // 2)
        elif state == "melee":
            s["hit"] = len(frames) // 2
        if state == "ranged":
            m = muzzles["#ATTACK1"]
            feet = sources[frames[s["hit"]][0]][1:]
            s["muzzle"] = [[m[2 * t] - feet[0], m[2 * t + 1] - feet[1]] for t in range(TURNS)]
        if state == "wait":
            out["prewalk"] = out["postwalk"] = s
            for other in ("prewalk", "postwalk"):
                shutil.copy(os.path.join(folder, "wait.png"), os.path.join(folder, other + ".png"))
        print(f"  {state}: {len(frames)} frames, {w} x {h}")
    with open(os.path.join(folder, "actor.json"), "w", encoding="utf-8") as f:
        json.dump({"actor": md, "scale": 2, "round": True, "states": out}, f, separators=(",", ":"))


def main(argv):
    files = archive(os.path.join(argv[0], "ALL.GSC"))
    for name in UNITS:
        for colour in COLOURS:
            if len(argv) < 2 or re.search(argv[1], f"{name}_{colour}"):
                print(name, colour)
                export(files, name, colour)
    folder = os.path.join(OUT, "koz_sounds")
    os.makedirs(folder, exist_ok=True)
    for s in SOUNDS:
        shutil.copy(os.path.join(argv[0], "Sound", s + ".wav"), folder)


if __name__ == "__main__":
    main(sys.argv[1:])
