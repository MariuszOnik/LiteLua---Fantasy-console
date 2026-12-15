"""Every creature of Heroes IV for the browser's sandbox (html/piaskownica.html): numbers,
Polish names and help, abilities, icons, and the sounds and music of battles. From the
player's own copy of the game: the output stays in html/data/, which is never in git.

  python HeroesDS/tools/make_web_creatures.py "C:/gog/HoMM 4 Complete/Data"

  html/data/creatures.json   { creatures: { <keyword>: { name, plural, level, alignment, hp, dmg,
                               attack, defense, move, speed, shots, size, abilities: [...],
                               short, long, missile } }, abilities: { <keyword>: { name, help } } }
  html/data/icons/<keyword>.png          (82 x 82 px; spaces -> "_")
  html/data/icons/ability/<keyword>.png  (52 px), stat/<name>.png (54 px), morale/<-10..10>.png,
                luck/<-10..10>.png (34 px)
  html/data/battle/{start,win,lose,music1..6}.mp3

The battle pictures themselves: make_web_units.py.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import h4d  # noqa: E402
import h4fx  # noqa: E402
import h4r  # noqa: E402
import h4table  # noqa: E402
import make_rules  # noqa: E402

OUT = os.path.join(HERE, "..", "html", "data")


def mp3(raw):
    """The MPEG stream of a long sound.*.h4d (after its header), or None."""
    at = raw.find(b"\xff\xfb", 0, 64)
    return raw[at:] if at >= 0 else None


def main(argv):
    lib = h4r.Library(argv[0])
    data, report = make_rules.creatures(lib)
    _, rows = h4table.parse(lib.read("table.creatures.h4d"))
    for rec in h4table.records(rows):
        c = data.get(rec.get("Keyword", "").strip().lower())
        if c:
            c["short"], c["long"] = rec["Short Help Text"].strip(), rec["Long Help Text"].strip()
    _, rows = h4table.parse(lib.read("table.creature_abilities.h4d"))
    abilities = {r[0].strip().lower(): {"name": r[1].strip(), "help": r[2].strip()} for r in rows[1:] if len(r) > 2 and r[0].strip()}
    for key, c in data.items():
        c["abilities"] = list(c["abilities"])
        if c["shots"] or "ranged" in c["abilities"]:
            c["missile"] = h4fx.MISSILES.get(key, "arrow")

    icons = os.path.join(OUT, "icons")
    os.makedirs(icons, exist_ok=True)
    images = {i.name.strip().lower(): i for i in h4d.parse(lib.read("layers.icons.creatures.82.h4d")).images}
    for key in data:
        image = images.pop(key, None)
        if image:
            image.rgba().save(os.path.join(icons, key.replace(" ", "_") + ".png"), optimize=True)
        else:
            report.append(f"{key}: no icon")
    if images:
        report.append("icons of nobody: " + ", ".join(sorted(images)))

    def pictures(res, folder, name):
        os.makedirs(os.path.join(icons, folder), exist_ok=True)
        for i in h4d.parse(lib.read(f"layers.icons.{res}.h4d")).images:
            key = name(i.name.strip().lower())
            if key:
                i.rgba().save(os.path.join(icons, folder, key + ".png"), optimize=True)
    pictures("skills.creature.52", "ability", lambda n: n)
    pictures("stats.44", "stat", lambda n: n)
    for kind in ("morale", "luck"):                # "-3 Morale", "6 LUck"
        pictures("morale.34", kind, lambda n: n.split()[0] if n.endswith(kind) else None)

    battle = os.path.join(OUT, "battle")
    os.makedirs(battle, exist_ok=True)
    for name, res in [(n, n) for n in ("start", "win", "lose")] + [(f"music{i}", f"music.{i}") for i in range(1, 7)]:
        sound = mp3(lib.read(f"sound.combat.{res}.h4d"))
        if sound:
            with open(os.path.join(battle, name + ".mp3"), "wb") as f:
                f.write(sound)
        else:
            report.append(f"{res}: not MP3")

    with open(os.path.join(OUT, "creatures.json"), "w", encoding="utf-8") as f:
        json.dump({"creatures": data, "abilities": abilities}, f, ensure_ascii=False, separators=(",", ":"))
    for line in report:
        print("  " + line)
    print(f"{len(data)} creatures, {len(abilities)} abilities")


if __name__ == "__main__":
    main(sys.argv[1:])
