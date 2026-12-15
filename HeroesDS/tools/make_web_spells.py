"""The spells our battle knows (html/spelltable.js), for the browser: their words, icons,
animations and sounds. From the player's own copy of the game: the output stays in html/data/,
which is never in git. The figures that cast them (state cast_spell): make_web_units.py.

  python HeroesDS/tools/make_web_spells.py "C:/gog/HoMM 4 Complete/Data"

  html/data/spells.json        { words: { <key>: { name, help, anim, flight, sound } },      names of files below, or none
                                 pictures: { <file>: { ms, w, h, rects: [[x, y, w, h, ox, oy], ...], frames } } }
                               as in actor.json, (ox, oy) from the point it hangs on
  html/data/spells/<file>.png, <file>.wav
  html/data/icons/spell/<key>.png   (52 px)        in all the names _ for a space
"""
import json
import os
import re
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
TABLE = os.path.join(HERE, "..", "html", "spelltable.js")
SOUND = {"fireball": "fire ball", "nature haste": "natural haste", "raise ghost": "raise ghosts", "summon_waspwort": "summon mantis"}
# sequences of an actor: their parts, hung by the middle, ms, how often the second goes round
ACTOR = "actor_sequence.spells."
SEQUENCES = {"fireball": ([ACTOR + f"Fire Ball.{part}.2.h4d" for part in ("pre", "loop", "post")], 80, 2),
             "fire ring": ([ACTOR + "Fire Ring.Fire Ring00.h4d"], 80, 1), "smoke": ([ACTOR + "Smoke.Smoke00.h4d"], 80, 1),
             "cloud of confusion": ([ACTOR + "cloud_confusion.1.h4d"], 80, 1), "quicksand": ([ACTOR + "quicksand.quicksand2.h4d"], 80, 1)}
FLIGHT = {k: f"actor_sequence.missile.{k}.e.h4d" for k in ("fireball", "magic fist", "ice bolt", "chain lightning")}      # to the right; the page turns it
# the game draws these by its own code: the nearest of its pictures in their place
LIKE = {"physical protection": "stoneskin", "ranged protection": "blur", "divine retribution": "holy word", "mass healing": "heal", "displacement": "town gate",
        "teleport": "town gate", "frozen": "freeze", "steal all enchantments": "steal enchantment", "mass dispel": "dispel", "life drain": "vampiric touch",
        "burning hands": "fireball", "kreegan fire": "fireball", "fire bolt": "fireball", "inferno": "fireball", "armageddon": "fireball", "chain lightning": "lightning",
        "illusionary ally": "steal enchantment", "clone": "steal enchantment", "summon demon": "summon imps", "summon devils": "summon imps", "summon cerberus": "summon imps",
        "summon venom spawn": "summon imps", "summon ice demon": "summon imps"}
FLIES_LIKE = {"magic arrow": "magic fist", "fire bolt": "fireball"}
clean = lambda name: name.replace(" ", "_")  # noqa: E731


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
    found = re.findall(r'^  "([^"]+)": \{(.*)\},$', open(TABLE, encoding="utf-8").read(), re.M)
    single = {k: m[1] for k, rest in found if (m := re.search(r'\ball: "([^"]+)"', rest))}
    words, shown = {}, {}

    def picture(name):
        """The file of an animation, made when it is wanted first; "" when the game has none"""
        if clean(name) not in shown:
            png = os.path.join(folder, clean(name) + ".png")
            if name in SEQUENCES:
                shown[clean(name)] = frames(lib, SEQUENCES[name][0], png, True, *SEQUENCES[name][1:])
            elif f"animation.spell.{name}.h4d" in lib:
                shown[clean(name)] = effect(lib, name, png)
            else:
                return ""
        return clean(name)

    for key, rest in found:
        r, one = table[key], single.get(key, key)
        s = words[key] = {"name": r[1].strip(), "help": r[33].strip()}
        s["anim"] = picture(LIKE.get(key, one)) or (picture("summon leprechaun") if "summon" in rest else "")
        fly = FLIES_LIKE.get(key, key)
        if fly in FLIGHT:
            s["flight"] = clean(fly) + "_flight"
            if s["flight"] not in shown:
                shown[s["flight"]] = frames(lib, [FLIGHT[fly]], os.path.join(folder, s["flight"] + ".png"), True, 70)
        for name in (key, one):
            entry = f"sound.spell.{SOUND.get(name, name)}.h4d"
            sound = entry in lib and wav(lib.read(entry))
            if sound:
                s["sound"] = clean(name)
                with open(os.path.join(folder, clean(name) + ".wav"), "wb") as f:
                    f.write(sound)
                break
        icon = key if key in pictures else {"fire shield": "fire aura", "cold resistance": "fire resistance", "protection from life": "protection from death", "physical protection": "stoneskin", "ranged protection": "blur"}.get(key)
        if icon in pictures:
            pictures[icon].rgba().save(os.path.join(icons, clean(key) + ".png"), optimize=True)
        own = os.path.join(OUT, "icons", "ability", clean(key) + ".png")      # make_web_creatures.py
        if icon not in pictures and os.path.exists(own):
            Image.open(own).resize((52, 52)).save(os.path.join(icons, clean(key) + ".png"))
            icon = next(iter(pictures))
        lacks = [w for w, has in (("picture", s["anim"] or "flight" in s), ("sound", "sound" in s), ("icon", icon in pictures)) if not has]
        if lacks:
            print(f"{key} ({s['name']}): no {', no '.join(lacks)}")
    with open(os.path.join(OUT, "spells.json"), "w", encoding="utf-8") as f:
        json.dump({"words": words, "pictures": shown}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(words)} spells, {len(shown)} pictures")


if __name__ == "__main__":
    main(sys.argv[1:])
