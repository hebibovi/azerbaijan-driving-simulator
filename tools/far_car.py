"""Makes the distant version of a traffic car from its finished mesh: python3 tools/far_car.py <in.bin> <out.bin> [body triangles] [wheel=<other.bin>]"""
import bpy, sys, gzip, json
import numpy as np

src, out = sys.argv[1:3]; T = next((int(a) for a in sys.argv[3:] if a.isdigit()), 1100); donor = next((a[6:] for a in sys.argv[3:] if a.startswith('wheel=')), None)
b = gzip.open(src).read(); n = int.from_bytes(b[:4], 'little'); h = json.loads(b[4:4 + n]); o = 4 + n; total = sum(v[1] for k, v in h['groups'].items() if k != 'wheel') / 3; blob = b''
for g, (nv, ni) in h['groups'].items():
    p = np.frombuffer(b, '<i2', nv * 4, o).reshape(-1, 4)[:, :3] / 8000; c = np.frombuffer(b, 'u1', nv * 4, o + nv * 12).reshape(-1, 4); I = np.frombuffer(b, '<u2', ni, o + nv * 16).reshape(-1, 3); o += nv * 16 + ni * 2 + ni % 2 * 2
    if g == 'wheel' and donor:  # a rim with open spokes does not collapse well: take a plainer one, scaled
        B = gzip.open(donor).read(); m = int.from_bytes(B[:4], 'little'); H = json.loads(B[4:4 + m]); a = 4 + m; [a := a + v * 16 + i * 2 + i % 2 * 2 for k, (v, i) in list(H['groups'].items())[:list(H['groups']).index('wheel')]]; v, i = H['groups']['wheel']
        p = np.frombuffer(B, '<i2', v * 4, a).reshape(-1, 4)[:, :3] / 8000 * h['wheels'][1][3] / H['wheels'][1][3]; c = np.frombuffer(B, 'u1', v * 4, a + v * 12).reshape(-1, 4); I = np.frombuffer(B, '<u2', i, a + v * 16).reshape(-1, 3)
    # weld by position and colour, then collapse edges
    q = np.column_stack([np.round(p * 2000), c]).astype(int); u, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); f = inv.reshape(-1)[I]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; cu, ci = np.unique(c[first], axis=0, return_inverse=True)
    m = bpy.data.meshes.new(g); m.from_pydata(p[first].tolist(), [], f.tolist()); [m.materials.append(None) for _ in cu]; m.polygons.foreach_set('material_index', ci.reshape(-1)[f[:, 0]][:len(m.polygons)]); x = bpy.data.objects.new(g, m); bpy.context.scene.collection.objects.link(x)
    d = x.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, (110 if g == 'wheel' else max(40, T * ni / 3 / total)) / len(f)); e = x.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
    V = np.array([v.co for v in e.vertices]); F = np.array([t.vertices for t in e.loop_triangles]); M = np.array([t.material_index for t in e.loop_triangles]); P = V[F]; fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
    vn = np.zeros_like(V); [np.add.at(vn, F[:, k], fn) for k in range(3)]; vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12; N = vn[F]; N = np.where((N * fn[:, None]).sum(2, keepdims=True) < .6, fn[:, None], N)
    row = np.column_stack([np.round(P.reshape(-1, 3) * 8000), np.round(N.reshape(-1, 3) * 24), np.repeat(cu[M], 3, 0)]).astype(int); u, inv = np.unique(row, axis=0, return_inverse=True); inv = inv.reshape(-1)
    h['groups'][g] = [len(u), len(inv)]; z = np.zeros(len(u), int); blob += np.column_stack([u[:, :3], z]).astype('<i2').tobytes() + np.column_stack([(u[:, 3:6] * 5).clip(-127, 127), z]).astype('i1').tobytes() + u[:, 6:].astype('u1').tobytes() + inv.astype('<u2').tobytes() + (b'\0\0' if len(inv) % 2 else b'')
j = json.dumps(h, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); d = gzip.compress(len(j).to_bytes(4, 'little') + j + blob, 9, mtime=0); open(out, 'wb').write(d); print(out, len(d) >> 10, 'KB', {k: v[1] // 3 for k, v in h['groups'].items()})
