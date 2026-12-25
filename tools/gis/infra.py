"""Offline step 5: roadside infrastructure (signs, signals, crossings, lamps, barriers, parking ...) aligned to the road graph.

Usage: python infra.py GISDATA_DIR PUBLIC_DATA_DIR SRC_WORLD_DIR
Needs infrastructure.parquet, segment.parquet, division_area.parquet, hgt/, the finished roads.pkl (roads.py), map.json and regions.json.

Two sorts of objects are written and every object says which it is (bit `real`):
  real       mapped in OpenStreetMap/Overture; only moved sideways when the mapped point lies on the carriageway of the game's road
  made up    derived by a rule from the real road graph (class, direction, junctions, speed limits, bends, slopes) where the source has nothing.
No road, junction or roundabout is ever created here: everything hangs on an existing edge.
Output: OUT/infra/<key>.bin (8 km tiles) and src/world/infraIndex.ts (version, tile list, counts).
"""
import glob, gzip, hashlib, json, math, os, pickle, re, sys, time
from collections import Counter, defaultdict
import numpy as np, pyarrow.parquet as pq, shapely
from scipy import sparse
from scipy.sparse import csgraph
from scipy.spatial import cKDTree
from common import *

D, OUT, SRC = sys.argv[1:4]
t0 = time.time()
def log(*a): print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
TILE = 8000

# ---- codes shared with src/world/infra.ts
KIND = ["sign", "signal", "lamp", "stop", "bench", "bin", "hydrant", "bollard", "gate", "lift", "pylon", "pole", "block", "fountain", "booth", "mast",
        "zebra", "line", "yield", "arrow", "island"]
K = {k: i for i, k in enumerate(KIND)}
LINE = ["rail", "wall", "fence", "hedge", "jersey"]
SIGN = ["give", "stop", "prio", "noentry", "oneway", "cross", "ringgive", "lights", "bendl", "bendr", "chevl", "chevr", "park", "bus", "ring", "lift"]
SG = {k: i for i, k in enumerate(SIGN)}          # speed limits are 32 + km/h / 10

# ================================================================== road graph
E = pickle.load(open(f"{D}/roads.pkl", "rb"))
nE = len(E); cls = np.array([e[0] for e in E]); link = np.array([e[1] for e in E]); one = np.array([e[2] for e in E]); unp = np.array([e[3] for e in E])
spd = np.array([e[4] for e in E]); n0 = np.array([e[6] for e in E]); n1 = np.array([e[7] for e in E]); names = [e[5] for e in E]
XY = [e[10] for e in E]; lines = np.array([shapely.LineString(p) for p in XY]); LEN = shapely.length(lines)
HW = np.array([road_width(c, o, l) / 2 for c, o, l in zip(cls, one, link)])
nN = int(max(n0.max(), n1.max())) + 1; NP = np.zeros((nN, 2)); NP[n0] = [p[0] for p in XY]; NP[n1] = [p[-1] for p in XY]
at = defaultdict(list)                           # node -> (edge, 0 leaves from its start | 1 from its end)
for i in range(nE): at[n0[i]].append((i, 0)); at[n1[i]].append((i, 1))
tree = shapely.STRtree(lines)
car = np.flatnonzero((cls <= 6) & ~unp); ctree = shapely.STRtree(lines[car])
CUM = {}
def cum(e):
    c = CUM.get(e)
    if c is None: c = CUM[e] = np.r_[0, np.cumsum(np.hypot(*np.diff(XY[e], axis=0).T))]
    return c
def along(e, d, s):
    """point s metres after the start of the edge driven in direction d (0 forward, 1 back) and the unit heading there"""
    c, P = cum(e), XY[e]; L = c[-1]; s = min(max(s, 0), L); q = L - s if d else s
    f = lambda v: np.array([np.interp(v, c, P[:, 0]), np.interp(v, c, P[:, 1])])
    a, b = f(max(0, q - 4)), f(min(L, q + 4)); h = b - a; h = h / (np.hypot(*h) or 1)
    return f(q), (-h if d else h)
right = lambda h: np.array([-h[1], h[0]])         # x east, z south: the driver's right
yaw = lambda h: math.atan2(h[0], -h[1])
def head(e, d, last):
    """heading over at most 18 m at the start (or end) of a driven edge"""
    L = LEN[e]; m = min(18, L); a, _ = along(e, d, L - m if last else 0); b, _ = along(e, d, L if last else m); h = b - a; return h / (np.hypot(*h) or 1)
turn = lambda a, b: math.degrees(math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]))   # > 0 to the right
def drives(e, d): return not one[e] or d == 0
def outs(n): return [(e, d) for e, d in at[n] if drives(e, d)]          # directed edges leaving a node
def ins(n): return [(e, 1 - d) for e, d in at[n] if drives(e, 1 - d)]   # directed edges arriving at it
end = lambda e, d: n0[e] if d else n1[e]
beg = lambda e, d: n1[e] if d else n0[e]
deg = np.bincount(n0, minlength=nN) + np.bincount(n1, minlength=nN)
log("edges", nE, "nodes", nN)
def clear(P):
    """distance from each point to the nearest carriageway edge (negative = on the road)"""
    P = np.asarray(P, float).reshape(-1, 2); g = shapely.points(P); a, b = tree.query(g, predicate="dwithin", distance=12); r = np.full(len(P), 12.0)
    np.minimum.at(r, a, shapely.distance(g[a], lines[b]) - HW[b]); return r
def settle(L, half, far=26):
    """moves lines (edge, dir, distance) back from a junction until their whole width is clear of every other road; None when there is no such place"""
    S_ = np.array([q[2] for q in L], float); ok = np.zeros(len(L), bool); todo = np.arange(len(L)); own = np.array([q[0] for q in L])
    for _ in range(far // 2 + 1):
        if not len(todo): break
        P = []
        for i in todo: p, h = along(L[i][0], L[i][1], S_[i]); r_ = right(h) * HW[L[i][0]]; P += [p - (r_ * 0.9 if one[L[i][0]] else 0), p + r_ * 0.45, p + r_ * 0.9]
        g = shapely.points(np.array(P)); a, b = tree.query(g, predicate="dwithin", distance=7.1); m = own[todo[a // 3]] != b; a, b = a[m], b[m]; hit = shapely.distance(g[a], lines[b]) < HW[b] + half
        bad_ = np.zeros(len(todo), bool); bad_[a[hit] // 3] = 1; ok[todo[~bad_]] = 1; todo = todo[bad_]; S_[todo] -= 2; todo = todo[S_[todo] > 2.5]
    return [float(v) if o else None for v, o in zip(S_, ok)]
# towns: many small junctions around
small = np.zeros(nN, bool); small[n0[cls >= 5]] = 1; small[n1[cls >= 5]] = 1; small &= deg >= 3; jt = cKDTree(NP[small])
def urban(P, r=300, n=12): return jt.query_ball_point(np.asarray(P).reshape(-1, 2), r, return_length=True) >= n
URB = urban(np.array([shapely.get_coordinates(shapely.line_interpolate_point(l, .5, normalized=True))[0] for l in lines]))
in_det = lambda x, z: -32000 <= x < 48000 and -32000 <= z < 16000

items = []        # kind, x, z, yaw, p, real
polys = []        # line kind, real, points
parks = []        # angle, ring, real
boards = []       # x, z, yaw, style, [(arrow, text, km)]
cand = []         # signs waiting for a free spot: kind, edge, dir, s, extra offset, p, real
def put(k, p, y, v=0, real=0): items.append((K[k], float(p[0]), float(p[1]), y, int(v), int(real)))
def beside(k, e, d, s, off, v=0, real=0, need=1): cand.append((k, e, d, s, off, v, real, need))

# ================================================================== source objects
az = shapely.union_all([shapely.from_wkb(r["geometry"]) for r in pq.read_table(f"{D}/division_area.parquet", columns=["geometry", "country", "subtype"]).to_pylist() if r["country"] == "AZ" and r["subtype"] == "country"])
az = az.simplify(0.0005); shapely.prepare(az)
src = defaultdict(list); want = {"traffic_signals", "crossing", "street_lamp", "bus_stop", "parking", "gate", "swing_gate", "lift_gate", "wall", "fence", "guard_rail", "jersey_barrier", "retaining_wall", "city_wall", "hedge",
        "bench", "waste_basket", "waste_disposal", "fire_hydrant", "bollard", "block", "fountain", "power_tower", "power_pole", "power_line", "toll_booth", "give_way", "stop", "lighting"}
T = pq.read_table(f"{D}/infrastructure.parquet", columns=["geometry", "class"]); G = shapely.from_wkb(T["geometry"].to_numpy()); C = np.array(T["class"].to_pylist(), dtype=object)
keep = np.isin(C, list(want)); G, C = G[keep], C[keep]; ce = shapely.get_coordinates(shapely.centroid(G)); ok = shapely.contains_xy(az, ce[:, 0], ce[:, 1])
for g, c in zip(shapely.transform(G[ok], lambda q: np.c_[to_world(q[:, 0], q[:, 1])]), C[ok]): src[c].append(g)
log("source", {k: len(v) for k, v in src.items()})
pts = lambda *ks: np.array([shapely.get_coordinates(g if g.geom_type == "Point" else g.centroid)[0] for k in ks for g in src[k]]).reshape(-1, 2)
def snap(P, r, tr=ctree, ids=car):
    """nearest edge within r metres of each point: edge (or -1), distance along it, side (+1 right of the drawn direction)"""
    g = shapely.points(P); a, b = tr.query_nearest(g, max_distance=r, all_matches=False); e = np.full(len(P), -1); e[a] = ids[b]; s = np.zeros(len(P)); s[a] = shapely.line_locate_point(lines[e[a]], g[a]); return e, s

# ------------------------------------------------------------------ roundabouts: small one-way loops close to a circle
rings = []; ring_of = {}
for e0 in np.flatnonzero(one & (LEN < 500)):
    if e0 in ring_of: continue
    q = [e0]; L = LEN[e0]; c = e0
    while len(q) < 24 and n1[c] != n0[e0] and L < 500:
        h = head(c, 0, True); o = [(turn(h, head(k, 0, False)), k) for k, d in at[n1[c]] if d == 0 and one[k]]
        if not o or min(o)[1] in q: break
        c = min(o)[1]; q.append(c); L += LEN[c]
    if n1[c] != n0[e0] or not 30 < L < 500: continue
    P = np.concatenate([XY[k][:-1] for k in q]); X, Z = P.T; A = -np.sum(X * np.roll(Z, -1) - np.roll(X, -1) * Z) / 2   # > 0: anticlockwise seen from above
    if 4 * math.pi * A / L ** 2 <= 0.82: continue
    pl = shapely.Polygon(P); ce = np.array(pl.centroid.coords[0]); nb = tree.query(pl.centroid, predicate="dwithin", distance=90); rad = float((shapely.distance(pl.centroid, lines[nb]) - HW[nb]).min()); rings.append((q, ce, rad))   # free middle: to the inner kerb, or to a road that cuts through
    for k in q: ring_of[k] = len(rings) - 1
ring_node = {int(n): r for r, (q, _, _) in enumerate(rings) for k in q for n in (n0[k], n1[k])}
log("roundabouts", len(rings))

# ------------------------------------------------------------------ signal junctions
P = pts("traffic_signals"); e, s = snap(P, 15); P, e, s = P[e >= 0], e[e >= 0], s[e >= 0]
lab = csgraph.connected_components(cKDTree(P).sparse_distance_matrix(cKDTree(P), 42))[1]
node_t = cKDTree(NP); dcar = np.zeros(nN, int); np.add.at(dcar, n0[cls <= 6], 1); np.add.at(dcar, n1[cls <= 6], 1)
crossP = pts("crossing"); ce_, cs_ = snap(crossP, 8); m = ce_ >= 0; crossP, ce_, cs_ = crossP[m], ce_[m], cs_[m]
cross_on = defaultdict(list)
for a, b in zip(ce_, cs_): cross_on[int(a)].append(float(b))
sig_nodes = set(); signals = []   # approach: edge, dir, stop distance from the start, group, offset, real spot
def wide(n, but):   # half width of the widest road met at a node, other than the approach itself
    return max([HW[k] for k, _ in at[n] if k != but and cls[k] <= 6] or [3])
zebras = {}       # (edge, distance) -> real
def zebra(e, s, real):
    for q in cross_on_done[e]:
        if abs(q - s) < 9: return False
    cross_on_done[e].append(s); zebras[(int(e), float(s))] = real; return True
cross_on_done = defaultdict(list)
for e_, s_ in zip(ce_, cs_): zebra(int(e_), float(s_), 1)
for c in range(lab.max() + 1):
    q = np.flatnonzero(lab == c); J = {int(n) for i in q for n in node_t.query_ball_point(P[i], 30) if dcar[n] >= 3}; off = int(abs(P[q].mean(0) @ [7, 13])) % 30
    if len(J) > 14: J = {int(n) for i in q for n in node_t.query_ball_point(P[i], 14) if dcar[n] >= 3}
    near = [(int(e[i]), float(s[i])) for i in q]
    ap = []
    for n in J:
        for k, d in ins(n):
            if cls[k] > 6 or unp[k] or (beg(k, d) in J and LEN[k] < 60): continue
            L = LEN[k]; stop = L - (wide(n, k) + 2.5); real = 0
            for ee, ss in near:                    # a signal mapped on the approach itself is the stop line
                ss = L - ss if d else ss
                if ee == k and 4 < L - ss < 45: stop = min(stop, ss); real = 1
            for ss in cross_on.get(k, []):         # stop before the crossing, not on it
                ss = L - ss if d else ss
                if L - 30 < ss < L: stop = min(stop, ss - 3.4)
            if stop < 4: continue
            ap.append((k, d, stop, real))
    if not ap:                                     # a crossing or a single point on a road with lights
        for i in q[:1]:
            k = int(e[i]); ss = float(s[i]); near_z = [v for v in cross_on_done[k] if abs(v - ss) < 25]
            if near_z: ss = near_z[0]
            for d in ([0] if one[k] else [0, 1]):
                st = (LEN[k] - ss if d else ss) - 3.4
                if 4 < st: ap.append((k, d, st, 1))
            if ap and not near_z: zebra(k, ss, 0)
        signals += [(k, d, st, 0, off, r) for k, d, st, r in ap]; continue
    sig_nodes |= J
    axis = [head(k, d, True) for k, d, _, _ in ap]; big = min(range(len(ap)), key=lambda i: (cls[ap[i][0]], -LEN[ap[i][0]])); dbl = lambda h: np.array([h[0] ** 2 - h[1] ** 2, 2 * h[0] * h[1]])
    for (k, d, st, r), h in zip(ap, axis):
        signals.append((k, d, st, int(dbl(h) @ dbl(axis[big]) < 0), off, r)); L = LEN[k]
        back = L - st - 3.4                        # made-up crossing at lights that have none mapped
        if not r and cls[k] >= 2 and URB[k] and not any(abs(v - (L - back if d == 0 else back)) < 32 for v in cross_on_done[k]) and st > 14:
            z = L - (wide(end(k, d), k) + 3); zebra(k, L - z if d else z, 0); signals[-1] = (k, d, z - 3.4, *signals[-1][3:])
log("signals", len(P), "junctions", lab.max() + 1, "approaches", len(signals))
sig_at = defaultdict(list)
for i, st in enumerate(settle(signals, 0.4)):      # a mapped line moves only if it would lie on another road
    if st is not None: signals[i] = (*signals[i][:2], st, *signals[i][3:])
signals = [q for q, st in zip(signals, settle(signals, 0.4)) if st is not None or q[5]]
for k, d, st, gr, off, r in signals:
    sig_at[(k, d)].append(st); w = HW[k]; arm = min(15, int(round(w))) if cls[k] <= 3 and w >= 4 else 0
    beside("signal", k, d, st + 0.4, 0.9, gr | arm << 1 | off << 5, r, 2); p, h = along(k, d, st)
    half = w if one[k] else w / 2                  # the line covers the lanes of this direction only
    put("line", p + right(h) * (0 if one[k] else w / 2), yaw(h), round(half * 10), r)
    if cls[k] <= 3 and st > 130 and not URB[k]: beside("sign", k, d, st - 110, 1.3, SG["lights"])

# ------------------------------------------------------------------ priority at the other junctions
real_stop, real_give = {}, {}
for kd, name in ((real_stop, "stop"), (real_give, "give_way")):
    Q = pts(name); a, b = snap(Q, 10)
    for q, k, ss in zip(Q, a, b):
        if k < 0: continue
        d = int(ss < LEN[k] / 2) if not one[k] else 0; kd[(int(k), d)] = LEN[k] - ss if d else ss
prio = []; yields = []
for n in np.flatnonzero(deg >= 3):
    n = int(n); A = [(k, d) for k, d in ins(n) if cls[k] <= 6 and not unp[k]]
    if n in sig_nodes or not A: continue
    if n in ring_node:
        for k, d in A:
            if k not in ring_of: yields.append((k, d, "ringgive", HW[rings[ring_node[n]][0][0]]))
        continue
    lev = [cls[k] + (2.5 if link[k] else 0) for k, _ in at[n]]; m = min(lev)
    if m > 4: continue
    minor = [(k, d) for k, d in A if cls[k] + (2.5 if link[k] else 0) >= m + 1]
    if not minor: continue
    for k, d in minor:
        if link[k] and cls[k] <= 1: yields.append((k, d, "give", 0)); continue
        yields.append((k, d, "give", wide(n, k)))
    if m <= 3 and not all(link[k] for k, _ in minor): prio += [(k, d, n) for k, d in A if cls[k] + (2.5 if link[k] else 0) == m]
base_ = settle([(k, d, LEN[k] - r - 1.4) for k, d, w, r in yields], 0.4)
for (k, d, w, r), free_ in zip(yields, base_):
    L = LEN[k]; st = free_ if free_ is not None else -1; real = 0
    for z in cross_on_done[k]:
        z = L - z if d else z
        if L - 12 < z < L: st = min(st, z - 3.2)
    if (k, d) in real_stop: w, st, real = "stop", min(L - 2, real_stop[(k, d)]), 1
    elif (k, d) in real_give: st, real = min(L - 2, real_give[(k, d)]), 1
    if st < 3: continue
    beside("sign", k, d, st, 0.8, SG[w], real); p, h = along(k, d, st); hw = HW[k]; half = hw if one[k] else hw / 2
    put("line" if w == "stop" else "yield", p + right(h) * (0 if one[k] else hw / 2), yaw(h), round(half * 10), real)
for k, d, n in prio:
    if LEN[k] > 45: beside("sign", k, d, LEN[k] - 28, 0.9, SG["prio"], 0, 3)
for q, ce, rad in rings:
    if rad > 2.5: put("island", ce, 0, round(rad * 10), 1)
    seen = []
    for k in q:
        for kk, dd in ins(int(n0[k])):
            if kk in ring_of or cls[kk] > 6: continue
            h = head(kk, dd, True); c = NP[n0[k]] - ce; c = c / (np.hypot(*c) or 1)
            if rad > 4 and c @ -h > 0.3 and all(c @ o < 0.8 for o in seen): seen.append(c); put("sign", ce + c * (rad - 1.4), yaw(-c), SG["chevr"])
log("yields", len(yields), "priority", len(prio))

# ------------------------------------------------------------------ crossings: made up only in towns where none is mapped near
KT = cKDTree(np.array([along(k, 0, s)[0] for k, s in zebras]))
for n in np.flatnonzero((dcar >= 3) & urban(NP)):
    n = int(n)
    if n in sig_nodes or n in ring_node: continue
    A = [(k, d) for k, d in at[n] if 2 <= cls[k] <= 4 and not link[k] and not unp[k]]
    if len(A) < 2 or KT.query(NP[n])[0] < 220: continue
    k, d = max(A, key=lambda q: LEN[q[0]]); r = wide(n, k) + 4
    if LEN[k] < r + 12 or E[k][11].any(): continue
    s_ = settle([(k, 1 - d, LEN[k] - r)], 2.2, 12)[0]                  # driven towards the junction
    if s_ is None or s_ < 8: continue
    s_ = LEN[k] - s_ if d == 0 else s_
    if not zebra(k, s_, 0): continue
    KT = cKDTree(np.r_[KT.data, [along(k, 0, s_)[0]]])
sg = {(k, d): v for (k, d), v in sig_at.items()}
for (k, ss), real in zebras.items():
    p, h = along(k, 0, ss)
    if np.interp(ss, cum(k), E[k][11]) > 0.3: continue
    put("zebra", p, yaw(h), round(HW[k] * 10), real)
    for d in ([0] if one[k] else [0, 1]):
        st = LEN[k] - ss if d else ss
        if any(0 < st - v < 30 for v in sg.get((k, d), [])): continue
        beside("sign", k, d, st - 2.6, 0.8, SG["cross"], 0, 2)
log("crossings", len(zebras), "real", sum(zebras.values()))

# ------------------------------------------------------------------ speed limits: where the limit of the graph changes, and repeated on long roads
sgt = pq.read_table(f"{D}/segment.parquet", columns=["geometry", "class", "speed_limits"]); rl = []; rv = []
for g, c, v in zip(sgt["geometry"].to_pylist(), sgt["class"].to_pylist(), sgt["speed_limits"].to_pylist()):
    if v and c in ROAD and ROAD[c] <= 6:
        sp = next((q["max_speed"]["value"] for q in v if q["max_speed"]), 0)
        if sp: rl.append(g); rv.append(sp)
rl = shapely.transform(shapely.from_wkb(np.array(rl, dtype=object)), lambda q: np.c_[to_world(q[:, 0], q[:, 1])]); rt = shapely.STRtree(rl); rv = np.array(rv)
mid = shapely.line_interpolate_point(lines, 0.5, normalized=True); raw = np.zeros(nE, int); a, b = rt.query_nearest(mid, max_distance=1.5, all_matches=False); raw[a] = rv[b]; mapped = raw == spd
def straight(e, d):
    """the edge a driver comes from when arriving at the start of (e, d) without turning"""
    h = head(e, d, False); b = [(abs(turn(head(k, q, True), h)), k, q) for k, q in ins(beg(e, d)) if k != e and cls[k] <= 6]
    return min(b) if b and min(b)[0] < 40 else None
sp_n = 0; placed = defaultdict(list)
for k in np.flatnonzero((cls <= 5) & ~unp & (LEN > 30)):
    if k in ring_of: continue
    for d in ([0] if one[k] else [0, 1]):
        pr = straight(k, d); v = int(spd[k]); s_ = 16 + (HW[k] if pr is None else 0); show = False
        if link[k] and cls[k] <= 2: show = pr is not None and spd[pr[1]] > v and mapped[k]
        elif pr is None: show = v != 60 and cls[k] <= 4 and LEN[k] > 120
        elif spd[pr[1]] != v: show = LEN[k] > 60 or mapped[k]
        L = LEN[k]; step = 1500 if URB[k] else 4000
        for q in ([s_] if show else []) + (list(np.arange(step, L - 200, step)) if cls[k] <= 3 and v != 60 else []):
            p, h = along(k, d, q); key = (int(p[0] // 300), int(p[1] // 300), v)
            if any(np.hypot(*(p - o)) < 260 and h @ g > 0.6 for i in (-1, 0, 1) for j in (-1, 0, 1) for o, g in placed[(key[0] + i, key[1] + j, v)]): continue
            placed[key].append((p, h)); beside("sign", k, d, q, 1.0, 32 + v // 10, int(mapped[k]), 2); sp_n += 1
log("speed signs", sp_n)

# ------------------------------------------------------------------ one-way streets, bends
for k in np.flatnonzero(one & (cls <= 6) & ~unp & (LEN > 25)):
    if k in ring_of: continue
    n = int(n1[k])      # who could turn into the far end the wrong way? only from a two-way road or a crossing one
    if dcar[n] >= 3 and any(not one[q] and cls[q] <= 6 for q, _ in at[n]) and n not in ring_node:
        beside("sign", k, 1, wide(n, k) + 2, 0.8, SG["noentry"], 0, 2)
    m = int(n0[k])
    if cls[k] >= 4 and not link[k] and dcar[m] >= 3 and any(not one[q] and cls[q] <= 6 for q, _ in at[m]): beside("sign", k, 0, wide(m, k) + 3, 0.8, SG["oneway"], 0, 2)
bends = 0; bent = defaultdict(list)
def lone(p, h, r):       # one warning covers the bends that follow it
    c = (int(p[0] // r), int(p[1] // r))
    if any(np.hypot(*(p - o)) < r and h @ v > 0 for i in (-1, 0, 1) for j in (-1, 0, 1) for o, v in bent[(c[0] + i, c[1] + j)]): return False
    bent[c].append((p, h)); return True
for k in np.flatnonzero((cls <= 5) & ~URB & ~link & (LEN > 120)):
    if k in ring_of: continue
    L = LEN[k]; S = np.arange(0, L, 12.0); c, P_ = cum(k), XY[k]; Q = np.c_[np.interp(S, c, P_[:, 0]), np.interp(S, c, P_[:, 1])]; h = np.diff(Q, axis=0)
    if len(h) < 6: continue
    g = np.degrees(np.arctan2(h[:-1, 0] * h[1:, 1] - h[:-1, 1] * h[1:, 0], (h[:-1] * h[1:]).sum(1))); i = 0
    while i < len(g):
        if abs(g[i]) < 5: i += 1; continue
        j = i
        while j + 1 < len(g) and g[j + 1] * g[i] > 0 and abs(g[j + 1]) >= 4: j += 1
        tot = g[i:j + 1].sum(); rad = (j - i + 1) * 12 / math.radians(abs(tot))
        if abs(tot) > 42 and rad < 90:
            bends += 1
            for d in ([0] if one[k] else [0, 1]):
                st = L - S[j + 1] if d else S[i]; rt_ = (tot > 0) != bool(d)
                if st > 40 and lone(*along(k, d, max(12, st - 90)), 320): beside("sign", k, d, max(12, st - 90), 1.2, SG["bendr" if rt_ else "bendl"], 0, 2)
            if rad < 40 and cls[k] <= 4:                            # chevrons on the outside of the bend, facing the driver
                for d in ([0] if one[k] else [0, 1]):
                    a_ = S[i] + (S[min(j + 1, len(S) - 1)] - S[i]) * 0.55; p, hh = along(k, d, L - a_ if d else a_); rt_ = (tot > 0) != bool(d)
                    side = -1 if rt_ else 1; q = p + right(hh) * side * (HW[k] + 1.6); _, h0 = along(k, d, (L - a_ if d else a_) - 25)
                    if clear([q])[0] > 0.6: put("sign", q, yaw(h0), SG["chevr" if rt_ else "chevl"])
        i = j + 1
log("bends", bends)

# ------------------------------------------------------------------ direction boards from shortest ways over the real graph
places = json.load(open(f"{OUT}/map.json"))["places"]; kinds = json.load(open(f"{OUT}/regions.json"))["kinds"]
town = [(p[0], p[1], p[2], p[3]) for p, q in zip(places, kinds) if q == "c" or (q == "t" and p[3] > 3000) or (q == "n" and p[3] > 40000)]
M = np.flatnonzero((cls <= 5) & ~unp); mid_ = np.unique(np.r_[n0[M], n1[M]]); idx = np.full(nN, -1); idx[mid_] = np.arange(len(mid_))
fa = np.r_[n0[M], n1[M[~one[M]]]]; fb = np.r_[n1[M], n0[M[~one[M]]]]; fe = np.r_[M * 2, M[~one[M]] * 2 + 1]; W = LEN[fe // 2] / np.maximum(20, spd[fe // 2]) * np.array([1, 1, 1, 1.1, 1.25, 1.7])[cls[fe // 2]]
o = np.lexsort((W, idx[fb], idx[fa])); fa, fb, fe, W = fa[o], fb[o], fe[o], W[o]; u = np.r_[True, (np.diff(idx[fa]) != 0) | (np.diff(idx[fb]) != 0)]; fa, fb, fe, W = fa[u], fb[u], fe[u], W[u]
R = sparse.csr_matrix((W, (idx[fb], idx[fa])), shape=(len(mid_),) * 2)                     # reversed: from the town outwards
ED = sparse.csr_matrix((fe + 1, (idx[fa], idx[fb])), shape=(len(mid_),) * 2)
big = sparse.csgraph.connected_components(R, connection="strong")[1]; main = np.bincount(big).argmax(); inn = np.flatnonzero(big == main); nt = cKDTree(NP[mid_[inn]])
hop = []; DS = []; KM = []; tw = []
for name, x, z, pop in town:
    d_, i = nt.query([x, z])
    if d_ > 3000: continue
    dist, pred = csgraph.dijkstra(R, indices=inn[i], return_predecessors=True); pred = np.where(pred < 0, np.arange(len(pred)), pred); nx = pred.copy()
    e1 = np.asarray(ED[np.arange(len(nx)), nx]).ravel() - 1; km = np.where(e1 >= 0, LEN[np.maximum(e1, 0) // 2], 0.0); jmp = nx.copy()
    for _ in range(18): km = km + km[jmp]; jmp = jmp[jmp]
    hop.append(e1.astype(np.int32)); DS.append(dist); KM.append(km); tw.append((name, x, z, pop))
hop = np.array(hop); KM = np.array(KM); DS = np.array(DS); pop = np.array([max(t[3], 2000) for t in tw]); log("towns", len(tw), "graph", len(mid_))
def board(k, d):
    """lines of the sign before the junction at the end of (k, d): (arrow, text, km)"""
    n = int(end(k, d)); J = {n}
    if n in ring_node: J = {int(v) for q in rings[ring_node[n]][0] for v in (n0[q], n1[q])}
    else:
        for _ in range(3):
            J |= {int(end(q, w)) for v in list(J) for q, w in outs(v) if cls[q] <= 4 and LEN[q] < 26 and deg[end(q, w)] >= 3 and np.hypot(*(NP[end(q, w)] - NP[n])) < 60}
    h = head(k, d, True); opt = {}
    for v in J:
        for q, w in outs(v):
            if q == k or cls[q] > 4 or unp[q] or q in ring_of or (end(q, w) in J and LEN[q] < 60): continue
            g = turn(h, head(q, w, False))
            if abs(g) < 150: opt[(q, w)] = g
    if len(opt) < 2: return None
    at_ = idx[n]
    if at_ < 0: return None
    go = defaultdict(list)
    for t in np.flatnonzero(np.isfinite(DS[:, at_])):
        if KM[t, at_] < 2500: continue
        way = np.array(tw[t][1:3]) - NP[n]
        if way @ h < -0.35 * np.hypot(*way): continue                     # a town behind the driver is reached by turning round, not announced here
        v = at_
        for _ in range(12):
            f = hop[t, v]
            if f < 0: break
            q, w = int(f // 2), int(f % 2)
            if (q, w) in opt: go[(q, w)].append(t); break
            v = idx[end(q, w)]
    rows = []; urb_ = URB[k]
    for (q, w), g in sorted(opt.items(), key=lambda v: (cls[v[0][0]], abs(v[1]))):
        ar = 0 if abs(g) < 28 else (1 if g > 0 else -1) * (1 if abs(g) < 62 else 2); L_ = []
        nm = names[q]
        if go[(q, w)]:
            t = max(go[(q, w)], key=lambda t: pop[t] ** 0.55 / (KM[t, at_] + 6000)); L_.append((ar, tw[t][0], int(round(KM[t, at_] / 1000))))
            near = [u_ for u_ in go[(q, w)] if u_ != t and KM[u_, at_] < KM[t, at_] * 0.7]
            if near and not urb_: u_ = min(near, key=lambda t: KM[t, at_]); L_.insert(0, (ar, tw[u_][0], int(round(KM[u_, at_] / 1000))))
        if nm and (urb_ or not L_) and re.search("[A-Za-zƏə]", nm): L_.insert(0, (ar, nm.replace(" küçəsi", " küç.").replace(" prospekti", " pr."), 0))
        if any(r[0] == ar for r in rows): continue
        rows += L_[:2]
    seen = set(); rows = [r for r in rows if not (r[1] in seen or seen.add(r[1]))]
    if len({r[0] for r in rows}) < 2: return None
    return sorted(rows[:5], key=lambda r: (r[0] != 0, r[0]))
done = defaultdict(list); wait = []
for n in np.flatnonzero(dcar >= 3):
    n = int(n)
    for k, d in ins(n):
        if cls[k] > 3 or link[k] or unp[k] or k in ring_of or LEN[k] < 40: continue
        if sum(cls[q] <= 4 for q, w in outs(n) if q != k) < 2 and n not in ring_node: continue
        b = board(k, d)
        if not b: continue
        p, h = along(k, d, LEN[k] - min(LEN[k] - 14, 70 if URB[k] else 170)); key = tuple((r[0], r[1]) for r in b); g = (int(p[0] // 500), int(p[1] // 500))
        if any(np.hypot(*(p - o)) < (160 if URB[k] else 600) and h @ hh > 0.7 for i in (-1, 0, 1) for j in (-1, 0, 1) for o, hh in done[(g[0] + i, g[1] + j)]): continue
        s_ = LEN[k] - min(LEN[k] - 14, 70 if URB[k] else 170); q = None
        for extra in (1.6, 2.2, 3, 4):
            q = p + right(h) * (HW[k] + extra)
            if clear([q])[0] > 1.2: break
            q = None
        if q is None: continue
        done[g].append((p, h)); boards.append((q[0], q[1], yaw(h), 1 if cls[k] == 0 else 0, b))
log("direction boards", len(boards))

# ------------------------------------------------------------------ settlement name boards where a road crosses the mapped boundary
loc = []
for r in pq.read_table(f"{D}/division_area.parquet", columns=["geometry", "country", "subtype", "names"]).to_pylist():
    nm = r["names"] and r["names"]["primary"]
    if r["country"] == "AZ" and r["subtype"] == "locality" and nm and re.search("[A-Za-zƏə]", nm): loc.append((nm, shapely.make_valid(shapely.transform(shapely.from_wkb(r["geometry"]), lambda q: np.c_[to_world(q[:, 0], q[:, 1])]))))
lt = shapely.STRtree(lines); nset = 0; ent = defaultdict(list)
for nm, g in loc:
    if g.area > 4e8: continue
    bd = g.boundary; shapely.prepare(g)
    for k in lt.query(bd, predicate="crosses"):
        if cls[k] > 4 or link[k] or unp[k]: continue
        x = shapely.get_coordinates(shapely.intersection(lines[k], bd))[:1]
        if not len(x): continue
        ss = float(shapely.line_locate_point(lines[k], shapely.Point(x[0])))
        for d in ([0] if one[k] else [0, 1]):
            st = LEN[k] - ss if d else ss; p, h = along(k, d, st); inside = shapely.contains_xy(g, *(p + h * 12))
            if not inside or any(np.hypot(*(p - o)) < 400 for o in ent[nm]): continue
            for extra in (1.4, 2, 3):
                q = p + right(h) * (HW[k] + extra)
                if clear([q])[0] > 0.8: ent[nm].append(p); boards.append((q[0], q[1], yaw(h), 2, [(0, nm, 0)])); nset += 1; break
log("settlement boards", nset, "of", len(loc))

# ------------------------------------------------------------------ mapped point objects
def aside(P, r, off, tr=ctree, ids=car):
    """yields (point, heading, edge): mapped points moved off the carriageway when they stand on it, heading along the lane next to them"""
    e_, s_ = snap(P, r, tr, ids); free = clear(P)
    for p, k, ss, f in zip(P, e_, s_, free):
        if k < 0: yield p, None, -1; continue
        c, h = along(int(k), 0, ss); side = right(h) @ (p - c); sd = 1 if side >= 0 else -1; hh = h if sd > 0 else -h
        if f < off: p = c + right(h) * sd * (HW[k] + off)
        yield p, hh, int(k)
allE = np.arange(nE)
bad = Counter()
def fits(p, m=0.25):
    ok = clear([p])[0] > m; bad["on road"] += not ok; return ok
for p, h, k in aside(pts("street_lamp"), 30, 0.7, tree, allE):
    if fits(p): put("lamp", p, yaw(right(h)) if h is not None else 0, 0, 1)
for p, h, k in aside(pts("bus_stop"), 30, 2.3):
    if h is not None and fits(p, 1.0): put("stop", p, yaw(h), 0, 1)
for name, kind in (("bench", "bench"), ("waste_basket", "bin"), ("waste_disposal", "bin"), ("fire_hydrant", "hydrant"), ("fountain", "fountain"), ("lighting", "mast")):
    r = 3 if kind == "fountain" else 0.6
    for p, h, k in aside(pts(name), 25, r, tree, allE):
        if fits(p, r - 0.3): put(kind, p, yaw(right(h)) if h is not None else 0, 0, 1)
for g in src["bollard"] + src["block"]:
    if g.geom_type == "Point" and clear([g.coords[0]])[0] > -9: 
        for p, h, k in aside(np.array(g.coords), 12, 0.5, tree, allE): put("bollard", p, yaw(h) if h is not None else 0, 0, 1)
# gates and lift gates stand across their road, always open: posts beside the carriageway
for name, kind in (("gate", "gate"), ("swing_gate", "gate"), ("lift_gate", "lift"), ("toll_booth", "booth")):
    P = pts(name); a, b = snap(P, 5, tree, allE)
    for k, ss in zip(a, b):
        if k < 0: continue
        p, h = along(int(k), 0, ss); w = HW[k]
        if np.interp(ss, cum(k), E[k][11]) > 0.3: continue
        if kind == "booth": p = p + right(h) * (w + 1.6)
        if kind == "booth" and not fits(p, 1): continue
        put(kind, p, yaw(h), round(w * 10), 1)
pl = src["power_line"]; lt2 = shapely.STRtree(pl)
for name, kind in (("power_tower", "pylon"), ("power_pole", "pole")):
    P = pts(name); a, b = lt2.query_nearest(shapely.points(P), max_distance=30, all_matches=False); near = dict(zip(a, b)); f = clear(P)
    for i, p in enumerate(P):
        y = 0
        if i in near:
            l = pl[near[i]]; s_ = shapely.line_locate_point(l, shapely.Point(p)); q = shapely.get_coordinates([shapely.line_interpolate_point(l, max(0, s_ - 15)), shapely.line_interpolate_point(l, s_ + 15)]); y = yaw(q[1] - q[0])
        if f[i] < (3 if kind == "pylon" else 0.3): bad["pylon on road"] += 1; continue
        put(kind, p, y, 0, 1)
log("mapped points", Counter(KIND[i[0]] for i in items if i[5]), dict(bad))

# ------------------------------------------------------------------ mapped lines, cut where they would stand on a carriageway
for name, kind in (("wall", "wall"), ("retaining_wall", "wall"), ("city_wall", "wall"), ("fence", "fence"), ("hedge", "hedge"), ("guard_rail", "rail"), ("jersey_barrier", "jersey")):
    for g in src[name]:
        if g.geom_type == "Point": continue
        for l in shapely.get_parts(g.boundary if "Polygon" in g.geom_type else g):
            l = shapely.simplify(l, 0.3); near = tree.query(l, predicate="dwithin", distance=8)
            if len(near): l = shapely.difference(l, shapely.union_all(shapely.buffer(lines[near], HW[near] + 0.4, cap_style="flat")))
            for q in shapely.get_parts(l):
                if q.geom_type == "LineString" and q.length > 2: polys.append((LINE.index(kind), 1, shapely.get_coordinates(q)))
log("mapped lines", len(polys))

# ------------------------------------------------------------------ parking areas
n_ = 0
for g in src["parking"]:
    if "Polygon" not in g.geom_type: continue
    for q in shapely.get_parts(shapely.make_valid(g)):
        if q.geom_type != "Polygon" or q.area < 120 or q.area > 60000: continue
        q = shapely.simplify(shapely.Polygon(q.exterior), 0.4); r = shapely.get_coordinates(shapely.oriented_envelope(q)); a, b = r[1] - r[0], r[2] - r[1]; v = a if np.hypot(*a) > np.hypot(*b) else b
        parks.append((math.atan2(v[1], v[0]) % math.pi, shapely.get_coordinates(q.exterior)[:-1], 1)); n_ += 1
        k, ss = snap(np.array(q.centroid.coords), 80); k = int(k[0])
        if k >= 0 and q.area > 400:
            x = shapely.shortest_line(q, lines[k]); ss = float(shapely.line_locate_point(lines[k], shapely.Point(x.coords[1]))); c, h = along(k, 0, ss); d = 0 if one[k] or right(h) @ (np.array(q.centroid.coords[0]) - c) > 0 else 1
            beside("sign", k, d, LEN[k] - ss if d else ss, 0.9, SG["park"], 0, 2)
log("parking areas", n_)

# ------------------------------------------------------------------ guard rails: medians of fast roads, and edges with a drop
class Hgt:
    def __init__(s): s.c = {}
    def tile(s, la, lo):
        if (la, lo) not in s.c:
            f = f"{D}/hgt/N{la}E{lo:03d}.hgt.gz"; a = np.frombuffer(gzip.open(f).read(), ">i2") if os.path.exists(f) else np.zeros(9, ">i2"); n = int(math.sqrt(a.size)); s.c[(la, lo)] = a.reshape(n, n).astype(np.float32)
        return s.c[(la, lo)]
    def __call__(s, P):
        lon, lat = to_lonlat(P[:, 0], P[:, 1]); r = np.zeros(len(P)); la, lo = np.floor(lat).astype(int), np.floor(lon).astype(int)
        for a, b in set(zip(la.tolist(), lo.tolist())):
            m = (la == a) & (lo == b); t = s.tile(a, b); n = t.shape[0] - 1; y, x = (1 - (lat[m] - a)) * n, (lon[m] - b) * n; i, j = np.minimum(y.astype(int), n - 1), np.minimum(x.astype(int), n - 1); u, v = y - i, x - j
            r[m] = (t[i, j] * (1 - v) + t[i, j + 1] * v) * (1 - u) + (t[i + 1, j] * (1 - v) + t[i + 1, j + 1] * v) * u
        return r
H = Hgt(); mapped_rail = cKDTree(np.concatenate([p[2] for p in polys if p[0] in (0, 4)] or [np.zeros((1, 2))])); rail_m = 0
sel = np.flatnonzero(((cls <= 1) & one & ~link) | ((cls <= 4) & ~URB & ~unp & ~link)); A1, A2 = [], []; meta = []
for k in sel:
    L = LEN[k]
    if L < 60: continue
    S = np.arange(12, L - 11, 8.0); c, P_ = cum(k), XY[k]; Q = np.c_[np.interp(S, c, P_[:, 0]), np.interp(S, c, P_[:, 1])]; h = np.gradient(Q, axis=0); h /= np.maximum(1e-6, np.hypot(*h.T))[:, None]
    if len(Q) < 4 or E[k][11].max() > 0.3: continue
    r_ = np.c_[-h[:, 1], h[:, 0]]; meta.append((k, len(Q))); A1.append(Q); A2.append(r_)
A1, A2 = np.concatenate(A1), np.concatenate(A2); own = np.concatenate([np.full(n, k) for k, n in meta]); w = HW[own]; h0 = H(A1); stp = np.concatenate([np.arange(n) for _, n in meta])
opp = np.zeros(len(own), bool); med = A1 - A2 * (w + 14)[:, None]; g = shapely.linestrings(np.stack([A1 - A2 * (w + 0.3)[:, None], A1 - A2 * (w + 26)[:, None]], 1)); a, b = tree.query(g, predicate="intersects"); fast = (cls[b] <= 1) & one[b] & (b != own[a]); opp[a[fast]] = 1
for side in (1, -1):
    Q = A1 + A2 * (side * (w + 1.1))[:, None]; free = clear(Q); drop = h0 - H(A1 + A2 * (side * (w + 16))[:, None])
    need = (drop > 5) & (cls[own] <= 4) & ~URB[own]
    if side < 0: need |= opp & (cls[own] <= 1) & one[own]
    need &= free > (0.9 if side > 0 else 0.55); need &= mapped_rail.query(Q)[0] > 12
    i = 0; n = len(Q)
    while i < n:
        if not need[i]: i += 1; continue
        j = i
        while j + 1 < n and own[j + 1] == own[i] and need[j + 1] and stp[j + 1] == stp[j] + 1: j += 1
        if j - i >= 3:
            q = shapely.get_coordinates(shapely.simplify(shapely.LineString(Q[i:j + 1]), 0.25)); polys.append((0, 0, q)); rail_m += (j - i) * 8
        i = j + 1
log("made-up guard rails", round(rail_m / 1000), "km")

# ------------------------------------------------------------------ lane arrows before signals on roads with more than one lane per direction
for k, d, st, gr, off, r in signals:
    c = int(cls[k]); lanes = 1 if link[k] or c > 6 else (3 if c <= 2 else 2 if c <= 4 else 1) if one[k] else (2 if c <= 2 else 1)
    if lanes < 2 or st < 30: continue
    h = head(k, d, True); g = [turn(h, head(q, w, False)) for q, w in outs(int(end(k, d))) if q != k and cls[q] <= 6]; lw = HW[k] * 2 / (lanes if one[k] else lanes * 2)
    R_, L_ = any(35 < v < 150 for v in g), any(-150 < v < -35 for v in g); S_ = any(abs(v) <= 35 for v in g)
    for i in range(lanes):                         # 1 straight, 2 right, 4 left
        t = (1 if S_ else 0) | (2 if i == 0 and R_ else 0) | (4 if i == lanes - 1 and L_ else 0) or (2 if i == 0 and R_ else 4 if L_ else 1)
        for back in (9, 30):
            if st - back > 14: p, hh = along(k, d, st - back); put("arrow", p + right(hh) * (HW[k] - lw * (i + 0.5)), yaw(hh), t)

# ------------------------------------------------------------------ find a free spot for everything that stands beside a road
B = [(along(k, d, s)) for _, k, d, s, *_ in cand]; base = np.array([b[0] for b in B]); hd = np.array([b[1] for b in B]); rt_ = np.c_[-hd[:, 1], hd[:, 0]]; hw = np.array([HW[c[1]] for c in cand]); off = np.array([c[4] for c in cand]); nd = np.array([c[7] for c in cand])
dk = np.array([np.interp(LEN[c[1]] - c[3] if c[2] else c[3], cum(c[1]), E[c[1]][11]) for c in cand]); found = np.zeros(len(cand), bool); spot = base.copy()
for extra in (0, 0.6, 1.3, 2.2, 3.4):
    q = np.flatnonzero(~found & (dk < 0.3)); Q = base[q] + rt_[q] * (hw[q] + off[q] + extra)[:, None]; good = clear(Q) > 0.45; spot[q[good]] = Q[good]; found[q[good]] = True
lost = Counter()
order = sorted(np.flatnonzero(found), key=lambda i: (cand[i][0] != "signal", nd[i])); g = defaultdict(list)
for i in order:                                    # two posts do not stand in the same place: the later one moves back along the road, else goes
    k, e_, d, s_, o_, v, real, need = cand[i]; p = spot[i]
    for back in (0, 1.6, 3.2):
        q = p - hd[i] * back; c = (int(q[0] // 4), int(q[1] // 4))
        if all(np.hypot(*(q - u)) >= 1.4 for a in (-1, 0, 1) for b in (-1, 0, 1) for u in g[(c[0] + a, c[1] + b)]) and (back == 0 or clear([q])[0] > 0.4): g[c].append(q); put(k, q, yaw(hd[i]), v, real); break
    else: lost["crowded"] += 1
lost["no room"] = int((~found).sum()); log("beside roads", len(cand), "lost", dict(lost))

# ================================================================== write 8 km tiles; inside: chunks
chunks = defaultdict(lambda: ([], [], [], [])); ck = lambda x, z: (int(x // CHUNK), int(z // CHUNK))
seen = set()
for it in items:
    k = (it[0], round(it[1]), round(it[2]), round(it[3], 1))
    if k in seen: continue
    seen.add(k); chunks[ck(it[1], it[2])][0].append(it)
for k, real, P_ in polys:                         # lines are cut at chunk borders so that every piece belongs to one chunk
    l = shapely.LineString(P_); x0, z0, x1, z1 = l.bounds
    for cz in range(int(z0 // CHUNK), int(z1 // CHUNK) + 1):
        for cx in range(int(x0 // CHUNK), int(x1 // CHUNK) + 1):
            q = shapely.clip_by_rect(l, cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK)
            for u in shapely.get_parts(q):
                if u.geom_type == "LineString" and u.length > 0.5: chunks[(cx, cz)][1].append((k, real, shapely.get_coordinates(u)))
for a, r, real in parks: c = r.mean(0); chunks[ck(*c)][2].append((a, r, real))
for b in boards: chunks[ck(b[0], b[1])][3].append(b)
tiles = defaultdict(list); per = int(TILE // CHUNK)
for (cx, cz), v in chunks.items(): tiles[(cx // per, cz // per)].append((cx, cz, v))
os.makedirs(f"{OUT}/infra", exist_ok=True)
for f in glob.glob(f"{OUT}/infra/*.bin"): os.remove(f)
A256 = lambda y: int(round(y / (2 * math.pi) * 256)) % 256
sha = hashlib.sha1(); idx_ = {}; tot = 0; cnt = {}
for (tx, tz), L in sorted(tiles.items()):
    st = {}; s_ = lambda t: st.setdefault(t, len(st)); v = [len(L)]
    for cx, cz, (I, P_, Q, Bo) in sorted(L, key=lambda q: q[:2]):
        X, Z = cx * CHUNK, cz * CHUNK; dm = lambda a, o: int(round((a - o) * 10)); v += [cx - tx * per, cz - tz * per, len(I)]
        for k, x, z, y, p, r in sorted(I): v += [k * 2 + r, dm(x, X), dm(z, Z), A256(y), p]
        v.append(len(P_))
        for k, r, c in P_:
            c = np.round((c - [X, Z]) * 10).astype(int); v += [k * 2 + r, len(c), *(zz(int(w)) for w in np.diff(np.r_[[[0, 0]], c], axis=0).ravel())]
        v.append(len(Q))
        for a, c, r in Q:
            c = np.round((c - [X, Z]) * 10).astype(int); v += [int(round(a / math.pi * 256)) % 256, len(c), *(zz(int(w)) for w in np.diff(np.r_[[[0, 0]], c], axis=0).ravel())]
        v.append(len(Bo))
        for x, z, y, sty, rows in Bo: v += [dm(x, X), dm(z, Z), A256(y), sty, len(rows)] + [w for a, t, km in rows for w in (a + 2, s_(t), km)]
    hd_ = json.dumps({"s": list(st)}, ensure_ascii=False, separators=(",", ":")).encode(); raw_ = gzip.compress(len(hd_).to_bytes(4, "little") + hd_ + varint(v), 9, mtime=0)
    open(f"{OUT}/infra/{tx}_{tz}.bin", "wb").write(raw_); sha.update(raw_); idx_[f"{tx}_{tz}"] = 1; tot += len(raw_)
kept = Counter((i[0], bool(i[5])) for v in chunks.values() for i in v[0])
for i in range(len(KIND)):
    a, b = kept[(i, True)], kept[(i, False)]; cnt[KIND[i]] = [a, b]
cnt["lines"] = [sum(1 for p in polys if p[1]), sum(1 for p in polys if not p[1])]; cnt["parking"] = [len(parks), 0]; cnt["boards"] = [0, len(boards)]
open(f"{SRC}/infraIndex.ts", "w").write(f"/** Written by tools/gis/infra.py: version of public/data/infra, its 8 km tiles, and how many objects are [mapped, made up]. */\nexport const INFRA_VERSION = '{sha.hexdigest()[:10]}';\nexport const INFRA_TILES = new Set('{' '.join(idx_)}'.split(' '));\nexport const INFRA_COUNT: Record<string, [number, number]> = {json.dumps(cnt)};\n")
log("tiles", len(idx_), round(tot / 1e6, 2), "MB", cnt); log("Baku region", Counter((KIND[i[0]], i[5]) for i in items if in_det(i[1], i[2])))
