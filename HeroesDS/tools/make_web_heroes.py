"""The heroes of Heroes IV for the browser's sandbox: names, portraits, lives. From the
player's own copy of the game: the output stays in html/data/, which is never in git.

  python HeroesDS/tools/make_web_heroes.py "C:/gog/HoMM 4 Complete/Data"

  html/data/heroes.json   [{ id, name, female, alignment, class, kind: fighter | archer | mage, bio }]
  html/data/icons/hero/<id>.png   (82 x 82 px; spaces -> "_")

Their figures in a battle: make_web_units.py <Data> heroes.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import h4d  # noqa: E402
import h4r  # noqa: E402
import h4table  # noqa: E402

OUT = os.path.join(HERE, "..", "html", "data")
MAGES = {"priest", "mage", "necromancer", "sorcerer", "druid"}


def main(argv):
    lib = h4r.Library(argv[0])
    _, rows = h4table.parse(lib.read("table.heroes.h4d"))
    table = {r[0].strip().lower(): r for r in rows[1:] if len(r) > 4 and r[0].strip()}
    icons = os.path.join(OUT, "icons", "hero")
    os.makedirs(icons, exist_ok=True)
    out = []
    for alignment in ("life", "order", "death", "chaos", "nature", "might"):
        for image in h4d.parse(lib.read(f"layers.icons.hero.{alignment}.82.h4d")).images:
            key = image.name.strip().lower()
            if key not in table:                   # states of a hero, not heroes ("dead", "sleeping")
                continue
            _, name, sex, cls, bio = (v.strip() for v in table[key][:5])
            cls = cls.lower()
            out.append({"id": key.replace(" ", "_"), "name": name, "female": sex.lower() == "female", "alignment": alignment, "class": cls,
                        "kind": "mage" if cls in MAGES else "archer" if cls == "archer" else "fighter", "bio": bio})
            image.rgba().save(os.path.join(icons, out[-1]["id"] + ".png"), optimize=True)
    with open(os.path.join(OUT, "heroes.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(out)} heroes")


if __name__ == "__main__":
    main(sys.argv[1:])
