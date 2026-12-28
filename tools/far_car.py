"""Makes the distant version of a traffic car, and the wheels of the near one. Needs numpy, scipy and meshoptimizer.

  python3 tools/far_car.py <in.bin> <out.bin> [body triangles, default 5000]
  python3 tools/far_car.py wheel <car.bin> <donor.bin> <out.bin> [wheel triangles, default 1500]

Panels are collapsed with their edges held in place: letting the edges move tore the bodies into shards.
A distant wheel is built from scratch (a tyre and a plain alloy), since open spokes do not survive simplifying;
a plain steel wheel with a hub cap does.
"""
import sys
import numpy as np
import meshoptimizer as mo
from car_mesh import load, save, shade, smooth


def collapse(P, N, C, target, err=.02, lock=True):
    if len(P) <= target: return P, N, C
    out = []; U, k = np.unique(C, axis=0, return_inverse=True); k = k.reshape(-1); area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    for c in range(len(U)):
        p, n = P[k == c], N[k == c]; u, first, inv = np.unique(np.round(p.reshape(-1, 3) * 4000).astype(int), axis=0, return_index=True, return_inverse=True); v = p.reshape(-1, 3)[first].astype('f4'); I = inv.reshape(-1).astype('u4'); t = I.reshape(-1, 3); I = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])].reshape(-1).copy()
        want = max(12, int(target * len(p) / len(P))); d = np.empty_like(I)
        for o, e in ((mo.SIMPLIFY_LOCK_BORDER, err), (0, err)) if lock else ((0, err),):
            m = mo.simplify(d, I, v, target_index_count=want * 3, target_error=e, options=o | mo.SIMPLIFY_PRUNE); I = d[:m].copy(); d = np.empty_like(I)
            if m <= want * 3.6: break
        q = v[I].reshape(-1, 3, 3).astype(float); f = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); out.append((q, np.repeat((f / (np.linalg.norm(f, axis=1, keepdims=True) + 1e-12))[:, None], 3, 1), np.tile(U[c], (len(q), 1))))
    return tuple(np.concatenate(x) for x in zip(*out))


def plain_wheel(r, x0, x1, n=18, spokes=5):
    """Tyre and alloy around the x axis; the outside is +x."""
    T, c = [], []; TYRE, DARK, RIM = (20, 21, 23, 0), (16, 17, 19, 20), (178, 182, 186, 128); at = lambda a, q, x: (x, q * np.cos(a), q * np.sin(a)); R = r * .69; a = np.linspace(0, 2 * np.pi, n + 1)
    def quad(p, col): T.extend([(p[0], p[1], p[2]), (p[0], p[2], p[3])]); c.extend([col] * 2)
    for i, j in zip(a[:-1], a[1:]):
        for (qa, xa), (qb, xb), col in (((r, x0), (r, x1 - .02), TYRE), ((r, x1 - .02), (r * .96, x1), TYRE), ((r * .96, x1), (R, x1), TYRE), ((R, x1), (R * .93, x1 - .008), RIM), ((R * .93, x1 - .008), (R * .9, x1 - .06), DARK), ((R * .9, x1 - .06), (0, x1 - .06), DARK)): quad([at(i, qa, xa), at(j, qa, xa), at(j, qb, xb), at(i, qb, xb)], col)
    for s in np.arange(spokes) * 2 * np.pi / spokes:
        w0, w1 = .3, .13; quad([at(s - w0, R * .2, x1 - .022), at(s - w1, R * .95, x1 - .012), at(s + w1, R * .95, x1 - .012), at(s + w0, R * .2, x1 - .022)], RIM)
    for i, j in zip(a[:-1:2], a[2::2]): quad([at(i, 0, x1 - .018), at(i, R * .24, x1 - .02), at(j, R * .24, x1 - .02), at(j, 0, x1 - .018)], RIM)
    P = np.array(T, float); f = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); ok = np.linalg.norm(f, axis=1) > 1e-9; P, C, f = P[ok], np.array(c, 'u1')[ok], f[ok]; m = P.mean(1); o = np.where(np.abs(m[:, :1] - (x1 - .03)) < .035, [[1., 0, 0]], np.column_stack([m[:, 0] * 0, m[:, 1:]])); flip = (f * o).sum(1) < 0; P[flip] = P[flip][:, ::-1]
    f = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); N = np.repeat((f / np.linalg.norm(f, axis=1, keepdims=True))[:, None], 3, 1); return P, smooth(P, N, C, 45), C


if sys.argv[1] == 'wheel':
    car, donor, out = sys.argv[2:5]; T = int(sys.argv[5]) if len(sys.argv) > 5 else 1500; h, G = load(car); H, D = load(donor); P, N, C = D['wheel']; k = h['wheels'][1][3] / H['wheels'][1][3]; P, N, C = collapse(P * k, N, C, T, .02, False); G['wheel'] = (P, smooth(P, N, C), C); save(out, h, G)
else:
    src, out = sys.argv[1:3]; T = int(sys.argv[3]) if len(sys.argv) > 3 else 5000; h, G = load(src); total = sum(len(v[0]) for g, v in G.items() if g not in ('wheel', 'paint')); w = G['wheel'][0]
    half = min(len(G['paint'][0]), T * 11 // 20); F = {g: collapse(*v, half if g == 'paint' else max(40, (T - half) * len(v[0]) // total)) for g, v in G.items() if g != 'wheel'}; solid = len(w) < 1000; F['wheel'] = collapse(*G['wheel'], 260, .03, False) if solid else plain_wheel(h['wheels'][1][3], float(w[..., 0].min()), float(w[..., 0].max())); save(out, h, shade(F, .1, 0))
