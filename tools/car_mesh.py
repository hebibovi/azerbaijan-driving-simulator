"""Reads and writes the car meshes in public/data/cars, and gives them clean shading. Needs numpy and scipy.

  python3 tools/car_mesh.py <in.bin> <out.bin>     new shading normals, kept in 16 bits

The converter kept normals in 1/24 steps and took them from whatever surface lay nearest, which made the paint look
crumpled. Here they are worked out again from the panels themselves, evened out along each panel, and stored finely.
"""
import sys, gzip, json
import numpy as np
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree

unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def load(f):
    """Header and, per group: corner positions, corner normals (triangles x 3 x 3) and one rgba colour per triangle."""
    b = gzip.open(f).read(); n = int.from_bytes(b[:4], 'little'); h = json.loads(b[4:4 + n]); o = 4 + n; G = {}
    for g, (nv, ni) in h['groups'].items():
        p = np.frombuffer(b, '<i2', nv * 4, o).reshape(-1, 4)[:, :3] / 8000; r = np.frombuffer(b, 'i1', nv * 4, o + nv * 8); c = np.frombuffer(b, 'u1', nv * 4, o + nv * 12).reshape(-1, 4); I = np.frombuffer(b, '<u2', ni, o + nv * 16).reshape(-1, 3); o += nv * 16 + ni * 2 + ni % 2 * 2
        if h.get('oct'):
            q = np.frombuffer(r.tobytes(), '<i2').reshape(-1, 2) / 32767; z = 1 - np.abs(q).sum(1); t = np.maximum(-z, 0); N = np.column_stack([q - np.where(q >= 0, 1, -1) * t[:, None], z])
        else: N = r.reshape(-1, 4)[:, :3].astype(float)
        G[g] = (p[I], unit(N)[I], c[I[:, 0]])
    return h, G


def save(f, h, G):
    blob = b''; h = {**h, 'oct': 1, 'groups': {}}
    for g, (P, N, C) in G.items():
        N = N.reshape(-1, 3); q = N / np.abs(N).sum(1, keepdims=True); s = np.where(q >= 0, 1, -1); e = np.where(q[:, 2:] < 0, (1 - np.abs(q[:, 1::-1])) * s[:, :2], q[:, :2])
        row = np.column_stack([np.round(P.reshape(-1, 3) * 8000), np.round(e * 32767), np.repeat(C, 3, 0)]).astype(np.int32); u, inv = np.unique(row, axis=0, return_inverse=True); inv = inv.reshape(-1); assert len(u) < 65536
        h['groups'][g] = [len(u), len(inv)]; blob += np.column_stack([u[:, :3], np.zeros(len(u), int)]).astype('<i2').tobytes() + u[:, 3:5].astype('<i2').tobytes() + u[:, 5:].astype('u1').tobytes() + inv.astype('<u2').tobytes() + (b'\0\0' if len(inv) % 2 else b'')
    j = json.dumps(h, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); d = gzip.compress(len(j).to_bytes(4, 'little') + j + blob, 9, mtime=0); open(f, 'wb').write(d); print(f, len(d) >> 10, 'KB', {k: v[1] // 3 for k, v in h['groups'].items()})


def smooth(P, N0, C, crease=38, even=0.0, trust=0.0):
    """Corner normals: neighbours that meet at less than `crease` degrees share one. `even` metres: how far bumps are evened out along a panel. `trust`: weight of the old normals where they agree."""
    n = len(P)
    if not n: return N0
    fc = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); F = unit(fc); area = np.linalg.norm(fc, axis=1) / 2; thin = area < 1e-9; F[thin] = N0[thin].mean(1); ang = np.empty((n, 3))
    for k in range(3): a = unit(P[:, (k + 1) % 3] - P[:, k]); b = unit(P[:, (k + 2) % 3] - P[:, k]); ang[:, k] = np.arccos(np.clip((a * b).sum(1), -1, 1))
    key = np.column_stack([np.round(P.reshape(-1, 3) * 4000), np.repeat(C, 3, 0)]).astype(np.int64); _, v = np.unique(key, axis=0, return_inverse=True); v = v.reshape(-1); m = n * 3
    A = coo_matrix((np.ones(m), (np.arange(m), v))).tocsr(); J = (A @ A.T).tocoo(); i, j = J.row, J.col; fi, fj = i // 3, j // 3; ok = (F[fi] * F[fj]).sum(1) > np.cos(np.radians(crease)); i, j, fj = i[ok], j[ok], fj[ok]
    w = ang.reshape(-1)[j] * area[fj] ** .5; out = np.zeros((m, 3)); [np.add.at(out[:, k], i, F[fj, k] * w) for k in range(3)]; out = unit(out)
    if trust: o = unit(N0.reshape(-1, 3)); s = (o * out).sum(1) > .86; out = unit(out + o * (trust * s)[:, None])
    if even:
        q = P.reshape(-1, 3); c = np.repeat(P.mean(1), 3, 0) * .02 + q * .98; T = cKDTree(c); pr = T.query_pairs(even, output_type='ndarray'); i = np.concatenate([pr[:, 0], pr[:, 1], np.arange(m)]); j = np.concatenate([pr[:, 1], pr[:, 0], np.arange(m)]); aw = np.repeat(area, 3) + 1e-7
        d = np.exp(-((c[i] - c[j]) ** 2).sum(1) / (even / 2) ** 2) * aw[j]
        for _ in range(3): s = np.clip(((out[i] * out[j]).sum(1) - .94) / .06, 0, 1) ** 2 * d; B = coo_matrix((s, (i, j)), shape=(m, m)).tocsr(); out = unit(B @ out)
    bad = ~np.isfinite(out).all(1) | (np.linalg.norm(out, axis=1) < .5); out[bad] = np.repeat(F, 3, 0)[bad]; return out.reshape(-1, 3, 3)


def shade(G, even=.06, trust=.6):
    return {g: (P, smooth(P, N, C, *((38, even, trust) if g == 'paint' else (38, 0, trust))), C) for g, (P, N, C) in G.items()}


if __name__ == '__main__': h, G = load(sys.argv[1]); save(sys.argv[2], h, shade(G))
