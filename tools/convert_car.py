"""Turns a Blender car into the compact mesh the game loads. Needs `pip install bpy numpy`.

  python3 tools/convert_car.py <car> <source.blend> <out dir>

Drops cabins, badges and number plates, removes everything that cannot be seen from outside,
simplifies the rest, and takes the shading normals from the full-detail original.
"""
import bpy, sys, re, gzip, json, math, random
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# axes: which way the source car faces. drop: objects left out. mats: first matching rule wins -> group, sRGB colour, reflection
DROP = r'interior|seat|dash|steer|logo|plate|number|Astar|washer$|chassis|DASH'
CARS = {
    'e60': dict(face='-x', length=4.86, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|exhust_', wheels=r'^wheel$', mats=[
        (r'body-new|logo|carbon', 'paint', 0xffffff, 1), (r'windows', 'trim', 0x0a0d10, 1), (r'red-glass|back light', 'tail', 0xffffff, .3), (r'headlightglass|d_glass', 'skip', 0, 0),
        (r'neon|halo|m_light|emissive', 'trim', 0xffffff, 0), (r'chrome|silver|roughsteel', 'trim', 0xb4bac0, .9), (r'^tire', 'wheel', 0x141517, 0), (r'wheel|disk', 'wheel', 0xe4e5e4, .4), (r'', 'trim', 0x0d0e10, .15)]),
    'gt63': dict(sub=2, fix=[(r'^side\.002/chrome', ('skip', 0, 0))], face='-y', length=5.05, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|^text|Plane\.016|Plane\.029|^Bolt', wheels=r'^(in whell|brake|Plane\.(006|008|009|010)$)', mats=[
        (r'^body', 'paint', 0xffffff, 1), (r'windows|mirror', 'trim', 0x0a0d10, 1), (r'back hea', 'tail', 0xffffff, .3), (r'^glass', 'skip', 0, 0), (r'yellow headlight|headlight', 'trim', 0xeef3f7, .5),
        (r'^front tire', 'wheel', 0x141517, 0), (r'chrome', 'trim', 0xb4bac0, .9), (r'^brake$', 'wheel', 0x8d9195, .4), (r'^brake\.001', 'wheel', 0xb08a2a, .3), (r'glossy black', 'trim', 0x0b0c0e, .6), (r'', 'trim', 0x0d0e10, .15)]),
    'eqs': dict(sub=2, cap=r'^loho', fix=[(r'^headlight/glass', ('trim', 0x08090b, .8))], face='-y', length=5.22, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|lgo|sticker|^text|chair|back sit|whipper', wheels=r'^(Circle|brake|rotor|Plane\.(004|005|006|007)$)', mats=[
        (r'^body', 'paint', 0xffffff, 1), (r'^glass$', 'trim', 0x0a0d10, 1), (r'redlight', 'tail', 0xffffff, .3), (r'^glass\.001|side lamp', 'skip', 0, 0), (r'light|white', 'trim', 0xeef3f7, .5),
        (r'^front tire', 'wheel', 0x141517, 0), (r'metal', 'trim', 0xb4bac0, .9), (r'^material$|^brake', 'wheel', 0x8d9195, .4), (r'glossy black', 'trim', 0x0b0c0e, .6), (r'', 'trim', 0x0d0e10, .15)]),
    'modelx': dict(face='-y', length=5.04, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|Plane\.014|Plane\.008$|Plane\.037|Plane\.030|Cube\.009|Cube\.010', wheels=r'^(Circle(\.00[2-9]|\.01[0146])?$|Cylinder|Circle\.015|tires)', mats=[
        (r'carpaint', 'paint', 0xffffff, 1), (r'^windows$|mirror', 'trim', 0x0a0d10, 1), (r'redback|backlightsshield', 'tail', 0xffffff, .3), (r'shield', 'skip', 0, 0), (r'whitefront|headlights', 'trim', 0x4c5661, .9), (r'yellowback', 'trim', 0xd9791c, .5),
        (r'^tyre', 'wheel', 0x141517, 0), (r'rims|disk', 'wheel', 0xc9ccce, .4), (r'chrome', 'trim', 0xb4bac0, .9), (r'', 'trim', 0x0d0e10, .15)]),
    'rs6': dict(sub=2, face='-x', length=5.0, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|Seating|Carpet|^Wheels$|Plate|WholeBody\.001|Dashboard|Logo', wheels=r'^(Tires|Rims|Caliper|Disk)', mats=[
        (r'^carpaint', 'paint', 0xffffff, 1), (r'window glass', 'trim', 0x0a0d10, 1), (r'^glass$', 'skip', 0, 0), (r'backlight glass|emission-red|red-rubber', 'tail', 0xffffff, .3), (r'emissive|headlight-shader|colorize', 'trim', 0xeef3f7, .4),
        (r'^tire', 'wheel', 0x141517, 0), (r'^wheel$', 'wheel', 0x8a8f94, .5), (r'^disk', 'wheel', 0x8d9195, .4), (r'caliper', 'wheel', 0xa3161d, .3), (r'chrome|rough metal', 'trim', 0x8c9196, .8), (r'glossy', 'trim', 0x0b0c0e, .6), (r'', 'trim', 0x0d0e10, .15)]),
    'sls': dict(sub=2, face='-y', length=4.64, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|Interior|Chair|Logo|Circle\.014|0\.0\.0|Full Body\.00[56]|Bottom Body|^00$', wheels=r'^(Front Wheel|Brake & Disk)', mats=[
        (r'^carpiant', 'paint', 0xffffff, 1), (r'glass-wind', 'trim', 0x0a0d10, 1), (r'headlight-glass', 'skip', 0, 0), (r'red-color', 'tail', 0xffffff, .3), (r'material\.004|lens|white', 'trim', 0xeef3f7, .5),
        (r'^tire', 'wheel', 0x141517, 0), (r'alloy', 'wheel', 0xc9ccce, .5), (r'chrome', 'trim', 0xb4bac0, .9), (r'glossy', 'trim', 0x0b0c0e, .5), (r'', 'trim', 0x0d0e10, .15)]),
    'macan': dict(sub=2, fix=[(r'^Running Lights/mq_TR', ('skip', 0, 0))], face='-y', length=4.78, tris=(24000, 7500), wheel=(3400, 600), drop=DROP + r'|Interior|Text|PorscheLogo', wheels=r'^(Wheel(\.|$)|TireWheel|Brake)', mats=[
        (r'car paint', 'paint', 0xffffff, 1), (r'glass|mirror', 'trim', 0x0a0d10, 1), (r'led lights|translucent', 'trim', 0xeef3f7, .4), (r'rubber', 'wheel', 0x141517, 0), (r'wheelcolor|steel|iron', 'wheel', 0x9ba0a5, .5), (r'caliper', 'wheel', 0xb08a2a, .3), (r'', 'trim', 0x0d0e10, .15)]),
    'm340': dict(sub=1, face='-y', length=4.71, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|Txt|Badge|Interior|Shocks|Hose|Floor|TL Refector', wheels=r'(Tires|Rims|Brake)', mats=[
        (r'_body paint', 'paint', 0xffffff, 1), (r'windows|_mirror', 'trim', 0x0a0d10, 1), (r'tl brake|red tl|tl bottom', 'tail', 0xffffff, .3), (r'glass', 'skip', 0, 0), (r'hl head|hl low|light reflectors', 'trim', 0xeef3f7, .5),
        (r'_tire', 'wheel', 0x141517, 0), (r'rim main|disc|steel', 'wheel', 0x9ba0a5, .5), (r'callipers', 'wheel', 0x1f4f9a, .3), (r'metallic', 'trim', 0x0b0c0e, .6), (r'', 'trim', 0x0d0e10, .15)]),
    'e30': dict(sub=2, fix=[(r'^Plane\.05[45]/Red', ('trim', 0xe9edf0, .5))], face='-y', length=4.33, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|Chair|Torus|Cylinder|Logo|INTER|Cube\.(00\d|011|014)$|Plane\.(018|031|044|028|038|022|026|017|014|040|046|016|036|009|024|023|041|027|058|059)$|Circle\.(007|022|023)$|Body\.013', wheels=r'^Front Wheel(\.\d+)?$', mats=[
        (r'^carpaint', 'paint', 0xffffff, 1), (r'glass windows', 'trim', 0x0a0d10, 1), (r'red baxk', 'tail', 0xffffff, .3), (r'headlight_glass|^lens', 'skip', 0, 0), (r'daylight', 'trim', 0xeef3f7, .4), (r'^tire', 'wheel', 0x141517, 0), (r'logo', 'trim', 0x0d0e10, .2),
        (r'chrome|rough-chr|^disk', 'trim', 0xb4bac0, .9), (r'^kit', 'trim', 0x15171a, .3), (r'', 'trim', 0x0d0e10, .15)]),
    'm4': dict(sub=2, fix=[(r'^Plane\.017/', ('skip', 0, 0)), (r'^Plane\.0(31|47)/', ('tail', 0xffffff, .3))], face='-y', length=4.79, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|Plane\.06[3457]$|^Circle\.', wheels=r'^mycar-wheel', mats=[
        (r'^carbon fiber$|^carbon fiber\.003', 'paint', 0xffffff, 1), (r'two light|material\.022', 'trim', 0x0a0d10, 1), (r'tail lights|inner red', 'tail', 0xffffff, .3), (r'^glass', 'skip', 0, 0), (r'^headlights', 'trim', 0xf4f7fa, .3), (r'^inner headlights$', 'trim', 0x8f979e, .6),
        (r'^tyre|side wall', 'wheel', 0x141517, 0), (r'^rim|disk|steel', 'wheel', 0x9ba0a5, .5), (r'clipper', 'wheel', 0xa3161d, .3), (r'exhaust', 'trim', 0x6d7276, .8), (r'material\.015', 'trim', 0x0b0c0e, .5), (r'', 'trim', 0x0d0e10, .15)]),
    'lfa': dict(sub=1, nowire=1, fix=[(r'^Plane\.0(45|46|76|77|23|79|80|12)/', ('skip', 0, 0))], face='-y', length=4.5, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|Plane\.0(69|70)$', wheels=r'^Sports wheel', mats=[
        (r'^carbon fibre body', 'paint', 0xffffff, 1), (r'windows|mirror', 'trim', 0x0a0d10, 1), (r'tail light', 'tail', 0xffffff, .3), (r'beams|reverse', 'trim', 0xeef3f7, .5), (r'^tire', 'wheel', 0x141517, 0), (r'^disk\.001|suport|material\.002', 'wheel', 0x9ba0a5, .6), (r'^disk|^bolt', 'wheel', 0x9ba0a5, .5), (r'^break', 'wheel', 0xa3161d, .3),
        (r'chrome|exhaust', 'trim', 0x9aa0a5, .9), (r'glossy', 'trim', 0x0b0c0e, .5), (r'', 'trim', 0x0d0e10, .15)]),
    'r34': dict(sub=2, fix=[(r'^Cube\.032/', ('paint', 0xffffff, 1))], face='-y', length=4.6, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|^686c|^Bolt|^Nut|Cube\.027', wheels=r'^(Tire|Wheel|mycar)', mats=[
        (r'^car paint', 'paint', 0xffffff, 1), (r'^glass\.001|^mirror', 'trim', 0x0a0d10, 1), (r'glass headlights', 'skip', 0, 0), (r'red|backlight', 'tail', 0xffffff, .3), (r'white|material\.028|material\.029', 'trim', 0xeef3f7, .5), (r'pneus|^tyre|side wall', 'wheel', 0x141517, 0), (r'yellow', 'trim', 0x15171a, .4),
        (r'clean silver|steel|disk', 'trim', 0xa9afb4, .8), (r'', 'trim', 0x0d0e10, .15)]),
    'lc200': dict(sub=1, face='-y', length=4.99, tris=(24000, 7500), wheel=(3400, 600), drop=DROP + r'|^Text|^Circle(\.00[1-7])?$|Generic|low poly|^Cube', wheels=r'^(mp\.|in whell|brake)', mats=[
        (r'car paint', 'paint', 0xffffff, 1), (r'windshield glass\.002', 'skip', 0, 0), (r'windshield glass\.003|^glass$', 'tail', 0xffffff, .3), (r'glass dark|material\.004|mirrors', 'trim', 0x0a0d10, 1), (r'material\.003', 'trim', 0xeef3f7, .5), (r'^tire', 'wheel', 0x141517, 0), (r'^brake', 'wheel', 0x8d9195, .4),
        (r'chrome', 'trim', 0xb4bac0, .9), (r'glossy black', 'trim', 0x24272a, .6), (r'', 'trim', 0x0d0e10, .15)]),
    'supra': dict(sub=2, face='-y', length=4.38, tris=(24000, 0), wheel=(3400, 0), drop=DROP + r'|^[Tt]ext|Plane\.0(53|54|66|67)$|^sit$', wheels=r'^(rim|brake)|^Plane\.0(55|59|61|63|58|60|62|64)$', mats=[
        (r'^body', 'paint', 0xffffff, 1), (r'^glass\.00[12]', 'trim', 0x0a0d10, 1), (r'^glass$', 'skip', 0, 0), (r'tailight', 'tail', 0xffffff, .3), (r'^headlight$', 'trim', 0xeef3f7, .5), (r'^front tire', 'wheel', 0x141517, 0), (r'^brake', 'wheel', 0xb08a2a, .3), (r'^material\.003', 'wheel', 0x8d9195, .4),
        (r'chrome|shiny', 'trim', 0x9aa0a5, .8), (r'glossy|headlight\.001', 'trim', 0x0b0c0e, .5), (r'', 'trim', 0x0d0e10, .15)]),
    'camry': dict(sub=1, fix=[(r'^light_glass/', ('skip', 0, 0)), (r'^back_lights_glass/', ('tail', 0xffffff, .3))], face='-y', length=4.82, tris=(0, 7500), wheel=(0, 600), drop=DROP + r'|lightsholher|roof_lights|^toyota|^0cce|doors_inside', wheels=r'^(tire|wheel_disc|[Bb]rake|breakes|rear_brakes)', mats=[
        (r'^carpaint', 'paint', 0xffffff, 1), (r'widows|mirror', 'trim', 0x0a0d10, 1), (r'red', 'tail', 0xffffff, .3), (r'orange', 'trim', 0xd9791c, .5), (r'^light', 'trim', 0xeef3f7, .5), (r'rims', 'wheel', 0xb9bdc0, .5), (r'chrome', 'trim', 0xb4bac0, .9), (r'', 'trim', 0x101113, .1)]),
    'lada': dict(face='-y', length=4.13, tris=(20000, 6500), wheel=(2400, 500), drop=DROP, wheels=r'^Wheels', mats=[
        (r'paint', 'paint', 0xffffff, .9), (r'grate|glass|mirror', 'trim', 0x0a0d10, 1), (r'red', 'tail', 0xffffff, .3), (r'orange', 'trim', 0xd9791c, .5), (r'white', 'trim', 0xe6ebee, .9), (r'chrome', 'trim', 0xb4bac0, .8), (r'', 'trim', 0x101113, .1)]),
    'veloster': dict(face='-y', length=4.22, tris=(24000, 7500), wheel=(3400, 600), drop=DROP + r'|sear|hl cover|Head LI|model\.015', wheels=r'^(rim|Wheels)$', mats=[
        (r'paint|body 01', 'paint', 0xffffff, 1), (r'window|glass', 'trim', 0x0a0d10, 1), (r'back light', 'tail', 0xffffff, .3), (r'emissive', 'trim', 0xffffff, 0), (r'chrome|alloy', 'trim', 0xb4bac0, .8), (r'', 'trim', 0x0d0e10, .15)]),
    'q3': dict(face='-y', length=4.5, tris=(24000, 8500), wheel=(3400, 700), drop=DROP + r'|Plane\.044|Circle\.007|Circle\.010', wheels=r'^(tires\.001|Plane\.038|Plane\.062)$', mats=[
        (r'carpaint', 'paint', 0xffffff, 1), (r'glass\.dark|mirror', 'trim', 0x0a0d10, 1), (r'glass_headlights|plate', 'skip', 0, 0), (r'glass_backlights|backights|backlights|metal-red', 'tail', 0xffffff, .3), (r'headlights', 'trim', 0xf0f4f7, .4), (r'metal', 'trim', 0xa9afb4, .7), (r'', 'trim', 0x101113, .2)]),
}


def triangles(o, deps):
    """World-space corner positions, corner normals and material names of an evaluated object."""
    e = o.evaluated_get(deps); m = e.to_mesh(); m.calc_loop_triangles(); n = len(m.loop_triangles)
    if not n: return None
    v = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', v); v = v.reshape(-1, 3); L = np.empty(n * 3, int); m.loop_triangles.foreach_get('loops', L); V = np.empty(n * 3, int); m.loop_triangles.foreach_get('vertices', V)
    N = np.empty(len(m.loops) * 3); m.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3); mi = np.empty(n, int); m.loop_triangles.foreach_get('material_index', mi)
    M = np.array(e.matrix_world); R = np.linalg.inv(M[:3, :3]).T; P = v[V] @ M[:3, :3].T + M[:3, 3]; Q = N[L] @ R.T; Q /= np.linalg.norm(Q, axis=1, keepdims=True) + 1e-12
    names = [s.material.name if s.material else '' for s in e.material_slots] or ['']; e.to_mesh_clear()
    P = P.reshape(-1, 3, 3); Q = Q.reshape(-1, 3, 3)
    if np.linalg.det(M[:3, :3]) < 0: P = P[:, ::-1]; Q = Q[:, ::-1]
    return P, Q, np.minimum(mi, len(names) - 1), names


def weld(P, key):
    """Indexed mesh whose vertices are shared only inside one part."""
    q = np.column_stack([np.round(P.reshape(-1, 3) * 20000).astype(np.int64), np.repeat(key, 3)]); u, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); return P.reshape(-1, 3)[first], inv.reshape(-1, 3)


def simplify(P, key, target):
    """Collapse to about `target` triangles; parts (key) keep their outlines."""
    v, f = weld(P, key); ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2]); f = f[ok]; key = key[ok]
    if len(f) <= target: return v[f], key
    m = bpy.data.meshes.new('t'); m.from_pydata(v.tolist(), [], f.tolist()); U = np.unique(key); [m.materials.append(None) for _ in U]; m.polygons.foreach_set('material_index', np.searchsorted(U, key)[:len(m.polygons)]); o = bpy.data.objects.new('t', m); bpy.context.scene.collection.objects.link(o)
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = target / len(f); r = triangles(o, bpy.context.evaluated_depsgraph_get()); bpy.data.objects.remove(o); return r[0], U[r[2]]


def visible(P, occ):
    """Triangles that can be seen from the side or above."""
    t = BVHTree.FromPolygons(occ.reshape(-1, 3).tolist(), np.arange(len(occ) * 3).reshape(-1, 3).tolist()); rnd = random.Random(1); D = []
    while len(D) < 40:
        d = Vector([rnd.gauss(0, 1) for _ in range(3)]).normalized()
        if d.y > -0.12: D.append(d)
    out = np.zeros(len(P), bool); C = P.mean(1); N = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
    for i in range(len(P)):
        c = Vector(C[i]); n = Vector(N[i])
        for d in D:
            s = 1 if n.dot(d) > 0 else -1
            if abs(n.dot(d)) > 0.08 and t.ray_cast(c + n * (s * 0.0015), d)[0] is None: out[i] = True; break
    return out


def shade(P, HP, HN, key, hkey):
    """Corner normals sampled from the nearest point of the same part of the original."""
    out = np.empty_like(P); F = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); F /= np.linalg.norm(F, axis=1, keepdims=True) + 1e-12
    for k in np.unique(key):
        s = hkey == k; hp = HP[s]; hn = HN[s]; t = BVHTree.FromPolygons(hp.reshape(-1, 3).tolist(), np.arange(len(hp) * 3).reshape(-1, 3).tolist())
        for i in np.nonzero(key == k)[0]:
            c = P[i].mean(0)
            for j in range(3):
                _, _, h, _ = t.find_nearest(Vector(P[i, j] * 0.9 + c * 0.1)); n = None
                if h is not None:
                    a, b, q = hp[h]; e0 = b - a; e1 = q - a; p = P[i, j] - a; d00 = e0 @ e0; d01 = e0 @ e1; d11 = e1 @ e1; d20 = p @ e0; d21 = p @ e1; z = d00 * d11 - d01 * d01
                    if z > 1e-20: w1 = np.clip((d11 * d20 - d01 * d21) / z, 0, 1); w2 = np.clip((d00 * d21 - d01 * d20) / z, 0, 1 - w1); n = hn[h, 0] * (1 - w1 - w2) + hn[h, 1] * w1 + hn[h, 2] * w2
                if n is None or not np.isfinite(n).all() or abs(n @ F[i]) < 0.35: n = F[i]
                if n @ F[i] < 0: n = -n
                out[i, j] = n / (np.linalg.norm(n) + 1e-12)
    return out


def main(name, src, out):
    C = CARS[name]; bpy.ops.wm.open_mainfile(filepath=src, use_scripts=False)
    for o in bpy.data.objects:
        for m in o.modifiers:
            if m.type == 'SUBSURF': m.levels = min(C.get('sub', 2) if len(getattr(o.data, 'polygons', ())) < 1200 else C.get('sub', 2) - ('sub' in C), max(m.levels, m.render_levels))
            if m.type == 'BEVEL': m.segments = 1
            if m.type == 'WIREFRAME' and C.get('nowire'): m.show_viewport = False
    deps = bpy.context.evaluated_depsgraph_get(); parts = []; stat = {}
    for o in [x for x in bpy.data.objects if x.type == 'MESH' and len(x.data.polygons) and not x.hide_render]:
        w = bool(re.search(C['wheels'], o.name))
        if not w and re.search(C['drop'], o.name): continue
        r = triangles(o, deps)
        if not r: continue
        if C.get('cap') and re.search(C['cap'], o.name):  # a badge covers a hole in the body: close it with a plain painted disc
            q = r[0].reshape(-1, 3); c = (q.min(0) + q.max(0)) / 2; e, U = np.linalg.eigh(np.cov((q - c).T)); nz = U[:, 0] * np.sign(U[1, 0] * c[1]); u = U[:, 1]; v = np.cross(nz, u); rad = np.linalg.norm(q - c, axis=1).max() * 1.05; a = np.linspace(0, 2 * np.pi, 25)
            ring = c + rad * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v); parts.append((np.stack([np.tile(c, (24, 1)), ring[:-1], ring[1:]], 1), np.tile(nz, (24, 3, 1)), False, ('paint', 0xffffff, 1))); continue
        for k, nm in enumerate(r[3]):
            s = r[2] == k
            if not s.any(): continue
            rule = next(x for x in C['mats'] if re.search(x[0], nm, re.I)); rule = next(((a, *b) for a, b in C.get('fix', []) if re.search(a, f'{o.name}/{nm}')), rule); stat[f'{o.name}/{nm}'] = (int(s.sum()), rule[1])
            if rule[1] == 'skip' or (name != 'r34' and re.search(r'Plane\.091/Metal|Cube\.001/', f'{o.name}/{nm}')): continue
            parts.append((r[0][s], r[1][s], w, rule[1:]))
    print(stat); ax = (lambda a: a[..., [1, 2, 0]]) if C['face'] == '-x' else (lambda a: a[..., [0, 2, 1]] * np.array([-1, 1, 1])); parts = [(ax(p), ax(n), w, r) for p, n, w, r in parts]
    # real size, centred, wheels on the ground
    A = np.concatenate([p.reshape(-1, 3) for p, _, w, _ in parts if not w]); WP = np.concatenate([p.reshape(-1, 3) for p, _, w, _ in parts if w]); k = C['length'] / (A[:, 2].max() - A[:, 2].min()); x0 = (A[:, 0].max() + A[:, 0].min()) / 2; y0 = WP[:, 1].min(); zm = (WP[:, 2].max() + WP[:, 2].min()) / 2
    fit = lambda p: (p - [x0, y0, zm]) * k; parts = [(fit(p), n, w, r) for p, n, w, r in parts]; W = fit(WP); ends = []
    for s in (-1, 1): q = W[(W[:, 2] * s > 0) & (W[:, 0] > 0)]; ends.append([float((q[:, i].max() + q[:, i].min()) / 2) for i in range(3)] + [float((q[:, 1].max() - q[:, 1].min()) / 2)])
    ends[0][1] = ends[1][1]; ends[0][3] = ends[1][3]  # the rear wheel mesh is drawn on both axles
    print('wheels', ends)
    if name == 'e60':  # the grille bars share the body paint in the source: find them as loose pieces and give them their own look
        from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components; new = []
        for p, n, w, r in parts:
            if w or r[0] != 'paint': new.append((p, n, w, r)); continue
            v, f = weld(p, np.zeros(len(p), int)); e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]]]); _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v), len(v)))); bar = np.zeros(len(f), bool); fl = lab[f[:, 0]]; slat = bar.copy(); c = p.mean(1); hole = (np.abs(c[:, 0]) < 0.33) & (c[:, 1] > 0.6) & (c[:, 1] < 0.755) & (c[:, 2] > -2.16) & (c[:, 2] < -1.5)
            for l in np.unique(fl):
                q = v[f[fl == l]].reshape(-1, 3); a, b = q.min(0), q.max(0)
                if b[2] < -2 and b[2] - a[2] < 0.3 and max(abs(a[0]), abs(b[0])) < 0.42 and a[1] > 0.45 and b[1] < 0.767: print('front piece', a.round(2), b.round(2), int((fl == l).sum())); bar |= (fl == l) & (b[0] - a[0] > 0.1); slat |= (fl == l) & (b[0] - a[0] <= 0.1)
            for s, look in ((~bar & ~slat & ~hole, r), (hole & ~bar & ~slat, ('trim', 0x08090a, .05)), (slat, ('trim', 0x34383c, .5)), (bar, ('trim', 0xb4bac0, .9))):
                if s.any(): new.append((p[s], n[s], w, look))
        parts = new
    if name == 'lada':  # one dark glass is used for windows and lamps alike; also take the badge out of the grille
        new = []
        for p, n, w, r in parts:
            c = p.mean(1); badge = (np.abs(c[:, 0]) < 0.045) & (np.abs(c[:, 2]) > 1.7) & (c[:, 1] > 0.45) & (np.ptp(p[:, :, 0], axis=1) < 0.05) if not w else np.zeros(len(p), bool); lamp = (r[1] == 0x0a0d10) & (c[:, 1] < 0.86) & ~badge; rear = lamp & (c[:, 2] > 1.6); front = lamp & (c[:, 2] < -1.6)
            for s, look in ((~badge & ~rear & ~front, r), (rear, ('tail', 0xffffff, .3)), (front, ('trim', 0xc9d2d8, .9))):
                if s.any(): new.append((p[s], n[s], w, look))
        parts = new
    looks = sorted({r for *_, r in parts}); lid = {r: i for i, r in enumerate(looks)}
    B = [(p, n, r) for p, n, w, r in parts if not w]; HP = np.concatenate([p for p, _, _ in B]); HN = np.concatenate([n for _, n, _ in B]); HK = np.concatenate([np.full(len(p), lid[r]) for p, _, r in B])
    mid, mk = simplify(HP, HK, 110000); whl = np.concatenate([p for p, _, w, _ in parts if w]); whl = whl[::max(1, len(whl) // 60000)]; vis = visible(mid, np.concatenate([mid, whl])); vis |= mk == lid.get(('trim', 0x0a0d10, 1), -1) if name == 'm4' else False; print('seen', vis.sum(), 'of', len(vis)); mid = mid[vis]; mk = mk[vis]
    c = ends[1]; WH = [(p, n, r) for p, n, w, r in parts if w]; sel = [(np.abs(p.mean(1)[:, 2] - c[2]) < c[3] * 1.15) & (p.mean(1)[:, 0] > 0) for p, _, _ in WH]
    wp = np.concatenate([p[s] for (p, _, _), s in zip(WH, sel)]) - [c[0], c[1], c[2]]; wn = np.concatenate([n[s] for (_, n, _), s in zip(WH, sel)]); wk = np.concatenate([np.full(int(s.sum()), lid[r]) for (_, _, r), s in zip(WH, sel)])
    wm, wmk = simplify(wp, wk, 40000); t = BVHTree.FromPolygons(wm.reshape(-1, 3).tolist(), np.arange(len(wm) * 3).reshape(-1, 3).tolist()); keep = np.array([any(t.ray_cast(Vector(q) + Vector(d) * 0.002, Vector(d))[0] is None for d in ((1, 0, 0), (.8, .6, 0), (.8, -.6, 0), (.8, 0, .6), (.8, 0, -.6), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1), (0, .7, .7), (0, .7, -.7))) for q in wm.mean(1)]); wm = wm[keep]; wmk = wmk[keep]
    for lod in (0, 1):
        if not C['tris'][lod]: continue
        groups = {'paint': [], 'trim': [], 'tail': [], 'wheel': []}
        for P, K, hp, hn, hk, target, isw in ((mid, mk, HP, HN, HK, C['tris'][lod], False), (wm, wmk, wp, wn, wk, C['wheel'][lod], True)):
            if isw: p, key = simplify(P, K, target)
            else: body = np.isin(K, [i for r, i in lid.items() if r[0] == 'paint']); q = [simplify(P[s], K[s], int(target * t)) for s, t in ((body, 0.46), (~body, 0.54))]; p = np.concatenate([x[0] for x in q]); key = np.concatenate([x[1] for x in q])
            n = shade(p, hp, hn, key, hk)
            for j in np.unique(key): r = looks[j]; s = key == j; groups['wheel' if isw else 'trim' if r[0] == 'wheel' else r[0]].append((p[s], n[s], r[1], r[2]))
        blob = b''; head = {'wheels': ends, 'z': [float(HP[..., 2].min()), float(HP[..., 2].max())], 'top': float(HP[..., 1].max()), 'groups': {}}
        for g, L in groups.items():
            if not L: continue
            p = np.concatenate([x[0] for x in L]).reshape(-1, 3); n = np.concatenate([x[1] for x in L]).reshape(-1, 3); c4 = np.concatenate([np.tile([x[2] >> 16 & 255, x[2] >> 8 & 255, x[2] & 255, round(x[3] * 255)], (len(x[0]) * 3, 1)) for x in L])
            row = np.column_stack([np.round(p * 8000), np.round(n * 24), c4]).astype(np.int32); u, inv = np.unique(row, axis=0, return_inverse=True); pos = u[:, :3].astype('<i2'); nn = (u[:, 3:6] * 5).clip(-127, 127).astype('i1'); assert len(u) < 65536
            head['groups'][g] = [len(u), len(inv)]; nn = np.column_stack([nn, np.zeros(len(u), 'i1')]); pos = np.column_stack([pos, np.zeros(len(u), '<i2')]); blob += pos.astype('<i2').tobytes() + nn.astype('i1').tobytes() + u[:, 6:].astype('u1').tobytes() + inv.astype('<u2').tobytes() + (b'\0\0' if len(inv) % 2 else b'')
        h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); f = f'{out}/{name}{"-hi" if lod == 0 and C["tris"][1] else ""}.bin'; data = gzip.compress(len(h).to_bytes(4, 'little') + h + blob, 9, mtime=0); open(f, 'wb').write(data); print(f, len(data) >> 10, 'KB', {g: v[1] // 3 for g, v in head['groups'].items()})


main(*sys.argv[1:4])
