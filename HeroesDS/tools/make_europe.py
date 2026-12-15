"""Makes the political map of Europe in 1700 for the browser (html/index.html?data=europa):
the true coast and the borders of that year, drawn by make_m3.py in its old paper look.

  python -X utf8 HeroesDS/tools/make_europe.py <folder with the data> [--size 200] [--tiles 3]
         [--out html/europa] [--png preview.png] [--style styles/parchment.lua] [--plan plan.png]

States, provinces (name, capital, place), seas and straits: scenarios/europa1700.txt, to be edited.
The folder with the data (not in git), see europe_borders.py for where they come from:
  c.zip                                        Cliopatria, (c) Seshat Global History Databank, CC BY 4.0
  ne_50m_land, ne_50m_lakes, ne_50m_rivers_lake_centerlines, ne_10m_populated_places (.geojson)
                                               Natural Earth, public domain

How: an equal-area grid of cells; a cell belongs to the state that covers most of it in 1700;
inside a state's land the cells go to the province whose capital is nearest by steps, rivers cost
more, so borders like to follow them. Who owns a province is said by the list, so one state of the
data may be shared (Saxony out of the Empire's small states, the Hetmanate out of Russia). Provinces
are split into counties round their towns. The shapes are our own approximation, not a source.
"""
import argparse
import heapq
import json
import math
import os
import sys
import zipfile

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_m2 as m2  # noqa: E402
import make_m3 as m3  # noqa: E402

YEAR = 1700
MIDDLE = (16.6, 51.3)      # of the projection: longitude, latitude
HALF = 2380.0              # km from the middle of the map to its edge
WORLD = 120.0              # units across the map on the page (its camera knows maps of 84)
SUB = 6                    # pixels a cell while the states are laid on the grid
RIVER = 2.2                # more steps to get into a cell with a river
COUNTY = 34                # cells a county
SMALL = 5                  # provinces under this many cells join a neighbour
FAR = 14                   # cells: an island farther from its state's capitals is nobody's
# today's names that do not fit 1700: the old one, or "" for a town that was not there
OLD = {"Kaliningrad": "Królewiec", "Petersburg": "Nyenschantz", "Sankt Petersburg": "Nyenschantz", "Wołgograd": "Carycyn",
       "Dniepr": "Kudak", "Zaporoże": "Chortyca", "Odessa": "Chadżybej", "Mariupol": "Kalmius", "Kropywnycki": "Dzikie Pola",
       "Rostów nad Donem": "Azow", "Sewastopol": "Achtiar", "Symferopol": "Akmeczet", "Tallinn": "Rewel",
       "Uljanowsk": "Symbirsk", "Kirow": "Chłynów", "Iwano-Frankiwsk": "Stanisławów", "Daugavpils": "Dyneburg",
       "Oslo": "Christiania", "Heraklion": "Kandia", "Iraklion": "Kandia", "Bratysława": "Preszburg", "Izmir": "Smyrna",
       "Trabzon": "Trapezunt", "Murmańsk": "Koła", "Syktywkar": "Ust-Sysolsk", "Uralsk": "Jaik", "Helsinki": "Helsingfors",
       "Tbilisi": "Tyflis", "Edirne": "Adrianopol", "Kahramanmaraş": "Marasz", "Dajr az-Zaur": "Dajr"}
NEW = """Nikel Polarnyj Inta Niżniekamsk Dimitrowgrad Czapajew Pałłasowka Siegieża Kohtla-Järve Nieftiekamsk Niagań Igrim Iwdiel
Peczora Uchta Achtubińsk Kirs Ismailia Wołgodońsk Zielenokumsk Słańcy Iżewsk Donieck Ługańsk Krasnodar Stawropol Chersoń Mikołajów
Togliatti Siewierodwińsk Siewieromorsk Engels Sowietsk Czerniachowsk Saranpaul Shoyna Indiga Głazow Wotkińsk Szumerla Klińce Czusowoj
Bieriezniki Sierow Krasnoufimsk Noworosyjsk Majkop Jejsk Armawir Nalczyk Grozny Elista Batman Tunceli Al-Hasaka Al-Ukajla As-Sidr
Al-Dżaghbub Ad-Daba Tabuk At-Tur Al-Bajad Bałakowo Władykaukaz Szostka Woznesenśk Liwny Bałaszow Narjan-Mar Kudymkar Siewierouralsk
Niżniaja_Tura Nabierieżnyje_Czełny Perm Kiruna Moss Artvin Dubosary Szaria Bugulma Buzułuk Kaspijsk Kuźnieck""".split()
OLD.update({n.replace("_", " "): "" for n in NEW})
SIDES = ["wschodnia", "pd.-wsch.", "południowa", "pd.-zach.", "zachodnia", "pn.-zach.", "północna", "pn.-wsch."]
RIVERS = 5                 # Natural Earth's rank of the smallest rivers drawn

def settings(path):
    """europa1700.txt: realms, provinces (realm number, name, capital, lon, lat), seas, straits"""
    realms, provinces, seas, straits = [], [], [], []
    with open(path, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            line = line.split("#")[0].strip()
            if not line:
                continue
            part = [p.strip() for p in line.strip("=~>").split("|")]
            try:
                if line[0] == "=":
                    realms.append(dict(id=part[0], name=part[1], color=tuple(map(int, part[2].split())),
                                       house=part[3], city=len(part) > 4))
                elif line[0] == "~":
                    seas.append((part[0], float(part[1]), float(part[2])))
                elif line[0] == ">":
                    straits.append((part[0], float(part[1]), float(part[2]), part[3], float(part[4]), float(part[5])))
                else:
                    provinces.append((len(realms) - 1, part[0], part[1], float(part[2]), float(part[3])))
            except (ValueError, IndexError):
                raise SystemExit(f"{path}:{n}: {line}")
            if line[0] not in "=>" and len(part[0].encode()) > 23:
                raise SystemExit(f"{path}:{n}: a name over 23 bytes")
    return realms, provinces, seas, straits


class Grid:
    def __init__(self, size):
        self.size = size

    def at(self, lon, lat):
        """(col, row) of a place, as numbers with a fraction; equal areas (Lambert)"""
        l, f, l0, f0 = map(math.radians, (lon, lat, *MIDDLE))
        k = math.sqrt(2 / max(1e-6, 1 + math.sin(f0) * math.sin(f) + math.cos(f0) * math.cos(f) * math.cos(l - l0)))
        x = 6371 * k * math.cos(f) * math.sin(l - l0)
        y = 6371 * k * (math.cos(f0) * math.sin(f) - math.sin(f0) * math.cos(f) * math.cos(l - l0))
        return (x / HALF + 1) * self.size / 2, (1 - y / HALF) * self.size / 2

    def cell(self, lon, lat):
        c, r = self.at(lon, lat)
        return int(r), int(c)


def polygons(g):
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"] if g["type"] == "MultiPolygon" else []


def lines(g):
    return [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"] if g["type"] == "MultiLineString" else []


def features(folder, name):
    with open(os.path.join(folder, name + ".geojson"), encoding="utf-8") as f:
        return json.load(f)["features"]


def fill(grid, geometries, mode="L"):
    """polygons (with their holes) on a picture of SUB pixels a cell, each with its value"""
    n = grid.size * SUB
    image = Image.new(mode, (n, n), 0)
    d = ImageDraw.Draw(image)

    def ring(points):
        # far-away points would come back round the globe
        return [tuple(v * SUB for v in grid.at(max(-70, min(110, p[0])), max(0, min(88, p[1])))) for p in points]

    for g, value in geometries:
        for poly in polygons(g):
            if not any(-45 < p[0] < 75 and 20 < p[1] < 80 for p in poly[0]):
                continue
            if len(poly) == 1:
                d.polygon(ring(poly[0]), fill=value)
                continue
            mask = Image.new("1", (n, n), 0)
            md = ImageDraw.Draw(mask)
            md.polygon(ring(poly[0]), fill=1)
            for hole in poly[1:]:
                md.polygon(ring(hole), fill=0)
            image.paste(value, (0, 0), mask)
    return np.asarray(image)


def by_cell(a):
    s = a.shape[0] // SUB
    return a.reshape(s, SUB, s, SUB).transpose(0, 2, 1, 3).reshape(s, s, SUB * SUB)


def states(folder, grid):
    """(name of every state of the data, its number or -1 per cell)"""
    z = zipfile.ZipFile(os.path.join(folder, "c.zip"))
    name = next(n for n in z.namelist() if n.endswith("json") and "MACOSX" not in n)
    rows = [f for f in json.loads(z.read(name))["features"]
            if f["properties"]["Type"] == "POLITY" and f["properties"]["FromYear"] <= YEAR <= f["properties"]["ToYear"]
            and not f["properties"]["Name"].startswith("(")]
    rows.sort(key=lambda f: -f["properties"]["Area"])
    cells = by_cell(fill(grid, [(f["geometry"], i + 1) for i, f in enumerate(rows)], "I"))
    out = np.full(cells.shape[:2], -1)
    for r, c in np.ndindex(out.shape):
        v = cells[r, c][cells[r, c] > 0]
        if len(v) >= 4:
            out[r, c] = np.bincount(v).argmax() - 1
    return [f["properties"]["Name"] for f in rows], out


def spread(start, inside, cost=None):
    """cells of `inside` to the start cell (number -> cell) they reach by the fewest steps"""
    best, got = np.full(inside.shape, np.inf), np.full(inside.shape, -1)
    heap = []
    for i, (r, c) in start:
        best[r, c], got[r, c] = 0, i
        heapq.heappush(heap, (0.0, i, r, c))
    while heap:
        d, i, r, c = heapq.heappop(heap)
        if d > best[r, c]:
            continue
        for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            q = r + dr, c + dc
            if 0 <= q[0] < inside.shape[0] and 0 <= q[1] < inside.shape[1] and inside[q]:
                # diagonal steps only where the corner is not cut through something else
                if dr and dc and not (inside[r + dr, c] and inside[r, c + dc]):
                    continue
                e = d + (1.414 if dr and dc else 1) * (cost[q] if cost is not None else 1)
                if e < best[q]:
                    best[q], got[q] = e, i
                    heapq.heappush(heap, (e, i, *q))
    return got


def parts(inside):
    """the connected pieces of a set of cells: lists of (row, col)"""
    left, out = inside.copy(), []
    for r, c in np.argwhere(inside):
        if not left[r, c]:
            continue
        left[r, c], todo, piece = False, [(int(r), int(c))], []
        while todo:
            a = todo.pop()
            piece.append(a)
            for q in m2.neighbours4(*a, *inside.shape):
                if left[q]:
                    left[q] = False
                    todo.append(q)
        out.append(piece)
    return out


def nearest(mask, cell, limit=1e9):
    at = np.argwhere(mask)
    if not len(at):
        return None
    d = ((at - cell) ** 2).sum(1)
    k = int(d.argmin())
    return tuple(int(v) for v in at[k]) if d[k] <= limit ** 2 else None


def europe(folder, size, listing):
    realms, provinces, seas, straits = settings(listing)
    grid = Grid(size)
    water = fill(grid, [(f["geometry"], 1) for f in features(folder, "ne_50m_land")])
    lakes = fill(grid, [(f["geometry"], 1) for f in features(folder, "ne_50m_lakes") if f["properties"]["scalerank"] <= 1])
    land = by_cell((water > 0) & (lakes == 0)).mean(2) > 0.48
    river, courses = np.zeros(land.shape), []
    for f in features(folder, "ne_50m_rivers_lake_centerlines"):
        for line in lines(f["geometry"]):
            pts = [grid.at(*p[:2]) for p in line if -40 < p[0] < 70 and 20 < p[1] < 80]
            if len(pts) > 1 and f["properties"]["scalerank"] <= RIVERS:
                courses.append(np.array(pts))
            for (x, y), (x2, y2) in zip(pts, pts[1:]):
                for t in np.linspace(0, 1, 2 + int(2 * math.hypot(x2 - x, y2 - y))):
                    r, c = int(y + t * (y2 - y)), int(x + t * (x2 - x))
                    if 0 <= r < size and 0 <= c < size:
                        river[r, c] = 1
    names, state = states(folder, grid)
    # the coast of the data is rougher than ours: land next to a state is that state's
    for _ in range(3):
        grown = state.copy()
        for r, c in np.argwhere(land & (state < 0)):
            near = [state[q] for q in m2.neighbours4(int(r), int(c), size, size) if state[q] >= 0]
            if near:
                grown[r, c] = max(set(near), key=near.count)
        state = grown
    state[~land] = -1

    # provinces: each state of the data shared among the capitals standing in it
    home, starts = {}, {}
    for i, (_, name, _, lon, lat) in enumerate(provinces):
        cell = grid.cell(lon, lat)
        at = nearest(state >= 0, cell, 6)
        if at is None:
            raise SystemExit(f"{name}: no land near its capital")
        s = int(state[at])
        while at in starts.values():
            mask = state == s
            for q in starts.values():
                mask[q] = False
            at = nearest(mask, cell)
        home[i], starts[i] = s, at
    prov = np.full(land.shape, -1)
    cost = 1 + RIVER * river
    for s in set(home.values()):
        mine = [(i, starts[i]) for i in home if home[i] == s]
        got = spread(mine, state == s, cost)
        prov = np.where(got >= 0, got, prov)
    # what no capital reached: islands and exclaves, to the nearest of the same state, or to a neighbour
    for s in set(int(v) for v in np.unique(state[state >= 0])):
        for piece in parts((state == s) & (prov < 0)):
            mid = np.mean(piece, 0)
            near = [(math.dist(mid, starts[i]), i) for i in home if home[i] == s]
            beside = [int(prov[q]) for a in piece for q in m2.neighbours4(*a, size, size) if prov[q] >= 0]
            if beside and (len(piece) < 40 or not near):
                pick = max(set(beside), key=beside.count)
            elif near and min(near)[0] < FAR:
                pick = min(near)[1]
            else:
                continue
            if len(piece) < 400:
                for a in piece:
                    prov[a] = pick
    # crumbs a province has away from its body join whoever is round them
    for i in range(len(provinces)):
        for piece in sorted(parts(prov == i), key=len)[:-1]:
            beside = [int(prov[q]) for a in piece for q in m2.neighbours4(*a, size, size) if prov[q] >= 0 and prov[q] != i]
            if beside:
                for a in piece:
                    prov[a] = max(set(beside), key=beside.count)
    # the smallest join a neighbour, best one of their own realm
    first = {}
    for i, p in enumerate(provinces):
        first.setdefault(p[0], i)
    while True:
        count = np.bincount(prov[prov >= 0], minlength=len(provinces))
        small = [i for i in range(len(provinces)) if 0 < count[i] < SMALL and i not in first.values()]
        if not small:
            break
        i = small[0]
        beside = [int(prov[q]) for a in np.argwhere(prov == i) for q in m2.neighbours4(*map(int, a), size, size)
                  if prov[q] >= 0 and prov[q] != i]
        own = [j for j in beside if provinces[j][0] == provinces[i][0]] or beside
        print("too small:", provinces[i][1], "->", provinces[max(set(own), key=own.count)][1] if own else "nobody's")
        prov[prov == i] = max(set(own), key=own.count) if own else -1
    count = np.bincount(prov[prov >= 0], minlength=len(provinces))
    for i in np.flatnonzero(count == 0):
        print("lost:", provinces[i][1])
    keep = [i for i in range(len(provinces)) if count[i]]
    number = np.full(len(provinces) + 1, -1)
    number[keep] = range(len(keep))
    prov, starts = number[prov], [starts[i] for i in keep]
    provinces = [provinces[i] for i in keep]
    starts = [q if prov[q] == k else nearest(prov == k, q) for k, q in enumerate(starts)]

    # seas
    n, sea = len(provinces), ~land
    places = []
    for name, lon, lat in seas:
        at = nearest(sea, grid.cell(lon, lat), 5)
        if at is None or at in places:
            print("no such sea on the map:", name)
            continue
        places.append(at)
        provinces.append((-1, name, "", lon, lat))
    zones = spread(list(enumerate(places)), sea)
    for piece in parts(sea & (zones < 0)):             # lakes and lagoons without a name
        near = [int(zones[q]) for a in piece for q in m2.neighbours4(*a, size, size) if zones[q] >= 0]
        for a in piece:
            if len(piece) < 12 and not near:
                q = nearest(prov >= 0, a)
                prov[a], land[a] = prov[q], True
            else:
                zones[a] = min(range(len(places)), key=lambda k: math.dist(places[k], a))
    prov = np.where(~land, zones + n, prov)
    used = sorted(set(int(v) for v in np.unique(prov[prov >= n])))
    for k, v in enumerate(used):
        prov[prov == v] = n + k
    provinces = provinces[:n] + [provinces[v] for v in used]
    starts += [places[v - n] for v in used]
    print(f"{n} provinces, {len(used)} seas, {int((prov == -1).sum())} cells of nobody's land")
    m = dict(seed=YEAR, rows=size, cols=size, province=prov, land=n, capitals=starts, owner=[p[0] for p in provinces],
             names=[p[1] for p in provinces], neighbours=m2.adjacency(prov), towns=[p[2] for p in provinces])
    m["split"], m["county_names"] = counties(folder, grid, m)
    m["rivers"] = []
    for course in courses:                       # the parts over land
        run = []
        for x, y in course:
            r, c = int(y), int(x)
            if 0 <= r < size and 0 <= c < size and land[r, c]:
                run.append((x, y))
                continue
            if len(run) > 1:
                m["rivers"].append(np.array(run))
            run = []
        if len(run) > 1:
            m["rivers"].append(np.array(run))
    return m, realms, straits, grid, (names, state)


def towns(folder, grid):
    """[(row, col), Polish name, people]: the bigger first"""
    out = []
    for f in features(folder, "ne_10m_populated_places"):
        p = f["properties"]
        r, c = grid.cell(p["LONGITUDE"], p["LATITUDE"])
        if -40 < p["LONGITUDE"] < 70 and 20 < p["LATITUDE"] < 75 and 0 <= r < grid.size and 0 <= c < grid.size:
            name = p.get("NAME_PL") or p["NAME"]
            name = OLD.get(name, name).split(" (")[0]
            if name:
                out.append(((r, c), name, p["POP_MAX"]))
    return sorted(out, key=lambda t: -t[2])


def counties(folder, grid, m):
    """(county per cell, province per county) as make_m3's, and the counties' names: every
    province is split round its capital and towns far enough from one another"""
    prov, n = m["province"], m["land"]
    split, owner, names = np.full(prov.shape, m3.OUTSIDE), [], []
    every = towns(folder, grid)
    for p in sorted(int(v) for v in np.unique(prov)):
        here = prov == p
        if not 0 <= p < n:
            split[here] = len(owner)
            owner.append(p)
            names.append("")
            continue
        want, gap = max(1, round(int(here.sum()) / COUNTY)), math.sqrt(COUNTY) * 0.75
        places = [(m["capitals"][p], m["towns"][p])]
        for at, name, _ in every:
            if len(places) < want and here[at] and all(math.dist(at, q) >= gap and name != o for q, o in places):
                places.append((at, name))
        cells = np.argwhere(here)
        while len(places) < want:                # empty country: the middle of what is far from all
            far = np.min([((cells - q) ** 2).sum(1) for q, _ in places], 0)
            if far.max() < 2.5 * COUNTY:
                break
            r, c = cells[int(far.argmax())]
            dr, dc = r - places[0][0][0], c - places[0][0][1]
            side = "Rubież " + SIDES[round(math.atan2(dr, dc) / math.pi * 4) % 8]
            taken = sum(o.startswith(side) for _, o in places)
            places.append(((int(r), int(c)), side + (" " + "I" * (taken + 1) if taken else "")))
        got = spread([(k, q) for k, (q, _) in enumerate(places)], here)
        for a in np.argwhere(here & (got < 0)):
            got[tuple(a)] = min(range(len(places)), key=lambda k: math.dist(places[k][0], a))
        for k, (_, name) in enumerate(places):
            if (got == k).any():
                split[here & (got == k)] = len(owner)
                owner.append(p)
                names.append(name)
    return (split, owner), names


def shrink(m, regions, counties_, borders, chains, k):
    """everything k times smaller: the page's camera, lines and paper are made for small maps"""
    for r in regions:
        r["cx"], r["cz"], r["box"] = r["cx"] / k, r["cz"] / k, tuple(v / k for v in r["box"])
        r["verts"] = [(x / k, y, z / k, w) for x, y, z, w in r["verts"]]
    for c in counties_:
        c["cx"], c["cz"], c["pts"] = c["cx"] / k, c["cz"] / k, c["pts"] / k
        c["verts"] = [(x / k, y, z / k, w) for x, y, z, w in c["verts"]]
    for b in borders:
        b["pts"] = b["pts"] / k
    chains.cache = {key: (pts / k, sides) for key, (pts, sides) in chains.cache.items()}
    m["world"] = m["cols"] / k
    m["rivers"] = [p / k for p in m["rivers"]]


def links(m, straits, grid, k):
    """straits as pairs of counties and the two shores on the map: [a, b, x, z, x, z]"""
    split, half, out = m["split"][0], m["cols"] / 2, []
    here = (m["province"] >= 0) & (m["province"] < m["land"])
    for name, lon, lat, name2, lon2, lat2 in straits:
        a, b = (nearest(here, grid.cell(*p), 5) for p in ((lon, lat), (lon2, lat2)))
        if a is None or b is None or split[a] == split[b]:
            print("no strait:", name, name2)
            continue
        out.append([int(split[a]), int(split[b])] + [round((v + 0.5 - half) / k, 2) for v in (a[1], a[0], b[1], b[0])])
    return out


# who hates whom in 1700, over the 30 every pair starts with; war: the Great Northern War
RELATIONS = """szwecja dania war 90|szwecja rosja war 90|szwecja saksonia war 90|polska szwecja 45|polska turcja 40|polska krym 45
polska ukraina 45|polska rosja 35|polska saksonia 5|rosja turcja 50|rosja krym 52|rosja ukraina 10|austria turcja 50|austria francja 50
wenecja turcja 52|francja holandia 50|francja anglia 50|francja hiszpania 25|anglia holandia 8|anglia hiszpania 35|austria hiszpania 20
austria bawaria 40|francja bawaria 10|prusy szwecja 45|prusy polska 30|piemont francja 40|portugalia hiszpania 40|algier hiszpania 50
turcja krym 5|turcja algier 5|turcja tunis 5|turcja moldawia 10|turcja woloszczyzna 10|austria saksonia 15|austria rzesza 10""".replace("\n", "|")


def scenario(realms, regions, counties_, links_):
    q = m3.lua_str
    out = ["-- Europe in 1700 (tools/make_europe.py from scenarios/europa1700.txt). Borders: Cliopatria,",
           "-- (c) Seshat Global History Databank, CC BY 4.0, simplified and changed; coast, rivers and towns:",
           "-- Natural Earth, public domain. Provinces and counties are our own approximation.",
           "return {", '  title = "Europa 1700",', '  player = "polska",', "  fog = false,",
           '  credits = "Granice 1700: Cliopatria, Seshat Global History Databank (CC BY 4.0), zmienione. Wybrzeże i miasta: Natural Earth.",',
           "  realms = {"]
    for r in realms:
        out.append("    { id = %s, name = %s, color = { %d, %d, %d }, house = %s%s }," % (
            q(r["id"]), q(r["name"]), *r["color"], q(r["house"]), ", city = true" if r["city"] else ""))
    out += ["  },", "  provinces = {"]
    for r in regions:
        if r["id"] >= 0:
            own = ", owner = %s" % q(realms[r["owner"]]["id"]) if r["kind"] == m3.KIND_LAND else ""
            out.append("    { id = %d, name = %s%s }," % (r["id"], q(r["name"]), own))
    out += ["  },", "  counties = {"]
    out += ["    { id = %d, name = %s }," % (i, q(c["name"])) for i, c in enumerate(counties_) if regions[c["region"]]["kind"] == m3.KIND_LAND]
    out += ["  },", "  links = {   -- straits an army crosses: county, county, and the two shores"]
    out += ["    { %s }," % ", ".join(map(str, e)) for e in links_]
    out += ["  },", "  relations = {"]
    for e in RELATIONS.split("|"):
        a, b, *rest = e.split()
        out.append("    { %s, %s%s, hostility = %s }," % (q(a), q(b), ", war = true" if rest[0] == "war" else "", rest[-1]))
    # battles are still Heroes IV's: people only, until the regiments of Cossacks have numbers
    foot, horse = '{ { "squire", 20 }, { "crossbowman", 15 }, { "pikeman", 10 } }', '{ { "nomad", 14 }, { "crossbowman", 12 }, { "pikeman", 8 } }'
    out += ["  },", "  battle = { armies = {"]
    out += ["    %s = %s," % (r["id"], horse if r["id"] in ("krym", "ukraina", "polska") else foot) for r in realms if not r["city"]]
    return "\n".join(out + ["  } },", "}"]) + "\n"


def plan(path, m, realms):
    """a quick look without the paper: provinces in their realms' colours"""
    prov, rng = m["province"], np.random.default_rng(1)
    shade = rng.uniform(0.82, 1.12, m["land"])
    colour = np.full(prov.shape + (3,), (120, 110, 90), float)
    for r, c in np.ndindex(prov.shape):
        p = prov[r, c]
        if p >= m["land"]:
            colour[r, c] = (150, 185, 205)
        elif p >= 0:
            colour[r, c] = np.array(realms[m["owner"][p]]["color"]) * shade[p]
    k = 9
    image = Image.fromarray(np.clip(colour, 0, 255).astype(np.uint8)).resize((prov.shape[1] * k,) * 2, Image.NEAREST)
    d = ImageDraw.Draw(image)
    from PIL import ImageFont
    font = ImageFont.truetype("arial.ttf", 13)
    for name, (r, c) in zip(m["names"], m["capitals"]):
        d.text((c * k, r * k), name, font=font, fill=(255, 255, 255), stroke_width=2, stroke_fill=(20, 20, 20), anchor="mm")
    image.save(path)


def main(argv):
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("data")
    p.add_argument("--size", type=int, default=200)
    p.add_argument("--tiles", type=int, default=3)
    p.add_argument("--list", default=os.path.join(here, "scenarios", "europa1700.txt"))
    p.add_argument("--out", default=os.path.join(here, "html", "europa"))
    p.add_argument("--style", default=os.path.join(here, "styles", "parchment.lua"))
    p.add_argument("--png")
    p.add_argument("--houses", metavar="GAME", help="Cossacks: Back to War: the capitals' town halls to html/data/houses")
    p.add_argument("--plan", help="only a quick picture of the provinces, nothing else is made")
    a = p.parse_args(argv)
    if a.houses:
        import cossacks_sheet
        want = "^(" + "|".join(sorted({r["house"] for r in settings(a.list)[0]})) + ")$"
        cossacks_sheet.buildings(cossacks_sheet.archive(os.path.join(a.houses, "ALL.GSC")), os.path.join(here, "html", "data", "houses"), want)
    m, realms, straits, grid, _ = europe(a.data, a.size, a.list)
    if a.plan:
        plan(a.plan, m, realms)
        return
    m2.FACTIONS = [(r["name"], r["color"]) for r in realms]
    # a true coast needs less made-up roughness than an invented one
    m3.ROUGH.update(land=0.26, coast=0.2, sea=0.15, county=0.2)
    m3.BASE, m3.MIN_SEG = 0.2, 0.35
    k = a.size / WORLD
    m3.OUTLINE *= k
    regions, counties_, borders, chains = m3.build(m)
    shrink(m, regions, counties_, borders, chains, k)
    os.makedirs(a.out, exist_ok=True)
    nv, _ = m3.write(os.path.join(a.out, "map3d.bin"), m, regions, counties_, borders, a.tiles)
    print(f"{len(regions)} regions, {len(counties_)} counties, {nv} vertices", flush=True)
    with open(os.path.join(a.out, "scenario.lua"), "w", encoding="utf-8", newline="\n") as f:
        f.write(scenario(realms, regions, counties_, links(m, straits, grid, k)))
    style, folder = m3.load_style(a.style)
    with open(a.style, encoding="utf-8") as f, open(os.path.join(a.out, "style.lua"), "w", encoding="utf-8", newline="\n") as g:
        g.write(f.read())
    m3.K_COUNTY = 9.0
    m3.LINES["county"] = m3.LINES["county"][:3] + (9.0,)
    m3.write_textures(a.out, m, regions, counties_, chains, a.tiles, a.png, style, folder)


if __name__ == "__main__":
    main(sys.argv[1:])
