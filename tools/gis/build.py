"""Offline step 3: turn the extract + road graph into streaming packs, navigation graph and map data.

Usage: python build.py GIS_DIR OUT_DIR
"""
import gzip, hashlib, json, math, os, pickle, sys, time
from collections import Counter, defaultdict
from multiprocessing import Pool
import numpy as np, pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc, shapely
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from common import *

D, OUT = sys.argv[1], sys.argv[2]
t0 = time.time()
def log(*a): print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
# regions: detail (Absheron: Baku + Sumqayit) and the rest of the country
DET = dict(key="a", x0=-32000, z0=-32000, x1=48000, z1=16000, pack=4000, tstep=31.25, cstep=7.8125)
CTY = dict(key="c", x0=-448000, z0=-176000, x1=112000, z1=240000, pack=8000, tstep=62.5, cstep=31.25)
def in_det(x, z): return (x >= DET["x0"]) & (x < DET["x1"]) & (z >= DET["z0"]) & (z < DET["z1"])

az = next(shapely.from_wkb(r["geometry"]) for r in pq.read_table(f"{D}/division_area.parquet").to_pylist()
          if r["country"] == "AZ" and r["subtype"] == "country").simplify(0.0005)
shapely.prepare(az)
def table(n, cols, only_az=True):
    t = pq.read_table(f"{D}/{n}.parquet", columns=["geometry", "bbox"] + cols)
    b = t["bbox"].combine_chunks(); g = lambda k: pc.struct_field(b, k).to_numpy(zero_copy_only=False)
    if only_az: t = t.filter(pa.array(shapely.contains_xy(az, (g("xmin") + g("xmax")) / 2, (g("ymin") + g("ymax")) / 2)))
    return t
def proj(geo):
    return shapely.transform(geo, lambda c: np.c_[to_world(c[:, 0], c[:, 1])])

# ------------------------------------------------------------------ rasters
LC = {"barren": STEPPE, "shrub": SCRUB, "forest": FOREST, "crop": CROP, "grass": GRASS, "urban": URBAN, "wetland": GRASS, "moss": GRASS, "snow": ROCK}
LU = {"park": GRASS, "grass": GRASS, "garden": GRASS, "cemetery": GRASS, "pitch": GRASS, "stadium": GRASS, "recreation_ground": GRASS, "golf_course": GRASS,
      "orchard": FOREST, "forest": FOREST, "allotments": FOREST, "vineyard": CROP, "farmland": CROP, "meadow": GRASS, "industrial": INDUSTRIAL,
      "works": INDUSTRIAL, "railway": INDUSTRIAL, "quarry": ROCK, "residential": URBAN, "commercial": PLAZA, "retail": PLAZA, "pedestrian": PLAZA, "plaza": PLAZA,
      "beach": SAND, "greenhouse_horticulture": CROP}
LD = {"forest": FOREST, "wood": FOREST, "beach": SAND, "sand": SAND, "bare_rock": ROCK, "rock": ROCK, "scrub": SCRUB, "grassland": GRASS, "grass": GRASS}

def layers():
    lc = table("land_cover", ["subtype", "cartography"], False)
    mz = pc.struct_field(lc["cartography"].combine_chunks(), "max_zoom")
    lc = lc.filter(pc.equal(mz, 15)); r = []
    r += [(LC[s], g, 0) for s, g in zip(lc["subtype"].to_pylist(), proj(shapely.from_wkb(lc["geometry"].to_numpy()))) if s in LC]
    for i, (n, M) in enumerate((("land", LD), ("land_use", LU))):
        t = table(n, ["class"], False)
        G = shapely.from_wkb(t["geometry"].to_numpy())
        ok = [k for k, (c, g) in enumerate(zip(t["class"].to_pylist(), G)) if c in M and g.geom_type.endswith("Polygon")]
        cl = t["class"].to_pylist()
        r += [(M[cl[k]], g, i + 1) for k, g in zip(ok, proj(G[ok]))]
    a = shapely.area([x[1] for x in r])
    r = [r[k] for k in sorted(range(len(r)), key=lambda k: (r[k][2], -a[k]))]
    t = table("water", ["subtype", "class"], False)
    G = shapely.from_wkb(t["geometry"].to_numpy()); lake, sea = [], []
    for c, g, s in zip(t["class"].to_pylist(), proj(G), t["subtype"].to_pylist()):
        if not g.geom_type.endswith("Polygon") or s == "human_made": continue
        if s == "ocean": continue
        (sea if g.area > 2e10 else lake).append(g)
    return r, lake, sea

def raster(rg, lays, lake, sea, roads):
    st = rg["cstep"]; W, H = int((rg["x1"] - rg["x0"]) / st) + 1, int((rg["z1"] - rg["z0"]) / st) + 1
    box = shapely.box(rg["x0"], rg["z0"], rg["x1"], rg["z1"])
    im = Image.new("L", (W, H), STEPPE); dr = ImageDraw.Draw(im)
    def poly(dr, g, v, holes=None):
        for p in shapely.get_parts(g):
            c = lambda q: [tuple(k) for k in ((shapely.get_coordinates(q) - (rg["x0"], rg["z0"])) / st)]
            e = c(p.exterior)
            if len(e) > 2: dr.polygon(e, fill=v)
            if holes is not None:
                for h in p.interiors: dr.polygon(c(h), fill=holes)
    def clip(gs):
        gs = np.asarray(gs, object); gs = gs[shapely.intersects(gs, box)]
        big = shapely.get_num_coordinates(gs) > 5000
        gs[big] = [shapely.make_valid(g).intersection(box.buffer(500)) if not g.is_valid else g.intersection(box.buffer(500)) for g in gs[big]]
        return gs
    allg = np.array([l[1] for l in lays], object); hit = shapely.intersects(allg, box)
    for k in np.flatnonzero(hit): poly(dr, allg[k], lays[k][0])
    for g in clip(lake): poly(dr, g, WATER)
    ms = Image.new("L", (W, H), 0); ds = ImageDraw.Draw(ms)
    for g in clip(sea):
        for p in shapely.get_parts(g):
            if p.geom_type == "Polygon": poly(ds, p, 1, 0)
    mr = Image.new("L", (W, H), 0); d2 = ImageDraw.Draw(mr); w = max(4, int(60 / st))
    for xy in roads: d2.line([tuple(k) for k in ((xy - (rg["x0"], rg["z0"])) / st)], fill=1, width=w)
    a = np.array(im); s = np.array(ms).astype(bool); near = np.array(mr).astype(bool)
    a[s & ~near] = SEA_C; a[s & near] = PLAZA
    return a

# ------------------------------------------------------------------ buildings
def rnd(x, z, k):
    h = (np.floor(x * 10).astype(np.int64) * 73856093) ^ (np.floor(z * 10).astype(np.int64) * 19349663) ^ (k * 83492791)
    h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) & 0xFFFF) / 65536.0
CLASSIC, PANEL, GLASS, HOUSE, INDUS, STONE, MODERN, FLAME, DOME, SHOP = range(10)
SPECIAL = {(49.826845, 40.359160): FLAME, (49.825804, 40.359924): FLAME, (49.826577, 40.360624): FLAME, (49.867589, 40.396063): DOME}

def buildings(roads_major, covers):
    t = table("building", ["class", "height", "num_floors"])
    G = proj(shapely.from_wkb(t["geometry"].to_numpy()))
    multi = shapely.get_type_id(G) == 6
    G[multi] = [max(shapely.get_parts(g), key=lambda p: p.area) for g in G[multi]]
    G = shapely.simplify(shapely.polygons(shapely.get_exterior_ring(G)), 0.5)
    area = shapely.area(G); ok = (area > 14) & (shapely.get_type_id(G) == 3) & (shapely.get_num_coordinates(G) >= 4)
    big = shapely.get_num_coordinates(G) > 60; G[big] = shapely.simplify(G[big], 1.6)
    # keep main carriageways clear of misregistered / tunnel-top footprints
    tr = shapely.STRtree(roads_major); q = tr.query(G, predicate="intersects")[0]; hit = np.zeros(len(G), bool); hit[q] = True
    h = t["height"].to_numpy(zero_copy_only=False).astype(float); fl = t["num_floors"].to_numpy(zero_copy_only=False).astype(float)
    ok &= ~(hit & ~(h > 60))
    log("buildings", len(G), "removed on roads", int((hit & ~(h > 60)).sum()), "kept", int(ok.sum()))
    G, area, h, fl = G[ok], area[ok], h[ok], fl[ok]; cls = np.array([c or "" for c in t["class"].to_pylist()], object)[ok]
    c = shapely.centroid(G); x, z = shapely.get_x(c), shapely.get_y(c)
    asp = np.ones(len(G)); wid = np.sqrt(area); m = area > 450
    r = shapely.get_coordinates(shapely.oriented_envelope(G[m])).reshape(-1, 5, 2)
    a_, b_ = np.hypot(*(r[:, 1] - r[:, 0]).T), np.hypot(*(r[:, 2] - r[:, 1]).T)
    asp[m] = np.maximum(a_, b_) / np.maximum(1, np.minimum(a_, b_)); wid[m] = np.minimum(a_, b_)
    det = in_det(x, z); cov = np.zeros(len(G), np.uint8)
    for rg, mk in ((DET, det), (CTY, ~det)):
        cov[mk] = covers[rg["key"]][((z[mk] - rg["z0"]) / rg["cstep"]).astype(int), ((x[mk] - rg["x0"]) / rg["cstep"]).astype(int)]
    d = np.hypot(x - 0, z - 2600) / 1000        # km from the historic centre
    r1, r2, r3 = rnd(x, z, 1), rnd(x, z, 2), rnd(x, z, 3)
    F = np.where(r1 < .72, 1, 2).astype(float); S = np.where(r2 < .55, HOUSE, STONE)
    def rule(mask, floors, style):
        F[mask] = np.broadcast_to(floors, F.shape)[mask]; S[mask] = np.broadcast_to(style, S.shape)[mask]
    ctr, city = d < 2.6, d < 9
    rule(ctr & (area > 90), np.floor(2 + r1 * 3), CLASSIC)
    rule((area > 260) & ~ctr, np.where(r1 < .7, 1, 2), np.where(r2 < .4, SHOP, STONE))
    rule(ctr & (area > 260), np.floor(3 + r1 * 3), CLASSIC)
    slab = (area > 480) & (area < 4200) & (wid > 9) & (wid < 20) & (asp > 1.9) & np.isin(cov, (URBAN, GRASS, PLAZA, STEPPE, FOREST))
    rule(slab & det, np.where(r1 < .5, 5, np.where(r1 < .9, 9, 12)), PANEL)
    rule(slab & ~det & (cov == URBAN), np.where(r1 < .5, 1, np.where(r1 < .9, 4, 5)), np.where(r1 < .5, STONE, PANEL))
    comp = (area > 420) & (area < 1500) & (asp <= 1.9) & det & city & (cov != INDUSTRIAL)
    rule(comp, np.where(r1 < .35, np.floor(5 + r3 * 4), np.where(r1 < .75, np.floor(10 + r3 * 7), 2)), np.where(r2 < .75, MODERN, CLASSIC))
    rule((area > 4200) | ((cov == INDUSTRIAL) & (area > 200)), 2, INDUS)
    for n, f, s in (("apartments", None, None), ("industrial", 2, INDUS), ("warehouse", 2, INDUS), ("manufacture", 2, INDUS), ("retail", 2, SHOP), ("supermarket", 2, SHOP),
                    ("garages", 1, INDUS), ("garage", 1, INDUS), ("school", 3, CLASSIC), ("kindergarten", 2, CLASSIC), ("hospital", 4, CLASSIC), ("cowshed", 1, INDUS), ("house", None, HOUSE)):
        k = cls == n
        if n == "apartments": rule(k & (F < 4), np.where(r1 < .5, 5, 9), np.where(r2 < .5, PANEL, MODERN))
        elif f is None: S[k] = s
        else: rule(k, f, s)
    hh = F * 3.1 + 0.6 + r3 * .5
    k = fl > 0; hh[k] = fl[k] * 3.15 + 0.8
    S[k & (fl >= 6) & (S != PANEL) & (S != GLASS)] = MODERN; S[k & (fl >= 4) & np.isin(S, (HOUSE, STONE, SHOP, INDUS))] = CLASSIC
    k = h > 0; hh[k] = h[k]; S[(k & (h > 70)) | (fl > 22)] = GLASS
    lon, lat = to_lonlat(x, z)
    for (lo, la), s in SPECIAL.items():
        i = np.argmin(np.hypot((lon - lo) * .76, lat - la)); S[i] = s
        if s == DOME: hh[i] = 46
        log("landmark", s, "height", hh[i], "offset m", round(float(np.hypot((lon[i] - lo) * 84000, (lat[i] - la) * 111000)), 1))
    hip = (S == HOUSE) & (area < 260) & (area > 45) & (shapely.area(shapely.convex_hull(G)) / area < 1.08) & (r3 < .75)
    est = float(((h > 0) | (fl > 0)).mean())
    log("heights known for", f"{est:.1%}")
    code = S + 16 * hip + 64 * np.floor(rnd(x, z, 5) * 16).astype(int)
    return G, x, z, area, np.clip(hh, 2.4, 320), code, est

# ------------------------------------------------------------------ terrain
def mosaic():
    m = np.zeros((4 * 3600 + 1, 7 * 3600 + 1), np.int16)
    for la in range(38, 42):
        for lo in range(44, 51):
            f = f"{D}/hgt/N{la}E{lo:03d}.hgt.gz"
            a = np.frombuffer(gzip.open(f).read(), ">i2").reshape(3601, 3601).astype(np.int16)
            m[(41 - la) * 3600:(41 - la) * 3600 + 3601, (lo - 44) * 3600:(lo - 44) * 3600 + 3601] = a
    m[m < -200] = -28
    return np.maximum(m, -28)
def terrain(x0, z0, n, step, opening):
    """n x n heights starting at x0,z0"""
    xs = x0 + np.arange(n) * step; zs = z0 + np.arange(n) * step
    lon, _ = to_lonlat(xs, 0); _, lat = to_lonlat(0, zs)
    cx, cy = (lon - 44) * 3600, (42 - lat) * 3600
    M = 16; H, W = MOS.shape
    ix0, ix1, iy0, iy1 = int(cx[0]) - M, int(cx[-1]) + M + 2, int(cy[0]) - M, int(cy[-1]) + M + 2
    w = MOS[np.clip(np.arange(iy0, iy1), 0, H - 1)][:, np.clip(np.arange(ix0, ix1), 0, W - 1)].astype(np.float32)
    if opening: w = ndi.grey_opening(ndi.median_filter(w, 3), (4, 5))
    w = ndi.gaussian_filter(w, (1.9, 2.5))
    yy, xx = np.meshgrid(cy - iy0, cx - ix0, indexing="ij")
    return ndi.map_coordinates(w, [yy, xx], order=1, mode="nearest")

def sample_cover(rg, x0, z0, n, step):
    a = COV[rg["key"]]; k = int(round(step / rg["cstep"]))
    i = np.clip(int(round((z0 - rg["z0"]) / rg["cstep"])) + np.arange(n) * k, 0, a.shape[0] - 1)
    j = np.clip(int(round((x0 - rg["x0"]) / rg["cstep"])) + np.arange(n) * k, 0, a.shape[1] - 1)
    return a[i][:, j]

# ------------------------------------------------------------------ road cutting
def cut_edge(e):
    """Split an edge at chunk borders: yields (cx, cz, first, last, xy, deck, bridge)"""
    xy, d, br = e[10], e[11], e[12]
    if (np.floor(xy.min(0) / CHUNK) == np.floor(xy.max(0) / CHUNK)).all():
        c = np.floor(xy[0] / CHUNK).astype(int); yield c[0], c[1], True, True, xy, d, br; return
    seg = np.hypot(*np.diff(xy, axis=0).T); s = np.r_[0, np.cumsum(seg)]; cuts = [0.0, s[-1]]
    for ax in (0, 1):
        for i in range(len(xy) - 1):
            a, b = xy[i, ax], xy[i + 1, ax]
            if a == b: continue
            if a % CHUNK == 0: cuts.append(s[i])          # vertex exactly on a border
            lo, hi = min(a, b), max(a, b)
            for k in range(math.floor(lo / CHUNK) + 1, math.ceil(hi / CHUNK)):
                cuts.append(s[i] + (k * CHUNK - a) / (b - a) * seg[i])
    cuts = np.unique(cuts); cuts = cuts[np.r_[True, np.diff(cuts) > 0.4]]; cuts[-1] = s[-1]
    for a, b in zip(cuts[:-1], cuts[1:]):
        at = np.r_[a, s[(s > a + .05) & (s < b - .05)], b]
        p = np.c_[np.interp(at, s, xy[:, 0]), np.interp(at, s, xy[:, 1])]
        m = np.floor(np.array([np.interp((a + b) / 2, s, xy[:, k]) for k in (0, 1)]) / CHUNK).astype(int)
        bi = br[np.clip(np.searchsorted(s, at + 1e-3), 0, len(br) - 1)] & (np.interp(at, s, br) > .5)
        yield m[0], m[1], a == 0, b == s[-1], p, np.interp(at, s, d), bi

def make_pack(job):
    rg, pi, pj = job; P_ = rg["pack"]; x0, z0 = pi * P_, pj * P_
    n = int(P_ / rg["tstep"]); chunks = int(P_ / CHUNK)
    T = terrain(x0 - rg["tstep"], z0 - rg["tstep"], n + 3, rg["tstep"], rg["key"] == "a")
    sea = sample_cover(rg, x0 - rg["tstep"], z0 - rg["tstep"], n + 3, rg["tstep"]) == SEA_C
    T = np.where(sea, SEA - 5, np.maximum(T, SEA + 1.2))
    cn = int(P_ / rg["cstep"]) + 1; C = sample_cover(rg, x0, z0, cn, rg["cstep"])
    strs, sid = [], {}
    def st(s):
        if s not in sid: sid[s] = len(strs); strs.append(s)
        return sid[s]
    out = [grid_deltas(np.round(T * 10).astype(int)), rle(C)]
    body = []; nr = nb = 0
    for cj in range(chunks):
        for ci in range(chunks):
            key = (pi * chunks + ci, pj * chunks + cj); ox, oz = key[0] * CHUNK, key[1] * CHUNK
            rd = ROADS.get(key, ()); bl = BLD.get(key, ())
            body.append(len(rd))
            for (ei, first, last, xy, d, br) in rd:
                e = EDGES[ei]; q = np.round((xy - (ox, oz)) * 10).astype(int); hasd = bool((d > .04).any()); nr += 1
                body += [e[0], (1 if e[2] else 0) | (2 if e[1] else 0) | (4 if e[3] else 0) | (8 if first and e[8] else 0) | (16 if last and e[9] else 0) | (32 if hasd else 0),
                         e[4], st(e[5]), len(q)]
                dq = np.diff(q, axis=0, prepend=[[0, 0]]); body += zz_np(dq.ravel()).tolist()
                if hasd: body += (np.round(d * 10).astype(int) * 2 + br).tolist()
            body.append(len(bl))
            for bi in bl:
                ring = shapely.get_coordinates(BG[bi])[:-1]; q = np.round((ring - (ox, oz)) * 10).astype(int); nb += 1
                body += [int(BC[bi]), int(round(BH[bi] * 10)), len(q)]; body += zz_np(np.diff(q, axis=0, prepend=[[0, 0]]).ravel()).tolist()
    out.append(np.array(body, np.int64))
    if nr + nb == 0 and (rg["key"] == "c" or sea.all()): return None     # far terrain covers it at runtime
    h = json.dumps({"s": strs}, ensure_ascii=False, separators=(",", ":")).encode()
    raw = np.uint32(len(h)).tobytes() + h + varint(np.concatenate(out))
    z = gzip.compress(raw, 9, mtime=0)
    name = f"{rg['key']}{pi}_{pj}"
    open(f"{OUT}/packs/{name}.bin", "wb").write(z)
    return name, len(z), len(raw), nr, nb, hashlib.sha1(z).digest()

def make_nav(sel, path):
    strs, sid, v = [], {}, []; last = 0
    for i in sel:
        e = EDGES[i]; s = e[5]
        if s not in sid: sid[s] = len(strs); strs.append(s)
        q = np.round(shapely.get_coordinates(shapely.simplify(shapely.LineString(e[10]), 2.0))).astype(int)
        v += [e[0] | (16 if e[2] else 0) | (32 if e[1] else 0), e[4], sid[s], zz(e[6] - last), zz(e[7] - e[6]), len(q)]; last = e[6]
        v += zz_np(np.diff(q, axis=0, prepend=[[0, 0]]).ravel()).tolist()
    h = json.dumps({"n": len(sel), "s": strs}, ensure_ascii=False, separators=(",", ":")).encode()
    z = gzip.compress(np.uint32(len(h)).tobytes() + h + varint(v), 9, mtime=0); open(path, "wb").write(z); return len(z)

if __name__ == "__main__":
    os.makedirs(f"{OUT}/packs", exist_ok=True)
    for f in os.listdir(f"{OUT}/packs"): os.remove(f"{OUT}/packs/{f}")
    EDGES = pickle.load(open(f"{D}/roads.pkl", "rb")); log("edges", len(EDGES))
    npos = {}
    for e in EDGES:
        e[10][0] = npos.setdefault(e[6], e[10][0].copy()); e[10][-1] = npos.setdefault(e[7], e[10][-1].copy())
    lays, lake, sea = layers(); log("polygons", len(lays), len(lake), "sea parts", len(sea))
    COV = {rg["key"]: raster(rg, lays, lake, sea, [e[10] for e in EDGES if rg["key"] == "c" or in_det(*e[10][0])]) for rg in (DET, CTY)}
    log("rasters", {k: v.shape for k, v in COV.items()})
    major = [shapely.LineString(e[10]).buffer(road_width(e[0], e[2], e[1]) * .4, cap_style="flat") for e in EDGES if e[0] <= 6 and len(e[10]) > 1]
    BG, bx, bz, barea, BH, BC, est = buildings(major, COV); del major
    BLD = defaultdict(list)
    for i in np.argsort(-(barea * BH)): BLD[(math.floor(bx[i] / CHUNK), math.floor(bz[i] / CHUNK))].append(int(i))
    ROADS = defaultdict(list)
    for i, e in enumerate(EDGES):
        for cx, cz, f, l, p, d, br in cut_edge(e): ROADS[(int(cx), int(cz))].append((i, f, l, p, d, br))
    log("chunks with roads", len(ROADS), "with buildings", len(BLD))
    MOS = mosaic(); log("elevation mosaic", MOS.shape)
    jobs = []
    for rg in (DET, CTY):
        for pj in range(rg["z0"] // rg["pack"], rg["z1"] // rg["pack"]):
            for pi in range(rg["x0"] // rg["pack"], rg["x1"] // rg["pack"]):
                if rg["key"] == "c" and in_det(pi * 8000 + 1, pj * 8000 + 1): continue
                jobs.append((rg, pi, pj))
    with Pool(4) as p: res = [r for r in p.imap(make_pack, jobs, chunksize=8) if r]
    tot = lambda k, i: sum(r[i] for r in res if r[0][0] == k)
    for k in "ac": log(k, "packs", sum(r[0][0] == k for r in res), "MB", round(tot(k, 1) / 1e6, 1), "raw", round(tot(k, 2) / 1e6, 1), "max KB", max(r[1] for r in res if r[0][0] == k) // 1000, "roads", tot(k, 3), "bldg", tot(k, 4))
    # far terrain, 500 m grid
    st_ = 500; W, H_ = int((CTY["x1"] - CTY["x0"]) / st_) + 1, int((CTY["z1"] - CTY["z0"]) / st_) + 1
    zz_, xx_ = np.meshgrid(CTY["z0"] + np.arange(H_) * st_, CTY["x0"] + np.arange(W) * st_, indexing="ij")
    lo, la = to_lonlat(xx_, zz_); sm = ndi.uniform_filter(MOS[::2, ::2].astype(np.float32), 9)
    F = ndi.map_coordinates(sm, [(42 - la) * 1800, (lo - 44) * 1800], order=1, mode="nearest")
    C = COV["c"][::16, ::16][:H_, :W]; F = np.where(C == SEA_C, SEA - 5, np.maximum(F, SEA + 1.2))
    far = gzip.compress(varint(np.concatenate((grid_deltas(np.round(F).astype(int)), rle(C)))), 9, mtime=0); open(f"{OUT}/far.bin", "wb").write(far)
    # navigation
    s = [np.array([in_det(*e[10][0]) for e in EDGES])][0]
    a = make_nav([i for i in range(len(EDGES)) if s[i]], f"{OUT}/nav-a.bin")
    c = make_nav([i for i in range(len(EDGES)) if not s[i] and EDGES[i][0] <= 6], f"{OUT}/nav-c.bin"); log("nav", a, c, "far", len(far))
    # map: water + places
    def rings(g, tol):
        return [np.round(shapely.get_coordinates(p.exterior)).astype(int).ravel().tolist() for p in shapely.get_parts(shapely.simplify(g, tol)) if p.geom_type == "Polygon" and p.area > 4e4]
    bb = shapely.box(CTY["x0"], CTY["z0"], CTY["x1"], CTY["z1"]); water = []
    land_holes = []
    for g in sea:
        k = shapely.make_valid(g).intersection(bb)
        water += rings(k, 25)
        for p in shapely.get_parts(k):
            if p.geom_type == "Polygon": land_holes += [np.round(shapely.get_coordinates(shapely.simplify(h, 20))).astype(int).ravel().tolist() for h in p.interiors if shapely.Polygon(h).area > 5e4]
    for g in lake:
        if g.area > 1.5e5 and g.intersects(bb): water += rings(g, 25)
    pl = []
    for r in table("division", ["subtype", "names", "population"]).to_pylist():
        if r["subtype"] not in ("locality", "neighborhood", "macrohood", "microhood") or not r["names"]: continue
        p = shapely.from_wkb(r["geometry"]); x, z = to_world(p.x, p.y)
        pl.append([r["names"]["primary"], int(x), int(z), r["population"] or 0, 0 if r["subtype"] == "locality" else 1])
    pl.sort(key=lambda p: -p[3])
    border = [np.round(shapely.get_coordinates(p.exterior)).astype(int).ravel().tolist() for p in shapely.get_parts(proj(az.simplify(.002))) if p.area > 1e7]
    json.dump({"water": water, "islands": land_holes, "places": pl, "border": border}, open(f"{OUT}/map.json", "w"), ensure_ascii=False, separators=(",", ":"))
    ver = hashlib.sha1(b"".join(r[5] for r in res) + far).hexdigest()[:10]
    json.dump({"fmt": FMT, "version": ver, "osm": "2026-12-05", "overture": "2026-12-16.0", "sea": SEA, "lat0": LAT0, "lon0": LON0, "chunk": CHUNK, "heightsKnown": round(est, 4),
               "regions": [{k: rg[k] for k in ("key", "x0", "z0", "x1", "z1", "pack", "tstep", "cstep")} for rg in (DET, CTY)],
               "far": {"x0": CTY["x0"], "z0": CTY["z0"], "w": W, "h": H_, "step": st_},
               "packs": {r[0]: r[1] for r in res}}, open(f"{OUT}/manifest.json", "w"), separators=(",", ":"))
    log("map", os.path.getsize(f"{OUT}/map.json"), "places", len(pl), "version", ver)
