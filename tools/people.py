"""Makes the figures of the game from the MakeHuman base mesh, clothes and textures (assets released as CC0).

python3 tools/people.py <makehuman data folder> <out folder> [name ...]

One figure becomes <name>.bin (mesh, weights, joints) and <name>.webp (one picture for everything it wears). The body is
put into the rest pose of src/foot/rig.ts: upright, arms and legs hanging straight, looking towards -z, metres."""
import json, os, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageFilter

D, OUT = sys.argv[1].rstrip('/') + '/', sys.argv[2].rstrip('/') + '/'
HERE = os.path.dirname(os.path.abspath(__file__))
rest = lambda s: [float(v) for v in s.split()]

# ------------------------------------------------------------------ reading
class Mesh:
    def __init__(m, path):
        z = np.load(D + path); m.v = z['coord'].astype(float); m.uv = z['texco'].astype(float); m.f = z['fvert'].astype(int); m.ft = z['fuvs'].astype(int); m.group = z['group']
        s, i = z['fgstr'].tobytes().decode('latin1'), z['fgidx']; m.names = [s[a:b].strip('\0') for a, b in zip(i, list(i[1:]) + [len(s)])]
        m.tex = None; m.w = None
BASE = Mesh('3dobjs/base.npz'); TARGETS = np.load(D + 'targets.npz'); SKEL = json.load(open(D + 'rigs/default.mhskel')); WEIGHTS = json.load(open(D + 'rigs/default_weights.mhw'))['weights']; BONES = SKEL['bones']
def up(b):
    while b: yield b; b = BONES[b]['parent']
def shape(targets):
    v = BASE.v.copy()
    for k, w in targets.items():
        i = TARGETS[f'targets/{k}.index']; 
        if len(i): v[i] += TARGETS[f'targets/{k}.vector'] * 1e-3 * w
    return v

NAMES = 'root hips spine chest head armL foreL handL armR foreR handR legL shinL footL legR shinR footR midL clawL midR clawR antL tipL antR tipR lidL lidR eyeL eyeR mouth steth'.split()
PARENT = dict(hips='root', spine='hips', chest='spine', head='chest', armL='chest', foreL='armL', handL='foreL', armR='chest', foreR='armR', handR='foreR', legL='hips', shinL='legL', footL='shinL', legR='hips', shinR='legR', footR='shinR', midL='spine', clawL='midL', midR='spine', clawR='midR', antL='head', tipL='antL', antR='head', tipR='antR', lidL='head', lidR='head', eyeL='head', eyeR='head', mouth='head', steth='chest')
def owner(b):
    """bones of the game that carry a MakeHuman bone"""
    n, s = (b.split('.') + [''])[:2]
    if n.startswith(('finger', 'metacarpal', 'wrist')): return {'hand' + s: 1}
    if n == 'lowerarm02': return {'fore' + s: 1}
    if n == 'lowerarm01': return {'fore' + s: 1}
    if n.startswith('upperarm'): return {'arm' + s: 1}
    if n == 'shoulder01': return {'chest': .55, 'arm' + s: .45}
    if n == 'clavicle': return {'chest': .92, 'arm' + s: .08}
    if n.startswith('upperleg'): return {'leg' + s: 1}
    if n.startswith('lowerleg'): return {'shin' + s: 1}
    if n.startswith(('foot', 'toe')): return {'foot' + s: 1}
    if n == 'pelvis': return {'hips': .8, 'leg' + s: .2}
    if n in ('root', 'spine05'): return {'hips': 1}
    if n == 'spine04': return {'hips': .35, 'spine': .65}
    if n == 'spine03': return {'spine': 1}
    if n in ('spine02', 'breast'): return {'spine': .25, 'chest': .75}
    if n == 'spine01': return {'chest': 1}
    if n == 'neck01': return {'chest': .6, 'head': .4}
    if n == 'neck02': return {'chest': .2, 'head': .8}
    if n == 'eye': return {'eye' + s: 1}
    if n == 'orbicularis03': return {'lid' + s: 1}
    if 'jaw' in up(b) and n != 'jaw' or n == 'jaw': return {'mouth': 1}
    return {'head': 1}
def body_weights():
    W = np.zeros((len(BASE.v), len(NAMES)))
    for b, l in WEIGHTS.items():
        if not l: continue
        a = np.array(l)
        for k, q in owner(b).items(): W[a[:, 0].astype(int), NAMES.index(k)] += a[:, 1] * q
    s = W.sum(1, keepdims=True); print('points without a bone', int((s == 0).sum())); W[s[:, 0] == 0, NAMES.index('hips')] = 1; return W / np.maximum(W.sum(1, keepdims=True), 1e-9)
def bone_weights():
    """the same per MakeHuman bone, for fingers"""
    k = list(WEIGHTS); W = np.zeros((len(BASE.v), len(k)))
    for i, b in enumerate(k):
        if WEIGHTS[b]: a = np.array(WEIGHTS[b]); W[a[:, 0].astype(int), i] = a[:, 1]
    s = W.sum(1, keepdims=True); return k, W / np.where(s > 0, s, 1)

def wear(path, v, W, hide):
    """A piece of clothing on a body: every point hangs on three points of the skin."""
    folder = os.path.dirname(path); m = Mesh(path + '.npz'); scale = np.ones(3); idx, bar, off, mode, gone = [], [], [], '', []
    for l in open(D + path + '.mhclo', encoding='utf8', errors='ignore'):
        t = l.split(); 
        if not t or t[0][0] == '#': continue
        if t[0] in ('x_scale', 'y_scale', 'z_scale'): i = 'xyz'.index(t[0][0]); scale[i] = abs(v[int(t[1])][i] - v[int(t[2])][i]) / float(t[3])
        elif t[0] == 'verts': mode = 'v'
        elif t[0] == 'delete_verts': mode = 'd'
        elif mode == 'v' and t[0].isdigit():
            if len(t) == 1: idx.append([int(t[0])] * 3); bar.append([1, 0, 0]); off.append([0, 0, 0])
            elif len(t) >= 9: idx.append([int(q) for q in t[:3]]); bar.append(rest(' '.join(t[3:6]))); off.append(rest(' '.join(t[6:9])))
        elif mode == 'd' and (t[0].isdigit() or t[0] == '-'):
            i = 0
            while i < len(t):
                if i + 2 < len(t) and t[i + 1] == '-': gone += range(int(t[i]), int(t[i + 2]) + 1); i += 3
                else: gone.append(int(t[i])); i += 1
    idx, bar, off = np.array(idx), np.array(bar, float), np.array(off, float); m.v = (v[idx] * bar[..., None]).sum(1) + off * scale; m.w = np.maximum((W[idx] * bar[..., None]).sum(1), 0); m.w /= m.w.sum(1, keepdims=True)
    m.idx, m.bar = idx, bar; hide |= set(gone); return m

# ------------------------------------------------------------------ pose
def turn(a, b):
    """the shortest rotation from direction a to b"""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); return about(np.cross(a, b), np.arctan2(np.linalg.norm(np.cross(a, b)), a @ b))
def about(k, t):
    n = np.linalg.norm(k); 
    if n < 1e-9: return np.eye(3)
    x, y, z = k / n; K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K
def hang(v, curl):
    """Transforms per MakeHuman bone that let arms and legs hang straight and bend the fingers a little."""
    at = {k: v[i].mean(0) for k, i in SKEL['joints'].items()}; H = lambda b: at[BONES[b]['head']]; down = np.array([0, -1., 0]); M = {b: (np.eye(3), np.zeros(3)) for b in BONES}
    def spin(root, R, p):
        for b in BONES:
            if root in up(b): A, t = M[b]; M[b] = (R @ A, R @ (t - p) + p)
    now = lambda b, p: M[b][0] @ p + M[b][1]
    for s in 'LR':
        sh, el, wr = H('upperarm01.' + s), H('lowerarm01.' + s), H('wrist.' + s); spin('upperarm01.' + s, turn(el - sh, down), sh); e = now('lowerarm01.' + s, el); w = now('lowerarm01.' + s, wr); spin('lowerarm01.' + s, turn(w - e, down), e)
        w = now('wrist.' + s, wr); t = now('wrist.' + s, H('finger3-1.' + s)); spin('wrist.' + s, turn(t - w, down * .97 + (t - w) / np.linalg.norm(t - w) * .25), w)
        a, k, n = H('upperleg01.' + s), H('lowerleg01.' + s), H('foot.' + s); spin('upperleg01.' + s, turn(k - a, down), a); q = now('lowerleg01.' + s, k); r = now('lowerleg01.' + s, n); spin('lowerleg01.' + s, turn(r - q, down), q); r = now('foot.' + s, n); g = now('foot.' + s, at[BONES['toe2-1.' + s]['head']]) - r; y = np.arctan2(g[0], g[2]); spin('foot.' + s, about(np.array([0, 1., 0]), -y * .8), r); spin('foot.' + s, turn(n - k, n - k), r)
        # the sole stays level
        f0 = at[BONES['toe2-1.' + s]['head']] - n; R = M['foot.' + s][0]; f1 = R @ f0; want = np.array([f1[0], f0[1], np.sqrt(max(1e-9, f0 @ f0 - f0[1] ** 2 - f1[0] ** 2))]); spin('foot.' + s, turn(f1, want), r)
        ix, pk = now('finger2-1.' + s, H('finger2-1.' + s)), now('finger5-1.' + s, H('finger5-1.' + s)); axis = pk - ix
        for f in range(2, 6):
            for j in range(1, 4): b = f'finger{f}-{j}.{s}'; spin(b, about(axis, (1 if s == 'L' else -1) * curl * (1 + .12 * (f - 2)) * (1 if j < 3 else .7)), now(b, H(b)))
        for j in (2, 3): b = f'finger1-{j}.{s}'; spin(b, about(axis, (1 if s == 'L' else -1) * curl * .5), now(b, H(b)))
    return M, lambda b: now(b, H(b)), at
def bend(v, K, B, M): R = np.array([M[b][0] for b in K]); T = np.array([M[b][1] for b in K]); q = np.einsum('kij,vj->vki', R, v) + T; o = (q * B[..., None]).sum(1); o[B.sum(1) < .5] = v[B.sum(1) < .5]; return o

# ------------------------------------------------------------------ fewer triangles, one picture
def corners(m, faces):
    """points split where the picture has a seam; quads into triangles"""
    f, t = m.f[faces], m.ft[faces]; T = [(a, b) for q, r in zip(f, t) for a, b in (((q[0], q[1], q[2]), (r[0], r[1], r[2])), ((q[0], q[2], q[3]), (r[0], r[2], r[3]))) if len(set(a)) == 3]
    a = np.array([x[0] for x in T]).ravel(); b = np.array([x[1] for x in T]).ravel(); k, i = np.unique(np.stack([a, b], 1), axis=0, return_inverse=True); return k[:, 0], m.uv[k[:, 1]], i.reshape(-1, 3)
def normals(v, tri, same):
    """smooth over seams: `same` names the point each corner belongs to"""
    n = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]); s = np.zeros((same.max() + 1, 3)); 
    for i in range(3): np.add.at(s, same[tri[:, i]], n)
    s = s[same]; l = np.linalg.norm(s, axis=1, keepdims=True); return np.where(l > 1e-9, s / np.maximum(l, 1e-9), [0, 1., 0])
def thin(v, uv, n, tri, want, keep=None):
    if len(tri) <= want: return tri
    with tempfile.TemporaryDirectory() as d:
        np.concatenate([v, uv * .6, n * .12], 1).astype('f4').tofile(d + '/v'); tri.astype('u4').tofile(d + '/i'); (np.zeros(len(v)) if keep is None else keep).astype('u1').tofile(d + '/k')
        subprocess.run(['node', HERE + '/thin.mjs', d, str(want)], check=True); return np.fromfile(d + '/o', 'u4').reshape(-1, 3).astype(int)
def picture(path): return Image.open(D + path).convert('RGBA')
def spread(im, steps=10):
    """colour runs on under the transparent parts, else edges turn grey when made smaller"""
    a = np.asarray(im).astype(float); c, w = a[..., :3] * (a[..., 3:] > 128), (a[..., 3:] > 128).astype(float)
    for _ in range(steps):
        r = 4; C = sum(np.roll(c, s, ax) for s in (-r, r) for ax in (0, 1)); W = sum(np.roll(w, s, ax) for s in (-r, r) for ax in (0, 1)); m = (w == 0) & (W > 0); c = np.where(m, C / np.maximum(W, 1), c); w = np.where(m, 1, w)
    return Image.fromarray(np.concatenate([c, a[..., 3:]], -1).astype('u1'), 'RGBA')
class Atlas:
    def __init__(a, size): a.size = size; a.im = Image.new('RGBA', (size, size), (120, 100, 90, 255))
    def put(a, im, box, to):
        """box: u0, v0, u1, v1 of the source (v upwards); to: x, y, w, h in the picture. Returns the change of coordinates."""
        W, H = im.size; u0, v0, u1, v1 = box; c = im.crop((round(u0 * W), round((1 - v1) * H), round(u1 * W), round((1 - v0) * H))).resize((to[2], to[3]), Image.LANCZOS); a.im.paste(c, (to[0], to[1])); S = a.size
        return lambda uv: np.stack([(to[0] + np.clip((uv[:, 0] - u0) / (u1 - u0), 0, 1) * to[2]) / S, (to[1] + np.clip((v1 - uv[:, 1]) / (v1 - v0), 0, 1) * to[3]) / S], 1)

def bake(A, m, im, put):
    """Draw a flat piece that lies on the face (eyebrows) into the picture of the skin, with soft edges."""
    sk = np.full((len(BASE.v), 2), -1.); sk[BASE.f.ravel()] = BASE.uv[BASE.ft.ravel()]; a = np.asarray(im).astype(float) / 255; H, W = a.shape[:2]; P = np.asarray(A.im).astype(float); to = put((sk[m.idx] * m.bar[..., None]).sum(1)) * A.size
    for q, r in zip(m.f, m.ft):
        for t in ((0, 1, 2), (0, 2, 3)):
            c, u = to[q[list(t)]], m.uv[r[list(t)]]; lo, hi = np.floor(c.min(0)).astype(int), np.ceil(c.max(0)).astype(int) + 1; E = np.stack([c[1] - c[0], c[2] - c[0]], 1)
            if abs(np.linalg.det(E)) < 1e-6 or (hi - lo).max() > 120: continue
            x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); b = np.linalg.solve(E, np.stack([x.ravel() + .5 - c[0][0], y.ravel() + .5 - c[0][1]])); k = (b[0] >= -1e-6) & (b[1] >= -1e-6) & (b.sum(0) < 1); 
            if not k.any(): continue
            uv = u[0] + b[0][k, None] * (u[1] - u[0]) + b[1][k, None] * (u[2] - u[0]); C = a[np.clip(((1 - uv[:, 1]) * H).astype(int), 0, H - 1), np.clip((uv[:, 0] * W).astype(int), 0, W - 1)]; X, Y = x.ravel()[k], y.ravel()[k]; w = C[:, 3:] * .85; P[Y, X, :3] = P[Y, X, :3] * (1 - w) + C[:, :3] * 255 * w
    A.im = Image.fromarray(P.astype('u1'), 'RGBA')

def tube(pts, r, seg=7):
    pts = np.array(pts, float); d = np.gradient(pts, axis=0); V, T = [], []
    for i, (p, t) in enumerate(zip(pts, d)):
        t = t / np.linalg.norm(t); a = np.cross(t, [0, 0, 1.] if abs(t[2]) < .9 else [1., 0, 0]); a /= np.linalg.norm(a); b = np.cross(t, a); q = r[i] if hasattr(r, '__len__') else r
        for k in range(seg): w = 2 * np.pi * k / seg; V.append(p + (a * np.cos(w) + b * np.sin(w)) * q)
        if i: 
            for k in range(seg): m, n = (i - 1) * seg, i * seg; j = (k + 1) % seg; T += [[m + k, m + j, n + k], [m + j, n + j, n + k]]
    return np.array(V), np.array(T)
def stethoscope(parts, A, b, f):
    """for the doctor's pose; `f`: points of the trunk, it lies on them"""
    f = f[np.abs(f[:, 0]) < .8]; front = lambda y: f[np.abs(f[:, 1] - y) < .5][:, 2].max() + .1; dot = lambda i, n: np.tile([(20 + i * 40) / 1024, 950 / 1024], (n, 1)); w = lambda n: np.tile(np.eye(len(NAMES))[NAMES.index('steth')], (n, 1)); A.im.paste((34, 37, 43, 255), (120, 930, 160, 970)); A.im.paste((205, 212, 218, 255), (160, 930, 200, 970)); g, _, gt = globe(10, 6)
    for V, T, i in (*[(*tube(p, .085, 5), 3) for p in ([[-.8, b[1] + .9, b[2] + .1], [-.75, b[1] + .2, front(b[1] + .2)], [-.4, b[1] - 1.2, front(b[1] - 1.2)], [0, b[1] - 1.6, front(b[1] - 1.6)], [.4, b[1] - 1.2, front(b[1] - 1.2)], [.75, b[1] + .2, front(b[1] + .2)], [.8, b[1] + .9, b[2] + .1]], [[0, b[1] - 1.6, front(b[1] - 1.6)], [.15, b[1] - 2.3, front(b[1] - 2.3)], [.4, b[1] - 2.7, front(b[1] - 2.7)]])], (g * [.28, .28, .1] + [.4, b[1] - 2.75, front(b[1] - 2.75) + .05], gt, 4)): parts.append((V, dot(i, len(V)), w(len(V)), np.arange(len(V)), T, 10 ** 6, 0))
def globe(nu, nv, half=False):
    """a ball of radius 1; `half`: only the side towards +z"""
    V, UV, T = [], [], []
    for i in range(nv + 1):
        for j in range(nu + 1): t = (np.pi / 2 if half else np.pi) * i / nv; w = 2 * np.pi * j / nu; V.append([np.sin(t) * np.cos(w), np.sin(t) * np.sin(w), np.cos(t)]); UV.append([j / nu, i / nv])
    for i in range(nv):
        for j in range(nu): a, b = i * (nu + 1) + j, (i + 1) * (nu + 1) + j; T += [[a, b, a + 1], [a + 1, b, b + 1]]
    return np.array(V), np.array(UV), np.array(T)
HEADBOX, HANDBOX, BODYBOX = (.63, .13, 1, .83), (.36, 0, .56, .2), (0, .12, .77, 1)
def zones(F, W):
    """which faces take their colour from the head, a hand, the rest; the left hand is the mirror image of the right one"""
    own = W[BASE.f[F]].mean(1).argmax(1); arm = np.isin(own, [NAMES.index(b + s) for b in ('arm', 'fore', 'hand') for s in 'LR']); hand = np.isin(own, [NAMES.index('handL'), NAMES.index('handR')]); return (BASE.uv[BASE.ft[F]].mean(1)[:, 0] > .635) & ~arm, hand
mirror = lambda uv: np.where(uv[:, :1] > .562, [[1.124, 0]] + uv * [[-1, 1]], uv)
def figure(name, c):
    v = shape(c['shape']); W = body_weights(); K, BW = bone_weights(); hide = set(); worn = []
    for p, tex, to, tris, *more in c['wear']: m = wear(p, v, W, hide); m.tex = tex; m.to = to; m.tris = tris; m.more = more[0] if more else {}; worn.append(m)
    M, joint, at = hang(v, c.get('curl', .3)); body = bend(v, K, BW, M)
    for m in worn: B = np.maximum((BW[m.idx] * m.bar[..., None]).sum(1), 0); B /= np.maximum(B.sum(1, keepdims=True), 1e-9); m.v = bend(m.v, K, B, M)
    J = dict(hips=(joint('upperleg01.L') + joint('upperleg01.R')) / 2, spine=joint('spine04'), chest=joint('spine02'), head=joint('neck02'), mouth=joint('jaw'), steth=joint('spine01'))
    for s in 'LR': J.update({'arm' + s: joint('upperarm01.' + s), 'fore' + s: joint('lowerarm01.' + s), 'hand' + s: joint('wrist.' + s), 'leg' + s: joint('upperleg01.' + s), 'shin' + s: joint('lowerleg01.' + s), 'foot' + s: joint('foot.' + s), 'eye' + s: joint('eye.' + s), 'lid' + s: joint('eye.' + s)})
    A = Atlas(1024); skin = picture(c['skin']); 
    if c.get('tint'): x = np.asarray(skin).astype(float); x[..., :3] *= c['tint']; skin = Image.fromarray(np.clip(x, 0, 255).astype('u1'), 'RGBA')
    head, hand, trunk = A.put(skin, HEADBOX, (0, 0, 424, 800)), (lambda q: lambda uv: q(mirror(uv)))(A.put(skin, HANDBOX, (0, 800, 424, 116))), A.put(skin, BODYBOX, (0, 916, 108, 108)); parts = []
    # skin that shows
    drop = np.zeros(len(v), bool); drop[list(hide)] = True; F = np.where((BASE.group == BASE.names.index('body')) & ~drop[BASE.f].any(1))[0]; isH, isP = zones(F, W)
    for sel, put, tris in ((isH, head, c['tris'][0]), (isP, hand, c['tris'][1]), (~isH & ~isP, trunk, c['tris'][2])):
        if sel.any(): p, uv, t = corners(BASE, F[sel]); parts.append((body[p], put(uv), W[p], p, t, tris, 0))
    for m in worn:
        im = m.tex if isinstance(m.tex, Image.Image) else picture(m.tex); 
        if 'ao' in m.more: x = np.asarray(im).astype(float); x[..., :3] *= (.35 + .65 * np.asarray(picture(m.more['ao']).convert('L').resize(im.size)).astype(float) / 255)[..., None]; im = Image.fromarray(x.astype('u1'), 'RGBA')
        if 'paint' in m.more: im = m.more['paint'](im)
        if 'puff' in m.more: i, k = np.unique(m.f, return_index=True); n = normals(m.v, np.concatenate([m.f[:, :3], m.f[:, [0, 2, 3]]]), np.arange(len(m.v))); m.v = m.v + n * m.more['puff']
        if m.more.get('bake'): bake(A, m, im.resize((im.width // 4, im.height // 4), Image.BOX), head); continue
        if m.more.get('clear'): im = spread(im)
        else: im.putalpha(255)
        p, uv, t = corners(m, np.arange(len(m.f))); uv = np.clip(uv, 0, 1); lo, hi = uv.min(0), uv.max(0); put = A.put(im, (*lo, *hi), m.to); w = m.w[p]
        if 'bone' in m.more:   # eyes: each ball on its own bone
            w = np.zeros_like(w); L = m.v[p][:, 0] > 0; w[L, NAMES.index('eyeL')] = 1; w[~L, NAMES.index('eyeR')] = 1
        parts.append((m.v[p], put(uv), w, p, t, m.tris, 0))
    if name == 'h0': stethoscope(parts, A, J['steth'], worn[0].v)
    if 'small' in c: A.im = A.im.resize((c['small'], c['small']), Image.LANCZOS)
    pack(name, parts, J, A, c.get('far', 0))
def pack(name, parts, J, A, far=0):
    V, U, N, S, T, n0 = [], [], [], [], [], 0
    for q, uv, w, same, tri, tris, _ in parts:
        _, same = np.unique(same, return_inverse=True); n = normals(q, tri, same); tri = thin(q * .1, uv, n, tri, tris); used, tri = np.unique(tri, return_inverse=True); tri = tri.reshape(-1, 3); V.append(q[used]); U.append(uv[used]); N.append(n[used]); S.append(w[used]); T.append(tri + n0); n0 += len(used)
    V, U, N, S, T = map(np.concatenate, (V, U, N, S, T)); flip = np.array([-1, 1, -1.]); low = V[:, 1].min(); fix = lambda p: ((np.asarray(p) - [0, low, 0]) * .1) * flip; V = fix(V); N = N * flip; J = {k: fix(p) for k, p in J.items()}
    z = J['hips'][2]; V[:, 2] -= z; J = {k: p - [0, 0, z] for k, p in J.items()}; J['root'] = np.zeros(3); J['hips'][1] += .02
    for k in ('midL', 'midR', 'clawL', 'clawR', 'antL', 'antR', 'tipL', 'tipR'): J.setdefault(k, J[PARENT[k]] if PARENT[k] in J else J['head'])
    write(name, V, U, N, S, T, J, A, thin(V, U, N, T, far) if far else None)
def write(name, V, U, N, S, T, J, A, F=None):
    o = np.argsort(-S, 1)[:, :4]; w = np.take_along_axis(S, o, 1); w = w / w.sum(1, keepdims=True); w = np.round(w * 255).astype(int); w[:, 0] += 255 - w.sum(1); lo, hi = V.min(0), V.max(0); s = (hi - lo) / 65535
    head = json.dumps(dict(n=len(V), t=len(T), **({} if F is None else dict(far=len(F))), lo=[round(float(x), 5) for x in lo], s=[float(f'{x:.6g}') for x in s], tall=round(float(V[S[:, NAMES.index('head')] > .9][:, 1].max()), 3), joints={k: [round(float(x), 4) for x in J[k]] for k in NAMES})).encode(); head += b' ' * (-(len(head) + 4) % 4)
    b = len(head).to_bytes(4, 'little') + head + np.round((V - lo) / s).astype('<u2').tobytes()
    b += b'\0' * (-len(b) % 4) + np.round(np.clip(U, 0, 1) * 65535).astype('<u2').tobytes() + np.concatenate([np.round(N * 127), np.zeros((len(N), 1))], 1).astype('i1').tobytes() + np.where(w > 0, o, 0).astype('u1').tobytes() + w.astype('u1').tobytes() + T.astype('<u2').tobytes() + (b'' if F is None else F.astype('<u2').tobytes())
    os.makedirs(OUT, exist_ok=True); open(OUT + name + '.bin', 'wb').write(b); A.im.save(OUT + name + '.webp', quality=86, method=6, exact=True); print(name, len(V), 'points', len(T), 'triangles', len(b), os.path.getsize(OUT + name + '.webp'), 'tall', V[:, 1].max().round(3), 'hips', J['hips'].round(3))

MAN = {'macrodetails/caucasian-male-young': 1}
def suit(n, to, tris, **k): p = f'clothes/{n}/{n}'; m = dict(k); m.update({'ao': p + '_ao.png'} if os.path.exists(D + p + '_ao.png') else {}); return (p, p + '_diffuse.png', to, tris, m)
def hair(n, tris, **k): return (f'hair/{n}/{n}', f'hair/{n}/{n}_diffuse.png', (424, 600, 344, 344), tris, dict(clear=1, puff=.06, **k))
def shoes(n, tris=1000, **k): return (f'clothes/{n}/{n}', f'clothes/{n}/{n}_diffuse.png', (768, 600, 256, 256), tris, k)
def brows(n): return (f'eyebrows/{n}/{n}', f'eyebrows/{n}/{n}.png', None, 0, dict(bake=1))
EYES = ('eyes/low-poly/low-poly', 'eyes/materials/brown_eye.png', (768, 920, 104, 104), 140, dict(bone=1))
CLOTH = (424, 0, 600, 600)
def grey(im): x = np.asarray(im).astype(float); l = x[..., :3].mean(-1, keepdims=True); x[..., :3] = np.clip(70 + l * 1.5, 0, 215) * [1, .99, .97]; return Image.fromarray(x.astype('u1'), 'RGBA')
CAST = {
    'h0': dict(shape=MAN, skin='skins/textures/young_lightskinned_male_diffuse2.png', tris=(2300, 1500, 200), wear=[suit('male_casualsuit05', CLOTH, 2600), shoes('shoes02'), hair('short02', 700), brows('eyebrow001'), EYES]),
    'h1': dict(small=512, shape={'macrodetails/caucasian-male-young': .6, 'macrodetails/caucasian-male-old': .4}, skin='skins/textures/middleage_lightskinned_male_diffuse2.png', tris=(1700, 900, 200), wear=[suit('male_casualsuit01', CLOTH, 2200), shoes('shoes01', 700), hair('short04', 600), brows('eyebrow002'), EYES]),
    'h2': dict(small=512, shape={'macrodetails/caucasian-male-old': .8, 'macrodetails/caucasian-male-young': .2}, skin='skins/textures/old_lightskinned_male_diffuse.png', tris=(1700, 900, 200), wear=[suit('male_elegantsuit01', CLOTH, 2200), shoes('shoes03', 700), hair('short01', 600, paint=grey), brows('eyebrow002'), EYES]),
    'h3': dict(small=512, shape={'macrodetails/caucasian-female-young': 1}, skin='skins/textures/young_lightskinned_female_diffuse2.png', tris=(1700, 900, 900), wear=[suit('female_elegantsuit01', CLOTH, 2000), shoes('shoes03', 700), hair('ponytail01', 900), brows('eyebrow010'), EYES]),
}

# ------------------------------------------------------------------ people on the pavements: fewer triangles, a second list of them for far away, and shirts without a colour of their own (the game gives them one)
def plain(*rects):
    """what is printed on a shirt goes, the folds stay; rects: x0, y0, x1, y1 of the shirt in the picture, from the top left"""
    def f(im):
        x = np.asarray(im).astype(float); H, W = x.shape[:2]
        for a, b, c, d in rects:
            q = x[int(b * H):int(d * H), int(a * W):int(c * W)]; r, g, l = q[..., 0], q[..., 2], q[..., :3].mean(-1); cloth = (g > r * 1.25) & (g > 40); m = np.median(l[cloth]) if cloth.any() else 128; k = np.where(cloth, np.clip(l / m, .6, 1.15), 1); q[..., :3] = (k * 208)[..., None]
        return Image.fromarray(np.clip(x, 0, 255).astype('u1'), 'RGBA')
    return f
U = 'macrodetails/universal-'
def body(sex, age, weight, race='caucasian'):
    """weight -1 thin .. 1 heavy"""
    w = {'averageweight': 1 - abs(weight), 'minweight' if weight < 0 else 'maxweight': abs(weight)}; o = {}
    for a, k in (('young', 1 - age), ('old', age)):
        if k: o[f'macrodetails/{race}-{sex}-{a}'] = k; o.update({f'{U}{sex}-{a}-averagemuscle-{n}': k * q for n, q in w.items() if q})
    return o
SK = 'skins/textures/'
def brown(im): x = np.asarray(im).astype(float); l = x[..., :3].mean(-1, keepdims=True); x[..., :3] = np.clip(l * .62, 0, 200) * [.8, .56, .4]; return Image.fromarray(x.astype('u1'), 'RGBA')
def walker(shape, skin, suit1, shoe, hr, brow, hk={}, **k): return dict(small=512, far=520, shape=shape, skin=SK + skin, tris=(620, 260, k.pop('legs', 120)), wear=[suit1, shoes(shoe, 220), hair(hr, k.pop('hair', 330), **hk), brows(brow), (*EYES[:3], 60, EYES[4])], **k)
M4 = plain((0, 0, 1, .405)); M2 = plain((0, 0, 1, .41), (.74, .3, 1, 1)); F1 = plain((0, 0, 1, .42), (.7, .55, 1, 1))
CAST.update({
    'p0': walker(body('male', .1, -.1), 'young_lightskinned_male_diffuse.png', suit('male_casualsuit04', CLOTH, 1000, paint=M4), 'shoes06', 'short03', 'eyebrow002'),
    'p1': walker(body('male', .45, .55), 'middleage_lightskinned_male_diffuse.png', suit('male_casualsuit02', CLOTH, 1000, paint=M2), 'shoes02', 'short04', 'eyebrow001'),
    'p2': walker(body('male', .25, -.3), 'young_lightskinned_male_diffuse3.png', suit('male_casualsuit03', CLOTH, 1100), 'shoes01', 'short04', 'eyebrow003'),
    'p3': walker(body('male', .75, .35), 'old_lightskinned_male_diffuse.png', suit('male_elegantsuit01', CLOTH, 1100), 'shoes04', 'short03', 'eyebrow002', dict(paint=grey)),
    'p4': walker(body('female', .1, -.2), 'young_lightskinned_female_diffuse.png', suit('female_casualsuit01', CLOTH, 1000, paint=F1), 'shoes05', 'long01', 'eyebrow010', hair=420),
    'p5': walker(body('female', .5, .45), 'middleage_lightskinned_female_diffuse.png', suit('female_elegantsuit01', CLOTH, 1000), 'shoes03', 'ponytail01', 'eyebrow009', hair=420, legs=420),
    'p6': walker(body('female', .25, .1), 'young_lightskinned_female_diffuse3.png', suit('female_sportsuit01', CLOTH, 1000, paint=F1), 'shoes06', 'bob02', 'eyebrow011', dict(paint=brown), hair=420),
    'p7': walker(body('female', .8, .3), 'old_lightskinned_female_diffuse.png', suit('female_casualsuit01', CLOTH, 1000, paint=F1), 'shoes01', 'bob02', 'eyebrow010', dict(paint=grey), hair=420),
})

# ------------------------------------------------------------------ the cockroach: a human body, a shell, a belly in rings and a round head
def ramp(im, lo, hi, gain=1.6, soft=0):
    """skin in the colours of a shell, with its creases and nails"""
    g = im.convert('L'); g = g.filter(ImageFilter.GaussianBlur(soft)) if soft else g; x = np.asarray(g).astype(float) / 255; k = np.clip(.62 + (x - np.median(x)) * gain, 0, 1)[..., None]; c = np.array(lo) * (1 - k) + np.array(hi) * k; return Image.fromarray(np.dstack([c, np.full(x.shape, 255)]).astype('u1'), 'RGBA')
def shell_picture(w, h):
    """The trunk unrolled: the back in the middle of the shell colour, in front the belly with its rings. x: round the body, front in the middle; y: from the neck down."""
    X, Y = np.meshgrid((np.arange(w) + .5) / w * 2 - 1, (np.arange(h) + .5) / h); rng = np.random.default_rng(3); n = np.asarray(Image.fromarray((rng.random((h // 5, w // 5)) * 255).astype('u1')).resize((w, h), Image.BICUBIC)).astype(float) / 255 - .5
    c = np.array([104, 44, 20.]) * (1 + .22 * n[..., None]) * (1 - .25 * np.abs(X)[..., None]); edge = .47 * np.clip(np.sin(np.pi * np.clip((Y - .13) / .8, 0, 1)), 0, 1) ** np.where(Y < .5, .8, .45); d = edge - np.abs(X); m = np.clip(d / .012, 0, 1)[..., None]
    y = Y * 7.4 + .55 * (X / .46) ** 2; f = y % 1; ring = np.exp(-((f - .5) / .035) ** 2); lift = np.clip((f - .5) % 1, 0, 1); belly = np.array([222, 176, 112.]) * (.86 + .2 * (1 - lift) ** 1.5 + .08 * n)[..., None] * (1 - .22 * np.clip(1 - d / .1, 0, 1) ** 2)[..., None]; belly = belly * (1 - .62 * ring[..., None]) + np.array([92, 44, 18]) * .62 * ring[..., None]
    mid = np.exp(-(X / .006) ** 2) * (Y > .2) * (Y < .85); belly *= (1 - .5 * mid)[..., None]; rim = np.exp(-((d + .004) / .012) ** 2)[..., None]; c = (c * (1 - m) + belly * m) * (1 - .45 * rim); return Image.fromarray(np.dstack([np.clip(c, 0, 255), np.full((h, w), 255)]).astype('u1'), 'RGBA')
def wing_picture(w, h):
    X, Y = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h); vein = sum(np.exp(-(((X - .5) - (k * .13) * np.sin(np.pi * np.clip(Y, 0, 1)) ** .7) / .008) ** 2) for k in range(-3, 4)); c = np.array([126, 50, 20.]) * (1.12 - .4 * np.abs(X - .5) - .15 * Y)[..., None] * (1 - .35 * np.clip(vein, 0, 1))[..., None]; return Image.fromarray(np.dstack([np.clip(c, 0, 255), np.full((h, w), 255)]).astype('u1'), 'RGBA')
def eye_picture(n):
    X, Y = np.meshgrid((np.arange(n) + .5) / n * 2 - 1, (np.arange(n) + .5) / n * 2 - 1); r = np.hypot(X, Y); a = np.arctan2(Y, X); c = np.array([246, 243, 236.]) * (1 - .16 * np.clip(r - .45, 0, 1) ** 1.5)[..., None]; k = lambda e, s=.02: np.clip((e - r) / s, 0, 1)[..., None]; iris = np.array([112, 62, 24.]) * (.75 + .5 * (r / .36) ** 2 + .16 * np.sin(a * 23) * np.sin(a * 7 + 1))[..., None]; c = c * (1 - k(.36)) + iris * k(.36); c *= 1 - .6 * np.exp(-((r - .35) / .025) ** 2)[..., None]; c = c * (1 - k(.19)) + 8 * k(.19)
    for x, y, q in ((.1, -.12, .07), (-.09, .1, .03)): g = np.clip((q - np.hypot(X - x, Y - y)) / .02, 0, 1)[..., None]; c = c * (1 - g) + 255 * g
    return Image.fromarray(np.dstack([np.clip(c, 0, 255), np.full((n, n), 255)]).astype('u1'), 'RGBA')
def trainers(im):
    """blue becomes red, white stays"""
    x = np.asarray(im).astype(float); l = x[..., :3].max(-1, keepdims=True); d = x[..., 2:3] - x[..., :1]; b = np.clip((d - 14) / 14, 0, 1) * np.clip((d / np.maximum(l, 1) - .2) / .12, 0, 1); x[..., :3] = np.where(l > 140, x[..., :3] * .3 + l * .72, x[..., :3]) * (1 - (b > 0)) + x[..., :3] * (b > 0); x[..., :3] = np.where(b > 0, x[..., :3] * (1 - b) + (40 + l) * np.array([1.35, .13, .15]) * b, x[..., :3]); return Image.fromarray(np.clip(x, 0, 255).astype('u1'), 'RGBA')
def roach(name):
    v = shape({'macrodetails/caucasian-male-young': 1, 'stomach/stomach-pregnant-incr': .8, 'stomach/stomach-tone-decr': .6}); W = body_weights(); K, BW = bone_weights(); hide = set(); shoe = wear('clothes/shoes06/shoes06', v, W, hide); M, joint, at = hang(v, .34); I = NAMES.index
    raw = v; v = bend(v, K, BW, M); B = np.maximum((BW[shoe.idx] * shoe.bar[..., None]).sum(1), 0); B /= B.sum(1, keepdims=True); shoe.v = bend(shoe.v, K, B, M)
    J = dict(hips=(joint('upperleg01.L') + joint('upperleg01.R')) / 2, spine=joint('spine04'), chest=joint('spine02'), head=joint('neck02'), mouth=joint('jaw'), steth=joint('spine01'))
    for s in 'LR': J.update({'arm' + s: joint('upperarm01.' + s), 'fore' + s: joint('lowerarm01.' + s), 'hand' + s: joint('wrist.' + s), 'leg' + s: joint('upperleg01.' + s), 'shin' + s: joint('lowerleg01.' + s), 'foot' + s: joint('foot.' + s)})
    body = np.where(BASE.group == BASE.names.index('body'))[0]; isH, _ = zones(body, W); hv = np.unique(BASE.f[body[isH]])
    # a doll's smooth lap instead of a body without trousers
    lap = np.unique(BASE.f[body]); lap = lap[(np.abs(v[lap][:, 0]) < 1.25) & (np.abs(v[lap][:, 1] - J['hips'][1] + .55) < 1.15) & (W[lap][:, [I('handL'), I('handR'), I('foreL'), I('foreR')]].sum(1) < .1)]; E = np.concatenate([BASE.f[body][:, [k, (k + 1) % 4]] for k in range(4)]); E = np.concatenate([E, E[:, ::-1]]); deg = np.maximum(np.bincount(E[:, 0], minlength=len(v)), 1)[:, None]; v = v.copy()
    k = np.clip(1 - ((v[lap][:, 0] / 1.3) ** 2 + ((v[lap][:, 1] - J['hips'][1] + .35) / 1.2) ** 2), 0, 1)[:, None] ** .7
    for _ in range(22): q = np.zeros_like(v); np.add.at(q, E[:, 0], v[E[:, 1]]); v[lap] += (q[lap] / deg[lap] - v[lap]) * .6 * k
    # the head: rounder and larger, the nose and ears nearly gone, the mouth of a human
    e = (joint('eye.L') + joint('eye.R')) / 2; c = np.array([0, e[1] + .25, joint('jaw')[2] + .35]); R = np.array([1.02, 1.12, 1.08]); neck = joint('neck02')[1]; q = v[hv]; d = q - c; l = np.linalg.norm(d / R, axis=1, keepdims=True); ball = c + d / l; mouth = c + np.array([0, -.78, .95]); near = lambda p, r: np.exp(-(((q - p) / r) ** 2).sum(1, keepdims=True)); inside = (l[:, 0:1] < .72)
    st = lambda x, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((x - lo) / (hi - lo), 0, 1)); ear = np.maximum(near(np.array([.78, e[1] - .1, c[2] - .45]), np.array([.3, .5, .45])), near(np.array([-.78, e[1] - .1, c[2] - .45]), np.array([.3, .5, .45]))); nose = near(np.array([0, e[1] - .35, e[2] + .45]), np.array([.3, .42, .5])); lip = near(np.array([0, e[1] - .72, e[2] + .2]), np.array([.5, .3, .6]))
    k = np.clip(.5 + .5 * ear + .25 * nose - .55 * lip, 0, 1) * st(l, .62, .86); u = st(q[:, 1:2], neck + .1, neck + 1.0); big = 1.4; o = q + (ball - q) * k * u; o = c + (o - c) * (1 + (big - 1) * u); o[:, 1] += (.4 * u)[:, 0]; v = v.copy(); v[hv] = o
    grow = lambda p: c + (np.asarray(p) - c) * big + [0, .4, 0]; J['mouth'] = grow(J['mouth']); r = .60; eyes = {s: grow(joint('eye.' + s)) * [1.18, 1, 1] + [0, .16, -.12] for s in 'LR'}; C = grow(c)
    for s in 'LR': J['eye' + s] = J['lid' + s] = eyes[s]
    A = Atlas(1024); skin = picture('skins/textures/young_lightskinned_male_diffuse2.png'); hd = ramp(skin, (80, 32, 13), (150, 70, 34), 1.0, 4); lb = ramp(skin, (62, 24, 9), (142, 62, 27), 2.4, 1.5)
    # lips and the hollow of the mouth keep their own colours
    x, y = np.asarray(skin).astype(float), np.asarray(hd).astype(float); red = np.clip((x[..., 0] - x[..., 1] - 78) / 24, 0, 1)[..., None]; y[..., :3] = y[..., :3] * (1 - red) + x[..., :3] * np.array([.62, .42, .4]) * red; hd = Image.fromarray(y.astype('u1'), 'RGBA')
    head, hand, limb = A.put(hd, HEADBOX, (0, 0, 424, 800)), (lambda q: lambda uv: q(mirror(uv)))(A.put(lb, HANDBOX, (0, 800, 424, 116))), A.put(lb, BODYBOX, (424, 424, 420, 480)); A.put(shell_picture(420, 420), (0, 0, 1, 1), (424, 0, 420, 420)); A.put(wing_picture(180, 360), (0, 0, 1, 1), (844, 0, 180, 360)); A.put(eye_picture(180), (0, 0, 1, 1), (844, 364, 180, 180)); im = trainers(picture('clothes/shoes06/shoes06_diffuse.png')); im.putalpha(255)
    for i, col in enumerate(((66, 25, 10), (150, 72, 34), (104, 44, 20))): A.im.paste((*col, 255), (0 + i * 40, 930, 40 + i * 40, 970))
    dot = lambda i, n: np.tile([(20 + i * 40) / 1024, 950 / 1024], (n, 1)); at_ = lambda x, y, w, h, uv: np.stack([(x + uv[:, 0] * w) / 1024, (y + uv[:, 1] * h) / 1024], 1); parts = []
    def add(p, uv, w, tri, tris=10 ** 6, same=None): parts.append((np.array(p), uv, w, np.arange(len(p)) if same is None else same, np.array(tri), tris, 0))
    one = lambda b, n: np.tile(np.eye(len(NAMES))[I(b)], (n, 1))
    drop = np.zeros(len(v), bool); drop[list(hide)] = True; F = body[~drop[BASE.f[body]].any(1)]; isH, isP = zones(F, W); lim = W[:, [I(b + s) for b in ('arm', 'fore', 'hand', 'leg', 'shin', 'foot') for s in 'LR']].sum(1); arm = W[:, [I('armL'), I('armR')]].sum(1); isT = ~isH & ~isP & ((lim - .45 * arm)[BASE.f[F]].mean(1) < .5)
    for sel, put, n in ((isH, head, 1500), (isP, hand, 1360), (~isH & ~isP & ~isT, limb, 1100)): p, uv, t = corners(BASE, F[sel]); w = W[p].copy(); parts.append((v[p], put(uv), w, p, t, n, 0))
    # the trunk: smooth, unrolled on the picture of the shell
    p, uv, t = corners(BASE, F[isT]); q = v[p]; lo, hi = q[:, 1].min(), q[:, 1].max(); ax = np.interp(q[:, 1], np.linspace(lo, hi, 9), [np.mean([q[np.abs(q[:, 1] - y) < .8][:, 2].min(), q[np.abs(q[:, 1] - y) < .8][:, 2].max()]) for y in np.linspace(lo, hi, 9)]); a = np.arctan2(q[:, 0], q[:, 2] - ax) / np.pi; P, U_, W_, S_, T_ = [], [], [], [], []
    for tri in t:
        u = a[tri].copy(); u = np.where(u < u.max() - 1, u + 2, u)
        for j in range(3): P.append(q[tri[j]]); U_.append([(u[j] + 1) / 2, (hi - q[tri[j]][1]) / (hi - lo)]); W_.append(W[p[tri[j]]]); S_.append(p[tri[j]])
        T_.append([len(P) - 3, len(P) - 2, len(P) - 1])
    U_ = np.array(U_); key = np.round(np.column_stack([S_, U_ * 4096])).astype(int); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); parts.append((np.array(P)[first], at_(424, 0, 420, 420, np.clip(U_[first], 0, .999)), np.array(W_)[first], np.array(S_)[first], inv.reshape(-1, 3), 1100, 0))
    # eyes with lids, feelers
    gv, gu, gt = globe(14, 10); hv_, hu, ht = globe(14, 5, True)
    for s in 'LR':
        i = 1 if s == 'L' else -1; g = gv * r; f = np.clip(gv[:, :2] * .98, -1, 1); uv = np.stack([.5 + f[:, 0] * .5, .5 - f[:, 1] * .5], 1); uv[gv[:, 2] < 0] = [.02, .5]; add(eyes[s] + g, at_(844, 364, 180, 180, uv), one('eye' + s, len(g)), gt); add(eyes[s] + hv_ * r * 1.07, dot(1, len(hv_)), one('lid' + s, len(hv_)), ht)
        root = C + np.array([i * .42, 1.32, .1]); tip = root + [0, 2.6, 0]; J['ant' + s], J['tip' + s] = root, tip; z = np.linspace(0, 1, 6); V, T = tube([root + [i * .12 * np.sin(k * 3), 2.6 * k - .25 * (k == 0), -.1 * np.sin(k * 3)] for k in z], .15 - .06 * z); add(V, dot(0, len(V)), one('ant' + s, len(V)), T); V, T = tube([tip + [i * .5 * k * k, 2.8 * k, -.5 * k * k] for k in z], .1 - .075 * z); add(V, dot(0, len(V)), one('tip' + s, len(V)), T); V = tip + gv[:] * .15; add(V, dot(2, len(V)), one('tip' + s, len(V)), gt, 40)
        # wing cases, held by the back
        ch, hp = J['chest'], J['hips']; top, end = J['armL'][1] + .1, hp[1] - 2.3; gw, uw, tw = globe(16, 12); y = (gw[:, 2] + 1) / 2; w = (np.sin(np.pi * np.clip(1 - y, 0, 1) ** .8) ** .55); tr = v[np.unique(BASE.f[F[isT]])]; ys = np.linspace(tr[:, 1].min(), tr[:, 1].max(), 14); bk = np.array([tr[np.abs(tr[:, 1] - k) < .5][:, 2].min() for k in ys]); hy = end + (top - end) * y; back = np.interp(hy, ys, bk); back = np.minimum(back, np.interp(np.maximum(hy, hp[1] - .6), ys, bk)); V = np.stack([i * (.78 + .3 * (1 - y)) + gw[:, 0] * 1.15 * w / np.maximum(np.sqrt(1 - gw[:, 2] ** 2), .12) * np.sqrt(1 - gw[:, 2] ** 2), end + (top - end) * y, back - .1 - .28 * np.sin(np.pi * y) + .5 * (gw[:, 0] * i > 0) * -gw[:, 0] ** 2 * -1 * w + gw[:, 1] * .26], 1); w = np.zeros((len(V), len(NAMES))); k = np.clip((V[:, 1] - J['spine'][1]) / 2.2, 0, 1); w[:, I('chest')] = k; w[:, I('spine')] = 1 - k; add(V, at_(844, 0, 180, 360, np.stack([np.clip(.5 + gw[:, 0] * .48, 0, 1), 1 - y * .98 - .01], 1)), w, tw)
        # the second pair of arms: the same arm, smaller
        F2 = F[(W[:, [I('arm' + s), I('fore' + s), I('hand' + s)]].sum(1)[BASE.f[F]] > .6).all(1)]; z = .66; frm = J['arm' + s]; to = np.array([i * 1.28, J['spine'][1] + .55, frm[2] + .35]); J['mid' + s] = to; J['claw' + s] = to + (J['fore' + s] - frm) * z
        for sel, put, n in ((1, hand, 460), (0, limb, 340)):
            f = F2[zones(F2, W)[1] == bool(sel)]; p2, uv, t2 = corners(BASE, f); V = to + (v[p2] - frm) * z; w = np.zeros((len(p2), len(NAMES))); a_ = W[p2][:, I('arm' + s)] + W[p2][:, I('chest')]; w[:, I('mid' + s)] = a_; w[:, I('claw' + s)] = 1 - a_; parts.append((V, put(uv), w, p2, t2, n, 0))
        for b, l, z0, sc in (('fore' + s, J['hand' + s] - J['fore' + s], J['fore' + s], 1), ('shin' + s, (J['foot' + s] - J['shin' + s]), J['shin' + s], 1.15)):
            for k in (.3, .48, .66): o = z0 + l * k; out = np.array([i * .95, -.1, -.3]); V, T = tube([o + out * .3 * sc, o + out * .62 * sc + [0, -.12, 0], o + out * .85 * sc + [0, -.3, 0]], [.055, .035, .004], 4); add(V, dot(0, len(V)), one(b, len(V)), T)
    # trainers
    p, uv, t = corners(shoe, np.arange(len(shoe.f))); uv = np.clip(uv, 0, 1); put = A.put(im, (*uv.min(0), *uv.max(0)), (844, 548, 180, 180)); parts.append((shoe.v[p], put(uv), shoe.w[p], p, t, 900, 0))
    stethoscope(parts, A, J['steth'], v[np.unique(BASE.f[F[isT]])])
    pack(name, parts, J, A)

if __name__ == '__main__':
    for k in sys.argv[3:] or [*CAST, 'roach']: roach(k) if k == 'roach' else figure(k, CAST[k])
