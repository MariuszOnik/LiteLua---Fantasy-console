"""A first look at Europe of a given year: borders of its states on the true coast and rivers.

  python -X utf8 HeroesDS/tools/europe_borders.py <year> <out.png> <folder with the data>

The folder (not in git) holds:
  c.zip   cliopatria.geojson.zip of github.com/Seshat-Global-History-Databank/cliopatria --
          (c) Seshat Global History Databank, CC BY 4.0: name the authors, link the licence, say what changed
  ne_50m_land.geojson, ne_50m_rivers_lake_centerlines.geojson   Natural Earth, public domain
          (github.com/nvkelso/natural-earth-vector, geojson/)
See docs/COSSACKS.md, "Europa".
"""
import colorsys
import json
import math
import os
import sys
import zipfile

from PIL import Image, ImageDraw, ImageFont

OUT = os.path.abspath(sys.argv[2])
os.chdir(sys.argv[3])
z=zipfile.ZipFile("c.zip"); n=[x for x in z.namelist() if x.endswith("json") and "MACOSX" not in x][0]
g=json.loads(z.read(n))["features"]; print(len(g),g[0]["properties"])
W,H=1900,1250
R=math.radians
def p(lon,lat,l0=R(15),f0=R(52)):
    l,f=R(lon),R(lat); k=math.sqrt(2/max(1e-6,1+math.sin(f0)*math.sin(f)+math.cos(f0)*math.cos(f)*math.cos(l-l0)))
    x=k*math.cos(f)*math.sin(l-l0); y=k*(math.cos(f0)*math.sin(f)-math.sin(f0)*math.cos(f)*math.cos(l-l0)); s=2050
    return W*.47+x*s,H*.5-y*s
def polys(m): return [m["coordinates"]] if m["type"]=="Polygon" else m["coordinates"] if m["type"]=="MultiPolygon" else []
def near(r): return any(-30<a[0]<70 and 25<a[1]<75 for a in r)
im=Image.new("RGB",(W,H),(150,185,205)); d=ImageDraw.Draw(im)
mask=Image.new("L",(W,H)); md=ImageDraw.Draw(mask)
for t in json.load(open("ne_50m_land.geojson",encoding="utf8"))["features"]:
    for q in polys(t["geometry"]):
        if near(q[0]): md.polygon([p(*a[:2]) for a in q[0] if a[1]>5 and -60<a[0]<100],fill=255)
Y=int(sys.argv[1]); land=Image.new("RGB",(W,H),(214,204,180)); ld=ImageDraw.Draw(land); lab=[]
rows=[t for t in g if t["properties"]["FromYear"]<=Y<=t["properties"]["ToYear"] and t["properties"]["Type"]=="POLITY" and any(near(q[0]) for q in polys(t["geometry"]))]
rows.sort(key=lambda t:-t["properties"]["Area"])
for i,t in enumerate(rows):
    c=tuple(int(v*255) for v in colorsys.hsv_to_rgb(i*.618%1,.38,.88)); best=0
    for q in polys(t["geometry"]):
        if not near(q[0]): continue
        a=[p(*b[:2]) for b in q[0] if -80<b[0]<120]
        if len(a)<3: continue
        ld.polygon(a,fill=c,outline=(90,60,50))
        ar=abs(sum(a[k][0]*a[k-1][1]-a[k-1][0]*a[k][1] for k in range(len(a))))/2
        if ar>best: best=ar; ctr=(sum(x for x,_ in a)/len(a),sum(y for _,y in a)/len(a))
    if best: lab.append((ctr,t["properties"]["Name"],round(best)))
im.paste(land,(0,0),mask); d=ImageDraw.Draw(im)
for t in json.load(open("ne_50m_rivers_lake_centerlines.geojson",encoding="utf8"))["features"]:
    m=t["geometry"]
    for l in ([m["coordinates"]] if m["type"]=="LineString" else m["coordinates"]):
        if near(l): d.line([p(*a[:2]) for a in l],fill=(90,130,170),width=2)
f=ImageFont.truetype("arial.ttf",15)
for c,n,a in lab:
    if a>150 and 0<c[0]<W and 0<c[1]<H: d.text(c,n,font=f,fill=(30,20,20),anchor="mm",stroke_width=2,stroke_fill=(240,235,220))
im.save(OUT); print(len(rows),sorted((n,a) for c,n,a in lab))
