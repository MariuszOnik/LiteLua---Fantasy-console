"""A look into Cossacks: Back to War: what is in ALL.GSC, its pictures on one sheet, a file as it is.
From the player's own copy of the game; write the output outside the repository. See docs/COSSACKS.md.

  python -X utf8 HeroesDS/tools/cossacks_sheet.py <game> list [regex]              names and sizes
  python -X utf8 HeroesDS/tools/cossacks_sheet.py <game> sheet TREES.GP out.png [first count columns]
  python -X utf8 HeroesDS/tools/cossacks_sheet.py <game> get TREELIST.LST out.txt
  python -X utf8 HeroesDS/tools/cossacks_sheet.py <game> buildings <folder> [regex]   finished ones, cut out, as PNGs
"""
import os
import re
import struct
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_web_cossacks  # noqa: E402
from make_web_cossacks import EDGE, Pictures, archive  # noqa: E402


def sheet(files, name, out, first=0, count=100, columns=10):
    palette = np.frombuffer(files["AGEW_1.PAL"], np.uint8)[:768].reshape(256, 3)
    book, cells = Pictures(files[name]), []
    for i in range(first, min(first + count, book.count)):
        try:
            body, shade = book.picture(i, palette, palette[:4])
        except (ValueError, IndexError, struct.error) as e:
            print(f"picture {i}: {e}")
            continue
        cells.append(Image.alpha_composite(Image.fromarray(shade), Image.fromarray(body)))
    if not cells:
        raise SystemExit("no picture to show")
    boxes = [c.getbbox() or (EDGE, EDGE, EDGE + 1, EDGE + 1) for c in cells]
    box = min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)
    w, h = box[2] - box[0] + 4, box[3] - box[1] + 4
    image = Image.new("RGB", (columns * w, -(-len(cells) // columns) * h), (96, 110, 66))
    for k, c in enumerate(cells):
        c = c.crop(box)
        image.paste(c, (k % columns * w, k // columns * h), c)
    image.save(out)
    print(f"{name}: {book.count} pictures, {len(cells)} on the sheet, a cell {w} x {h}, "
          f"its corner at ({box[0] - EDGE}, {box[1] - EDGE}) of the picture")


def buildings(files, folder, want):
    """the whole of each building: the pictures of its #STANDLO laid on one another"""
    make_web_cossacks.EDGE = 400                 # they are bigger than soldiers
    palette = np.frombuffer(files["AGEW_1.PAL"], np.uint8)[:768].reshape(256, 3)
    os.makedirs(folder, exist_ok=True)
    done = 0
    for name in sorted(files):
        text = files[name].decode("latin1") if name.endswith(".MD") and "/" not in name else ""
        stand = re.search(r"^#STANDLO\s+\d+\s+\d+\s+([\d ]+)", text, re.M)
        if not re.search(r"^BUILDING", text, re.M) or not stand or not re.search(want, name[:-3], re.I):
            continue
        books, pairs = dict(re.findall(r"^USERLC\s+(\d+)\s+(\S+)", text, re.M)), list(map(int, stand[1].split()))
        image = Image.new("RGBA", (256 + 800,) * 2)
        try:
            for book, i in zip(pairs[::2], pairs[1::2]):
                body, shade = Pictures(files[books[str(book)].upper() + ".GP"]).picture(i, palette, palette[:4])
                for a in (shade, body):
                    image.alpha_composite(Image.fromarray(a))
        except (KeyError, ValueError, IndexError, struct.error) as e:
            print(f"{name}: {e!r}")
            continue
        if image.getbbox():
            image.crop(image.getbbox()).save(os.path.join(folder, name[:-3].lower() + ".png"))
            done += 1
    print(done, "buildings")


def main(argv):
    if len(argv) < 2 or argv[1] not in ("list", "sheet", "get", "buildings") or len(argv) < {"list": 2, "buildings": 3}.get(argv[1], 4):
        raise SystemExit(__doc__)
    files = archive(os.path.join(argv[0], "ALL.GSC"))
    if argv[1] == "list":
        for n in sorted(files):
            if len(argv) < 3 or re.search(argv[2], n, re.I):
                print(len(files[n]), n)
    elif argv[1] == "buildings":
        buildings(files, argv[2], argv[3] if len(argv) > 3 else "")
    elif argv[1] == "get":
        with open(argv[3], "wb") as f:
            f.write(files[argv[2].upper()])
    else:
        sheet(files, argv[2].upper(), argv[3], *map(int, argv[4:7]))


if __name__ == "__main__":
    main(sys.argv[1:])
