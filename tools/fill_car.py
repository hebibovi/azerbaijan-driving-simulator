"""Puts a dark inner body into a finished car mesh, so gaps around windows and panels do not show daylight from the far side.
python3 tools/fill_car.py <in.bin> <out.bin> [nobadge] [wheel=<other.bin>] [screen] [rearlamps]"""
import sys, gzip, json
import numpy as np

def load(f):
    b = gzip.open(f).read(); n = int.from_bytes(b[:4], 'little'); h = json.loads(b[4:4 + n]); o = 4 + n; G = {}
    for g, (nv, ni) in h['groups'].items():
        G[g] = [np.frombuffer(b, '<i2', nv * 4, o).reshape(-1, 4).copy(), np.frombuffer(b, 'i1', nv * 4, o + nv * 8).reshape(-1, 4).copy(), np.frombuffer(b, 'u1', nv * 4, o + nv * 12).reshape(-1, 4).copy(), np.frombuffer(b, '<u2', ni, o + nv * 16).reshape(-1, 3).copy()]; o += nv * 16 + ni * 2 + ni % 2 * 2
    return h, G


src, out = sys.argv[1:3]; h, G = load(src)
if h.get('fill'): sys.exit('already filled')
if 'nobadge' in sys.argv[3:]:  # bright emblem in the middle of the grille
    p, _, c, I = G['trim']; m = p[I].mean(1)[:, :3] / 8000; bright = c[I[:, 0], :3].min(1) > 70; bad = bright & (np.abs(m[:, 0]) < .2) & (m[:, 2] < h['z'][0] + .35) & (m[:, 1] > .5) & (m[:, 1] < .85); print('emblem', bad.sum()); G['trim'][3] = I[~bad]
for a in sys.argv[3:]:
    if a.startswith('wheel='):  # borrow a cleaner wheel, scaled to this car
        H, D = load(a[6:]); G['wheel'] = D['wheel']; p = G['wheel'][0]; p[:, :3] = np.round(p[:, :3] * (h['wheels'][1][3] / H['wheels'][1][3]))
if 'rearlamps' in sys.argv[3:]:  # lamps share one look front and rear: the rear ones become red tail lamps
    p, nn, c, I = G['trim']; r = (c[I[:, 0], :3] == [0xee, 0xf3, 0xf7]).all(1) & (p[I].mean(1)[:, 2] / 8000 > 1.4); u, inv = np.unique(I[r], return_inverse=True); G['tail'] = [p[u], nn[u], np.tile(np.array([255, 255, 255, 76], 'u1'), (len(u), 1)), inv.reshape(-1, 3).astype('<u2')]; G['trim'][3] = I[~r]; print('rear lamps', r.sum())
# window panes must face outwards
p, nn, c, I = G['trim']; m = p[I].mean(1)[:, :3] / 8000; N = np.cross((p[I[:, 1]] - p[I[:, 0]])[:, :3].astype(float), (p[I[:, 2]] - p[I[:, 0]])[:, :3].astype(float)); bad = (c[I[:, 0], :3] == [10, 13, 16]).all(1) & (m[:, 1] > .75) & ((N * (m - np.column_stack([m[:, 0] * 0, m[:, 0] * 0 + .7, m[:, 2] * .55]))).sum(1) < 0)
if bad.any(): J = I[bad][:, ::-1].reshape(-1); flip = nn[J].copy(); flip[:, :3] = -flip[:, :3]; I = np.vstack([I[~bad], (np.arange(len(J)).reshape(-1, 3) + len(p)).astype('<u2')]); G['trim'] = [np.vstack([p, p[J]]), np.vstack([nn, flip]), np.vstack([c, c[J]]), I]; print('panes turned', bad.sum())
if 'screen' in sys.argv[3:]:  # the middle of the windscreen is missing: continue the curve of the glass that is there
    p, nn, c, I = G['trim']; I2 = I[(c[I[:, 0], :3] == [10, 13, 16]).all(1)]; q = p[np.unique(I2)][:, :3] / 8000; q = q[(q[:, 2] > -1.3) & (q[:, 2] < 0) & (q[:, 1] > .95) & (np.abs(q[:, 0]) < .62)]; f = lambda x, z: np.column_stack([z * 0 + 1, z, z * z, x * x]); k = np.linalg.lstsq(f(q[:, 0], q[:, 2]), q[:, 1], rcond=None)[0]; print('screen fit', np.abs(f(q[:, 0], q[:, 2]) @ k - q[:, 1]).max().round(3), q.min(0).round(2), q.max(0).round(2))
    X, Z = np.meshgrid(np.linspace(-.6, .6, 9), np.linspace(q[:, 2].min(), q[:, 2].max(), 7)); X = X.ravel(); Z = Z.ravel(); Y = f(X, Z) @ k - .006; n3 = np.column_stack([-2 * k[3] * X, X * 0 + 1, -(k[1] + 2 * k[2] * Z)]); n3 /= np.linalg.norm(n3, axis=1, keepdims=True); R0 = len(p); cells = [(r * 9 + a, r * 9 + a + 9, r * 9 + a + 10, r * 9 + a + 1) for r in range(6) for a in range(8)]
    F0 = np.array([t for a, b2, c2, d in cells for t in ((a, b2, c2), (a, c2, d))]) + R0; G['trim'] = [np.vstack([p, np.column_stack([np.round(np.column_stack([X, Y, Z]) * 8000), X * 0]).astype('<i2')]), np.vstack([nn, np.column_stack([np.round(n3 * 120), X * 0]).astype('i1')]), np.vstack([c, np.tile(np.array([10, 13, 16, 255], 'u1'), (len(X), 1))]), np.vstack([I, F0.astype('<u2')])]
T = np.concatenate([v[0][v[3]][:, :, :3] / 8000 for g, v in G.items() if g != 'wheel']); area = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1); rng = np.random.default_rng(1); k = rng.choice(len(T), 600000, p=area / area.sum()); u = np.sqrt(rng.random(len(k))); v = rng.random(len(k)); P = T[k, 0] * (1 - u)[:, None] + T[k, 1] * (u * (1 - v))[:, None] + T[k, 2] * (u * v)[:, None]
f, dz, dy = .04, .2, .16; z0, y0 = h['z'][0], .22; nz = int((h['z'][1] - z0) / f) + 1; ny = int((h['top'] - y0) / f) + 1; W = np.zeros((nz, ny)); i = ((P[:, 2] - z0) / f).astype(int); j = np.floor((P[:, 1] - y0) / f).astype(int); q = (j >= 0) & (j < ny) & (i < nz); np.maximum.at(W, (i[q], j[q]), np.abs(P[q, 0]))
R, C = round(dz / f), round(dy / f); NZ, NY = nz // R, ny // C; H = np.zeros((NZ + 1, NY + 1))   # half width at grid corners: the narrowest body around it
for a in range(NZ + 1):
    for c in range(NY + 1):
        w = W[max(0, a * R - R):a * R + R, max(0, c * C - C):c * C + C]; ok = w[w > .25]; full = a and c < NY and a < NZ and len(ok) > .6 * 4 * R * C if c else a and a < NZ
        H[a, c] = max(0, np.percentile(ok, 12) - .05) if full and len(ok) else 0
        for x, y, z, r in h['wheels']:
            if np.hypot(z0 + a * dz - z, y0 + c * dy - y) < r * 1.12 + .05: H[a, c] = min(H[a, c], x - .16)
V = lambda a, c, s: (s * H[a, c], y0 + c * dy, z0 + a * dz); F = []; on = np.zeros((NZ, NY), bool)
for a in range(NZ):
    for c in range(NY): on[a, c] = (H[a:a + 2, c:c + 2] > .1).all()
quad = lambda p: F.extend([(p[0], p[1], p[2]), (p[0], p[2], p[3])]); at = lambda a, c: 0 <= a < NZ and 0 <= c < NY and on[a, c]
for a, c in np.argwhere(on):
    quad([V(a, c, 1), V(a, c + 1, 1), V(a + 1, c + 1, 1), V(a + 1, c, 1)]); quad([V(a, c, -1), V(a + 1, c, -1), V(a + 1, c + 1, -1), V(a, c + 1, -1)])
    if not at(a - 1, c): quad([V(a, c, -1), V(a, c + 1, -1), V(a, c + 1, 1), V(a, c, 1)])
    if not at(a + 1, c): quad([V(a + 1, c, 1), V(a + 1, c + 1, 1), V(a + 1, c + 1, -1), V(a + 1, c, -1)])
    if not at(a, c + 1): quad([V(a, c + 1, -1), V(a + 1, c + 1, -1), V(a + 1, c + 1, 1), V(a, c + 1, 1)])
F = np.array(F); N = np.cross(F[:, 1] - F[:, 0], F[:, 2] - F[:, 0]); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12; nv = len(F) * 3; high = np.repeat(F.mean(1)[:, 1] > h['top'] * .62, 3); t = G['trim']; base = len(t[0])
t[0] = np.vstack([t[0], np.column_stack([np.round(F.reshape(-1, 3) * 8000), np.zeros(nv)]).astype('<i2')]); t[1] = np.vstack([t[1], np.column_stack([np.repeat(np.round(N * 120), 3, 0), np.zeros(nv)]).astype('i1')]); t[2] = np.vstack([t[2], np.where(high[:, None], [10, 13, 16, 200], [8, 9, 10, 10]).astype('u1')]); t[3] = np.vstack([t[3], (np.arange(nv).reshape(-1, 3) + base).astype('<u2')]); assert base + nv < 65536
h['fill'] = 1; blob = b''
for g, (p, nn, c, I) in G.items(): h['groups'][g] = [len(p), I.size]; blob += p.astype('<i2').tobytes() + nn.tobytes() + c.tobytes() + I.astype('<u2').tobytes() + (b'\0\0' if I.size % 2 else b'')
j = json.dumps(h, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); d = gzip.compress(len(j).to_bytes(4, 'little') + j + blob, 9, mtime=0); open(out, 'wb').write(d); print(out, len(d) >> 10, 'KB, inner', len(F))
