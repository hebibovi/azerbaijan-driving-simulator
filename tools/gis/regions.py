"""Offline step 4: districts and place kinds for search. Needs division.parquet, division_area.parquet and the finished map.json.

Usage: python regions.py GISDATA_DIR PUBLIC_DATA_DIR
Output regions.json: {"n": number of places in map.json, "kinds": one letter per place (c city, t town, v village, h hamlet, n part of a town, x hidden),
"regions": [[name, 0 district | 1 city | 2 republic, seat x, seat z, seat name, [ring, ...]], ...]}
"""
import json, os, re, sys
from collections import defaultdict
import numpy as np, pyarrow.parquet as pq, shapely
from common import *
D, OUT = sys.argv[1], sys.argv[2]
places = json.load(open(f"{OUT}/map.json"))["places"]
div = pq.read_table(f"{D}/division.parquet", columns=["id", "geometry", "names", "country", "subtype", "class", "capital_of_divisions"]).to_pylist()
xz = lambda r: tuple(int(v) for v in to_world(*shapely.get_coordinates(shapely.from_wkb(r["geometry"]))[0]))
info = {(r["names"]["primary"], *xz(r)): r for r in div if r["names"]}
latin = re.compile(r"[A-Za-zƏə]")
kinds = ""
for p in places:
    r = info.get((p[0], p[1], p[2])); c = "city" if p[3] > 1e6 else r and r["class"]   # the source gives the capital no class
    kinds += "x" if not latin.search(p[0]) else "n" if p[4] else {"city": "c", "town": "t", "village": "v"}.get(c, "h")
seats = {}
for r in div:
    for c in r["capital_of_divisions"] or []: seats[c["division_id"]] = r
geo = defaultdict(list)
for r in pq.read_table(f"{D}/division_area.parquet").to_pylist():
    if r["country"] == "AZ" and r["subtype"] == "region": geo[r["names"]["primary"]].append(shapely.from_wkb(r["geometry"]))
out = []
for r in div:
    if r["country"] != "AZ" or r["subtype"] != "region": continue
    raw = r["names"]["primary"]; name = raw.replace("Rayonu", "rayonu").replace(" İnzibati Ərazisi", ""); base = name.replace(" rayonu", "").replace(" Muxtar Respublikası", "")
    kind = 0 if "rayonu" in name else 2 if "Respublikası" in name else 1
    g = shapely.transform(shapely.make_valid(shapely.union_all(geo[raw])), lambda q: np.c_[to_world(q[:, 0], q[:, 1])]).simplify(150)
    # the seat: the place of the same name, else the capital given by the data, else the largest place inside
    same = [p for p, k in zip(places, kinds) if p[0].split(" ")[0] == base and k in "ct"]
    cap = seats.get(r["id"]); cap = cap and latin.search(cap["names"]["primary"]) and [cap["names"]["primary"], *xz(cap)]
    inside = [p for p, k in zip(places, kinds) if k in "ctvh" and shapely.contains_xy(g, p[1], p[2])]
    seat = cap or (same and same[0]) or max(inside, key=lambda p: p[3])
    rings = [np.round(shapely.get_coordinates(p.exterior)).astype(int).ravel().tolist() for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > 1e6]
    out.append([name, kind, seat[1], seat[2], seat[0], rings]); print(name, kind, "->", seat[0], len(inside), "places", end="; ")
out.sort(key=lambda q: q[0])
json.dump({"n": len(places), "kinds": kinds, "regions": out}, open(f"{OUT}/regions.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("\n", len(out), "regions", os.path.getsize(f"{OUT}/regions.json"), "bytes", {k: kinds.count(k) for k in "ctvhnx"})
