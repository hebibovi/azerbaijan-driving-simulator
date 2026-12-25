"""Offline: real filling stations from Overture `places`, kept only when they come from a chain's own station list.

Usage: python fetch_overture.py OUT_DIR 2026-12-16.0 place && python fuel_places.py OUT_DIR > fuel.json
AllThePlaces (CC0) reads the station finders of the chains. Entries typed in by users (Meta, Foursquare) are left out: their position is not checked by anyone.
"""
import json, sys
import pyarrow.parquet as pq, shapely
out = []
for r in pq.read_table(sys.argv[1] + "/place.parquet").to_pylist():
    a, t, b = r["addresses"], r["taxonomy"], r["brand"]
    if not a or a[0]["country"] != "AZ" or not t or "fueling_station" not in (t["hierarchy"] or []): continue
    if not any(s["dataset"] == "AllThePlaces" for s in r["sources"]) or not b or not b["names"]: continue
    g = shapely.from_wkb(r["geometry"]); out.append([b["names"]["primary"], round(g.x, 6), round(g.y, 6), a[0]["freeform"]])
json.dump(sorted(out), sys.stdout, ensure_ascii=False, indent=0)
