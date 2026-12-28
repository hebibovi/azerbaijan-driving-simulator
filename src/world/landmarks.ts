import { toWorld } from '../core/geo';
import type { Site } from './landmarkData';

// Models of well-known buildings, made from their mapped outline and height. No drawing objects here: only numbers, so it can be tested.
type RGB = [number, number, number];
type P3 = [number, number, number];
/** Surfaces of the facade shader: 0 to 9 facades, 2 glass, 11 plain and lit by floodlights at night, 12 the glass of the Flame Towers (its own material), 13 courses of stone, 15 plain. */
const GLASS = 2, STONE = 5, LIT = 11, FLAME = 12, COURSE = 13, PLAIN = 15, /** added to a facade: floodlit too */ NIGHT = 16;
const DARK: RGB = [112, 128, 146], /** an opening without glass */ SHADE: RGB = [70, 58, 46];

/** Collects triangles. y is height above the ground at the building, x and z are metres from its middle. */
export class Kit {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = []; idx: number[] = [];
  get n() { return this.pos.length / 3; }
  private v(p: P3, n: P3, layer: number, c: RGB, u: number, w: number) { const l = Math.hypot(...n) || 1; this.pos.push(...p); this.nor.push((n[0] / l) * 127, (n[1] / l) * 127, (n[2] / l) * 127, layer); this.col.push(Math.min(255, c[0]), Math.min(255, c[1]), Math.min(255, c[2]), 255); this.uv.push(u, w); }
  /** A four-cornered face that looks along `n`; the corners may come in either order. */
  quad(a: P3, b: P3, c: P3, d: P3, n: P3, layer: number, col: RGB, uv = [0, 0, 1, 0, 1, 1, 0, 1], ns: P3[] = [n, n, n, n]) {
    const k = this.n; [a, b, c, d].forEach((p, i) => this.v(p, ns[i], layer, col, uv[i * 2], uv[i * 2 + 1]));
    const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [d[0] - b[0], d[1] - b[1], d[2] - b[2]], s = (u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2];
    s > 0 ? this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3) : this.idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
  }
  /** Flat polygon without dents, seen from the side of `n`. */
  fan(p: P3[], n: P3, layer: number, col: RGB, at = (q: P3) => [q[0] / 12, q[2] / 12]) { for (let i = 1; i + 1 < p.length; i += 2) { const q = p[i + 2] ?? p[i + 1]; this.quad(p[0], p[i], p[i + 1], q, n, layer, col, [...at(p[0]), ...at(p[i]), ...at(p[i + 1]), ...at(q)]); } }
  /** Upright wall from a to b on the outline; outside is on the left of the way (see `outline`). Facades keep whole windows and floors. */
  wall(a: number[], b: number[], y0: number, y1: number, layer: number, col: RGB, top = y1) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) return; const n: P3 = [(b[1] - a[1]) / L, 0, -(b[0] - a[0]) / L], u = layer % NIGHT < 10 ? Math.max(1, Math.round(L / 3.2)) / 4 : L / 12;
    this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], n, layer, col, [0, (y0 - top) / 12.4, u, (y0 - top) / 12.4, u, (y1 - top) / 12.4, 0, (y1 - top) / 12.4]);
  }
  walls(R: number[][], y0: number, y1: number, layer: number, col: RGB) { R.forEach((p, i) => this.wall(R[(i + R.length - 1) % R.length], p, y0, y1, layer, col)); }
  /** Roof over any outline. */
  roof(R: number[][], y: number, col: RGB, layer = PLAIN) { const t = ears(R); for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [R[t[i]], R[t[i + 1]], R[t[i + 2]]], A: P3 = [a[0], y, a[1]], B: P3 = [b[0], y, b[1]], C: P3 = [c[0], y, c[1]]; this.fan([A, B, C], [0, 1, 0], layer, col); } }
  box(x: number, z: number, w: number, d: number, y0: number, y1: number, yaw: number, layer: number, col: RGB, top: RGB = col) { const R = rect(x, z, w, d, yaw); this.walls(R, y0, y1, layer, col); this.fan(R.map((p): P3 => [p[0], y1, p[1]]), [0, 1, 0], PLAIN, top); }
  /** A turned body: [radius, height] from bottom to top. */
  lathe(x: number, z: number, P: number[][], seg: number, layer: number, col: RGB | ((k: number, i: number) => RGB)) {
    for (let k = 0; k + 1 < P.length; k++) { const [r0, y0] = P[k], [r1, y1] = P[k + 1], L = Math.hypot(r1 - r0, y1 - y0) || 1, ny = (r0 - r1) / L, nr = (y1 - y0) / L;
      for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2, A: P3 = [Math.cos(a) * nr, ny, Math.sin(a) * nr], B: P3 = [Math.cos(b) * nr, ny, Math.sin(b) * nr], M: P3 = [Math.cos((a + b) / 2) * nr, ny, Math.sin((a + b) / 2) * nr], at = (r: number, t: number, y: number): P3 => [x + Math.cos(t) * r, y, z + Math.sin(t) * r], u = ((i / seg) * Math.PI * 2 * Math.max(r0, r1)) / 12, w = u + (Math.PI * 2 * Math.max(r0, r1)) / seg / 12;
        this.quad(at(r0, a, y0), at(r0, b, y0), at(r1, b, y1), at(r1, a, y1), M, layer, typeof col === 'function' ? col(k, i) : col, [u, y0 / 12, w, y0 / 12, w, y1 / 12, u, y1 / 12], [A, B, B, A]); } }
  }
  /** Rings of the same number of points, each with its heights, joined to a smooth skin. */
  loft(G: P3[][], layer: number | ((k: number, i: number) => number), col: RGB | ((k: number, i: number) => RGB), closed = true) {
    const m = G[0].length, N = G.map((R) => R.map((): P3 => [0, 0, 0])), face = (k: number, i: number) => { const j = (i + 1) % m, a = G[k][i], c = G[k + 1][j], b = G[k][j], d = G[k + 1][i], u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [d[0] - b[0], d[1] - b[1], d[2] - b[2]]; return [-(u[1] * w[2] - u[2] * w[1]), -(u[2] * w[0] - u[0] * w[2]), -(u[0] * w[1] - u[1] * w[0])]; };
    const last = closed ? m : m - 1; for (let k = 0; k + 1 < G.length; k++) for (let i = 0; i < last; i++) { const f = face(k, i), j = (i + 1) % m; for (const q of [N[k][i], N[k][j], N[k + 1][i], N[k + 1][j]]) for (let e = 0; e < 3; e++) q[e] += f[e]; }
    for (let k = 0; k + 1 < G.length; k++) for (let i = 0; i < last; i++) { const j = (i + 1) % m, y0 = G[k][i][1], y1 = G[k + 1][i][1], l = typeof layer === 'function' ? layer(k, i) : layer, U = l === GLASS ? 0.5 : 1 / 3, V = l === GLASS ? 12.4 : 12; this.quad(G[k][i], G[k][j], G[k + 1][j], G[k + 1][i], face(k, i) as P3, l, typeof col === 'function' ? col(k, i) : col, [i * U, y0 / V, (i + 1) * U, y0 / V, (i + 1) * U, y1 / V, i * U, y1 / V], [N[k][i], N[k][j], N[k + 1][j], N[k + 1][i]]); }
  }
  /** A row of arched openings on the wall from a to b: dark panels a little in front of it, with a light surround. */
  arches(a: number[], b: number[], y0: number, h: number, gap: number, wide: number, col: RGB, pointed = false, trim: RGB | null = null) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / gap); if (n < 1) return; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, N: P3 = [uz, 0, -ux];
    const shape = (c: number, w: number, top: number, out: number, y: number): P3[] => { const at = (s: number, q: number): P3 => [a[0] + ux * (c + s) + N[0] * out, q, a[1] + uz * (c + s) + N[2] * out], P: P3[] = [at(-w / 2, y), at(w / 2, y)], sp = top - w * (pointed ? 0.75 : 0.5), K = 6; for (let i = 0; i <= K; i++) { const t = i / K, s = Math.cos(t * Math.PI); P.push(at((s * w) / 2, sp + (pointed ? w * 0.75 * Math.pow(1 - Math.abs(s), 0.62) : (w / 2) * Math.sin(t * Math.PI)))); } return P; };
    for (let i = 0; i < n; i++) { const c = (L * (i + 0.5)) / n; if (trim) this.fan(shape(c, wide + 0.7, y0 + h + 0.35, 0.05, y0), N, PLAIN, trim); this.fan(shape(c, wide, y0 + h, 0.12, y0), N, col === SHADE ? PLAIN : GLASS, col, (q) => [((q[0] - a[0]) * ux + (q[2] - a[1]) * uz) / 9, q[1] / 9.6]); }
  }
  /** A ledge around the outline. */
  ledge(R: number[][], y: number, h: number, out: number, col: RGB, layer = PLAIN) { const Q = grow(R, out); this.walls(Q, y, y + h, layer, col); R.forEach((p, i) => { const j = (i + R.length - 1) % R.length, a = R[j], A = Q[j], B = Q[i]; this.quad([a[0], y + h, a[1]], [p[0], y + h, p[1]], [B[0], y + h, B[1]], [A[0], y + h, A[1]], [0, 1, 0], layer, col); this.quad([a[0], y, a[1]], [p[0], y, p[1]], [B[0], y, B[1]], [A[0], y, A[1]], [0, -1, 0], layer, col.map((v) => v * 0.6) as RGB); }); }
}

// ---------------------------------------------------------------- outlines
const rect = (x: number, z: number, w: number, d: number, yaw: number) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + (a * w * c) / 2 - (b * d * s) / 2, z + (a * w * s) / 2 + (b * d * c) / 2]); };
const turn = (R: number[][]) => { let a = 0; R.forEach((p, i) => { const q = R[(i + R.length - 1) % R.length]; a += q[0] * p[1] - p[0] * q[1]; }); return a / 2; };
/** Points of the outline, always in the same direction round. */
export const outline = (s: Pick<Site, 'ring'>) => { const R: number[][] = []; for (let i = 0; i < s.ring.length; i += 2) R.push([s.ring[i], s.ring[i + 1]]); return turn(R) > 0 ? R : R.reverse(); };
/** The outline moved outwards by `d` metres. */
const grow = (R: number[][], d: number) => R.map((p, i) => { const a = R[(i + R.length - 1) % R.length], b = R[(i + 1) % R.length], l = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, m = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, n1 = [(p[1] - a[1]) / l, -(p[0] - a[0]) / l], n2 = [(b[1] - p[1]) / m, -(b[0] - p[0]) / m], k = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [p[0] + ((n1[0] + n2[0]) / k) * d, p[1] + ((n1[1] + n2[1]) / k) * d]; });
/** More points, none further apart than `max`. */
const fine = (R: number[][], max: number) => R.flatMap((p, i) => { const a = R[(i + R.length - 1) % R.length], n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / max)); return Array.from({ length: n }, (_, k) => [a[0] + ((p[0] - a[0]) * (k + 1)) / n, a[1] + ((p[1] - a[1]) * (k + 1)) / n]); });
const middle = (R: number[][]) => { let a = 0, x = 0, z = 0; R.forEach((p, i) => { const q = R[(i + R.length - 1) % R.length], c = q[0] * p[1] - p[0] * q[1]; a += c; x += (p[0] + q[0]) * c; z += (p[1] + q[1]) * c; }); return [x / (3 * a), z / (3 * a)]; };
/** The narrowest rectangle around it: middle, direction of the long side, half length and half width. */
function frame(R: number[][]) {
  let best = { a: Infinity, x: 0, z: 0, yaw: 0, L: 0, W: 0 };
  R.forEach((p, i) => { const q = R[(i + 1) % R.length], yaw = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(yaw), s = Math.sin(yaw); let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity; for (const [x, z] of R) { const u = x * c + z * s, v = z * c - x * s; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const a = (u1 - u0) * (v1 - v0); if (a < best.a - 0.01) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2, w = u1 - u0, d = v1 - v0, lng = w >= d; best = { a, x: u * c - v * s, z: u * s + v * c, yaw: lng ? yaw : yaw + Math.PI / 2, L: Math.max(w, d) / 2, W: Math.min(w, d) / 2 }; } });
  const c = Math.cos(best.yaw), s = Math.sin(best.yaw); return { ...best, at: (u: number, v: number) => [best.x + u * c - v * s, best.z + u * s + v * c] };
}
/** Cuts an outline into triangles. */
function ears(R: number[][]) {
  const v = R.map((_, i) => i), out: number[] = [], cr = (a: number, b: number, c: number) => (R[b][0] - R[a][0]) * (R[c][1] - R[a][1]) - (R[b][1] - R[a][1]) * (R[c][0] - R[a][0]);
  while (v.length > 3) { let cut = -1; for (let i = 0; i < v.length && cut < 0; i++) { const a = v[(i + v.length - 1) % v.length], b = v[i], c = v[(i + 1) % v.length]; if (cr(a, b, c) > 1e-9 && !v.some((q) => q !== a && q !== b && q !== c && cr(a, b, q) >= 0 && cr(b, c, q) >= 0 && cr(c, a, q) >= 0)) { out.push(a, b, c); cut = i; } } v.splice(cut < 0 ? 0 : cut, 1); }
  return out.concat(v);
}
const inside = (R: number[][], x: number, z: number) => { let c = false; R.forEach((p, i) => { const q = R[(i + R.length - 1) % R.length]; if (p[1] > z !== q[1] > z && x < ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]) + p[0]) c = !c; }); return c; };
/** The place nearest to `to` that has `room` metres of building on all sides. */
function heart(R: number[][], to: number[], room: number) { let best = to, d = Infinity; for (let x = -60; x <= 60; x += 1.5) for (let z = -60; z <= 60; z += 1.5) { const e = Math.hypot(x, z); if (e < d && Array.from({ length: 9 }, (_, i) => (i ? [Math.cos(i * 0.785) * room, Math.sin(i * 0.785) * room] : [0, 0])).every(([a, b]) => inside(R, to[0] + x + a, to[1] + z + b))) { d = e; best = [to[0] + x, to[1] + z]; } } return best; }
const mul = (c: RGB, f: number) => c.map((v) => v * f) as RGB, smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const each = (R: number[][], f: (a: number[], b: number[], L: number) => void) => R.forEach((p, i) => { const a = R[(i + R.length - 1) % R.length]; f(a, p, Math.hypot(p[0] - a[0], p[1] - a[1])); });

// ---------------------------------------------------------------- parts
const dome = (k: Kit, x: number, z: number, y: number, r: number, h: number, col: RGB, seg = 20, gold: RGB = [214, 178, 92]) => { k.lathe(x, z, [[r * 0.98, y], [r * 1.04, y + h * 0.16], [r * 0.98, y + h * 0.36], [r * 0.8, y + h * 0.58], [r * 0.5, y + h * 0.78], [r * 0.2, y + h * 0.92], [0.02, y + h]], seg, LIT, col); k.lathe(x, z, [[0.14 + r * 0.015, y + h * 0.98], [r * 0.05 + 0.1, y + h * 1.05], [0.05, y + h * 1.1], [0.04, y + h * 1.24]], 6, PLAIN, gold); };
const minaret = (k: Kit, x: number, z: number, h: number, r: number, col: RGB, cap: RGB, yaw = 0) => {
  k.box(x, z, r * 2.7, r * 2.7, -3, h * 0.16, yaw, LIT, col); const ring = (y: number, w: number) => [[r * 0.86, y - w * 0.9], [r * 1.5, y], [r * 1.5, y + w * 0.5], [r * 0.8, y + w * 0.5]];
  k.lathe(x, z, [[r * 1.1, h * 0.16], [r * 0.95, h * 0.2], ...ring(h * 0.5, r * 1.3), [r * 0.76, h * 0.52], ...ring(h * 0.76, r * 1.2), [r * 0.62, h * 0.78], [r * 0.6, h * 0.86]], 12, LIT, col); k.lathe(x, z, [[r * 0.82, h * 0.86], [r * 0.5, h * 0.92], [0.05, h * 0.985], [0.04, h]], 12, LIT, cap);
};
/** A portal before the middle of a wall: a tall block with one deep pointed niche. */
const portal = (k: Kit, a: number[], b: number[], w: number, h: number, col: RGB) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), W = Math.min(w, L * 0.8), n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], yaw = Math.atan2(b[1] - a[1], b[0] - a[0]), Q = rect(m[0] + n[0] * 0.2, m[1] + n[1] * 0.2, W, 1.6, yaw), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], e = (s: number) => [m[0] + n[0] + (u[0] * W * s) / 2, m[1] + n[1] + (u[1] * W * s) / 2]; k.walls(Q, -3, h, COURSE + NIGHT, mul(col, 1.05)); k.roof(Q, h, col); k.ledge(Q, h - 0.6, 0.6, 0.25, mul(col, 1.12)); k.arches(e(-1), e(1), 0, h - 1.6, W, W * 0.5, SHADE, true, mul(col, 1.14)); };
const merlons = (k: Kit, a: number[], b: number[], y: number, col: RGB, w = 1.1, step = 2.1, h = 1.1) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / step), yaw = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; k.box(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, w, 0.6, y, y + h, yaw, COURSE, col); } };
/** A tower made of floors: every level is the outline, made smaller, moved and turned a little; the top may be cut at an angle. */
function tower(k: Kit, R: number[][], h: number, o: { size: (t: number) => number; shift?: (t: number) => [number, number]; twist?: (t: number) => number; slant?: number; col: RGB; mullion?: RGB; levels?: number }) {
  const c = middle(R), F = fine(R, 7), f = frame(R), K = o.levels ?? 12, cut = (p: number[]) => (o.slant ? o.slant * ((p[0] - f.x) * Math.cos(f.yaw) + (p[1] - f.z) * Math.sin(f.yaw)) / f.L : 0), G: P3[][] = [];
  for (let q = 0; q <= K; q++) { const t = q / K, s = o.size(t), w = o.twist?.(t) ?? 0, d = o.shift?.(t) ?? [0, 0], C = Math.cos(w) * s, S = Math.sin(w) * s; G.push(F.map((p): P3 => { const x = p[0] - c[0], z = p[1] - c[1]; return [c[0] + x * C - z * S + d[0], q ? h * t + cut(p) * t * t : -3, c[1] + x * S + z * C + d[1]]; })); }
  k.loft(G, (_, i) => (o.mullion && i % 4 === 0 ? LIT : GLASS), (_, i) => (o.mullion && i % 4 === 0 ? o.mullion : o.col)); const T = G[K], m = T.reduce((a, p) => [a[0] + p[0] / T.length, a[1] + p[1] / T.length, a[2] + p[2] / T.length], [0, 0, 0]) as P3; T.forEach((p, i) => { const q = T[(i + 1) % T.length]; k.quad(m, p, q, m, [0, 1, 0], PLAIN, mul(o.col, 0.8)); });
}

// ---------------------------------------------------------------- the buildings
const SAND: RGB = [218, 192, 146], CREAM: RGB = [234, 220, 188];
/** Passages of the gates: middle (metres from one end) and width. */
export const PASSAGES: Record<string, [number, number][]> = { qosa: [[4.7, 5.6], [13.9, 5.6]], metro: [[4.5, 4.4]], murad: [[3.2, 3]] };
type Make = (k: Kit, R: number[][], h: number, s: Site, ground: (x: number, z: number) => number) => void;
const MAKE: Record<string, Make> = {
  /** Government House: a stepped block of warm stone, arcades below and open arched galleries on the wings */
  palace(k, R, h) {
    const f = frame(R), H = h + 6; k.walls(R, -3, H, STONE + NIGHT, SAND); k.roof(R, H, [170, 156, 130]); k.ledge(R, 10.6, 0.9, 0.7, mul(SAND, 1.06)); k.ledge(R, H - 0.8, 1.3, 1.1, mul(SAND, 1.08)); k.ledge(R, H - 9.4, 0.7, 0.6, mul(SAND, 1.04));
    each(R, (a, b, L) => { if (L < 9) return; k.arches(a, b, 0, 9.6, 5.4, 3.5, [58, 50, 44], false, mul(SAND, 1.1)); k.arches(a, b, H - 8.4, 7, 3.6, 2.3, [74, 62, 52], false, mul(SAND, 1.12)); });
    // the raised middle and the turrets over the four wings
    const [cx, cz] = heart(R, [f.x, f.z], 9), stage = (Q: number[][], y0: number, y1: number, w: number) => { k.walls(Q, y0, y1, LIT, mul(SAND, 1.03)); each(Q, (a, b) => k.arches(a, b, y0 + 1, y1 - y0 - 2.4, w * 1.6, w, [70, 58, 48], false, mul(SAND, 1.12))); k.ledge(Q, y1 - 0.8, 1, 0.8, mul(SAND, 1.1)); k.roof(Q, y1, [170, 156, 130]); };
    stage(rect(cx, cz, 26, 17, f.yaw), H, H + 9, 2.6); stage(rect(cx, cz, 17, 11, f.yaw), H + 9, H + 15, 2); stage(rect(cx, cz, 9, 7, f.yaw), H + 15, H + 19, 1.4);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [x, z] = f.at(u * (f.L - 11), v * (f.W - 11)); stage(rect(x, z, 15, 15, f.yaw), H, H + 6.5, 2.2); stage(rect(x, z, 8, 8, f.yaw), H + 6.5, H + 11, 1.6); }
  },
  /** Flame Towers: tongues of glass, widest above the foot. The two skins meet in one sharp edge that runs up to the point; everything else is round. */
  flame(k, R, h) {
    const c = middle(R), e = R.reduce((a, p, i) => (Math.hypot(p[0] - c[0], p[1] - c[1]) > Math.hypot(R[a][0] - c[0], R[a][1] - c[1]) ? i : a), 0), far = R[e], d = [far[0] - c[0], far[1] - c[1]];
    let P = [...R.slice(e), ...R.slice(0, e), far]; for (let q = 0; q < 3; q++) P = [far, ...P.slice(1).flatMap((p, i) => { const a = P[i]; return [[a[0] * 0.75 + p[0] * 0.25, a[1] * 0.75 + p[1] * 0.25], [a[0] * 0.25 + p[0] * 0.75, a[1] * 0.25 + p[1] * 0.75]]; }), far];
    const L = [0]; P.slice(1).forEach((p, i) => L.push(L[i] + Math.hypot(p[0] - P[i][0], p[1] - P[i][1]))); const N = 52, K = 40, F: number[][] = []; for (let i = 0, j = 0; i <= N; i++) { const at = (L[L.length - 1] * i) / N; while (j < P.length - 2 && L[j + 1] < at) j++; const t = Math.min(1, (at - L[j]) / (L[j + 1] - L[j] || 1)); F.push([P[j][0] + (P[j + 1][0] - P[j][0]) * t, P[j][1] + (P[j + 1][1] - P[j][1]) * t]); }
    const G = Array.from({ length: K + 1 }, (_, q) => { const t = q / K, z = (0.92 + 0.2 * Math.sin(Math.PI * Math.min(1, t * 1.35 + 0.08))) * Math.pow(Math.max(0, 1 - Math.pow(t, 2.7)), 0.82) + 0.003, b = 0.5 * Math.pow(t, 2.2) - 0.06 * Math.sin(Math.PI * t); return F.map((p): P3 => [c[0] + (p[0] - c[0]) * z + d[0] * b, q ? h * t : -4, c[1] + (p[1] - c[1]) * z + d[1] * b]); });
    k.loft(G, FLAME, [255, 255, 255], false);
    const l = Math.hypot(d[0], d[1]), o = [d[0] / l, d[1] / l], S = 0.35; for (let q = 0; q < K; q++) { const a = G[q][0], b = G[q + 1][0], w = 1.1 * (1 - q / K), v = 1.1 * (1 - (q + 1) / K); for (const s of [-1, 1]) { const x = -o[1] * s * S, y = o[0] * s * S; k.quad([a[0] + x, a[1], a[2] + y], [a[0] + o[0] * w, a[1], a[2] + o[1] * w], [b[0] + o[0] * v, b[1], b[2] + o[1] * v], [b[0] + x, b[1], b[2] + y], [x + o[0] * 0.1, 0, y + o[1] * 0.1], PLAIN, [206, 212, 218]); } }   // the metal edge
  },
  /** Heydar Aliyev Center: one white skin that rises from the ground in waves, with glass where its edge lifts off */
  wave(k, R, h) {
    const F = fine(R, 5), c = middle(R), top = [c[0] + 12, c[1] + 6], K = 22, H = h * 1.5, W: RGB = [246, 246, 244], a0 = -0.6, G: P3[][] = [], edge = (p: number[]) => { const a = Math.atan2(p[1] - c[1], p[0] - c[0]); return 15 * Math.pow(Math.max(0, Math.cos(a - 0.9)), 2.2) + 9 * Math.pow(Math.max(0, Math.cos(a + 2.4)), 5); };
    for (let q = 0; q <= K; q++) { const t = q / K; G.push(F.map((p): P3 => { const s = 1 - t, x = top[0] + (p[0] - top[0]) * s, z = top[1] + (p[1] - top[1]) * s, a = Math.atan2(p[1] - top[1], p[0] - top[0]), e = edge(p); // three folds run from the edge to the crest
      const slope = 0.5 + 0.5 * Math.cos(a - 0.7), rise = Math.pow(Math.sin((t * Math.PI) / 2), 0.95 + 1.5 * (1 - slope)), fold = 0.17 * Math.sin(a * 3 + a0 + t * 3.4) * Math.sin(Math.PI * Math.pow(t, 0.8)), second = 0.42 * Math.exp(-(((x - c[0] + 38) ** 2 + (z - c[1] + 30) ** 2) / 700)); return [x, (e > 0.4 ? e : -2) * (1 - rise) + H * Math.min(1, rise * (1 + fold * (1 - t)) + fold * 0.9 + second * (1 - rise)) * (t > 0 ? 1 : 0), z]; })); }
    k.loft(G, LIT, W); const I = grow(F, -3.5); each2(F, I, (a, b, A, B) => { const ya = edge(a), yb = edge(b); if (Math.max(ya, yb) < 1) return; k.quad([A[0], -3, A[1]], [B[0], -3, B[1]], [B[0], yb + 2, B[1]], [A[0], ya + 2, A[1]], out(A, B), GLASS, [120, 150, 170], [0, 0, 0.4, 0, 0.4, (yb + 5) / 12.4, 0, (ya + 5) / 12.4]); k.quad([a[0], ya, a[1]], [b[0], yb, b[1]], [B[0], yb + 2, B[1]], [A[0], ya + 2, A[1]], [0, -1, 0], LIT, mul(W, 0.72)); });
  },
  /** Crescent hotel: a new moon standing on its two tips */
  crescent(k, R, h) {
    const f = frame(R), N = 40, W = f.W * 0.9, o = (a: number): number[] => [Math.cos(a) * f.L, Math.sin(a) * h], i = (a: number): number[] => [Math.cos(a) * f.L * 0.74, Math.sin(a) * h * 0.52], P = (p: number[], v: number): P3 => { const q = f.at(p[0], v); return [q[0], p[1] - 0.5, q[1]]; }, c = Math.cos(f.yaw), s = Math.sin(f.yaw), blue: RGB = [128, 168, 196], rim: RGB = [226, 232, 236];
    for (let j = 0; j < N; j++) { const a = (j / N) * Math.PI, b = ((j + 1) / N) * Math.PI, A = o(a), B = o(b), C = i(b), D = i(a), uv = [A, B, C, D].flatMap((p) => [p[0] / 12.8, p[1] / 12.4]), m = (a + b) / 2, n = (r: number): P3 => [Math.cos(m) * c * r, Math.sin(m) * r, Math.cos(m) * s * r];
      for (const v of [1, -1]) k.quad(P(A, v * W), P(B, v * W), P(C, v * W), P(D, v * W), [-s * v, 0, c * v], GLASS, blue, uv); k.quad(P(A, W + 0.6), P(B, W + 0.6), P(B, -W - 0.6), P(A, -W - 0.6), n(1), LIT, rim); k.quad(P(D, W), P(C, W), P(C, -W), P(D, -W), n(-1), LIT, rim);
      for (const v of [1, -1]) k.quad(P(A, v * (W + 0.6)), P(B, v * (W + 0.6)), P([B[0] * 0.965, B[1] * 0.975], v * (W + 0.6)), P([A[0] * 0.965, A[1] * 0.975], v * (W + 0.6)), [-s * v, 0, c * v], LIT, rim); }
    k.box(f.x, f.z, f.L * 1.94, f.W * 2, -3, 9, f.yaw, GLASS, blue, [170, 176, 180]); for (const u of [-1, 1]) { const [x, z] = f.at(u * f.L * 0.87, 0); k.box(x, z, f.L * 0.25, f.W * 1.8, -3, 14, f.yaw, GLASS, blue); }
  },
  tower(k, R, h, s) {
    const f = frame(R), c = Math.cos(f.yaw), q = Math.sin(f.yaw), T: Record<string, () => void> = {
      socar: () => tower(k, R, h, { size: (t) => (1.02 - 0.42 * t * t) * (1 + 0.1 * Math.sin(Math.PI * t)), shift: (t) => [c * 11 * Math.sin(Math.PI * t * 0.9), q * 11 * Math.sin(Math.PI * t * 0.9)], twist: (t) => t * 0.55, slant: 16, col: [108, 158, 196], mullion: [206, 220, 230], levels: 20 }),
      baku: () => tower(k, R, h, { size: (t) => 1 - 0.3 * Math.pow(t, 1.6), slant: 14, col: [120, 160, 186], mullion: [214, 220, 224], levels: 16 }), economy: () => tower(k, R, h, { size: (t) => 0.92 + 0.12 * Math.sin(Math.PI * t), slant: -7, col: [136, 164, 176], mullion: [222, 220, 210] }),
      azersu: () => tower(k, R, h, { size: (t) => Math.pow(Math.max(0.02, 1 - Math.pow(t, 3.2)), 0.5) * (0.86 + 0.24 * Math.sin(Math.PI * Math.min(1, t * 1.2))), col: [92, 158, 208], levels: 18 }), cba: () => tower(k, R, h, { size: (t) => 1 - 0.1 * t, slant: 12, col: [150, 172, 184], mullion: [228, 226, 218] }), crescent: () => tower(k, R, h, { size: (t) => 1 - 0.14 * t * t, slant: 22, col: [126, 166, 194], mullion: [220, 228, 232], levels: 16 }) };
    T[s.id]();
  },
  /** Carpet Museum: a half unrolled carpet */
  carpet(k, R) {
    const f = frame(R), r = 13, seg = 28, n = 46, red: RGB = [148, 66, 54], blue: RGB = [62, 78, 112], cream: RGB = [222, 204, 168], gold: RGB = [190, 148, 88], c = Math.cos(f.yaw), s = Math.sin(f.yaw), L = f.L - 2, P = (u: number, a: number, q = r): P3 => { const [x, z] = f.at(u, Math.cos(a) * q * 1.12); return [x, 1 + r + Math.sin(a) * q, z]; };
    const tint = (i: number, j: number): RGB => { const e = Math.min(i, n - 1 - i); if (e < 1) return cream; if (e < 3) return e === 1 ? blue : gold; if (e < 5) return (i + j) % 2 ? red : cream; const p = (i - 5) % 12, q = (j + 2) % 14, d = Math.abs(p - 5.5) + Math.abs(q - 6.5) * 0.85; return d < 1.7 ? cream : d < 3 ? blue : d < 4.2 ? gold : d > 8.8 ? blue : red; };
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const u0 = -L + (2 * L * i) / n, u1 = u0 + (2 * L) / n, a = (j / seg) * Math.PI * 2, b = ((j + 1) / seg) * Math.PI * 2, N = (t: number): P3 => [-s * Math.cos(t), Math.sin(t), c * Math.cos(t)]; k.quad(P(u0, a), P(u1, a), P(u1, b), P(u0, b), N((a + b) / 2), LIT, tint(i, j), undefined, [N(a), N(a), N(b), N(b)]); }
    for (const e of [-1, 1]) { const N: P3 = [c * e, 0, s * e]; k.fan(Array.from({ length: seg }, (_, j) => P(e * L, (j / seg) * Math.PI * 2)), N, PLAIN, [120, 92, 70]); const turns = 3.6, m = 96, w = (q: number) => r * (1 - (q / m) * 0.86), at = (q: number) => 1.1 + (q / m) * turns * Math.PI * 2; for (let q = 0; q < m; q++) for (const [d0, d1, c] of [[0, 0.75, cream], [0.75, 2.1, red]] as [number, number, RGB][]) k.quad(P(e * (L + 0.1), at(q), w(q) - d0), P(e * (L + 0.1), at(q + 1), w(q + 1) - d0), P(e * (L + 0.1), at(q + 1), Math.max(0, w(q + 1) - d1)), P(e * (L + 0.1), at(q), Math.max(0, w(q) - d1)), N, LIT, c); }
    const M = f.at(0, f.W * 0.62); k.box(M[0], M[1], L * 1.5, f.W * 0.75, -3, 5.5, f.yaw, GLASS, [120, 140, 150], red); k.box(f.x, f.z, L * 1.8, r * 1.2, -3, 4, f.yaw, GLASS, [110, 130, 140]);
  },
  /** Deniz Mall: white shells that open like a water lily */
  lotus(k, R) {
    const c = middle(R), F = fine(R, 5), D = F.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])), lo = Math.min(...D), hi = Math.max(...D), W: RGB = [240, 240, 236], G: P3[][] = [[1, 1], [0.93, 1.03], [0.82, 0.93], [0.68, 0.78], [0.52, 0.72], [0.34, 0.84], [0.16, 1.02], [0.01, 1.08]].map(([s, y], q) => F.map((p, i): P3 => { const t = (D[i] - lo) / (hi - lo), tip = 9 + 17 * Math.pow(t, 1.5) * (q < 4 ? 1 : 0.4), in_ = 21; return [c[0] + (p[0] - c[0]) * s, y * (tip * smooth(0.2, 0.75, s) + in_ * (1 - smooth(0.2, 0.75, s))), c[1] + (p[1] - c[1]) * s]; }));
    k.loft(G, LIT, (q, i) => (q < 1 ? mul(W, 0.9) : i % 3 ? W : mul(W, 0.94))); const I = F.map((p) => [c[0] + (p[0] - c[0]) * 0.86, c[1] + (p[1] - c[1]) * 0.86]); each2(F, I, (a, b, A, B, i, j) => { k.quad([A[0], -3, A[1]], [B[0], -3, B[1]], [B[0], G[1][j][1], B[1]], [A[0], G[1][i][1], A[1]], out(A, B), GLASS, [112, 146, 168], [0, 0, 0.4, 0, 0.4, G[1][j][1] / 12.4, 0, G[1][i][1] / 12.4]); k.quad([a[0], G[0][i][1], a[1]], [b[0], G[0][j][1], b[1]], [B[0], G[0][j][1] * 0.9, B[1]], [A[0], G[0][i][1] * 0.9, A[1]], [0, -1, 0], LIT, mul(W, 0.68)); });
  },
  circus(k, R) {
    const c = middle(R), Q = grow(R, -1.5), r = 27; k.walls(R, -3, 4.4, GLASS, [128, 146, 156]); k.ledge(R, 4.4, 1.2, 0.8, CREAM); k.walls(Q, 5, 13, LIT, CREAM); each(fine(Q, 5), (a, b) => k.arches(a, b, 6, 6, 4, 2, DARK)); k.ledge(Q, 12.4, 1, 1, mul(CREAM, 1.05));
    const n = 40; k.loft([[r + 1, 13.2], [r * 0.7, 18], [r * 0.34, 22.5], [r * 0.2, 23.2]].map(([w, y], q) => Array.from({ length: n }, (_, i): P3 => { const a = (i / n) * Math.PI * 2; return [c[0] + Math.cos(a) * w, y + (i % 2 && q < 3 ? 1.3 * (w / r) : 0), c[1] + Math.sin(a) * w]; })), LIT, (_, i) => (i % 4 < 2 ? [178, 70, 58] : [236, 226, 204])); k.lathe(c[0], c[1], [[r * 0.2, 23.2], [r * 0.2, 25.4], [0.1, 27.4], [0.06, 31]], 16, LIT, CREAM);
  },
  /** Philharmonic hall: yellow walls, two open round pavilions with domes at the front */
  philharmonic(k, R, h) {
    const Y: RGB = [240, 214, 150], H = h + 4, f = frame(R); k.walls(R, -3, H, LIT, Y); k.roof(R, H, [176, 150, 116]); k.ledge(R, H - 0.7, 1.2, 0.8, [250, 240, 214]); each(R, (a, b, L) => { if (L > 6) k.arches(a, b, 0.8, H - 3, 4.6, 2.5, DARK, false, [252, 244, 222]); });
    const [mx, mz] = f.at(0, 0); k.box(mx, mz, f.L * 0.8, f.W * 0.8, H, H + 5, f.yaw, LIT, Y, [150, 96, 72]); for (const u of [-1, 1]) { const [x, z] = f.at(-f.L * 0.8, u * f.W * 0.72); k.lathe(x, z, [[6.4, -3], [6.4, 1.2], [6, 1.2]], 20, LIT, [250, 240, 214]); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; k.lathe(x + Math.cos(a) * 5.2, z + Math.sin(a) * 5.2, [[0.5, 1], [0.42, H + 3]], 6, LIT, [252, 244, 222]); } k.lathe(x, z, [[4, 1], [4, H + 3]], 14, LIT, Y); k.lathe(x, z, [[6.2, H + 2.6], [6.4, H + 3.2], [6.2, H + 4.6], [5.8, H + 4.6]], 20, LIT, [252, 244, 222]); dome(k, x, z, H + 4.6, 5.6, 7, [120, 146, 136]); }
  },
  /** Ismailiyya palace: Venetian Gothic, two rows of pointed windows and pinnacles on the roof */
  gothic(k, R, h) {
    const H = h + 5, C: RGB = [226, 206, 166], T: RGB = [246, 234, 206]; k.walls(R, -3, H, LIT, C); k.roof(R, H, [150, 136, 118]); k.ledge(R, 1, 0.5, 0.3, T); k.ledge(R, H * 0.46, 0.7, 0.5, T); k.ledge(R, H - 1.6, 1, 0.8, T);
    each(R, (a, b, L) => { if (L < 4) return; k.arches(a, b, 1.5, H * 0.46 - 2.4, 4.2, 2.5, DARK, true, T); k.arches(a, b, H * 0.46 + 1.2, H * 0.46 - 3, 2.9, 1.9, DARK, true, T); const n = Math.max(1, Math.round(L / 5.8)), yaw = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let i = 0; i <= n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n; k.box(x, z, 0.9, 0.9, H - 0.6, H + 1.6, yaw, LIT, T); k.lathe(x, z, [[0.6, H + 1.6], [0.05, H + 4]], 4, LIT, T); } merlons(k, a, b, H - 0.6, T, 0.8, 1.45, 1.2); });
  },
  opera(k, R, h) {
    const H = h + 5, C: RGB = [232, 214, 178], T: RGB = [248, 238, 214], f = frame(R); k.walls(R, -3, H, LIT, C); k.roof(R, H, [150, 130, 108]); k.ledge(R, H * 0.5, 0.6, 0.5, T); k.ledge(R, H - 1, 1.2, 0.8, T); each(R, (a, b) => { k.arches(a, b, 0.6, H * 0.5 - 1.2, 4.4, 2.5, DARK, true, T); k.arches(a, b, H * 0.5 + 1.2, H * 0.5 - 3, 4.4, 2.2, DARK, true, T); merlons(k, a, b, H + 0.2, T, 1, 2, 1); });
    for (const [x, z] of R) { k.lathe(x, z, [[1.7, -3], [1.5, H + 2], [1.9, H + 2.6], [1.9, H + 3.2]], 10, LIT, T); dome(k, x, z, H + 3.2, 1.6, 3, [126, 150, 142], 10); } const [x, z] = f.at(f.L * 0.35, 0); k.box(x, z, f.L * 0.9, f.W * 1.5, H, H + 7, f.yaw, LIT, C, [140, 120, 100]);
  },
  /** City hall: red and cream stone with a clock tower over the middle */
  cityhall(k, R) {
    const H = 19, C: RGB = [216, 188, 150], T: RGB = [246, 234, 208], f = frame(R); k.walls(R, -3, H, LIT, C); k.roof(R, H, [128, 74, 58]); for (const y of [6.2, 12.4]) k.ledge(R, y, 0.6, 0.45, T); k.ledge(R, H - 0.8, 1.3, 0.9, T); each(R, (a, b, L) => { if (L < 4) return; for (const y of [0.8, 7.4, 13.4]) k.arches(a, b, y, 4.4, 3.7, 2, DARK, false, T); });
    // over the front on İstiqlaliyyət street, which passes in the west
    let best = Infinity, x = 0, z = 0; each(R, (a, b, L) => { const q = Math.hypot((a[0] + b[0]) / 2 + 42, (a[1] + b[1]) / 2 + 8); if (L > 12 && q < best) { best = q; const n = out(a, b); x = (a[0] + b[0]) / 2 - n[0] * 5; z = (a[1] + b[1]) / 2 - n[2] * 5; } }); const Q = rect(x, z, 11, 11, f.yaw); k.walls(Q, -3, 31, LIT, mul(C, 1.05)); k.ledge(Q, 22, 0.8, 0.6, T); k.ledge(Q, 30, 1.2, 0.9, T); each(Q, (a, b) => { for (const y of [0.8, 7.4, 13.4]) k.arches(a, b, y, 4.8, 4.6, 2.2, DARK, false, T); const n = out(a, b), m = [(a[0] + b[0]) / 2 + n[0] * 0.2, (a[1] + b[1]) / 2 + n[2] * 0.2], u = [(b[0] - a[0]) / 11, (b[1] - a[1]) / 11], disc = (r: number, o: number, c: RGB) => k.fan(Array.from({ length: 16 }, (_, i): P3 => { const t = (i / 16) * Math.PI * 2; return [m[0] + u[0] * Math.cos(t) * r + n[0] * o, 26.4 + Math.sin(t) * r, m[1] + u[1] * Math.cos(t) * r + n[2] * o]; }), n, LIT, c); disc(2.6, 0, [84, 60, 44]); disc(2.2, 0.06, [250, 246, 232]); k.quad([m[0] - u[0] * 0.14 + n[0] * 0.12, 26.2, m[1] - u[1] * 0.14 + n[2] * 0.12], [m[0] + u[0] * 0.14 + n[0] * 0.12, 26.2, m[1] + u[1] * 0.14 + n[2] * 0.12], [m[0] + u[0] * 0.14 + n[0] * 0.12, 28.2, m[1] + u[1] * 0.14 + n[2] * 0.12], [m[0] - u[0] * 0.14 + n[0] * 0.12, 28.2, m[1] - u[1] * 0.14 + n[2] * 0.12], n, PLAIN, [30, 26, 24]); }); k.lathe(x, z, [[6.6, 31.2], [5.4, 34], [2.4, 37], [2.2, 39.5], [0.1, 45]], 8, LIT, [112, 122, 116]);
  },
  /** Lutheran church: grey stone, steep roof, tower with a spire at one end */
  church(k, R, h) {
    const f = frame(R), C: RGB = [176, 166, 148], T: RGB = [214, 204, 184], e = 11, g = 21, A = f.at(-f.L, -f.W), B = f.at(f.L, -f.W), D = f.at(f.L, f.W), E = f.at(-f.L, f.W), M0 = f.at(-f.L, 0), M1 = f.at(f.L, 0), c = Math.cos(f.yaw), s = Math.sin(f.yaw), roof: RGB = [92, 84, 80]; k.walls(R, -3, e, LIT, C); each(R, (a, b, L) => { if (L > 6) k.arches(a, b, 1.6, 7.6, 4.8, 1.9, DARK, true, T); });
    k.quad([A[0], e, A[1]], [B[0], e, B[1]], [M1[0], g, M1[1]], [M0[0], g, M0[1]], [s * 0.7, 0.7, -c * 0.7], 14, roof, [0, 0, 3, 0, 3, 1.2, 0, 1.2]); k.quad([E[0], e, E[1]], [D[0], e, D[1]], [M1[0], g, M1[1]], [M0[0], g, M0[1]], [-s * 0.7, 0.7, c * 0.7], 14, roof, [0, 0, 3, 0, 3, 1.2, 0, 1.2]); k.quad([B[0], e, B[1]], [D[0], e, D[1]], [M1[0], g, M1[1]], [M1[0], g, M1[1]], [c, 0, s], LIT, C); k.quad([A[0], e, A[1]], [E[0], e, E[1]], [M0[0], g, M0[1]], [M0[0], g, M0[1]], [-c, 0, -s], LIT, C);
    const [x, z] = f.at(-f.L + 3, 0), Q = rect(x, z, 8, 8, f.yaw); k.walls(Q, -3, 27, LIT, C); each(Q, (a, b) => { k.arches(a, b, 17.5, 7.5, 3.4, 1.7, DARK, true, T); k.arches(a, b, 1, 6, 7, 3, DARK, true, T); }); k.ledge(Q, 26.2, 0.9, 0.5, T); k.lathe(x, z, [[4.6, 27], [2.2, 34], [0.08, h + 5], [0.05, h + 7]], 8, LIT, roof); for (const [a, b] of Q) k.lathe(a, b, [[0.9, 26], [0.8, 28.5], [0.05, 33]], 6, LIT, T);
  },
  mosque(k, R, h, s) {
    type M = { hall: number; col: RGB; dome: RGB; cap: RGB; r: number; domes: [number, number, number][]; min: [number, number][]; mh: number; mr: number; abs?: boolean };
    const f = frame(R), W: RGB = [236, 230, 214], one = Math.min(f.L, f.W) * 0.62, D: Record<string, M> = {
      heydarm: { hall: 20, col: W, dome: [224, 226, 220], cap: [224, 226, 220], r: 12.5, domes: [[0, 0, 1], [-0.95, -0.95, 0.3], [0.95, -0.95, 0.3], [0.95, 0.95, 0.3], [-0.95, 0.95, 0.3]], min: [], mh: 95, mr: 2.6 },
      tezepir: { hall: 13, col: [228, 212, 178], dome: [206, 172, 96], cap: [206, 172, 96], r: one * 0.82, domes: [[0, 0, 1]], min: [[-0.92, -0.86], [-0.92, 0.86]], mh: 44, mr: 1.7 }, bibi: { hall: 12, col: [226, 206, 166], dome: [84, 146, 128], cap: [84, 146, 128], r: 6.4, domes: [[0, 0, 1], [-0.62, 0, 0.72], [0.62, 0, 0.72]], min: [[-1.02, 0.5], [1.02, 0.5]], mh: 34, mr: 1.6 },
      sehidler: { hall: 9, col: W, dome: [206, 210, 206], cap: [150, 164, 170], r: one, domes: [[0, 0, 1]], min: [[-1, 0.9], [1, 0.9]], mh: 33, mr: 1.2 }, sah: { hall: 6.5, col: [214, 190, 146], dome: [210, 188, 146], cap: [204, 180, 138], r: one * 0.62, domes: [[0.05, 0, 1], [-0.62, 0, 0.6]], min: [[0.9, 0.86]], mh: 22, mr: 1.35 }, siniq: { hall: 5.6, col: [206, 182, 138], dome: [206, 182, 138], cap: [196, 172, 130], r: one * 0.5, domes: [[0, 0, 1]], min: [[0.85, 0.85]], mh: 21, mr: 1.75 }, murtuza: { hall: 8, col: [214, 192, 150], dome: [120, 140, 132], cap: SAND, r: one * 0.6, domes: [[0, 0, 1]], min: [], mh: 0, mr: 0 },
      cume: { hall: 9, col: SAND, dome: mul(SAND, 1.04), cap: SAND, r: one * 0.75, domes: [[0, 0, 1]], min: [[-0.9, 0.9]], mh: 24, mr: 1.4 }, ejderbey: { hall: 11, col: SAND, dome: [146, 160, 152], cap: [146, 160, 152], r: 7.5, domes: [[0, 0, 1]], min: [[-0.9, -0.8], [-0.9, 0.8]], mh: 38, mr: 1.6 } }, m = D[s.id], H = m.hall, T = mul(m.col, 1.08);
    k.walls(R, -3, H, LIT, m.col); k.roof(R, H, mul(m.col, 0.86)); k.ledge(R, H - 0.9, 1.4, 0.6, T); each(R, (a, b, L) => { if (L > 4) k.arches(a, b, 0.6, H - 3, Math.max(4, Math.min(6, L)), 2.5, DARK, true, T); }); const c = s.id === 'ejderbey' ? middle(R) : [f.x, f.z];
    for (const [u, v, q] of m.domes) { const p = f.at(u * f.L * (s.id === 'heydarm' ? 0.9 : 1), v * f.W * (s.id === 'heydarm' ? 0.9 : 1)), x = u || v ? p[0] : c[0], z = u || v ? p[1] : c[1], r = m.r * q, dh = r * 0.55; k.lathe(x, z, [[r * 1.04, H - 1], [r * 1.04, H + dh], [r * 1.1, H + dh + 0.3], [r, H + dh + 0.6]], 20, LIT, T); if (r > 3) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, b = a + 0.3, w = r * 1.045, A = [x + Math.cos(a) * w, z + Math.sin(a) * w], B = [x + Math.cos(b) * w, z + Math.sin(b) * w]; k.arches(A, B, H + dh * 0.15, dh * 0.7, 1, Math.min(1.6, r * 0.2), DARK, true); } dome(k, x, z, H + dh + 0.5, r, r * 1.25, m.dome); }
    if (s.id === 'heydarm') for (const [x, z] of MINARETS) minaret(k, x - s.x, z - s.z, m.mh, m.mr, m.col, m.cap, 0.4); for (const [u, v] of m.min) { const [x, z] = f.at(u * f.L, v * f.W); minaret(k, x, z, m.mh, m.mr, m.col, m.cap, f.yaw); }
  },
  /** The old city wall: courses of stone that follow the ground, battlements and half-round towers */
  wall(k, R, h, s, ground) {
    const C: RGB = [206, 180, 136], F = fine(R, 5); let run = 20; const towers: number[][] = [], g = (p: number[]) => ground(p[0], p[1]), H = h - 1.2;
    each(F, (a, b, L) => { if (L < 0.05) return; const ya = g(a), yb = g(b), n = out(a, b), u = L / 6, outer = n[0] * (s.x + b[0] + 1330) + n[2] * (s.z + b[1] - 3760) > 0; k.quad([a[0], ya - 2, a[1]], [b[0], yb - 2, b[1]], [b[0], yb + H, b[1]], [a[0], ya + H, a[1]], n, COURSE + NIGHT, C, [0, 0, u, 0, u, (H + 2) / 6, 0, (H + 2) / 6]); const m = Math.floor(L / 1.9), yaw = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let i = 0; i < m; i++) { const t = (i + 0.5) / m, y = ya + (yb - ya) * t; k.box(a[0] + (b[0] - a[0]) * t - n[0] * 0.35, a[1] + (b[1] - a[1]) * t - n[2] * 0.35, 1.05, 0.6, y + H - 0.4, y + H + 1.2, yaw, COURSE + NIGHT, C); }
      run += L; if (outer && run > 34 && Math.hypot(s.x + b[0] + 1162, s.z + b[1] - 3476) > 13 /* not before the double gate */ && towers.every((q) => Math.hypot(q[0] - b[0], q[1] - b[1]) > 20)) { run = 0; towers.push(b); const y = Math.min(ya, yb), r = 3.1, ex = s.x + b[0] + 1330, ez = s.z + b[1] - 3760, el = Math.hypot(ex, ez), cx = b[0] + (ex / el) * 1.3, cz = b[1] + (ez / el) * 1.3; k.lathe(cx, cz, [[r * 1.12, y - 2], [r, y + H + 1.4], [r * 1.1, y + H + 1.9], [r * 1.1, y + H + 2.6], [0.1, y + H + 2.6]], 14, COURSE + NIGHT, mul(C, 1.03)); for (let q = 0; q < 8; q++) { const t = (q / 8) * Math.PI * 2; k.box(cx + Math.cos(t) * r, cz + Math.sin(t) * r, 0.6, 1.1, y + H + 2.5, y + H + 3.8, t, COURSE + NIGHT, C); } } });
    const t = ears(F); for (let i = 0; i < t.length; i += 3) { const p = [0, 1, 2].map((q): P3 => { const v = F[t[i + q]]; return [v[0], g(v) + H, v[1]]; }); k.fan(p, [0, 1, 0], COURSE, mul(C, 0.86)); }
  },
  /** A gate house: a block of cut stone with pointed passages one can drive or walk through */
  gate(k, R, h, s) {
    const f = frame(R), L = f.L * 2, t = f.W, C: RGB = [214, 190, 146], T = mul(C, 1.1), pass = PASSAGES[s.id] ?? [[L / 2, 3]], hole = Math.min(h - 3, s.id === 'murad' ? 5.4 : 6.6), c = Math.cos(f.yaw), q = Math.sin(f.yaw), P = (u: number, y: number, v: number): P3 => { const p = f.at(u - f.L, v); return [p[0], y, p[1]]; }, uv = (a: number, b: number, y: number, z: number) => [a / 6, y / 6, b / 6, y / 6, b / 6, z / 6, a / 6, z / 6];
    const N = (v: number): P3 => [-q * v, 0, c * v], flat = (a: number, b: number, y: number, z: number) => { for (const v of [1, -1]) k.quad(P(a, y, v * t), P(b, y, v * t), P(b, z, v * t), P(a, z, v * t), N(v), COURSE + NIGHT, C, uv(a, b, y, z)); };
    let at = 0; for (const [m, w] of pass) { const a = m - w / 2, b = m + w / 2, sp = hole - w * 0.7, K = 10, top = (i: number) => sp + w * 0.7 * Math.pow(1 - Math.abs(1 - (2 * i) / K), 0.6); flat(at, a, -3, h); at = b; // the arch: wall above it, its underside and its sides
      for (let i = 0; i < K; i++) { const u0 = a + (w * i) / K, u1 = a + (w * (i + 1)) / K, y0 = top(i), y1 = top(i + 1); for (const v of [1, -1]) { k.quad(P(u0, y0, v * t), P(u1, y1, v * t), P(u1, h, v * t), P(u0, h, v * t), N(v), COURSE + NIGHT, C, [u0 / 6, y0 / 6, u1 / 6, y1 / 6, u1 / 6, h / 6, u0 / 6, h / 6]); const e = 0.45, g = (i: number) => a - e + ((w + 2 * e) * i) / K; k.quad(P(u0, y0, v * (t + 0.12)), P(u1, y1, v * (t + 0.12)), P(g(i + 1), y1 + e, v * (t + 0.12)), P(g(i), y0 + e, v * (t + 0.12)), N(v), LIT, T); } k.quad(P(u0, y0, t), P(u1, y1, t), P(u1, y1, -t), P(u0, y0, -t), [0, -1, 0], PLAIN, mul(C, 0.7)); }
      for (const [u, d] of [[a, 1], [b, -1]]) k.quad(P(u, -3, t), P(u, sp, t), P(u, sp, -t), P(u, -3, -t), [c * d, 0, q * d], COURSE, mul(C, 0.82), uv(0, 2 * t, -3, sp)); }
    flat(at, L, -3, h); for (const [u, d] of [[0, -1], [L, 1]]) k.quad(P(u, -3, t), P(u, h, t), P(u, h, -t), P(u, -3, -t), [c * d, 0, q * d], COURSE, C, [0, -0.5, 0, h / 6, t / 3, h / 6, t / 3, -0.5]); k.quad(P(0, h, t), P(L, h, t), P(L, h, -t), P(0, h, -t), [0, 1, 0], PLAIN, mul(C, 0.86));
    const Q = [P(0, 0, t), P(0, 0, -t), P(L, 0, -t), P(L, 0, t)].map((p) => [p[0], p[2]]), O = turn(Q) > 0 ? Q : Q.reverse(); k.ledge(O, h - 1.1, 0.5, 0.35, T); for (const v of [-1, 1]) { const a = P(0, 0, v * (t - 0.3)), b = P(L, 0, v * (t - 0.3)); merlons(k, [a[0], a[2]], [b[0], b[2]], h, C, 1.1, 1.9, 1.3); }
    // over the double gate: the city's arms, a round stone between two smaller ones on either side
    if (s.id === 'qosa') for (const v of [1, -1]) for (const [u, w] of [[L / 2, 0.85], [pass[0][0], 0.5], [pass[1][0], 0.5]]) k.fan(Array.from({ length: 14 }, (_, i) => P(u + Math.cos((i / 14) * Math.PI * 2) * w, 8.7 + Math.sin((i / 14) * Math.PI * 2) * w, v * (t + 0.15))), N(v), LIT, mul(C, 1.14));
  },
  /** Maiden Tower: a round tower, plain below and ribbed above, with a solid stone spur to the east */
  maiden(k, R, h) {
    const tip = R.reduce((a, p) => (Math.hypot(...p) > Math.hypot(...a) ? p : a)), f = frame(R), e = Math.sign((tip[0] - f.x) * Math.cos(f.yaw) + (tip[1] - f.z) * Math.sin(f.yaw)) || 1, r = Math.min(8.3, f.W), c = f.at(-e * (f.L - r), 0), C: RGB = [198, 176, 136], B: number[][] = [[r + 0.35, -3], [r + 0.35, 1.4], [r, 1.6], [r, h * 0.46]]; for (let y = h * 0.46; y < h - 1.5; y += 0.86) B.push([r - 0.06, y], [r + 0.16, y + 0.12], [r + 0.16, y + 0.46], [r - 0.06, y + 0.58]); B.push([r, h - 1], [r, h], [r - 0.7, h], [r - 0.7, h - 1.2]);
    k.lathe(c[0], c[1], B, 22, COURSE + NIGHT, C); k.fan(Array.from({ length: 22 }, (_, i): P3 => [c[0] + Math.cos((i / 22) * Math.PI * 2) * r * 0.95, h - 1.1, c[1] + Math.sin((i / 22) * Math.PI * 2) * r * 0.95]), [0, 1, 0], PLAIN, mul(C, 0.8));
    const E = f.L * 2 - r, w = 2.4, S0 = [[r * 0.8, -w], [E - w * 0.8, -w], [E - 0.5, -w * 0.62], [E, 0], [E - 0.5, w * 0.62], [E - w * 0.8, w], [r * 0.8, w]].map(([u, v]) => f.at(e * (u - (f.L - r)), v)), S1 = turn(S0) > 0 ? S0 : S0.reverse(); k.walls(S1, -3, h - 0.4, COURSE + NIGHT, mul(C, 1.03)); k.roof(S1, h - 0.4, mul(C, 0.86));
    for (const y of [5, 9.5, 14, 18.5, 23]) for (const a of [2.1, 3.6, 4.6]) { const g = f.yaw + (e > 0 ? 0 : Math.PI) + a, m = (d: number) => [c[0] + Math.cos(g + d) * (r + 0.1), c[1] + Math.sin(g + d) * (r + 0.1)]; k.wall(m(-0.05), m(0.05), y, y + 1.5, PLAIN, [52, 44, 36]); }
  },
  /** The dwelling of the Shirvanshahs: blank walls of cut stone, a tall portal, low domes on the roof */
  saray(k, R, h) {
    const H = Math.min(h, 10.5), C: RGB = [212, 188, 144], T = mul(C, 1.1); k.walls(R, -4, H, COURSE + NIGHT, C); k.roof(R, H, mul(C, 0.84)); k.ledge(R, H - 0.5, 0.7, 0.3, T); let best = 0, A = R[0], B = R[1]; each(R, (a, b, L) => { if (L > 4) k.arches(a, b, H - 4.6, 2.6, 5.2, 1.2, DARK, true, T); if (L > best) { best = L; A = a; B = b; } });
    portal(k, A, B, 7, H + 1.4, C); const [x, z] = heart(R, middle(R), 5); k.lathe(x, z, [[4.6, H - 0.5], [4.6, H + 1.6]], 16, LIT, C); dome(k, x, z, H + 1.6, 4.5, 4.4, mul(C, 1.04), 16, C); for (const [u, v] of [[9, 0], [-9, 0], [0, 9], [0, -9]]) if (Array.from({ length: 6 }, (_, i) => inside(R, x + u + Math.cos(i) * 2.6, z + v + Math.sin(i) * 2.6)).every(Boolean)) dome(k, x + u, z + v, H, 2.2, 2.2, C, 12, C);
  },
  /** An open gallery of pointed arches */
  arcade(k, R, h) { const C: RGB = [220, 198, 156], H = Math.min(h, 6.4); k.walls(R, -3, H, COURSE + NIGHT, C); k.roof(R, H, mul(C, 0.86)); k.ledge(R, H - 0.6, 0.7, 0.3, mul(C, 1.1)); each(R, (a, b, L) => { if (L > 6) k.arches(a, b, 0.4, H - 1.6, 3.1, 2.2, SHADE, true, mul(C, 1.1)); }); },
  /** Divankhana: an eight-sided stone pavilion in a ring of arches under a pointed dome */
  divan(k, R, h) { const c = middle(R), r = Math.max(...R.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))), C: RGB = [224, 204, 164], T = mul(C, 1.08), H = Math.min(h, 6), O = (q: number) => Array.from({ length: 8 }, (_, i) => [c[0] + Math.cos((i / 8) * Math.PI * 2) * q, c[1] + Math.sin((i / 8) * Math.PI * 2) * q]); k.walls(O(r + 0.6), -3, 0.8, LIT, T); k.roof(O(r + 0.6), 0.8, C); k.walls(O(r), 0.8, H, LIT, C); each(O(r), (a, b) => k.arches(a, b, 0.9, H - 2, 3.4, Math.min(2.7, r * 0.55), SHADE, true, T)); k.ledge(O(r), H - 0.5, 0.6, 0.3, T); k.roof(O(r), H, C); k.walls(O(r * 0.72), H, H + 2.4, LIT, C); dome(k, c[0], c[1], H + 2.4, r * 0.7, r * 0.85, T, 16, C); },
  /** Tomb of the Shirvanshahs: a block with a carved portal and a high dome set with stars */
  mausoleum(k, R, h) { const H = Math.min(h, 7), C: RGB = [216, 194, 152], T = mul(C, 1.1), c = middle(R), f = frame(R), r = f.W * 0.62; k.walls(R, -3, H, COURSE + NIGHT, C); k.roof(R, H, mul(C, 0.86)); k.ledge(R, H - 0.5, 0.6, 0.25, T); let best = 0, A = R[0], B = R[1]; each(R, (a, b, L) => { if (L > best) { best = L; A = a; B = b; } }); portal(k, A, B, 6, H + 1.2, C); k.lathe(c[0], c[1], [[r, H - 0.3], [r, H + 2]], 12, LIT, T); dome(k, c[0], c[1], H + 2, r * 0.98, r * 1.35, C, 14, C); },
  /** Tomb of Seyid Yahya Bakuvi: eight sides and a pyramid of stone */
  turbe(k, R, h) { const c = middle(R), r = Math.max(...R.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))), C: RGB = [208, 184, 140], H = Math.min(h, 6); k.lathe(c[0], c[1], [[r + 0.3, -3], [r + 0.3, 0.6], [r, 0.7], [r, H], [r + 0.3, H + 0.1], [r + 0.3, H + 0.5], [0.05, H + r * 1.7]], 8, COURSE + NIGHT, C); each(R, (a, b, L) => { if (L > 1.6) k.arches(a, b, 1.6, 2.4, L, 0.9, SHADE, true, mul(C, 1.1)); }); },
  /** Caravanserai: a closed block of stone with deep pointed niches and a high portal; its yard is open */
  karvan(k, R, h, s) {
    const C: RGB = [204, 180, 138], T = mul(C, 1.1), two = s.id === 'qasim', H = two ? 8.6 : Math.max(5.6, Math.min(7, h)), I = grow(R, -Math.min(7, frame(R).W * 0.5)); k.walls(R, -3, H, COURSE + NIGHT, C); k.ledge(R, H - 0.4, 0.6, 0.25, T); each(R, (a, b, L) => { if (L < 5) return; k.arches(a, b, 0.4, two ? 3 : H - 2, 4.2, 2.6, SHADE, true, T); if (two) k.arches(a, b, 4.6, 2.6, 4.2, 2.2, SHADE, true, T); });
    each2(R, I, (a, b, A, B) => { k.quad([a[0], H, a[1]], [b[0], H, b[1]], [B[0], H, B[1]], [A[0], H, A[1]], [0, 1, 0], PLAIN, mul(C, 0.84)); const n = out(A, B); k.quad([A[0], 0, A[1]], [B[0], 0, B[1]], [B[0], H, B[1]], [A[0], H, A[1]], [-n[0], 0, -n[2]], COURSE, C, [0, 0, 2, 0, 2, H / 6, 0, H / 6]); }); k.roof(I, 0.4, mul(C, 0.7)); let best = 0, A = R[0], B = R[1]; each(R, (a, b, L) => { if (L > best) { best = L; A = a; B = b; } }); portal(k, A, B, 6.4, H + 1.6, C);
  },
  /** Low wall of the palace court */
  court(k, R, h, _s, ground) { const C: RGB = [208, 184, 140], F = fine(R, 5), g = (p: number[]) => ground(p[0], p[1]); each(F, (a, b, L) => { if (L < 0.05) return; const ya = g(a), yb = g(b); k.quad([a[0], ya - 3, a[1]], [b[0], yb - 3, b[1]], [b[0], yb + h, b[1]], [a[0], ya + h, a[1]], out(a, b), COURSE + NIGHT, C, [0, -0.5, L / 6, -0.5, L / 6, h / 6, 0, h / 6]); }); const t = ears(F); for (let i = 0; i < t.length; i += 3) k.fan([0, 1, 2].map((q): P3 => { const v = F[t[i + q]]; return [v[0], g(v) + h, v[1]]; }), [0, 1, 0], PLAIN, mul(C, 1.05)); },
  /** State flag: 195 m mast, flag of 72 x 36 m */
  flag(k, _R, h) {
    k.lathe(0, 0, [[9, -3], [9, 1.2], [5, 1.2], [4, 3], [1.7, 3], [1.3, h * 0.5], [0.7, h - 1], [1, h - 1], [0.1, h]], 12, LIT, [222, 224, 226]); const n = 16, L = 72, W = 36, C: RGB[] = [[0, 122, 160], [214, 36, 46], [54, 158, 62]], P = (i: number, y: number): P3 => { const u = (i / n) * L; return [1 + u * 0.92, h - 3 - y - 2.2 * (i / n) ** 2 * 2, Math.sin(u * 0.16) * 3.4 * Math.min(1, u / 14)]; };
    for (let b = 0; b < 3; b++) for (let i = 0; i < n; i++) for (const s of [1, -1]) { const nz = Math.cos(((i + 0.5) / n) * L * 0.16) * -0.5; k.quad(P(i, (W * b) / 3), P(i + 1, (W * b) / 3), P(i + 1, (W * (b + 1)) / 3), P(i, (W * (b + 1)) / 3), [nz * s, 0, s], LIT, C[b]); }
    const on = (x: number, y: number, s: number): P3 => { const p = P(((x / L) * n), W / 2 - y); return [p[0], p[1], p[2] + 0.25 * s]; }; for (const s of [1, -1]) { for (let i = 0; i < 14; i++) { const a = 0.7 + (i / 14) * 4.9, b = 0.7 + ((i + 1) / 14) * 4.9, q = (t: number, r: number, o: number) => on(32.5 + Math.cos(t) * r + o, Math.sin(t) * r, s); k.quad(q(a, 5, 0), q(b, 5, 0), q(b, 4, 0.9), q(a, 4, 0.9), [0, 0, s], LIT, [250, 250, 250]); } for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, d = 0.39; k.quad(on(38, 0, s), on(38 + Math.cos(a - d) * 1, Math.sin(a - d) * 1, s), on(38 + Math.cos(a) * 2.2, Math.sin(a) * 2.2, s), on(38 + Math.cos(a + d) * 1, Math.sin(a + d) * 1, s), [0, 0, s], LIT, [250, 250, 250]); } }
  },
  /** Baku Eye: 60 m wheel on the boulevard */
  wheel(k) {
    const r = 27, y = 32, W: RGB = [240, 242, 244], n = 48, yaw = -0.5, c = Math.cos(yaw), s = Math.sin(yaw), P = (a: number, q: number, v: number): P3 => [Math.cos(a) * q * c - v * s, y + Math.sin(a) * q, Math.cos(a) * q * s + v * c], bar = (a: P3, b: P3, w: number, col: RGB) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), t = [d[0] / l, d[1] / l, d[2] / l], N1: P3 = [-s, 0, c], N2: P3 = [t[1] * N1[2] - t[2] * N1[1], t[2] * N1[0] - t[0] * N1[2], t[0] * N1[1] - t[1] * N1[0]], q = (p: P3, i: number, j: number): P3 => [0, 1, 2].map((e) => p[e] + (N1[e] * i + N2[e] * j) * w) as P3; for (const [i, j, i2, j2, N, g] of [[1, 1, 1, -1, N1, 1], [-1, 1, -1, -1, N1, -1], [1, 1, -1, 1, N2, 1], [1, -1, -1, -1, N2, -1]] as [number, number, number, number, P3, number][]) k.quad(q(a, i, j), q(b, i, j), q(b, i2, j2), q(a, i2, j2), N.map((v) => v * g) as P3, LIT, col); };
    for (const v of [-1.5, 1.5]) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; bar(P(a, r, v), P(b, r, v), 0.32, W); if (i % 2 === 0) bar(P(a, 1.4, v * 0.5), P(a, r, v), 0.09, W); if (v > 0 && i % 2 === 0) bar(P(a, r, -1.5), P(a, r, 1.5), 0.12, W); }
    for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2, p = P(a, r + 1.9, 0); k.lathe(p[0], p[2], [[0.5, p[1] - 1.5], [1.35, p[1] - 0.9], [1.35, p[1] + 0.6], [0.6, p[1] + 1.4]], 8, GLASS, [150, 180, 200]); }
    for (const v of [-1, 1]) for (const u of [-1, 1]) bar([u * 15 * c - v * 7 * s, -3, u * 15 * s + v * 7 * c], [-v * 2 * s, y, v * 2 * c], 0.75, W); bar(P(0, 0, -3), P(0, 0, 3), 1.3, W); k.box(0, 0, 34, 14, -3, 1.4, yaw, PLAIN, [196, 190, 180]); k.box(-10 * c, -10 * s, 8, 6, 1.4, 5, yaw, GLASS, [140, 160, 170]);
  },
};
const out = (a: number[], b: number[]): P3 => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / L, 0, -(b[0] - a[0]) / L]; };
/** Edges of an outline together with those of a second one that has the same points. */
const each2 = (F: number[][], I: number[][], f: (a: number[], b: number[], A: number[], B: number[], i: number, j: number) => void) => F.forEach((p, j) => { const i = (j + F.length - 1) % F.length; f(F[i], p, I[i], I[j], i, j); });
/** The four minarets of the Heydar mosque as mapped, world metres. */
const MINARETS = ([[49.82443, 40.42921], [49.82416, 40.42926], [49.82409, 40.42905], [49.82435, 40.429]] as const).map(([a, b]) => toWorld(a, b));
/** Things that are not mapped as buildings. */
export const EXTRA: { id: string; kind: string; lon: number; lat: number; h: number }[] = [{ id: 'bayraq', kind: 'flag', lon: 49.83935, lat: 40.34191, h: 195 }, { id: 'eye', kind: 'wheel', lon: 49.83753, lat: 40.3547, h: 60 }];
/** How far from its middle a car can get (metres). */
export const FOOT: Record<string, number> = { flag: 9, wheel: 9 };
export const KINDS = Object.keys(MAKE);
/** The model of one site. `ground`: height above the foot of the building, for those that follow the slope. */
export function model(s: Site, ground: (x: number, z: number) => number = () => 0) { const k = new Kit(); MAKE[s.kind](k, s.ring.length ? outline(s) : [], s.h, s, ground); return k; }
