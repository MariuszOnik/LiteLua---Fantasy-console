"""A look into Cossacks: Back to War: what is in ALL.GSC, its pictures on one sheet, a file as it is.
From the player's own copy of the game; write the output outside the repository. See docs/COSSACKS.md.

  python -X utf8 HeroesDS/tools/cossacks_sheet.py <game> list [regex]              names and sizes
  python -X utf8 HeroesDS/tools/cossacks_sheet.py <game> sheet TREES.GP out.png [first count columns]
  python -X utf8 HeroesDS/tools/cossacks_sheet.py <game> get TREELIST.LST out.txt
"""
import os
import re
import struct
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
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


def main(argv):
    if len(argv) < 2 or argv[1] not in ("list", "sheet", "get") or (argv[1] != "list" and len(argv) < 4):
        raise SystemExit(__doc__)
    files = archive(os.path.join(argv[0], "ALL.GSC"))
    if argv[1] == "list":
        for n in sorted(files):
            if len(argv) < 3 or re.search(argv[2], n, re.I):
                print(len(files[n]), n)
    elif argv[1] == "get":
        with open(argv[3], "wb") as f:
            f.write(files[argv[2].upper()])
    else:
        sheet(files, argv[2].upper(), argv[3], *map(int, argv[4:7]))


if __name__ == "__main__":
    main(sys.argv[1:])
