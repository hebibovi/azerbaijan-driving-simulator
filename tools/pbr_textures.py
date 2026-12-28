"""Makes the surface pictures of the game: colour, normal and roughness of nine materials, each tile repeating without a seam.
Everything is computed here, so there is nothing to license. Usage: python tools/pbr_textures.py [preview.png]   (numpy, pillow)

public/data/pbr-c.webp   colour, one tile below the other
public/data/pbr-n.webp   red, green: slope to the right and downwards; blue: roughness
Order of the tiles: must match PBR in src/world/pbr.ts."""
import os, sys
import numpy as np
from PIL import Image

N = 512
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'data')
yy, xx = np.mgrid[0:N, 0:N] / N


def noise(seed, lo, hi, p=1.0):
    """Seamless noise with waves between `lo` and `hi` per tile, 0..1."""
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((N, N)))
    k = np.hypot(*np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N))
    a = np.fft.ifft2(f * np.where((k >= lo) & (k <= hi), 1 / np.maximum(k, 1) ** p, 0)).real
    a = (a - a.mean()) / (a.std() + 1e-9)
    return np.clip(a * .2 + .5, 0, 1)


def cells(seed, n):
    """Seamless pebbles: distance to the nearest point, to the edge between two, and a number per pebble."""
    r = np.random.default_rng(seed)
    p = (np.stack(np.meshgrid(np.arange(n), np.arange(n)), -1).reshape(-1, 2) + r.random((n * n, 2))) / n
    v = r.random(n * n)
    gx, gy = (xx * n).astype(int), (yy * n).astype(int)
    d1, d2, who = np.full((N, N), 9.), np.full((N, N), 9.), np.zeros((N, N))
    for j in range(-2, 3):
        for i in range(-2, 3):
            k = ((gy + j) % n) * n + (gx + i) % n
            dx = xx - p[k, 0]; dy = yy - p[k, 1]
            dx -= np.round(dx); dy -= np.round(dy)
            d = np.hypot(dx, dy) * n
            near = d < d1
            d2 = np.where(near, d1, np.minimum(d2, d)); who = np.where(near, v[k], who); d1 = np.where(near, d, d1)
    return d1, d2 - d1, who


def bricks(nx, ny, gap, seed, bond=.5):
    """Courses of blocks: 0..1 height of the face, a number per block, and the place inside it."""
    r = np.random.default_rng(seed)
    row = np.floor(yy * ny).astype(int)
    u = xx * nx + (row % 2) * bond
    col = np.floor(u).astype(int) % nx
    fu, fv = u % 1, yy * ny % 1
    wob = (noise(seed + 1, 6, 40) - .5) * gap * 1.1
    ex = np.minimum(fu, 1 - fu) / nx + wob; ey = np.minimum(fv, 1 - fv) / ny + wob
    e = np.minimum(ex, ey)
    face = np.clip((e - gap * .5) / (gap * .7), 0, 1)
    return face * face * (3 - 2 * face), r.random((ny, nx))[row, col], r.random((ny, nx))[row, col]


def mix(a, b, t):
    t = t[..., None] if np.ndim(t) == 2 else t
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


def rgb(*c):
    return np.ones((N, N, 3)) * (np.array(c) / 255.)


def scale(c, k):
    return c * k[..., None]


def asphalt():
    d, e, w = cells(3, 74); d2, e2, w2 = cells(4, 130); big = noise(5, 1, 5); fine = noise(6, 60, 250, .3)
    stone = np.clip(1.15 - d * 1.7, 0, 1) * (w > .35); small = np.clip(1.1 - d2 * 1.8, 0, 1) * (w2 > .3)
    h = stone * .75 + small * .4 + fine * .22
    c = mix(rgb(58, 58, 61), rgb(118, 115, 112), np.clip(stone * (.25 + .75 * w) + small * .3 * w2, 0, 1) * .8)
    c = scale(c, .82 + .2 * big + .18 * fine)
    crack = np.abs(noise(9, 2, 26, 1.5) - .5); k = np.clip(1 - crack / .006, 0, 1) * np.clip(noise(10, 1, 4) * 4 - 2.4, 0, 1)
    return scale(c, 1 - .5 * k), h - k * .8, np.clip(.93 - .22 * stone * w - .1 * big, 0, 1), 2.4


def paving():
    f, t, t2 = bricks(4, 4, .008, 21, 0); fine = noise(22, 40, 240, .4); big = noise(23, 1, 8); spot = np.clip(noise(24, 3, 16) * 3 - 1.9, 0, 1)
    c = scale(mix(rgb(158, 150, 138), rgb(178, 166, 148), t), .86 + .2 * fine + .1 * (t2 - .5))
    c = scale(c, 1 - .2 * spot); c = mix(rgb(84, 80, 74), c, f)
    return c, f * 1.6 + fine * .3 + t * .15, .82 - .14 * big + .1 * (1 - f), 2.0


def brick():
    f, t, t2 = bricks(8, 24, .0066, 31); fine = noise(32, 30, 240, .5); big = noise(33, 1, 6); pit = np.clip(noise(34, 30, 110) * 4 - 2.7, 0, 1)
    c = mix(rgb(142, 70, 48), rgb(176, 98, 66), t); c = mix(c, rgb(104, 54, 44), np.clip(t2 * 5 - 4, 0, 1) * .8)
    c = scale(c, .8 + .3 * fine + .12 * big - .2 * pit)
    m = scale(rgb(176, 166, 150), .78 + .3 * fine)
    return mix(m, c, f), f * 1.9 + fine * .5 - pit * .6 + t * .3, .9 - .12 * t * f, 2.6


def stone():
    f, t, t2 = bricks(5, 10, .0045, 41); fine = noise(42, 20, 240, .6); shell = np.clip(noise(43, 26, 120) * 4 - 2.5, 0, 1); lay = noise(44, 2, 9)
    streak = np.asarray(Image.fromarray((noise(45, 10, 120) * 255).astype('uint8')).resize((N, N))) / 255.
    c = scale(mix(rgb(214, 192, 152), rgb(232, 214, 178), t), .84 + .2 * fine + .08 * (t2 - .5) + .06 * streak - .22 * shell)
    c = mix(rgb(168, 146, 110), c, f); c = scale(c, .95 + .1 * lay)
    return c, f * 1.1 + fine * .5 - shell * .9 + t * .2, .9 - .05 * t, 2.2


def plaster():
    fine = noise(51, 50, 250, .3); mid = noise(52, 6, 50); big = noise(53, 1, 5); drip = noise(54, 1, 8)
    c = scale(rgb(222, 216, 204), .9 + .1 * fine + .06 * mid - .1 * np.clip(big * 2 - 1.1, 0, 1))
    cr = np.clip(1 - np.abs(noise(55, 2, 18, 1.4) - .5) / .004, 0, 1) * np.clip(drip * 4 - 2.5, 0, 1)
    return scale(c, 1 - .35 * cr), fine * .55 + mid * .6 - cr * .7, .88 + .06 * fine, 1.8


def concrete():
    fine = noise(61, 60, 250, .3); mid = noise(62, 5, 50); big = noise(63, 1, 5); d, e, w = cells(64, 26)
    hole = np.clip(1 - d / .11, 0, 1) * (w > .72)
    c = scale(rgb(196, 192, 184), .84 + .12 * fine + .12 * mid - .14 * np.clip(big * 2 - 1, 0, 1)); c = scale(c, 1 - .45 * hole)
    return c, fine * .4 + mid * .5 - hole * 1.6, .85 - .1 * big, 1.8


def gravel():
    d, e, w = cells(71, 40); d2, e2, w2 = cells(72, 90); big = noise(73, 1, 6); fine = noise(74, 50, 240, .4)
    s = np.clip(1.1 - d * 1.35, 0, 1) * (w > .55); s2 = np.clip(1.1 - d2 * 1.5, 0, 1) * (w2 > .4)
    c = mix(rgb(148, 128, 100), rgb(190, 176, 152), np.clip(s * w + s2 * .5 * w2, 0, 1)); c = scale(c, .78 + .25 * fine + .12 * big)
    return c, s * 1.5 + s2 * .7 + fine * .3, .95 - .1 * s, 2.4


def grass():
    r = np.random.default_rng(81); h = np.zeros((N, N)); v = np.zeros((N, N))
    for _ in range(15000):   # blades, drawn dot by dot from the root to the tip
        x, y, a, l, q = r.random() * N, r.random() * N, r.random() * 6.283, 7 + r.random() * 13, r.random()
        t = np.arange(0, l, .7); X = (x + np.cos(a) * t + np.sin(a) * t * t * .02).astype(int) % N; Y = (y + np.sin(a) * t).astype(int) % N; z = .25 + .75 * q * (t / l + .3)
        up = z > h[Y, X]; h[Y[up], X[up]] = z[up]; v[Y[up], X[up]] = q
    c = mix(rgb(44, 50, 24), mix(rgb(92, 112, 48), rgb(150, 148, 78), np.clip(v * 1.4 - .5, 0, 1)), np.clip(h * 1.2, 0, 1))
    return scale(c, .85 + .3 * noise(82, 1, 6)), h * 1.6, np.full((N, N), .92), 2.0


def car():
    """Not a wall: red = dust, green = fine scratches, used as masks on the paint."""
    r = np.random.default_rng(91); s = np.zeros((N, N))
    for _ in range(420):
        x, y, a, l, q = r.random() * N, r.random() * N, r.normal(0, .5) + (r.random() < .3) * 1.4, 12 + r.random() ** 3 * 150, .25 + .75 * r.random()
        t = np.arange(0, l, .5); b = r.normal(0, .0016); X = (x + np.cos(a) * t).astype(int) % N; Y = (y + np.sin(a) * t + b * t * t).astype(int) % N
        s[Y, X] = np.maximum(s[Y, X], q * np.sin(np.pi * np.clip(t / l, 0, 1)) ** .5)
    dust = np.clip(noise(92, 2, 40, 1.2) * .9 + noise(93, 60, 250, .2) * .5 - .3, 0, 1); d, e, w = cells(94, 60); speck = np.clip(1 - d / .22, 0, 1) * (w > .8)
    c = np.stack([np.clip(dust + speck * .5, 0, 1), s, np.zeros((N, N))], -1)
    return c, -s * .9 + dust * .15, np.clip(.12 + .6 * dust + .4 * s, 0, 1), 1.2


tiles = [asphalt, paving, brick, stone, plaster, concrete, gravel, grass, car]
C, D = [], []
for f in tiles:
    c, h, rough, k = f()
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; l = np.sqrt(gx * gx + gy * gy + 1)
    C.append(np.clip(c, 0, 1)); D.append(np.stack([.5 - gx / l * .5, .5 - gy / l * .5, np.clip(rough, 0, 1)], -1))
    print(f.__name__, 'mean', np.round(C[-1].reshape(-1, 3).mean(0), 3), 'rough', round(float(rough.mean()), 3))
for name, a, q in (('pbr-c', C, 82), ('pbr-n', D, 74)):
    p = os.path.join(OUT, name + '.webp'); Image.fromarray((np.concatenate(a) * 255 + .5).astype('uint8')).save(p, quality=q, method=6); print(name, os.path.getsize(p) // 1024, 'KB')
if len(sys.argv) > 1:
    Image.fromarray((np.concatenate([np.concatenate(C[:5], 1), np.concatenate(C[5:] + [D[0]], 1), np.concatenate(D[:5], 1)]) * 255).astype('uint8')).resize((2000, 1200)).save(sys.argv[1])
