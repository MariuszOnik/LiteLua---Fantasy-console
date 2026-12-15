"""Heroes IV map (.h4c) for the browser's 3D terrain view (html/teren.html).

Writes (local only, never in the repo -- the pictures are the game's):
  <out>/terrain/tiles.png    every terrain patch (672x176: 10 staggered rows of ten 64x32
                             diamonds, as in the game file), stacked top to bottom
  <out>/terrain/masks.png    every transition set: 10x10 masks in boxes of 68x36 (the 64x32
                             mask with its edge repeated 2 px out), stacked top to bottom
  <out>/terrain/terrain.json {"tiles": [patch names], "masks": [set names]} in that order
  <out>/objects/<model>.png, <model>.shadow.png
  <out>/maps/<name>.json     the map's level 0: cells and heights in the order of
                             h4map.diamond / h4map.corners, overlays, roads, objects,
                             solid: one character a cell, . free ~ water # blocked ! entry

The browser puts the layers of a cell together itself (html/terrain.js), so a painted cell will
need no new picture.

Usage:
  python make_web_terrain.py <map.h4c, or a folder of maps> [--archive heroes4.h4r] [--out html/data]
                             [--watch]    export again whenever the map is saved
"""
import argparse
import json
import os
import re
import sys
import time

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import h4map  # noqa: E402
import h4mapview  # noqa: E402
import h4objects  # noqa: E402

GOG = r"C:\gog\HoMM 4 Complete\Data\heroes4.h4r"
PATCH_W, PATCH_H = 672, 176
BOX_W, BOX_H = 68, 36


def patch_image(tiles):
    """The 100 diamonds put together into the patch they were cut from (RGB); its colours
    spread past its ragged outline, or filtering would draw the emptiness in as dark lines."""
    out = np.zeros((PATCH_H, PATCH_W, 3), np.float32)
    full = np.zeros((PATCH_H, PATCH_W), bool)
    for i, tile in enumerate(tiles):
        row, col = divmod(i, 10)
        x0, y0 = col * 64 + (row % 2) * 32, row * 16
        for x, w in enumerate(h4mapview.COLUMN):
            top = (32 - w) // 2
            part = tile[top:top + w, x]
            on = part[:, 3] > 0
            out[y0 + top:y0 + top + w, x0 + x][on] = part[on, :3]
            full[y0 + top:y0 + top + w, x0 + x] |= on
    mean = out[full].mean(0)
    for _ in range(32):
        total, count = np.zeros_like(out), np.zeros(full.shape, np.float32)
        for axis in (0, 1):
            for step in (-1, 1):
                near = np.roll(full, step, axis)
                total += np.roll(out, step, axis) * near[..., None]
                count += near
        new = ~full & (count > 0)
        out[new] = total[new] / count[new][:, None]
        full |= new
    out[~full] = mean
    return (out * 255 + 0.5).astype(np.uint8)


def export_terrain(assets, out):
    os.makedirs(out, exist_ok=True)
    names = sorted(e.name[8:-4] for e in assets.archive.find("terrain.") if e.name.endswith(".h4d"))
    good, patches = [], []
    for n in names:
        try:
            tiles = assets.tiles(n)
        except (ValueError, IndexError, KeyError) as e:
            print("  skipped terrain", n, repr(e))
            continue
        if len(tiles) == 100:
            good.append(n)
            patches.append(patch_image(tiles))
    Image.fromarray(np.concatenate(patches)).save(os.path.join(out, "tiles.png"))
    sets = sorted(assets.masks)
    sheet = np.zeros((len(sets) * 10 * BOX_H, 10 * BOX_W), np.uint8)
    for s, name in enumerate(sets):
        for i, (_, mask) in enumerate(assets.masks[name]):
            y, x = (s * 10 + i // 10) * BOX_H, i % 10 * BOX_W
            box = np.pad(mask, 2, mode="edge")
            sheet[y:y + BOX_H, x:x + BOX_W] = (box * 255 + 0.5).astype(np.uint8)
    Image.fromarray(sheet).save(os.path.join(out, "masks.png"))
    with open(os.path.join(out, "terrain.json"), "w") as f:
        json.dump({"tiles": good, "masks": sets}, f)
    print(f"terrain: {len(good)} patches, {len(sets)} mask sets -> {out}")


def export_map(path, models, known, out):
    with open(path, "rb") as f:
        m = h4map.parse(f.read())
    lv = m.levels[0]
    order = h4map.diamond(m.size)
    roads = h4mapview.road_types(lv)
    cells, overlays, pieces = [], [], []
    for i, k in enumerate(order):
        c = lv.cells[k]
        cells += [c.type, c.variant, roads.get(k, 0)]
        overlays += [[i, *o] for o in c.overlays]
        pieces += [[i, *p] for p in c.roads]
        if c.road and not c.roads:
            pieces.append([i, c.road, -1, 10])     # all road: no mask
    objects, pictures = [], {}
    placed = h4map.find_objects(m, known)
    codes = {"water": "~", "blocked": "#", "trigger": "!"}
    solid = h4objects.passability(m, 0, placed, models)
    folder = os.path.join(out, "objects")
    os.makedirs(folder, exist_ok=True)
    for o in placed:
        if o.level:
            continue
        if o.name not in pictures:
            parts = models.parts(o.name)
            if parts is None:
                print("  no picture:", o.name)
                pictures[o.name] = None
            else:
                pic, shade, x, y = parts
                file = re.sub(r"[^A-Za-z0-9._-]+", "_", o.name)
                pic.save(os.path.join(folder, file + ".png"))
                shade.save(os.path.join(folder, file + ".shadow.png"))
                md = models.get(o.name)
                pictures[o.name] = dict(file=file, x=x, y=y, w=pic.width, h=pic.height,
                                        rows=md.w, cols=md.h)
        objects.append(dict(row=o.row, col=o.col, name=o.name, type=o.type, subtype=o.subtype))
    data = dict(name=m.name, size=m.size, cells=cells, overlays=overlays, roads=pieces,
                heights=[lv.heights[k] for k in h4map.corners(m.size)],
                solid="".join(codes.get(solid.get(k), ".") for k in order),
                objects=objects, pictures={k: v for k, v in pictures.items() if v})
    folder = os.path.join(out, "maps")
    os.makedirs(folder, exist_ok=True)
    name = os.path.splitext(os.path.basename(path))[0]
    target = os.path.join(folder, name + ".json")
    with open(target + ".new", "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"))
    os.replace(target + ".new", target)
    os.utime(target, (os.stat(path).st_mtime,) * 2)  # list_maps: the map saved last comes first
    print(f"map {name}: {m.size}x{m.size}, {len(overlays)} overlays, {len(pieces)} road pieces, "
          f"{len(objects)} objects, height max {max(data['heights'])} -> {target}")


def list_maps(out):
    """maps/list.json: the names of the maps, the one changed last first (html/piaskownica.html)"""
    folder = os.path.join(out, "maps")
    found = [f for f in os.listdir(folder) if f.endswith(".json") and f != "list.json"]
    rows = []
    for f in sorted(found, key=lambda f: -os.stat(os.path.join(folder, f)).st_mtime):
        with open(os.path.join(folder, f), encoding="utf-8") as h:
            d = json.load(h)
        rows.append(dict(name=f[:-5], empty=not (d["overlays"] or d["objects"] or max(d["heights"]))))
    with open(os.path.join(folder, "list.json"), "w", encoding="utf-8") as h:
        json.dump(rows, h)


def main(argv):
    p = argparse.ArgumentParser(description="Heroes IV map -> data for html/teren.html")
    p.add_argument("map")
    p.add_argument("--archive", default=GOG)
    p.add_argument("--out", default=os.path.join(HERE, "..", "html", "data"))
    p.add_argument("--watch", action="store_true", help="export again whenever the map is saved")
    a = p.parse_args(argv[1:])
    assets = h4mapview.Assets(a.archive)
    models = h4objects.Models(assets.archive)
    known = h4objects.names(assets.archive)
    export_terrain(assets, os.path.join(a.out, "terrain"))
    files = lambda: ([os.path.join(a.map, f) for f in sorted(os.listdir(a.map)) if f.lower().endswith(".h4c")]
                     if os.path.isdir(a.map) else [a.map])
    stamps = {}
    while True:                                     # one print a save, seen at once
        for path in files():
            try:
                now = os.stat(path).st_mtime_ns
                if now == stamps.get(path):
                    continue
                if stamps:
                    time.sleep(0.3)                # let the editor finish writing
                export_map(path, models, known, a.out)
                stamps[path] = now
                list_maps(a.out)
            except (OSError, EOFError, ValueError) as e:
                if not a.watch and not os.path.isdir(a.map):
                    raise
                print("  waiting:", path, e)       # a half-written file: try again
        if not a.watch:
            break
        sys.stdout.flush()
        time.sleep(0.5)


if __name__ == "__main__":
    main(sys.argv)
