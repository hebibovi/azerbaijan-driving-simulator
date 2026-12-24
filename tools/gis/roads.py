"""Offline step 2: build a routable, bridge-aware road graph from the extract.

Output .gisdata/roads.pkl: list of edges
  (cls, link, oneway, unpaved, speed, name, node0, node1, junction0, junction1, xy[N,2], deck[N], bridge[N])
Direction of a one-way edge is always first -> last point.
"""
import heapq, math, pickle, sys, time
from collections import defaultdict
import numpy as np, pyarrow.parquet as pq, pyarrow.compute as pc, pyarrow as pa, shapely
from common import *

D = sys.argv[1]
t0 = time.time()
def log(*a): print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)

az = next(shapely.from_wkb(r["geometry"]) for r in pq.read_table(f"{D}/division_area.parquet").to_pylist()
          if r["country"] == "AZ" and r["subtype"] == "country")
az = az.simplify(0.0005).buffer(0.0005); shapely.prepare(az)

t = pq.read_table(f"{D}/segment.parquet", columns=["geometry", "bbox", "subtype", "class", "subclass", "names",
                  "connectors", "road_flags", "level_rules", "speed_limits", "access_restrictions", "road_surface"])
b = t["bbox"].combine_chunks(); g = lambda n: pc.struct_field(b, n).to_numpy(zero_copy_only=False)
inside = shapely.contains_xy(az, (g("xmin") + g("xmax")) / 2, (g("ymin") + g("ymax")) / 2)
cls_ok = pc.or_(pc.is_in(t["class"], value_set=pa.array(list(ROAD))), pc.equal(t["subtype"], "rail"))
t = t.filter(pc.and_(pa.array(inside), pc.fill_null(cls_ok, False)))
log("segments", t.num_rows)

geoms = shapely.from_wkb(t["geometry"].to_numpy())
P = []          # raw pieces between connectors
crossers = []   # (LineString, level) of everything a bridge might span
def cover(rules, f):
    """vertex-parameter predicate for a list of between-rules"""
    out = []
    for r in rules or []:
        if f(r): out.append(tuple(r["between"] or (0.0, 1.0)))
    return out

for r, geo in zip(t.drop(["geometry", "bbox"]).to_pylist(), geoms):
    lon, lat = shapely.get_coordinates(geo).T
    x, z = to_world(lon, lat)
    seg = np.hypot(np.diff(x), np.diff(z)); s = np.concatenate(([0], np.cumsum(seg))); L = s[-1]
    if L < 0.5: continue
    lv = [(tuple(q["between"] or (0.0, 1.0)), q["value"]) for q in r["level_rules"] or []]
    if r["subtype"] == "rail":
        if r["class"] != "subway" and not any(v < 0 for _, v in lv): crossers.append((shapely.LineString(np.c_[x, z]), 0))
        continue
    if any("is_under_construction" in q["values"] for q in r["road_flags"] or []): continue
    if r["subclass"] in ("parking_aisle", "driveway"): continue
    cons = sorted({round(c["at"], 9): c["connector_id"] for c in r["connectors"]}.items())
    up = [q for q, v in lv if v > 0]; lev = {q: v for q, v in lv}
    # insert vertices at connectors and bridge ends
    cuts = {round(a, 9) for a, _ in cons} | {round(v, 9) for q in up for v in q}
    at = np.unique(np.concatenate((s / L, [c for c in cuts if 0 <= c <= 1])))
    keep = np.concatenate(([True], np.diff(at) * L > 0.05)); at = at[keep]
    X, Z = np.interp(at * L, s, x), np.interp(at * L, s, z)
    lvl = np.zeros(at.size, np.int8)
    for q in up: lvl[(at >= q[0] - 1e-7) & (at <= q[1] + 1e-7)] = lev[q]
    for q in up:
        m = (at >= q[0] - 1e-7) & (at <= q[1] + 1e-7)
    back_denied = any(a["access_type"] == "denied" and a["when"] and a["when"]["heading"] == "backward"
                      and not a["when"].get("mode") for a in r["access_restrictions"] or [])
    fwd_denied = any(a["access_type"] == "denied" and a["when"] and a["when"]["heading"] == "forward"
                     and not a["when"].get("mode") for a in r["access_restrictions"] or [])
    ow = back_denied != fwd_denied
    c = ROAD[r["class"]]; link = r["subclass"] == "link"
    sp = next((q["max_speed"]["value"] for q in r["speed_limits"] or [] if q["max_speed"]), 0) or (50 if link and c < 3 else SPEED[c])
    unp = any(q["value"] in ("unpaved", "dirt", "gravel") for q in r["road_surface"] or [])
    name = (r["names"] or {}).get("primary") or ""
    attr = (c, link, ow, unp, sp, name)
    idx = [int(np.argmin(np.abs(at - a))) for a, _ in cons]
    if not idx or idx[0] != 0: idx.insert(0, 0); cons = [(0.0, f"s{len(P)}a")] + cons
    if idx[-1] != at.size - 1: idx.append(at.size - 1); cons = cons + [(1.0, f"s{len(P)}b")]
    for k in range(len(idx) - 1):
        i, j = idx[k], idx[k + 1]
        if j <= i: continue
        xy = np.c_[X[i:j+1], Z[i:j+1]]; l = lvl[i:j+1].copy(); n0, n1 = cons[k][1], cons[k + 1][1]
        if fwd_denied and ow: xy, l, n0, n1 = xy[::-1], l[::-1], n1, n0
        P.append([attr, n0, n1, xy, l])
log("pieces", len(P), "rails", len(crossers))

# --- merge chains through degree-2 nodes with identical attributes
inc = defaultdict(list)
for i, p in enumerate(P): inc[p[1]].append((i, 0)); inc[p[2]].append((i, 1))
def mergeable(n):
    q = inc[n]
    if len(q) != 2 or q[0][0] == q[1][0]: return False
    a, b_ = P[q[0][0]], P[q[1][0]]
    if a[0] != b_[0]: return False
    return not a[0][2] or q[0][1] != q[1][1]
used = np.zeros(len(P), bool); E = []
def walk(i, end):
    """follow from piece i leaving through its `end`; returns [(piece, entered_at_end)]"""
    out = []
    cur, e = i, end
    while True:
        n = P[cur][1 + e]
        if not mergeable(n): return out
        q = inc[n]; nx, ne = q[0] if q[0][0] != cur else q[1]
        if used[nx]: return out
        used[nx] = True; out.append((nx, ne)); cur, e = nx, 1 - ne
for i in range(len(P)):
    if used[i]: continue
    used[i] = True
    fw = walk(i, 1); bw = walk(i, 0)
    chain = [(j, 1 - e) for j, e in reversed(bw)]            # orientation: entered-at-end e, walking backwards
    chain = [(j, e) for j, e in chain] + [(i, 0)] + fw        # e = end at which we enter going forwards
    xs, ls = [], []
    for j, e in chain:
        xy, l = P[j][3], P[j][4]
        if e: xy, l = xy[::-1], l[::-1]
        if xs: xy, l = xy[1:], np.r_[ls.pop() if False else l[1:]]
        xs.append(xy); ls.append(l)
    a, z_ = chain[0], chain[-1]
    n0 = P[a[0]][1 + a[1]]; n1 = P[z_[0]][2 - z_[1]]
    E.append([P[i][0], n0, n1, np.concatenate(xs), np.concatenate(ls)])
log("edges", len(E))
deg = defaultdict(int)
for e in E: deg[e[1]] += 1; deg[e[2]] += 1

# --- bridge decks: only lift bridges that really pass over something; canals etc. stay low
lines = [shapely.LineString(e[3]) for e in E] + [c[0] for c in crossers]
tree = shapely.STRtree(lines)
H = 5.5; SLOPE = 0.08
seed = []        # (edge, vertex, height)
nb = nl = 0
for i, e in enumerate(E):
    l = e[4]
    if not l.any(): continue
    k = 0
    while k < l.size:
        if l[k] == 0: k += 1; continue
        j = k
        while j + 1 < l.size and l[j + 1] > 0: j += 1
        if j > k:
            nb += 1
            span = shapely.LineString(e[3][k:j+1]); lvl = int(l[k:j+1].max()); over = False
            for c in tree.query(span, predicate="crosses"):
                if c == i: continue
                if c >= len(E): over = True; break
                o = E[c]; pt = shapely.intersection(span, lines[c])
                if pt.is_empty: continue
                pc_ = shapely.get_coordinates(pt)[0]
                # crossing in the interior of both lines -> grade separated
                ends = np.array([e[3][0], e[3][-1], o[3][0], o[3][-1]])
                if np.hypot(*(ends - pc_).T).min() > 1.0 and o[4][np.argmin(np.hypot(*(o[3] - pc_).T))] < lvl: over = True; break
            h = H * lvl if over else 0.6
            nl += over
            for v in range(k, j + 1): seed.append((i, v, h))
        k = j + 1
log("bridge spans", nb, "lifted", nl)

# densify edges near bridges so that ramps have vertices, then spread height along the graph
need = {i for i, _, h in seed if h > 1}
nodes = {n for i in need for n in (E[i][1], E[i][2])}
at_node = defaultdict(list)
for i, e in enumerate(E): at_node[e[1]].append((i, 0)); at_node[e[2]].append((i, 1))
ring = set(need)
for _ in range(4):
    nodes = {n for i in ring for n in (E[i][1], E[i][2])}
    ring |= {i for n in nodes for i, _ in at_node[n]}
deck = {}; bridge = {}
seeds = defaultdict(list)
for i, v, h in seed: seeds[i].append((v, h))
for i in set(ring) | set(seeds):
    e = E[i]; xy = e[3]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]
    n = max(1, int(s[-1] // 10)); at = np.unique(np.r_[s, np.linspace(0, s[-1], n + 1)])
    at = at[np.r_[True, np.diff(at) > 0.3]]; at[-1] = s[-1]
    sd = np.zeros(at.size); br = np.zeros(at.size, np.uint8)
    old = np.full(s.size, 0.0)
    for v, h in seeds.get(i, []): old[v] = h
    for a in range(s.size - 1):
        if old[a] > 0 and old[a + 1] > 0:
            m = (at >= s[a] - .31) & (at <= s[a + 1] + .31); sd[m] = np.maximum(sd[m], max(old[a], old[a + 1])); br[m] = 1
    e[3] = np.c_[np.interp(at, s, xy[:, 0]), np.interp(at, s, xy[:, 1])]
    deck[i] = sd; bridge[i] = br
nh = defaultdict(float); pq_ = []
for i in deck:
    for v in np.flatnonzero(deck[i] > 1): heapq.heappush(pq_, (-deck[i][v], i, int(v)))
while pq_:
    h, i, v = heapq.heappop(pq_); h = -h
    if i not in deck or h < deck[i][v] - 1e-6: continue
    xy = E[i][3]; m = len(xy)
    for w in (v - 1, v + 1):
        if 0 <= w < m:
            q = h - SLOPE * math.hypot(*(xy[w] - xy[v]))
            if q > 0.05 and q > deck[i][w] + 1e-6: deck[i][w] = q; heapq.heappush(pq_, (-q, i, w))
    if v in (0, m - 1):
        n = E[i][1] if v == 0 else E[i][2]
        for j, en in at_node[n]:
            if j not in deck: continue
            w = 0 if en == 0 else len(E[j][3]) - 1
            if h > deck[j][w] + 1e-6: deck[j][w] = h; heapq.heappush(pq_, (-h, j, w))
def ease(o):
    k = np.floor(o / H); f = o / H - k
    return H * (k + f * f * (3 - 2 * f))

out = []; names = {}
ids = {}
for i, e in enumerate(E):
    (c, link, ow, unp, sp, name), n0, n1, xy, l = e
    d = deck.get(i); d = ease(d) if d is not None else np.zeros(len(xy)); br = bridge.get(i, np.zeros(len(xy), np.uint8))
    if i not in deck:   # drop collinear vertices
        ls = shapely.simplify(shapely.LineString(xy), 0.15); xy = shapely.get_coordinates(ls)
        d = np.zeros(len(xy)); br = np.zeros(len(xy), np.uint8)
    out.append((c, link, ow, unp, sp, name, ids.setdefault(n0, len(ids)), ids.setdefault(n1, len(ids)),
                deg[n0] >= 3, deg[n1] >= 3, xy.astype(np.float64), d.astype(np.float32), br))
pickle.dump(out, open(f"{D}/roads.pkl", "wb"), protocol=5)
km = sum(np.hypot(*np.diff(e[10], axis=0).T).sum() for e in out) / 1000
log("done", len(out), "edges", round(km), "km; max deck", max(e[11].max() for e in out))
