"""Shared projection, constants and binary encoding for the offline GIS build.

World frame: metres, x = east, z = south (three.js convention), y = up.
Projection: Mercator scaled by cos(LAT0) - conformal, true scale at Baku, within ~2.5% at the borders.
"""
import math
import numpy as np

R = 6378137.0
LAT0, LON0 = 40.4, 49.85
K = math.cos(math.radians(LAT0))
M0 = math.log(math.tan(math.pi / 4 + math.radians(LAT0) / 2))
SEA = -28.0          # Caspian surface, metres
CHUNK = 500.0        # runtime streaming unit
FMT = 1

def to_world(lon, lat):
    lon, lat = np.asarray(lon, float), np.asarray(lat, float)
    return (np.radians(lon - LON0) * R * K,
            -(np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) - M0) * R * K)

def to_lonlat(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float)
    return (np.degrees(x / (R * K)) + LON0,
            np.degrees(2 * np.arctan(np.exp(-z / (R * K) + M0)) - np.pi / 2))

# Land cover classes stored in packs
STEPPE, URBAN, GRASS, FOREST, CROP, SAND, INDUSTRIAL, WATER, PLAZA, ROCK, SEA_C, SCRUB = range(12)

# Road classes: index = code used at runtime
ROAD = {"motorway": 0, "trunk": 1, "primary": 2, "secondary": 3, "tertiary": 4,
        "unclassified": 5, "residential": 6, "living_street": 7, "service": 8}
#            two-way width, one-way width, default km/h
ROAD_W = [(14, 11), (14, 10.5), (13, 10), (10.5, 8), (8.5, 7), (7, 6), (6.5, 5.5), (5.5, 5), (4.5, 4)]
SPEED = [110, 90, 60, 60, 60, 60, 40, 20, 20]
LINK_W = 5.5

def road_width(cls, oneway, link):
    return LINK_W if link else ROAD_W[cls][1 if oneway else 0]

def zz(v):
    """zigzag for python ints"""
    return (v << 1) if v >= 0 else ((-v << 1) - 1)

def varint(vals):
    """Vectorised LEB128 of non-negative ints (< 2**35)."""
    v = np.asarray(vals, dtype=np.uint64)
    if v.size == 0: return b""
    n = np.ones(v.size, np.int64)
    for k in range(1, 5): n += v >= (np.uint64(1) << np.uint64(7 * k))
    pos = np.concatenate(([0], np.cumsum(n)))
    out = np.zeros(pos[-1], np.uint8)
    for k in range(5):
        m = n > k
        b = ((v[m] >> np.uint64(7 * k)) & np.uint64(127)).astype(np.uint8)
        b |= ((n[m] > k + 1).astype(np.uint8) << 7)
        out[pos[:-1][m] + k] = b
    return out.tobytes()

def zz_np(a):
    a = np.asarray(a, np.int64)
    return np.where(a >= 0, a << 1, (-a << 1) - 1)

def grid_deltas(g):
    """2-D gradient predictor (left + up - upleft) then zigzag; g is an int array."""
    p = np.zeros((g.shape[0] + 1, g.shape[1] + 1), np.int64)
    p[1:, 1:] = g
    d = p[1:, 1:] - p[1:, :-1] - p[:-1, 1:] + p[:-1, :-1]
    return zz_np(d.ravel())

def rle(a):
    a = np.asarray(a).ravel()
    cut = np.flatnonzero(np.diff(a)) + 1
    s = np.concatenate(([0], cut)); e = np.concatenate((cut, [a.size]))
    return np.stack((a[s], e - s), 1).ravel()
