"""The spells our battle knows, for the browser: their numbers and words, icons, animations
and sounds. From the player's own copy of the game: the output stays in html/data/, which is
never in git. The figures that cast them (state cast_spell): make_web_units.py.

  python HeroesDS/tools/make_web_spells.py "C:/gog/HoMM 4 Complete/Data"

  html/data/spells.json        { <key>: { name, help, level, cost, school, base, increase, anim, flight } }
                               anim, flight: { ms, w, h, rects: [[x, y, w, h, ox, oy], ...], frames } as in
                               actor.json, (ox, oy) from the point it hangs on
  html/data/spells/<key>.png, <key>_flight.png, <key>.wav
  html/data/icons/spell/<key>.png   (52 px)
"""
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import h4atlas  # noqa: E402
import h4d  # noqa: E402
import h4fx  # noqa: E402
import h4r  # noqa: E402
import h4table  # noqa: E402
from make_web_units import pack, wav  # noqa: E402

OUT = os.path.join(HERE, "..", "html", "data")
# key: what the game calls it
SPELLS = {"fireball": "fireball", "lightning": "lightning", "fist": "magic fist", "ice": "ice bolt",
          "slow": "order slow", "haste": "haste", "bless": "bless", "heal": "heal"}
SOUND = {"fireball": "fire ball"}
BURST = [f"actor_sequence.spells.Fire Ball.{part}.2.h4d" for part in ("pre", "loop", "post")]
FLIGHT = {"fireball": "actor_sequence.missile.fireball.e.h4d", "fist": "actor_sequence.missile.magic fist.e.h4d",
          "ice": "actor_sequence.missile.ice bolt.e.h4d"}      # to the right; the page turns it


def atlas(pieces, path):
    """Pictures [(image, ox, oy)] as one, saved; their rects."""
    W, H, pos = pack([(i.width, i.height) for i, _, _ in pieces])
    out, rects = Image.new("RGBA", (W, H)), []
    for (img, ox, oy), (x, y) in zip(pieces, pos):
        out.paste(img, (x, y))
        rects.append([x, y, img.width, img.height, ox, oy])
    out.save(path, optimize=True)
    return {"w": W, "h": H, "rects": rects}


def effect(lib, name, path):
    """animation.spell.<name>: hangs where h4fx.trailer says"""
    seq = h4d.parse(lib.read(f"animation.spell.{name}.h4d"))
    images = [i for i in seq.images if i.kind]
    ms, order, fx, fy, ax, ay = h4fx.trailer(seq)
    box = h4atlas.union([i.box for i in images])
    at = (box[0] + ax if fx else (box[0] + box[2]) // 2, box[1] + ay if fy else box[3])
    meta = atlas([(i.rgba(), i.box[0] - at[0], i.box[1] - at[1]) for i in images], path)
    return {**meta, "ms": ms, "frames": [i for i in order if 0 <= i < len(images)] or list(range(len(images)))}


def frames(lib, names, path, middle, ms, loops=1):
    """Sequences of an actor one after another; middle: hung by the middle of the pictures"""
    pieces, order = [], []
    for n, name in enumerate(names):
        seq = h4d.parse(lib.read(name))
        images = [i for i in seq.images if i.kind]
        first = len(pieces)
        box = h4atlas.union([i.box for i in images])
        at = ((box[0] + box[2]) // 2, (box[1] + box[3]) // 2) if middle else (-seq.origin[0], -seq.origin[1])
        pieces += [(i.rgba(), i.box[0] - at[0], i.box[1] - at[1]) for i in images]
        order += list(range(first, len(pieces))) * (loops if n == 1 else 1)
    return {**atlas(pieces, path), "ms": ms, "frames": order}


def main(argv):
    lib = h4r.Library(argv[0])
    _, rows = h4table.parse(lib.read("table.spells.h4d"))
    table = {r[0].strip().lower(): r for r in rows[1:] if r and r[0].strip()}
    folder, icons = os.path.join(OUT, "spells"), os.path.join(OUT, "icons", "spell")
    os.makedirs(folder, exist_ok=True)
    os.makedirs(icons, exist_ok=True)
    pictures = {i.name.strip().lower(): i for a in ("life", "order", "death", "chaos", "nature")
                for i in h4d.parse(lib.read(f"layers.icons.spells.{a}.52.h4d")).images}
    out = {}
    for key, name in SPELLS.items():
        r = table[name]
        num = lambda v: int(v) if v.strip() else 0  # noqa: E731
        s = out[key] = {"name": r[1].strip(), "help": r[33].strip(), "level": num(r[3]), "cost": num(r[4]), "school": r[5].strip().lower(),
                        "base": num(r[6]), "increase": num(r[7])}
        png = os.path.join(folder, key + ".png")
        if key == "fireball":
            s["anim"] = frames(lib, BURST, png, True, 80, 2)
        elif f"animation.spell.{name}.h4d" in lib:
            s["anim"] = effect(lib, name, png)
        if key in FLIGHT:
            s["flight"] = frames(lib, [FLIGHT[key]], os.path.join(folder, key + "_flight.png"), True, 70)
        if name in pictures:
            pictures[name].rgba().save(os.path.join(icons, key + ".png"), optimize=True)
        sound = wav(lib.read(f"sound.spell.{SOUND.get(key, name)}.h4d"))
        if sound:
            with open(os.path.join(folder, key + ".wav"), "wb") as f:
                f.write(sound)
        print(f"{key}: {s['name']}, {s['cost']} pts, {s['base']}+{s['increase']}, {', '.join(f"{k}: {len(s[k]['frames'])} frames" for k in ('anim', 'flight') if k in s)}, {'sound' if sound else 'NO SOUND'}, {'icon' if name in pictures else 'NO ICON'}")
    with open(os.path.join(OUT, "spells.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1:])
