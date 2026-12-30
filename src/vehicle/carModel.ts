import * as THREE from 'three';
import { ENV, FOG } from '../world/daytime';
import { PBR_GLSL, SURF } from '../world/pbr';
import { gunzip } from '../world/pack';
import { type LampSpots, type Pane, spots, windscreen, Wipers } from './lamps';
import { drawPlate, PLATE_H, PLATE_W } from './plate';
import { crush, dentGloss, dentUniforms, dentVertex, type DentUniforms } from './dents';
import { Doors, type DoorSpec, type Side } from './door';
import type { Zones } from './service';
import { INTERIORS, LIGHTS, type Look, RIMS, type WheelStyle } from './customization';

export type CarKind = 'sport' | 'sedan' | 'hatch' | 'suv' | 'offroad';
/** Where a car's shape comes from: a converted mesh, or a body built here. */
export type ModelRef = RealKind | CarKind;
type V3 = [number, number, number];
type Key = [number, number][];
/** Linear colour plus how strongly it mirrors the surroundings; `k` marks a part the player can recolour. */
interface Mat { c: V3; r: number; k?: number }
const RIM_PART = 1, LAMP_PART = 2, SEAT_PART = 3, GLASS_PART = 9, FILL_PART = 8;
const lin = (hex: number, r: number, k = 1): Mat => { const c = new THREE.Color(hex); return { c: [c.r * k, c.g * k, c.b * k], r }; };
const PAINT = lin(0xffffff, 1), BLACK = lin(0x0c0d0f, 0.12), GLOSS = lin(0x0b0d10, 1), CHROME = lin(0xb4bac0, 0.9), LAMP = lin(0x0d1013, 0.45), WHITE: Mat = { ...lin(0xffffff, 0, 2.4), k: LAMP_PART }, TAIL = lin(0xffffff, 0.3), TAIL2 = lin(0xffffff, 0.3, 0.42), PLATE = lin(0xf2f2f0, 0.1);

/** Collects triangles with position, normal and rgba colour (alpha = reflection weight). */
class Soup {
  p: number[] = []; n: number[] = []; c: number[] = []; z: number[] = []; k: number[] = [];
  tri(P: V3[], N: V3[], m: Mat, Z?: V3[]) { for (let i = 0; i < 3; i++) { this.z.push(...(Z ? Z[i] : [-1, 0, 0])); this.p.push(...P[i]); this.n.push(...N[i]); this.c.push(...m.c, m.r); this.k.push(m.k ?? 0); } }
  add(g: THREE.BufferGeometry, m: Mat) { const q = g.index ? g.toNonIndexed() : g, k = q.getAttribute('position').count; this.p.push(...q.getAttribute('position').array); this.n.push(...q.getAttribute('normal').array); for (let i = 0; i < k; i++) { this.c.push(...m.c, m.r); this.z.push(-1, 0, 0); this.k.push(m.k ?? 0); } }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('zone', new THREE.Float32BufferAttribute(this.z, 3)); g.setAttribute('kind', new THREE.Uint8BufferAttribute(this.k, 1)); return g; }
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mir = (a: V3): V3 => [-a[0], a[1], a[2]];

/** Smooth curve through (z, value) keys. */
function curve(K: Key) {
  return (z: number) => {
    if (z <= K[0][0]) return K[0][1]; if (z >= K[K.length - 1][0]) return K[K.length - 1][1];
    let i = 0; while (z > K[i + 1][0]) i++;
    const s = (j: number) => (j <= 0 || j >= K.length - 1 ? (K[Math.min(K.length - 1, Math.max(1, j))][1] - K[Math.min(K.length - 1, Math.max(1, j)) - 1][1]) / (K[Math.min(K.length - 1, Math.max(1, j))][0] - K[Math.min(K.length - 1, Math.max(1, j)) - 1][0]) : (K[j + 1][1] - K[j - 1][1]) / (K[j + 1][0] - K[j - 1][0]));
    const h = K[i + 1][0] - K[i][0], t = (z - K[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * K[i][1] + (t3 - 2 * t2 + t) * h * s(i) + (3 * t2 - 2 * t3) * K[i + 1][1] + (t3 - t2) * h * s(i + 1);
  };
}
type Fn = (z: number) => number;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (v: number) => Math.min(1, Math.max(0, v)), smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Right-hand half surface on a grid, smooth-shaded, mirrored to the left. `zone` feeds the window masks in the shader. */
function surface(G: V3[][], out: V3, S: Soup, m: Mat | ((i: number, k: number) => [Soup, Mat]), zone?: (i: number, k: number) => V3) {
  const I = G.length, K = G[0].length, N: V3[][] = G.map((r) => r.map(() => [0, 0, 0] as V3));
  let flip = 0; const cell = (i: number, k: number) => cross(sub(G[i + 1][k + 1], G[i][k]), sub(G[i][k + 1], G[i + 1][k]));
  for (let i = 0; i < I - 1; i++) for (let k = 0; k < K - 1; k++) { const c = cell(i, k); flip += c[0] * out[0] + c[1] * out[1] + c[2] * out[2]; }
  const sg = flip < 0 ? -1 : 1;
  for (let i = 0; i < I - 1; i++) for (let k = 0; k < K - 1; k++) { const c = unit(cell(i, k)); for (const [a, b] of [[i, k], [i + 1, k], [i, k + 1], [i + 1, k + 1]]) for (let q = 0; q < 3; q++) N[a][b][q] += c[q] * sg; }
  for (let i = 0; i < I; i++) for (let k = 0; k < K; k++) { if (Math.abs(G[i][k][0]) < 1e-6) N[i][k][0] = 0; N[i][k] = unit(N[i][k]); }
  for (let i = 0; i < I - 1; i++) for (let k = 0; k < K - 1; k++) {
    const [T0, mm] = typeof m === 'function' ? m(i, k) : [S, m], q = [[i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]], P = q.map(([a, b]) => G[a][b]), M = q.map(([a, b]) => N[a][b]), Q = zone && q.map(([a, b]) => zone(a, b));
    for (const T of sg > 0 ? [[0, 1, 2], [0, 2, 3]] : [[0, 2, 1], [0, 3, 2]]) { T0.tri(T.map((v) => P[v]), T.map((v) => M[v]), mm, Q && T.map((v) => Q[v])); const R = [T[0], T[2], T[1]]; T0.tri(R.map((v) => mir(P[v])), R.map((v) => mir(M[v])), mm, Q && R.map((v) => Q[v])); }
  }
}

const ZF = -1.38, ZR = 1.36, WR = 0.34;
/** Everything that gives a body its shape: smooth curves along the length (front is -z). */
interface Form {
  z0: number; z1: number; bow: number; W: Fn; BELT: Fn; DECK: Fn; SILL: Fn; /** roof line */ ROOF: Fn; c0: number; c1: number; /** cabin half width */ CAB: Fn; arch: number; clad: boolean; crown: number;
  /** windscreen edge, rear screen edge: [z, x, z, x]; side glass: [kink z, kink run, centre pillar z, second pillar z] */ ws: number[]; rg: number[]; side: number[]; /** wheel size relative to the ordinary one */ big?: number; /** squareness of the cabin section, 1 = ordinary */ sq?: number;
}
const SALOON = {
  W: curve([[-2.22, 0.56], [-2.19, 0.655], [-2.12, 0.745], [-2.0, 0.82], [-1.8, 0.875], [-1.38, 0.915], [-0.8, 0.893], [0.2, 0.9], [0.9, 0.905], [1.38, 0.925], [1.9, 0.893], [2.18, 0.83], [2.34, 0.74], [2.4, 0.65]]),
  BELT: curve([[-2.22, 0.63], [-2.1, 0.69], [-1.8, 0.76], [-1.38, 0.81], [-0.8, 0.835], [0, 0.86], [1.2, 0.9], [2, 0.92], [2.4, 0.88]]),
  DECK: curve([[-2.22, 0.685], [-2.12, 0.755], [-1.9, 0.828], [-1.5, 0.89], [-1, 0.94], [0, 0.955], [1.2, 0.985], [1.8, 1.005], [2.2, 1.015], [2.32, 1.01], [2.4, 0.95]]),
  SILL: curve([[-2.22, 0.21], [-2.0, 0.18], [-1.7, 0.17], [1.8, 0.18], [2.2, 0.22], [2.4, 0.3]]),
};
const FORM: Record<CarKind, Form> = {
  // mid-2000s German sports saloon: long bonnet, arched roof, kinked rear window line, short high boot
  sport: { z0: -2.22, z1: 2.4, bow: 0.12, ...SALOON, ROOF: curve([[-1.04, 0.94], [-0.8, 1.055], [-0.45, 1.215], [-0.1, 1.335], [0.2, 1.392], [0.5, 1.4], [0.8, 1.37], [1.1, 1.295], [1.45, 1.155], [1.75, 1.01]]), c0: -1.04, c1: 1.75, CAB: curve([[-1.04, 0.7], [-0.7, 0.775], [0, 0.8], [0.8, 0.8], [1.3, 0.765], [1.75, 0.66]]), arch: 0.375, clad: false, crown: 0.05, ws: [-0.98, 0.7, -0.16, 0.53], rg: [0.92, 0.5, 1.66, 0.62], side: [1.0, 0.2, 0.27, 1.02] },
  sedan: { z0: -2.22, z1: 2.4, bow: 0.1, ...SALOON, ROOF: curve([[-1.1, 0.935], [-0.8, 1.09], [-0.45, 1.265], [-0.1, 1.38], [0.25, 1.425], [0.6, 1.42], [0.95, 1.36], [1.3, 1.22], [1.75, 1.005]]), c0: -1.1, c1: 1.75, CAB: curve([[-1.1, 0.69], [-0.7, 0.775], [0, 0.8], [0.8, 0.8], [1.3, 0.765], [1.75, 0.66]]), arch: 0.39, clad: false, crown: 0.04, ws: [-1.02, 0.7, -0.22, 0.53], rg: [0.95, 0.5, 1.66, 0.62], side: [1.06, 0.12, 0.27, 9] },
  hatch: { z0: -2.1, z1: 1.98, bow: 0.12, ...SALOON, W: curve([[-2.1, 0.58], [-2.06, 0.68], [-1.98, 0.77], [-1.8, 0.855], [-1.38, 0.905], [-0.6, 0.885], [0.8, 0.895], [1.36, 0.91], [1.7, 0.86], [1.9, 0.78], [1.98, 0.68]]), BELT: curve([[-2.1, 0.66], [-1.95, 0.73], [-1.5, 0.82], [-0.8, 0.86], [1.2, 0.93], [1.98, 0.92]]), DECK: curve([[-2.1, 0.72], [-1.98, 0.8], [-1.6, 0.9], [-1, 0.975], [1.2, 1.01], [1.98, 0.99]]), SILL: curve([[-2.1, 0.24], [-1.8, 0.19], [1.6, 0.2], [1.98, 0.32]]), ROOF: curve([[-1.14, 0.97], [-0.8, 1.17], [-0.4, 1.37], [0, 1.475], [0.4, 1.505], [0.9, 1.48], [1.35, 1.39], [1.65, 1.23], [1.9, 1.0]]), c0: -1.14, c1: 1.9, CAB: curve([[-1.14, 0.7], [-0.7, 0.785], [0.8, 0.8], [1.5, 0.76], [1.9, 0.68]]), arch: 0.385, clad: false, crown: 0.045, ws: [-1.05, 0.71, -0.24, 0.55], rg: [1.35, 0.52, 1.84, 0.62], side: [1.2, 0.12, 0.24, 1.02] },
  suv: { z0: -2.2, z1: 2.22, bow: 0.1, W: curve([[-2.2, 0.64], [-2.16, 0.74], [-2.08, 0.82], [-1.85, 0.89], [-1.38, 0.945], [-0.7, 0.915], [0.7, 0.92], [1.36, 0.95], [1.9, 0.9], [2.14, 0.82], [2.22, 0.72]]), BELT: curve([[-2.2, 0.84], [-2.05, 0.91], [-1.6, 0.99], [-0.8, 1.02], [1.2, 1.07], [2.22, 1.06]]), DECK: curve([[-2.2, 0.91], [-2.08, 0.995], [-1.7, 1.07], [-1, 1.125], [1.2, 1.15], [2.22, 1.12]]), SILL: curve([[-2.2, 0.36], [-1.9, 0.28], [1.8, 0.28], [2.22, 0.4]]), ROOF: curve([[-1.08, 1.12], [-0.75, 1.32], [-0.35, 1.55], [0, 1.67], [0.4, 1.71], [1, 1.695], [1.6, 1.62], [1.95, 1.44], [2.14, 1.14]]), c0: -1.08, c1: 2.14, CAB: curve([[-1.08, 0.74], [-0.7, 0.82], [0.8, 0.835], [1.7, 0.79], [2.14, 0.7]]), arch: 0.41, clad: true, crown: 0.045, ws: [-1.0, 0.74, -0.2, 0.58], rg: [1.7, 0.56, 2.08, 0.66], side: [1.5, 0.12, 0.27, 1.08] },
  // boxy ladder-frame 4x4: upright screens, flat roof, high sills, big wheels
  offroad: { z0: -2.12, z1: 2.1, bow: 0.04, big: 1.16, sq: 0.38, W: curve([[-2.12, 0.78], [-2.08, 0.83], [-1.95, 0.86], [-1.38, 0.89], [-0.7, 0.88], [0.7, 0.885], [1.36, 0.9], [1.95, 0.88], [2.06, 0.86], [2.1, 0.82]]), BELT: curve([[-2.12, 0.98], [-1.9, 1.02], [-0.9, 1.05], [2.1, 1.07]]), DECK: curve([[-2.12, 1.03], [-2.02, 1.09], [-1, 1.13], [2.1, 1.14]]), SILL: curve([[-2.12, 0.5], [-1.9, 0.42], [1.8, 0.42], [2.1, 0.5]]), ROOF: curve([[-0.98, 1.12], [-0.8, 1.42], [-0.62, 1.68], [-0.45, 1.765], [0, 1.79], [1.5, 1.785], [1.85, 1.76], [1.98, 1.62], [2.08, 1.13]]), c0: -0.98, c1: 2.08, CAB: curve([[-0.98, 0.8], [-0.6, 0.83], [1.6, 0.83], [2.08, 0.8]]), arch: 0.46, clad: true, crown: 0.02, ws: [-0.94, 0.79, -0.56, 0.7], rg: [1.9, 0.6, 2.06, 0.66], side: [1.72, 0.02, 0.3, 1.1] },
};

/** Exported for tests. */
export function build(kind: CarKind, lo: boolean) {
  const F = FORM[kind], sport = kind === 'sport', paint = new Soup(), trim = new Soup(), tail = new Soup(), y0 = F.SILL(0);
  // the nose and tail lean and tuck under instead of ending in a flat plate
  const top = F.BELT(F.z0), warp = (p: V3): V3 => {
    const a = smooth(F.z0 + 0.62, F.z0 - 0.05, p[2]), b = smooth(F.z1 - 0.5, F.z1 + 0.05, p[2]), u = Math.max(0, p[1] - (top - 0.13)) / 0.2, v = Math.max(0, top - 0.2 - p[1]) / 0.35;
    return [p[0], p[1], p[2] + a * (0.09 * u ** 1.7 + 0.03 * v * v) - b * (0.07 * Math.max(0, (p[1] - F.BELT(F.z1) + 0.02) / 0.12) ** 2 * 0.5 + 0.09 * (Math.max(0, 0.62 - p[1]) / 0.35) ** 2)];
  };
  const W = (z: number) => F.W(z) + 0.014 * (Math.exp(-(((z - ZF) / 0.4) ** 2)) + Math.exp(-(((z - ZR) / 0.42) ** 2)));
  // ---- lower body
  const zs0 = new Set<number>(), nz = lo ? 7 : 11; for (let k = 0; k <= nz; k++) { const t = 1 - Math.cos((k / nz) * Math.PI * 0.5); zs0.add(+lerp(F.z0, ZF - F.arch - 0.004, t).toFixed(4)); zs0.add(+lerp(F.z1, ZR + F.arch + 0.004, t).toFixed(4)); }
  const na = lo ? 8 : 14; for (const c of [ZF, ZR]) for (let k = 0; k <= na; k++) zs0.add(+(c + F.arch * Math.cos((Math.PI * k) / na)).toFixed(4)); for (let k = 0, n = lo ? 5 : 14; k <= n; k++) zs0.add(+lerp(ZF + F.arch + 0.004, ZR - F.arch - 0.004, k / n).toFixed(4));
  const zs = [...zs0].sort((a, b) => a - b), arch = (z: number) => { for (const c of [ZF, ZR]) { const d = Math.abs(z - c); if (d <= F.arch + 1e-4) return WR * (F.big ?? 1) + Math.sqrt(Math.max(0, F.arch * F.arch - d * d)); } return 0; };
  // flank: tucked sill, hollow door, crease under the handles, rounded shoulder
  const flank = curve([[0, 0.93], [0.12, 0.972], [0.35, 0.985], [0.6, 0.992], [0.76, 1.003], [0.86, 0.995], [1, 0.952]]), nT = lo ? 6 : 10, nD = lo ? 4 : 8;
  const deckAt = (z: number, q: number) => { const a = W(z) * 0.952, ys = F.BELT(z), yt = F.DECK(z) + F.crown * smooth(ZF + 0.9, ZF - 0.3, z) * 0.6, x = a * (1 - q); /* rounded shoulder into a crowned bonnet */ const r = Math.pow(1 - Math.pow(1 - q, 2.6), 0.62), ridge = z < -0.9 ? 0.011 * Math.exp(-(((q - 0.42) / 0.09) ** 2)) * smooth(F.z0, F.z0 + 0.5, z) : 0; return [x, lerp(ys, yt + 0.012, r) + ridge, z] as V3; };
  const ring = (z: number): V3[] => {
    const a = W(z), s0 = F.SILL(z), yb = Math.max(s0, arch(z)), ys = F.BELT(z), P: V3[] = [[a * 0.6, yb, z]];
    for (let k = 0; k <= nT; k++) { const y = yb + (ys - yb) * (k / nT); P.push([a * flank(clamp((y - s0) / (ys - s0))), y, z]); }
    for (let k = 1; k <= nD; k++) P.push(deckAt(z, (k / nD) ** 1.35)); return P;
  };
  const G = zs.map(ring), GW = G.map((r) => r.map(warp));
  surface(GW, [1, 0.3, 0], paint, (i, k) => { const z = (zs[i] + zs[i + 1]) / 2; return k === 0 || (F.clad && (G[i][k + 1][1] < 0.47 || (arch(z) > 0 && G[i][k + 1][1] < arch(z) + 0.09))) ? [trim, BLACK] : [paint, PAINT]; }, () => [0, 0, 0]);
  const X = lo ? [1, 0.7, 0.35, 0] : [1, 0.92, 0.8, 0.62, 0.42, 0.2, 0];
  for (const [zi, sg] of [[0, -1], [zs.length - 1, 1]] as const) surface(G[zi].map((q) => X.map((f): V3 => warp([q[0] * f, q[1], q[2] + sg * F.bow * (1 - f ** 2.2)]))), [0, 0, sg], paint, (k) => (k === 0 ? [trim, BLACK] : [paint, PAINT]), () => [0, 0, 0]);
  // ---- cabin: one continuous curved shell; the shader cuts the windows out of it
  const nc = lo ? 14 : 28, nk = lo ? 8 : 13, H: V3[][] = [], ZN: V3[][] = [];
  for (let i = 0; i <= nc; i++) { const z = lerp(F.c0, F.c1, i / nc), B = F.CAB(z), D = F.DECK(z) - 0.03, Y = Math.max(D + 0.004, F.ROOF(z)), h = Y - D, r: V3[] = [], q: V3[] = []; for (let k = 0; k <= nk; k++) { const t = (k / nk) * Math.PI * 0.5, x = B * Math.pow(Math.max(0, Math.cos(t)), 0.72 * (F.sq ?? 1)), y = D + h * Math.pow(Math.sin(t), 0.92 * (F.sq ?? 1)); r.push([k === nk ? 0 : x, y, z]); q.push([1, y - D - 0.03, Y - y]); } H.push(r); ZN.push(q); }
  surface(H, [0.4, 1, 0], paint, PAINT, (i, k) => ZN[i][k]);
  // ---- shaped panels laid on the nose and tail: x runs from the middle round the corner
  const skin = (x: number, sg: number, off: number): V3 => { const zc = sg < 0 ? F.z0 : F.z1, half = W(zc) * 0.985; if (x < half) return [x, 0, zc + sg * (F.bow * (1 - (x / half) ** 2.2) + off)]; let a = zc, b = zc - sg * 0.8; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (W(m) * 0.99 < x) a = m; else b = m; } return [x + off * 0.8, 0, a + sg * off * 0.7]; };
  const panel = (S: Soup, m: Mat, sg: number, xa: number, xb: number, l: Fn, h: Fn, off = 0.012, n = 9) => { n = lo ? Math.ceil(n / 2) : n; surface(Array.from({ length: n + 1 }, (_, i) => { const x = lerp(xa, xb, i / n), p = skin(x, sg, off); return [0, 0.5, 1].map((t): V3 => warp([p[0], lerp(l(x), h(x), t), p[2]])); }), [0.4, 0, sg], S, m); };
  const oval = (c: number, hw: number, y: number, h: number, e = 3): Fn => (x) => y + h * Math.pow(Math.max(0, 1 - Math.abs((x - c) / hw) ** e), 1 / e);
  const put = (S: Soup, m: Mat, g: THREE.BufferGeometry) => { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const q = warp([p.getX(i), p.getY(i), p.getZ(i)]); p.setXYZ(i, ...q); } S.add(g, m); };
  const both = (f: (q: number) => void) => { f(-1); f(1); };
  const eye = (x: number, y: number, R: number, o: number) => { const p = skin(x, -1, o), e = skin(x + 0.03, -1, o), c = skin(x - 0.03, -1, o), a = Math.atan2(e[2] - c[2], e[0] - c[0]); both((q) => { put(trim, WHITE, new THREE.TorusGeometry(R, 0.0068, lo ? 3 : 5, lo ? 10 : 22).rotateY(-a * q).translate(p[0] * q, y, p[2])); put(trim, lin(0xaeb9c2, 1), new THREE.SphereGeometry(R * 0.62, lo ? 6 : 12, 5).scale(1, 1, 0.35).rotateY(-a * q).translate(p[0] * q, y, p[2])); }); };
  if (sport) {
    for (const [k, m, o] of [[1, CHROME, 0.016], [0.83, lin(0x050506, 0.1), 0.022]] as const) panel(trim, m, -1, 0.152 - 0.128 * k, 0.152 + 0.128 * k, oval(0.152, 0.1285 * k, 0.6, -0.076 * k), oval(0.152, 0.1285 * k, 0.6, 0.076 * k), o, 16);   // twin rounded grilles
    if (!lo) for (let i = 0; i < 9; i++) { const x = 0.066 + i * 0.0215, h = 0.061 * Math.pow(1 - Math.abs((x - 0.152) / 0.107) ** 3, 1 / 3); panel(trim, CHROME, -1, x - 0.0032, x + 0.0032, () => 0.6 - h, () => 0.6 + h, 0.028, 1); }
    const L = curve([[0.33, 0.585], [0.42, 0.55], [0.56, 0.525], [0.68, 0.54], [0.79, 0.62], [0.872, 0.715]]), U = curve([[0.33, 0.62], [0.42, 0.648], [0.56, 0.668], [0.7, 0.7], [0.8, 0.735], [0.872, 0.752]]);   // swept lamps rising round the wings
    panel(trim, CHROME, -1, 0.322, 0.878, (x) => L(x) - 0.006, (x) => U(x) + 0.004, 0.012, 26); panel(trim, LAMP, -1, 0.336, 0.87, L, U, 0.016, 26); eye(0.475, 0.6, 0.038, 0.02); eye(0.612, 0.608, 0.045, 0.02); if (!lo) panel(trim, lin(0xd98324, 0.6), -1, 0.74, 0.85, (x) => lerp(L(x), U(x), 0.45), (x) => lerp(L(x), U(x), 0.8), 0.018, 8);
    panel(trim, BLACK, -1, 0, 0.44, oval(0, 0.445, 0.33, -0.055, 2.4), oval(0, 0.445, 0.33, 0.085, 2.4), 0.012, 14); if (!lo) for (let i = 0; i < 4; i++) panel(trim, lin(0x303236, 0.2), -1, 0, 0.36, () => 0.3 + i * 0.024, () => 0.305 + i * 0.024, 0.017, 6);
    panel(trim, BLACK, -1, 0.53, 0.76, oval(0.645, 0.116, 0.335, -0.04, 2.2), oval(0.645, 0.116, 0.335, 0.052, 2.2), 0.012, 12);
    const lip = (x: number) => 0.185 + 0.012 * (x / 0.86) ** 3; panel(paint, PAINT, -1, 0, 0.862, (x) => lip(x) - 0.022, lip, 0.05, 18); surface(Array.from({ length: 19 }, (_, i) => { const x = (0.862 * i) / 18, a = skin(x, -1, 0.05), b = skin(x, -1, -0.05); return [warp([a[0], lip(x), a[2]]), warp([b[0], lip(x) + 0.012, b[2]])]; }), [0, 1, 0], paint, PAINT); panel(trim, BLACK, -1, 0, 0.8, () => 0.2, () => 0.214, 0.014, 12);   // splitter
    const tl = curve([[0.42, 0.8], [0.6, 0.765], [0.75, 0.735], [0.878, 0.75]]), th = curve([[0.42, 0.868], [0.6, 0.888], [0.75, 0.893], [0.878, 0.875]]); panel(tail, TAIL, 1, 0.42, 0.88, tl, th, 0.017, 24); panel(tail, TAIL2, 1, 0.45, 0.872, (x) => lerp(tl(x), th(x), 0.44), (x) => lerp(tl(x), th(x), 0.56), 0.021, 16); panel(trim, lin(0xe9e4dc, 0.7), 1, 0.47, 0.68, (x) => lerp(tl(x), th(x), 0.14), (x) => lerp(tl(x), th(x), 0.36), 0.021, 8);
    panel(trim, BLACK, 1, 0, 0.6, () => 0.26, (x) => 0.4 - 0.09 * (x / 0.6) ** 2, 0.008, 10); panel(trim, CHROME, 1, 0, 0.26, () => 0.852, () => 0.863, 0.01, 6);
    both((q) => { for (const x of [0.43, 0.535]) { trim.add(new THREE.CylinderGeometry(0.041, 0.041, 0.15, lo ? 8 : 16, 1, true).rotateX(Math.PI / 2).translate(x * q, 0.262, F.z1 - 0.0), CHROME); trim.add(new THREE.CircleGeometry(0.039, lo ? 8 : 14).translate(x * q, 0.262, F.z1 + 0.06), BLACK); }
      const x = W(-0.88) * 0.996; for (let i = 0; i < 3; i++) { trim.add(new THREE.BoxGeometry(0.012, 0.02, 0.2 - i * 0.025).rotateX(0.06).translate(x * q, 0.725 - i * 0.032, -0.875), BLACK); trim.add(new THREE.BoxGeometry(0.017, 0.006, 0.2 - i * 0.025).rotateX(0.06).translate(x * q, 0.738 - i * 0.032, -0.875), CHROME); }
      paint.add(new THREE.CapsuleGeometry(0.035, 1.82, 3, 8).rotateX(Math.PI / 2).translate(q * 0.862, 0.195, -0.01), PAINT); });
  } else {
    const b = F.BELT(F.z0), suv = kind === 'suv', L = curve([[0.4, b - 0.085], [0.6, b - 0.1], [0.75, b - 0.08], [0.88, b + 0.03]]), U = curve([[0.4, b - 0.035], [0.6, b - 0.005], [0.75, b + 0.03], [0.88, b + 0.07]]);
    panel(trim, LAMP, -1, 0.4, 0.87, L, U, 0.012, 18); panel(trim, WHITE, -1, 0.43, 0.84, (x) => lerp(L(x), U(x), 0.12), (x) => lerp(L(x), U(x), 0.26), 0.018, 14); eye(0.56, b - 0.045, 0.026, 0.018);
    panel(trim, CHROME, -1, 0, 0.39, oval(0, 0.4, b - 0.07, suv ? -0.1 : -0.06, 4), oval(0, 0.4, b - 0.07, 0.045, 4), 0.01, 10); panel(trim, BLACK, -1, 0, 0.375, oval(0, 0.385, b - 0.07, suv ? -0.088 : -0.049, 4), oval(0, 0.385, b - 0.07, 0.034, 4), 0.015, 10);
    panel(trim, BLACK, -1, 0, 0.6, oval(0, 0.61, y0 + 0.13, -0.05, 3), oval(0, 0.61, y0 + 0.13, 0.07, 3), 0.012, 12);
    const r = F.BELT(F.z1), tl = curve([[0.44, r - 0.1], [0.7, r - 0.13], [0.9, r - 0.1]]), th = curve([[0.44, r - 0.03], [0.7, r - 0.01], [0.9, r - 0.02]]); panel(tail, TAIL, 1, 0.44, kind === 'suv' ? 0.89 : 0.865, tl, th, 0.018, 16); panel(tail, TAIL2, 1, 0.47, 0.85, (x) => lerp(tl(x), th(x), 0.4), (x) => lerp(tl(x), th(x), 0.62), 0.023, 12);
    panel(trim, BLACK, 1, 0, 0.66, () => F.SILL(F.z1) + 0.01, (x) => F.SILL(F.z1) + 0.13 - 0.05 * (x / 0.66) ** 2, 0.008, 8);
  }
  // ---- small parts
  const zm = lerp(F.ws[0], F.ws[2], 0.32), ym = F.DECK(zm) + 0.1; both((q) => {
    paint.add(new THREE.SphereGeometry(1, lo ? 8 : 16, lo ? 5 : 10).scale(0.115, 0.07, 0.075).rotateY(-0.18 * q).translate(q * 0.925, ym, zm), PAINT); trim.add(new THREE.CapsuleGeometry(0.018, 0.14, 2, 6).rotateZ(Math.PI / 2 + 0.45 * q).translate(q * 0.82, ym - 0.045, zm + 0.01), BLACK); trim.add(new THREE.CircleGeometry(1, 12).scale(0.09, 0.05, 1).translate(q * 0.925, ym, zm + 0.077), GLOSS);
    for (const z of [0.12, 0.86]) paint.add(new THREE.CapsuleGeometry(0.014, 0.15, 2, 6).rotateX(Math.PI / 2).translate(q * (W(z) * 0.998), F.BELT(z) - 0.085, z), PAINT);
  });
  const plate = (sg: number, y: number, out = 0) => { const z0 = warp([0, y, skin(0, sg, 0.02)[2]])[2] + sg * out; trim.add(new THREE.BoxGeometry(0.52, 0.115, 0.014).translate(0, y, z0), PLATE); const z = z0 + sg * 0.009; trim.add(new THREE.BoxGeometry(0.045, 0.1, 0.004).translate(-sg * 0.23, y, z), lin(0x1b55a8, 0.1)); for (let k = 0; k < 7; k++) { const d = k === 2 || k === 4; trim.add(new THREE.BoxGeometry(d ? 0.014 : 0.036, d ? 0.012 : 0.062, 0.004).translate(sg * (-0.15 + k * 0.056), y, z), lin(0x15161a, 0)); } };
  if (kind === 'offroad') { plate(-1, 0.56, 0.14); plate(1, 0.56, 0.09); } else plate(-1, sport ? 0.46 : y0 + 0.24); if (kind !== 'offroad') plate(1, sport ? 0.7 : F.BELT(F.z1) - (kind === 'sedan' ? 0.2 : 0.24));
  if (kind === 'offroad') offroadKit(trim, paint, F, lo); else if (kind === 'suv') both((q) => trim.add(new THREE.CapsuleGeometry(0.018, 1.5, 2, 6).rotateX(Math.PI / 2 + 0.01).translate(q * 0.55, 1.68, 0.7), CHROME)); else { const z = F.side[0] - 0.14; trim.add(new THREE.ConeGeometry(0.045, 0.085, 6).scale(0.4, 1, 1.9).rotateX(0.35).translate(0, F.ROOF(z) + 0.03, z), sport ? CHROME : BLACK); }
  return { paint: paint.geo(), trim: trim.geo(), tail: tail.geo(), z0: F.z0, len: F.z1 - F.z0 };
}
/** Bars, rack, snorkel and spare wheel of the 4x4. */
function offroadKit(trim: Soup, paint: Soup, F: Form, lo: boolean) {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m = BLACK, S = trim) => S.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), m), tube = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 2, lo ? 6 : 10);
  box(1.62, 0.17, 0.2, 0, 0.56, F.z0 - 0.08); box(1.62, 0.15, 0.16, 0, 0.56, F.z1 + 0.05); box(0.7, 0.05, 0.12, 0, 0.46, F.z0 - 0.06, lin(0x9aa0a5, 0.5));
  trim.add(tube(0.028, 0.86).rotateZ(Math.PI / 2).translate(0, 0.93, F.z0 - 0.17), BLACK);
  for (const q of [-1, 1]) {
    trim.add(tube(0.028, 0.28).translate(q * 0.45, 0.78, F.z0 - 0.17), BLACK); trim.add(tube(0.04, 1.35).rotateX(Math.PI / 2).translate(q * 0.93, 0.38, 0), BLACK);
    trim.add(new THREE.CylinderGeometry(0.075, 0.075, 0.05, lo ? 8 : 18).rotateX(Math.PI / 2).translate(q * 0.24, 0.93, F.z0 - 0.21), CHROME); trim.add(new THREE.CircleGeometry(0.064, lo ? 8 : 18).rotateY(Math.PI).translate(q * 0.24, 0.93, F.z0 - 0.237), WHITE);
    trim.add(tube(0.016, 1.9).rotateX(Math.PI / 2).translate(q * 0.66, 1.81, 0.62), BLACK); for (const z of [-0.2, 0.62, 1.44]) box(0.03, 0.09, 0.03, q * 0.66, 1.785, z);
  }
  for (let i = 0; i < 6; i++) box(1.3, 0.018, 0.045, 0, 1.81, -0.3 + i * 0.37);
  trim.add(tube(0.03, 0.72).rotateX(0.42).translate(0.86, 1.42, -0.82), BLACK); box(0.09, 0.11, 0.1, 0.86, 1.78, -0.66);
  trim.add(new THREE.TorusGeometry(0.27, 0.1, lo ? 5 : 10, lo ? 14 : 28).scale(1, 1, 0.95).translate(0.12, 1.02, F.z1 + 0.13), lin(0x141517, 0)); paint.add(new THREE.CylinderGeometry(0.2, 0.2, 0.08, lo ? 12 : 24).rotateX(Math.PI / 2).translate(0.12, 1.02, F.z1 + 0.14), PAINT);
}
function wheelGeo(sport: boolean, lo: boolean, style: WheelStyle = 'original') {
  const S = new Soup(), lathe = (p: number[][], n: number) => new THREE.LatheGeometry(p.map(([r, x]) => new THREE.Vector2(r, x)), n).rotateZ(-Math.PI / 2), n = lo ? 14 : 32;
  const TY = lin(0x141517, 0), RIM: Mat = { ...(sport ? lin(0xf3f3f0, 0.35) : lin(0xc3c8cd, 0.6)), k: RIM_PART }, DARK = lin(0x1d1f22, 0.05), R = sport ? 0.262 : 0.236, N = sport ? 20 : 10;
  S.add(lathe(lo ? [[R, -0.1], [0.335, -0.09], [0.335, 0.09], [R, 0.105]] : [[R, -0.1], [0.315, -0.114], [0.334, -0.095], [0.34, -0.05], [0.34, 0.05], [0.334, 0.095], [0.315, 0.114], [R, 0.106]], n), TY);
  S.add(lathe([[R, 0.104], [R - 0.014, 0.1], [R - 0.024, 0.03], [0.0001, 0.02]], n), DARK); S.add(lathe([[0.0001, -0.1], [R, -0.1]], 10), DARK);
  S.add(new THREE.TorusGeometry(R - 0.006, 0.0115, lo ? 3 : 6, n).rotateY(Math.PI / 2).translate(0.104, 0, 0), RIM); S.add(new THREE.CylinderGeometry(0.04, 0.056, 0.035, 12).rotateZ(-Math.PI / 2).translate(0.082, 0, 0), RIM); if (!lo) S.add(new THREE.TorusGeometry(0.15, 0.028, 3, 24).scale(1, 1, 0.3).rotateY(Math.PI / 2).translate(0.035, 0, 0), lin(0x8b9094, 0.5));
  if (style === 'five') for (let i = 0; i < 5; i++) for (const q of [-1, 1]) S.add(new THREE.BoxGeometry(0.026, R - 0.02, 0.034).rotateX(q * 0.1).translate(0.088, (R + 0.02) / 2, q * 0.021).rotateX((i * Math.PI * 2) / 5), RIM);
  else if (style === 'aero') { S.add(lathe([[R - 0.008, 0.1], [R * 0.7, 0.112], [R * 0.3, 0.114], [0.0001, 0.112]], n), RIM); for (let i = 0; i < 10; i++) S.add(new THREE.BoxGeometry(0.004, 0.085, i % 2 ? 0.02 : 0.034).translate(0.1115, R * 0.7, 0).rotateX((i * Math.PI) / 5), DARK); }
  else if (style === 'steel') { S.add(lathe([[R - 0.01, 0.07], [R * 0.86, 0.045], [R * 0.72, 0.075], [R * 0.4, 0.08], [R * 0.3, 0.1], [0.0001, 0.1]], n), RIM); for (let i = 0; i < 8; i++) S.add(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 10).rotateZ(-Math.PI / 2).translate(0.0775, R * 0.58, 0).rotateX((i * Math.PI) / 4), DARK); }
  else for (let i = 0; i < N; i++) { const a = (Math.floor(i / 2) * Math.PI * 4) / N + (i % 2 ? 1 : -1) * (sport ? 0.09 : 0.17), g = new THREE.BoxGeometry(0.02, R - 0.03, sport ? 0.017 : 0.03).translate(0, (R + 0.02) / 2, 0), p = g.getAttribute('position'); for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) + 0.074 + 0.026 * (p.getY(k) / R) ** 2); g.computeVertexNormals(); S.add(g.rotateX(a), RIM); }
  return S.geo();
}
const cache = new Map<string, ReturnType<typeof build>>(), wheels = new Map<string, THREE.BufferGeometry>(); let env: THREE.CubeTexture | null = null, studio: THREE.CubeTexture | null = null, shadowTex: THREE.Texture | null = null;
const shape = (k: CarKind, lo: boolean) => cache.get(k + lo) ?? cache.set(k + lo, build(k, lo)).get(k + lo)!;
const styled = (w: Exclude<WheelStyle, 'original'>) => wheels.get(w) ?? wheels.set(w, wheelGeo(true, false, w)).get(w)!;
/** Seats, dashboard and floor, sized to the windows: only what can be seen through them. The converted models have no cabin of their own. */
interface Cabin { /** backrest of the front seats; the middle if it is not known */ f?: number; z0: number; z1: number; half: number; belt: number; top: number }
function cabinGeo({ z0, z1, half, belt, top, f: seats }: Cabin) {
  const S = new Soup(), L = z1 - z0, SEAT: Mat = { ...lin(0xffffff, 0.02), k: SEAT_PART }, DASH = lin(0x141618, 0.05), w = half * 0.47, box = (a: number, b: number, c: number, x: number, y: number, z: number, m: Mat) => S.add(new THREE.BoxGeometry(a, b, c).translate(x, y, z), m);
  box(half * 1.9, 0.04, L * 0.9, 0, 0.36, z0 + L * 0.5, DASH); box(half * 1.7, 0.16, 0.42, 0, belt - 0.1, z0 + 0.42, DASH); box(half * 1.6, 0.05, L * 0.16, 0, belt - 0.05, z1 - L * 0.13, SEAT);
  const seat = (x: number, z: number, wide: number, h: number) => { S.add(new THREE.CapsuleGeometry(0.13, h - 0.55 - 0.26, 3, 12).scale(wide, 1, 0.55).rotateX(0.16).translate(x, (h + 0.55) / 2, z), SEAT); S.add(new THREE.CapsuleGeometry(0.13, 0.26, 3, 12).rotateX(Math.PI / 2).scale(wide, 0.6, 1).translate(x, 0.55, z - 0.28), SEAT); };
  const rest = (x: number, z: number, y: number) => S.add(new THREE.CapsuleGeometry(0.062, 0.13, 3, 10).rotateZ(Math.PI / 2).scale(1, 1.15, 0.75).translate(x, y, z), SEAT), f = seats ?? z0 + L * 0.5, b = Math.max(f + 0.7, Math.min(z0 + L * 0.76, f + 1)), hf = Math.min(belt + 0.12, top - 0.34), hb = Math.min(belt + 0.06, top - 0.42);
  for (const q of [-1, 1]) { seat(q * w, f, 1.75, hf); rest(q * w, f + 0.07, hf + 0.09); seat(q * w * 0.92, b, 2.3, hb); rest(q * w, b + 0.05, hb + 0.08); }
  S.add(new THREE.TorusGeometry(0.17, 0.016, 6, 24).rotateX(-0.4).translate(-w, belt + 0.0, z0 + 0.72), DASH); return S.geo();
}
/** What throws the shadow: a closed, light body stretched to the car, with solid wheels. The real meshes are open shells, so their shadow has holes and no wheels, and they cost far more. */
const casters = new Map<string, THREE.BufferGeometry>(), CASTER = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
function caster(want: ModelRef, kind: CarKind, paint: THREE.BufferGeometry, at: number[][]) {
  const id = want + '-' + kind, old = casters.get(id); if (old) return old;
  const src = shape(kind, true).paint, g = new THREE.BufferGeometry().setAttribute('position', src.getAttribute('position').clone()); if (src.getIndex()) g.setIndex(src.getIndex()); g.computeBoundingBox(); if (!paint.boundingBox) paint.computeBoundingBox();
  const a = g.boundingBox!, b = paint.boundingBox!, sx = b.max.x / a.max.x, sy = (b.max.y - 0.2) / (a.max.y - 0.2), sz = (b.max.z - b.min.z) / (a.max.z - a.min.z); g.translate(0, -0.2, -a.min.z).scale(sx, sy, sz).translate(0, 0.2, b.min.z);
  const P: number[] = [], add = (q: THREE.BufferGeometry) => { const n = q.getIndex() ? q.toNonIndexed() : q, p = n.getAttribute('position'); for (let i = 0; i < p.count; i++) P.push(p.getX(i), p.getY(i), p.getZ(i)); }; add(g);
  for (const [x, y, z, r] of at) for (const s of [-1, 1]) add(new THREE.CylinderGeometry(r, r, 0.2, 14).rotateZ(Math.PI / 2).translate(s * (x - 0.02), y, z));
  const out = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3)); casters.set(id, out); return out;
}
const cabins = new Map<string, THREE.BufferGeometry>();
/** A painted street panorama: enough for believable paint and glass, and free at run time. */
function envMap() {
  if (env) return env; const n = 128;
  const f = (kind: number) => {
    const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!;
    // smooth on purpose: anything with hard edges in here shows up as stains running down the doors
    const l = g.createLinearGradient(0, 0, 0, n);
    if (kind === 2) { const q = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n * 0.7); q.addColorStop(0, '#5b8fd0'); q.addColorStop(1, '#79a8df'); g.fillStyle = q; g.fillRect(0, 0, n, n); g.fillStyle = 'rgba(255,255,255,.4)'; g.filter = `blur(${n / 10}px)`; g.fillRect(n * 0.15, n * 0.25, n * 0.45, n * 0.12); g.fillRect(n * 0.5, n * 0.62, n * 0.35, n * 0.1); }
    else if (kind === 3) { g.fillStyle = '#35363a'; g.fillRect(0, 0, n, n); }
    else { for (const [t, q] of [[0, '#79a8df'], [0.3, '#b4cfe9'], [0.46, '#eef3f5'], [0.5, '#d9dcda'], [0.535, '#7b7d7c'], [0.6, '#55575a'], [1, '#35363a']] as const) l.addColorStop(t, q); g.fillStyle = l; g.fillRect(0, 0, n, n); }
    return c;
  };
  env = new THREE.CubeTexture([0, 1, 2, 3, 4, 5].map(f)); env.colorSpace = THREE.SRGBColorSpace; env.generateMipmaps = true; env.minFilter = THREE.LinearMipmapLinearFilter; env.needsUpdate = true; return env;
}
/** Dark room with light panels, for the garage. */
function studioMap() {
  if (studio) return studio; const n = 128;
  const f = (kind: number) => {
    const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!; g.fillStyle = '#0b0d10'; g.fillRect(0, 0, n, n); if (kind === 3) return c; g.filter = 'blur(3px)';
    if (kind === 2) { g.fillStyle = '#fff'; g.fillRect(18, 8, 30, 112); g.fillRect(80, 8, 30, 112); }
    else { const l = g.createLinearGradient(0, 0, 0, n); l.addColorStop(0, '#39414a'); l.addColorStop(0.45, '#1b2026'); l.addColorStop(0.56, '#08090b'); g.fillStyle = l; g.fillRect(0, 0, n, n); g.fillStyle = kind < 2 ? '#eef4fa' : '#8b97a3'; g.fillRect(6, 30, n - 12, kind < 2 ? 13 : 7); }
    return c;
  };
  studio = new THREE.CubeTexture([0, 1, 2, 3, 4, 5].map(f)); studio.colorSpace = THREE.SRGBColorSpace; studio.generateMipmaps = true; studio.minFilter = THREE.LinearMipmapLinearFilter; studio.needsUpdate = true; return studio;
}
function blob() { if (shadowTex) return shadowTex; const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!; g.filter = 'blur(6px)'; g.fillStyle = '#000'; g.fillRect(12, 12, 40, 104); shadowTex = new THREE.CanvasTexture(c); return shadowTex; }
/** Dust low on the body and in the lee of the wheels, and hair scratches that show where light falls on them. Rain washes most of the dust away. */
const DUST = `{vec3 an=abs(vCn);vec2 cu=(an.x>.6?vCp.zy:an.y>.55?vCp.xz:vCp.xy)*.62;vec3 dt=texture(uPc,vec3(cu,8.)).rgb;float near=1.-smoothstep(9.,26.,length(vViewPosition)),low=1.-smoothstep(.25,.95,vCp.y);
  dst=dt.r*(.14+.75*low)*(1.-.7*uWet);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.235,.19),dst*.8);float sc=dt.g*near*(1.-mtl);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.6+.13,sc*.55);rfl*=(1.-.85*dst)*(1.-.35*sc);}`;
/** Phong with a Fresnel mirror term, far cheaper than a physical material. With a form, windows and shut lines are cut per pixel, so their edges are curved and crisp. */
function gloss(color: number, f0: number, shininess: number, F: Form | null, inStudio = false, use: 'plain' | 'custom' | 'glass' = 'plain', U: Record<string, THREE.IUniform> = {}, D: DentUniforms | null = null) {
  const m = new THREE.MeshPhongMaterial({ color, vertexColors: true, envMap: inStudio ? studioMap() : envMap(), combine: THREE.MixOperation, reflectivity: f0, specular: 0x8a8a8a, shininess });
  const metal = f0 === 0.1;   // the trim: bright, mirroring parts of it are chrome, alloy or lamp reflectors
  m.customProgramCacheKey = () => (F ? 'glossF' : 'gloss') + use + (D ? 'D' : '') + (metal ? 'M' : ''); if (use === 'glass' || (F && use === 'custom')) m.transparent = true; const custom = use === 'custom';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    if (F) {
      s.uniforms.uWs = { value: new THREE.Vector4(...F.ws) }; s.uniforms.uRg = { value: new THREE.Vector4(...F.rg) }; s.uniforms.uSd = { value: new THREE.Vector4(...F.side) }; s.uniforms.uEnds = { value: new THREE.Vector4(F.z0, F.z1, F.BELT(0), F.c1) };
      s.vertexShader = 'attribute vec3 zone;varying vec3 vZn,vOb;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvZn=zone;vOb=position;');
      s.fragmentShader = (custom ? 'uniform float uTint;' : '') + 'uniform vec4 uWs,uRg,uSd,uEnds;varying vec3 vZn,vOb;\nfloat gE(float d){return clamp(d/max(fwidth(d),1e-5)+.5,0.,1.);}\n' + s.fragmentShader.replace('#include <color_fragment>', `diffuseColor.rgb*=vColor.rgb;rfl=vColor.a;
        float ax=abs(vOb.x),z=vOb.z;
        if(vZn.x>.5){
          float h=vZn.y,dn=vZn.z;
          float px=mix(uWs.y,uWs.w,clamp((z-uWs.x)/(uWs.z-uWs.x),0.,1.));                 // front pillar line
          float rx=mix(uRg.y,uRg.w,clamp((z-uRg.x)/(uRg.z-uRg.x),0.,1.));
          float ws=min(min(px-ax,h-.004),(uWs.z-.1*ax*ax)-z),rg=min(min(rx-ax,h-.004),z-(uRg.x+.12*ax*ax));
          float kz=uSd.x+uSd.y*smoothstep(0.,.085,h);                                      // rear corner kicks back above the sill
          float sd=min(min(min(h-.012,dn-.075),kz-z),ax-px-.055);if(z<uWs.x+.1)sd=-1.;
          float g=max(gE(ws-.018),gE(rg-.018)),rim=max(gE(ws),gE(rg));float win=gE(sd);
          float bp=gE(.032-abs(z-uSd.z-.06*(h-.2)))+gE(.012-abs(z-uSd.w));
          vec3 gl=mix(vec3(.006,.008,.011),vec3(.03,.036,.042),clamp(h*2.2,0.,1.));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.006),rim);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.44,.46),gE(sd+.013));
          diffuseColor.rgb=mix(diffuseColor.rgb,mix(gl,vec3(.005),clamp(bp,0.,1.)),win);diffuseColor.rgb=mix(diffuseColor.rgb,gl,g);${custom ? 'diffuseColor.a=mix(1.,mix(.08,1.,uTint),max(g,win*(1.-clamp(bp,0.,1.))));' : ''}
        }else if(vZn.x>-.5){${custom ? `if(vOb.y>uEnds.z&&ax<.76&&z>${(F.c0 + 0.16).toFixed(3)}&&z<${(F.c1 - 0.1).toFixed(3)}){diffuseColor.rgb=vec3(.008);rfl=0.;}` : ''}                                                               // shut lines
          float y=vOb.y,b=uEnds.z,fw=max(fwidth(z)+fwidth(ax)+fwidth(y),1e-5),d=1.;
          if(ax>.6&&y<b+.03&&y>.26){d=min(d,abs(z+.8-.05*(y-.5)));d=min(d,abs(z-uSd.z-.02));float rr=length(vec2(z-1.36,y-.34));float rd=y<.62?abs(rr-.46):abs(z-(.99+.35*(y-.62)));if(z<1.2)d=min(d,rd);}
          if(y>.6&&z<-1.02&&z>uEnds.x+.16)d=min(d,abs(ax-(.735+.05*(z+1.4)*step(z,-1.4))));
          if(ax<.72&&y>b)d=min(d,abs(z-uEnds.w-.03));
          fw*=.45;float ln=(1.-smoothstep(.0028,.0028+fw,d))*min(1.,.009/fw+.12);diffuseColor.rgb*=1.-.85*ln;rfl*=1.-ln;
        }`);
    }
    s.uniforms.uNight = inStudio ? { value: 0 } : ENV.uNight; s.uniforms.uSky = { value: FOG };
    const part = custom && !F ? 'if(vK>.5){if(vK<1.5){if(uRim.a>=0.){diffuseColor.rgb=uRim.rgb;rfl=uRim.a;}}else if(vK<2.5){if(uLamp.a>=0.){diffuseColor.rgb=uLamp.rgb;rfl=.25;}if(uDmg.x>.5&&vDp.x<0.)diffuseColor.rgb*=.12;}else if(vK<3.5)diffuseColor.rgb*=uSeat*.5;}' : use === 'glass' ? 'diffuseColor=vec4(mix(vec3(.02,.028,.032),vec3(.003,.0036,.0042),uTint),mix(.08,1.,uTint));' : '';
    if (custom && !F) { s.vertexShader = 'attribute float kind;varying float vK;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=kind;'); s.fragmentShader = 'varying float vK;uniform vec4 uRim,uLamp;uniform vec3 uSeat;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', 'if(vK>1.5&&vK<2.5&&uLamp.a>0.&&(uDmg.x<=.5||vDp.x>=0.))totalEmissiveRadiance+=uLamp.rgb*uLamp.a;'); }
    if (use === 'glass') s.fragmentShader = 'uniform float uTint;\n' + s.fragmentShader; const see = m.transparent ? '\n{float fr=.06+.5*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);diffuseColor.a+=(1.-diffuseColor.a)*fr;}' : '';   // glass turns into a mirror at a flat angle
    const out = !inStudio; if (out) { Object.assign(s.uniforms, { uPc: SURF.uPc, uPn: SURF.uPn, uEnvC: SURF.uEnvC, uEnvK: SURF.uEnvK, uWet: ENV.uWet }); s.vertexShader = 'varying vec3 vCp,vCn;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vCp=position;vCn=normal;\n#include <begin_vertex>'); }
    s.fragmentShader = 'uniform float uNight;uniform vec3 uSky;float rfl=1.,mtl=0.;\n' + (out ? 'varying vec3 vCp,vCn;uniform float uWet;float dst=0.;\n' + PBR_GLSL + 'vec3 envHere(vec3 old,vec3 r){vec3 o=old*mix(vec3(1.),uSky*1.6,uNight);return uEnvK>.5?around(r,.2+.4*dst):o;}\n' : '') + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor*=vColor;rfl=vColor.a;' + (metal && !F ? 'mtl=smoothstep(.12,.3,vColor.g)*smoothstep(.3,.4,rfl);diffuseColor.rgb*=1.-.45*mtl;' : '') + part + (out ? DUST : '')).replace('#include <specularmap_fragment>', 'float specularStrength=rfl;').replace('#include <envmap_fragment>', THREE.ShaderChunk.envmap_fragment.replaceAll('envColor.xyz', out ? 'envHere(envColor.xyz,reflectVec)' : 'envColor.xyz').replaceAll('specularStrength * reflectivity', 'rfl*(mix(reflectivity,.62,mtl)+(.62-mix(reflectivity,.62,mtl))*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.))') + see);
    if (D) dentGloss(s, D, use === 'glass');
  };
  return m;
}
/** Tail lamps: a red cover over rows of small reflectors, instead of a flat red patch. Lit through `emissive`. */
function lens(m: THREE.MeshPhongMaterial) {
  const make = m.onBeforeCompile, key = m.customProgramCacheKey(); m.emissive.setHex(0x4a0605); m.customProgramCacheKey = () => key + 'L';
  m.onBeforeCompile = (s, r) => { make.call(m, s, r); s.vertexShader = 'varying vec3 vLn;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vLn=position;\n#include <begin_vertex>'); s.fragmentShader = 'varying vec3 vLn;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{vec2 q=vec2(vLn.x+vLn.z*.6,vLn.y)*vec2(26.,38.);vec2 w=fwidth(q),c=abs(fract(q)-.5)*2.;float k=mix(.62,.35+.65*(1.-c.x*c.x)*(1.-c.y*c.y),clamp(1.4-2.2*max(w.x,w.y),0.,1.));diffuseColor.rgb*=k;totalEmissiveRadiance*=.45+k;}').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a+=smoothstep(.25,.9,totalEmissiveRadiance.r);'); };
  return m;
}
const trims: Partial<Record<'street' | 'studio', THREE.MeshPhongMaterial>> = {};

/** Converted artist-made cars (tools/convert_car.py, credits in CREDITS.md). A kind that has not loaded falls back to the built-in body. */
export const REAL = ['e60', 'gt63', 'eqs', 'modelx', 'veloster-hi', 'q3-hi', 'lada-hi', 'm4', 'm340', 'e30', 'rs6', 'supra', 'r34', 'lfa', 'sls', 'lc200-hi', 'macan-hi', 'lada', 'veloster', 'q3', 'camry', 'lc200', 'macan', 'lada-far', 'veloster-far', 'q3-far', 'camry-far', 'lc200-far', 'macan-far'] as const; export type RealKind = (typeof REAL)[number];
interface RealCar { paint: THREE.BufferGeometry; trim: THREE.BufferGeometry; tail: THREE.BufferGeometry; wheel: THREE.BufferGeometry; wheels: number[][]; z: number[]; top: number; /** made on first use by a customised car */ split?: { rest: THREE.BufferGeometry; glass: THREE.BufferGeometry; cabin: THREE.BufferGeometry; /** upper half of the dark inner body (tools/fill_car.py), only wanted behind black glass */ dark: THREE.BufferGeometry; /** body panels around the cabin, to be seen from inside */ lining: THREE.BufferGeometry; /** where the windows are */ at: Cabin } }
/** The converter gives every source material one colour, so a colour tells the part. */
const GLASS = 0x0a0d10, RIM_HEX = new Set([0xe4e5e4, 0x0b0c0e, 0xb4bac0, 0xc9ccce, 0xa9afb4, 0x9ba0a5, 0x8a8f94, 0x24272a, 0xffffff]), LAMP_HEX = new Set([0xffffff, 0xeef3f7, 0x4c5661, 0xc9d2d8, 0xf0f4f7, 0xe9edf0, 0xf4f7fa]);
const FALLBACK: Partial<Record<RealKind, CarKind>> = { camry: 'sedan', m4: 'sport', m340: 'sport', e30: 'sedan', rs6: 'suv', supra: 'sport', r34: 'sport', lfa: 'sport', sls: 'sport', 'lc200-hi': 'suv', 'macan-hi': 'suv', e60: 'sport', gt63: 'sport', eqs: 'sedan', modelx: 'suv', 'veloster-hi': 'hatch', 'q3-hi': 'suv', 'lada-hi': 'sedan', lada: 'sedan', veloster: 'hatch', q3: 'suv' }, real = new Map<RealKind, RealCar>(), pending = new Map<RealKind, Promise<void>>();
const isReal = (k: ModelRef): k is RealKind => (REAL as readonly string[]).includes(k), fileOf = (base: string, k: RealKind) => `${base}data/cars/${k}.bin?v=2`;
/** Normals kept as two 16-bit numbers (a flattened octahedron, tools/car_mesh.py) back to x, y, z. Coarser ones make smooth paint look crumpled. */
export function unfold(q: Int16Array) {
  const n = q.length / 2, N = new Int16Array(n * 4); for (let i = 0; i < n; i++) { let x = q[i * 2] / 32767, y = q[i * 2 + 1] / 32767; const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x -= x >= 0 ? t : -t; y -= y >= 0 ? t : -t; const l = 32767 / Math.hypot(x, y, z); N[i * 4] = Math.round(x * l); N[i * 4 + 1] = Math.round(y * l); N[i * 4 + 2] = Math.round(z * l); } return N;
}
export function parseCar(buf: ArrayBuffer): RealCar {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { wheels: number[][]; z: number[]; top: number; oct?: number; groups: Record<string, [number, number]> }, out: Record<string, THREE.BufferGeometry> = {}; let o = 4 + n;
  const L = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  for (const [name, [nv, ni]] of Object.entries(h.groups)) {
    const p = new Int16Array(buf, o, nv * 4), N = h.oct ? unfold(new Int16Array(buf, o + nv * 8, nv * 2)) : new Int8Array(buf, o + nv * 8, nv * 4), C = new Uint8Array(buf, o + nv * 12, nv * 4), I = new Uint16Array(buf, o + nv * 16, ni), P = new Float32Array(nv * 3), Q = new Float32Array(nv * 4), K = new Uint8Array(nv), g = new THREE.BufferGeometry(); o += nv * 16 + ni * 2 + (ni % 2) * 2;
    for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = p[i * 4 + k] / 8000; Q[i * 4 + k] = L[C[i * 4 + k]]; } Q[i * 4 + 3] = C[i * 4 + 3] / 255; const hex = (C[i * 4] << 16) | (C[i * 4 + 1] << 8) | C[i * 4 + 2]; K[i] = name === 'wheel' ? (RIM_HEX.has(hex) ? RIM_PART : 0) : name === 'trim' ? (hex === GLASS ? (C[i * 4 + 3] === 200 ? FILL_PART : GLASS_PART) : LAMP_HEX.has(hex) && P[i * 3 + 2] < -1.3 ? LAMP_PART : 0) : 0; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(Q, 4)); g.setAttribute('kind', new THREE.BufferAttribute(K, 1)); g.setIndex(new THREE.BufferAttribute(I, 1)); out[name] = g;
  }
  return { ...(out as unknown as RealCar), wheels: h.wheels, z: h.z, top: h.top };
}
/** Windows apart from the rest of the trim. Both halves use the vertex data already in memory; only the index is new. Mirrors and lamps share the glass colour and stay with the trim. */
export function splitGlass(R: RealCar, seats?: number) {
  if (R.split) return R.split; const t = R.trim, I = t.getIndex()!.array, p = t.getAttribute('position'), K = t.getAttribute('kind'), A: number[] = [], B: number[] = [], E: number[] = [], wide = Math.max(...[0, 1].map((i) => R.wheels[i][0])) + 0.09, c: Cabin = { z0: 9, z1: -9, half: 0, belt: 9, top: 0, f: seats };
  for (let i = 0; i < I.length; i += 3) {
    const v = [I[i], I[i + 1], I[i + 2]], m = (f: (n: number) => number) => (f(v[0]) + f(v[1]) + f(v[2])) / 3, y = m((n) => p.getY(n)), x = m((n) => Math.abs(p.getX(n))), z = m((n) => p.getZ(n));
    if (R.wheels.some((w) => x > w[0] - 0.13 && Math.hypot(y - w[1], z - w[2]) < w[3] * 0.8)) continue;   // brake parts fixed to the body would stick out of a turned wheel
    if (K.getX(v[0]) === FILL_PART) { E.push(...v); continue; } if (K.getX(v[0]) !== GLASS_PART || y < 0.86 || z < -1.4 || x > wide) { A.push(...v); continue; } B.push(...v);
    for (const n of v) { c.z0 = Math.min(c.z0, p.getZ(n)); c.z1 = Math.max(c.z1, p.getZ(n)); c.top = Math.max(c.top, p.getY(n)); c.half = Math.max(c.half, Math.min(Math.abs(p.getX(n)), 0.84)); if (Math.abs(p.getZ(n)) < 0.5) c.belt = Math.min(c.belt, p.getY(n)); }
  }
  const J = R.paint.getIndex()!.array, q = R.paint.getAttribute('position'), D: number[] = []; for (let i = 0; i < J.length; i += 3) { const z = q.getZ(J[i]); if (q.getY(J[i]) > 0.6 && z > c.z0 - 0.15 && z < c.z1 + 0.15) D.push(J[i], J[i + 1], J[i + 2]); }
  const geo = (ix: number[], from = t) => { const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'color', 'kind']) g.setAttribute(n, from.getAttribute(n)); g.setIndex(new THREE.BufferAttribute(Uint16Array.from(ix), 1)); return g; };
  return (R.split = { rest: geo(A), glass: geo(B), cabin: cabinGeo(c), dark: geo(E), lining: geo(D, R.paint), at: c });
}
/** Fetches the named car meshes once; built-in bodies need nothing. Never rejects: ask `hasCar` afterwards. */
export async function loadCars(base: string, want: readonly ModelRef[]) {
  await Promise.all(want.filter(isReal).map((k) => {
    if (real.has(k)) return; const now = pending.get(k); if (now) return now;
    const p = (async () => { try { const r = await fetch(fileOf(base, k), { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(String(r.status)); real.set(k, parseCar((await gunzip(new Uint8Array(await r.arrayBuffer()))).slice().buffer as ArrayBuffer)); } catch (e) { console.warn('car mesh', k, e); } finally { pending.delete(k); } })();
    pending.set(k, p); return p;
  }));
}
export const hasCar = (k: ModelRef) => !isReal(k) || real.has(k);
/** Meshes in memory now. */
export const loadedCars = () => [...real.keys()];
/** Frees every converted mesh except the named ones. */
export function keepCars(keep: readonly ModelRef[]) { for (const [k, c] of real) if (!keep.includes(k)) { for (const g of [c.paint, c.trim, c.tail, c.wheel, ...(c.split ? Object.values(c.split) : [])]) if (g instanceof THREE.BufferGeometry) g.dispose(); real.delete(k); } }
/** Whether a car could be loaded, without downloading it. */
export async function canLoad(base: string, k: ModelRef) {
  if (!isReal(k) || hasCar(k)) return true; const url = fileOf(base, k);
  try { const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) }); return r.status === 405 || r.status === 501 || (r.ok && !/text\/html/.test(r.headers.get('content-type') ?? '')); }
  catch { return !!(await globalThis.caches?.match(url).catch(() => undefined)); }   // offline: fine if an earlier visit stored it
}
/** Our own plate, so no real registration or dealer name is shown. */
let plateG: THREE.BufferGeometry | null = null;
function plates() {
  if (plateG) return plateG; const S = new Soup(); S.add(new THREE.BoxGeometry(PLATE_W, PLATE_H, 0.012), PLATE); S.add(new THREE.BoxGeometry(0.045, 0.1, 0.004).translate(-0.23, 0, 0.007), lin(0x1b55a8, 0.1));
  for (let k = 0; k < 7; k++) { const d = k === 2 || k === 4; S.add(new THREE.BoxGeometry(d ? 0.014 : 0.036, d ? 0.012 : 0.062, 0.004).translate(-0.15 + k * 0.056, 0, 0.007), lin(0x15161a, 0)); } return (plateG = S.geo());
}
/** Front, then rear: height of the plate's middle, distance from the car's middle, lean. Measured on each mesh so that the plate touches the body and nothing pokes through. */
const PLATES: Partial<Record<RealKind | 'offroad', number[][]>> = {
  e60: [[0.5, 2.3, -0.02], [0.82, 2.425, 0.25]], gt63: [[0.42, 2.351, -0.09], [0.54, 2.627, 0.21]], eqs: [[0.5, 2.514, 0.09], [0.5, 2.692, 0.23]], modelx: [[0.5, 2.437, 0.35], [0.78, 2.573, 0.03]], 'veloster-hi': [[0.46, 2.101, 0.19], [0.5, 2.022, 0.23]], 'q3-hi': [[0.5, 2.087, 0.19], [0.87, 2.3, 0.31]], 'lada-hi': [[0.42, 1.832, 0], [0.6, 2.225, -0.1]],
  lada: [[0.42, 1.831, 0], [0.6, 2.23, -0.1]], veloster: [[0.46, 2.094, 0.19], [0.5, 2.024, 0.28]], q3: [[0.5, 2.083, 0.16], [0.87, 2.299, 0.32]], offroad: [[0.56, 2.32, 0], [0.56, 2.25, 0]],
  m4: [[0.44, 2.267, -0.05], [0.84, 2.36, 0.27]], m340: [[0.46, 2.266, 0.08], [0.72, 2.16, 0.03]], e30: [[0.4, 2.006, 0.03], [0.64, 2.148, 0.06]], rs6: [[0.44, 2.335, -0.05], [0.78, 2.412, 0.29]], supra: [[0.48, 2.215, -0.05], [0.44, 2.157, 0.23]], r34: [[0.44, 2.179, 0], [0.84, 2.24, 0.16]], lfa: [[0.46, 2.184, 0.23], [0.7, 2.183, 0.28]],
  sls: [[0.46, 2.264, 0.35], [0.44, 2.284, -0.05]], 'lc200-hi': [[0.52, 2.369, 0], [0.84, 2.486, 0.11]], 'macan-hi': [[0.58, 2.319, 0.16], [0.72, 2.358, -0.05]], camry: [[0.46, 2.366, 0.24], [0.82, 2.341, 0.11]], lc200: [[0.52, 2.368, -0.01], [0.84, 2.486, 0.09]], macan: [[0.58, 2.319, 0.15], [0.72, 2.358, -0.05]],
};
const plateAt = (k: RealKind | 'offroad') => (PLATES[k] ?? []).map(([y, z, lean], i) => ({ p: new THREE.Vector3(0, y, i ? z : -z), r: new THREE.Euler(i ? -lean : lean, i ? 0 : Math.PI, 0) }));
/** The player's plate: a black holder and the face in one small mesh with one texture, stretched from the power-of-two canvas to true proportions. */
let holderG: THREE.BufferGeometry | null = null;
function holder() {
  if (holderG) return holderG; const box = new THREE.BoxGeometry(PLATE_W + 0.016, PLATE_H + 0.016, 0.01).translate(0, 0, 0.005).toNonIndexed(), face = new THREE.PlaneGeometry(PLATE_W, PLATE_H).translate(0, 0, 0.0125).toNonIndexed(), g = new THREE.BufferGeometry(), join = (n: string) => [...box.getAttribute(n).array, ...face.getAttribute(n).array];
  g.setAttribute('position', new THREE.Float32BufferAttribute(join('position'), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(join('normal'), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...new Array(box.getAttribute('uv').array.length).fill(0.003), ...face.getAttribute('uv').array], 2)); return (holderG = g);   // the holder takes the black corner of the picture
}

export const glossMaterial = (color: number, f0: number, shininess: number) => gloss(color, f0, shininess, null);
export const shadowBlob = () => blob();
/** Raw meshes of a loaded car, for instanced traffic. */
export function carParts(k: RealKind) {
  const R = real.get(k); if (!R) return null; 
  const plates1 = plateAt(k).map((q) => new THREE.Matrix4().makeRotationFromEuler(q.r).setPosition(q.p));
  return { paint: R.paint, trim: R.trim, tail: R.tail as THREE.BufferGeometry | undefined, wheel: R.wheel, wheelScale: 1, wheels: R.wheels, len: R.z[1] - R.z[0], plate: plates(), plates: plates1 };
}
/** Where the front doors are: z of hinge and lock, sill, measured on each mesh; what is missing here is worked out from the windows and the front wheels. */
const DOORS: Partial<Record<ModelRef, [z0: number, z1: number, y0?: number]>> = {
  e60: [-0.95, 0.28], gt63: [-0.95, 0.32], m4: [-0.92, 0.56], m340: [-0.93, 0.27], e30: [-0.82, 0.48], sls: [-0.05, 0.98], rs6: [-0.95, 0.32], supra: [-0.42, 0.86], r34: [-0.85, 0.5], lfa: [-0.55, 0.78], 'lc200-hi': [-0.9, 0.3, 0.44], 'macan-hi': [-0.9, 0.35, 0.4],
  eqs: [-1.05, 0.3], modelx: [-0.98, 0.42], 'veloster-hi': [-0.85, 0.5], 'q3-hi': [-0.86, 0.45], 'lada-hi': [-0.78, 0.23], camry: [-0.95, 0.3], offroad: [-0.79, 0.31, 0.5],
};
const seatOf = (k: ModelRef) => (DOORS[k] ? DOORS[k]![1] + 0.12 : undefined);
function doorOf(want: ModelRef, c: Cabin, x: number, arch: number): DoorSpec {
  const q = DOORS[want], z0 = q?.[0] ?? Math.max(arch + 0.1, c.z0 + 0.05), z1 = q?.[1] ?? z0 + 1.2, f = c.f ?? c.z0 + (c.z1 - c.z0) * 0.5, hf = Math.min(c.belt + 0.12, c.top - 0.34);
  return { x, z0, z1, y0: q?.[2] ?? 0.34, y1: c.top - 0.06, belt: c.belt - 0.03, zt: Math.max(z0 + 0.1, c.z0 + 0.95), seat: [-c.half * 0.47, Math.min(0.62, hf - 0.3), f - 0.22], roof: c.top };
}
/** lean of each wheel when `wheels` is wrecked, radians: front left, front right, rear left, rear right */
const BEND = [0.2, 0.09, 0.06, 0.15];
export interface CarOptions { color?: number; cast?: boolean; /** a built-in body with fewer triangles, for traffic */ lo?: boolean; taxi?: boolean; /** reflect the showroom instead of a street */ studio?: boolean; /** the player's own car: every part can be changed with `apply` */ look?: Look }
export class CarModel {
  root = new THREE.Group(); body = new THREE.Group(); private wheels: THREE.Mesh[] = []; private tail: THREE.MeshPhongMaterial; paint: THREE.MeshPhongMaterial; shadow: THREE.Mesh; /** front and rear end, metres from the centre */ ends: [number, number] = [-2.3, 2.3]; look: Look | null = null; /** the front doors; only a car with a look has them */ door: DoorSpec | null = null; private doors: Doors | null = null;
  private own: THREE.Material[] = []; private seeIn: THREE.Object3D[] = []; private black: THREE.Mesh | null = null; private stock: { geo: THREE.BufferGeometry; scale: number }; private radius: number; private u = { uTint: { value: 1 }, uRim: { value: new THREE.Vector4(0, 0, 0, -1) }, uLamp: { value: new THREE.Vector4(0, 0, 0, -1) }, uSeat: { value: new THREE.Color(0) } }; private dents = dentUniforms(); private tags: { m: THREE.Mesh; z: number; tilt: number }[] = []; private bent = 0;
  constructor(want: ModelRef = 'sedan', { color = 0xffffff, cast = false, lo = false, taxi = false, studio: inStudio = false, look }: CarOptions = {}) {
    const R = real.get(want as RealKind), kind = FALLBACK[want as RealKind] ?? (want as CarKind), F = FORM[kind], S = R ?? shape(kind, lo), sp = kind === 'sport', wk = `${sp}${lo}`, wheel = R ? R.wheel : wheels.get(wk) ?? wheels.set(wk, wheelGeo(sp, lo)).get(wk)!, big = R ? 1 : (F.big ?? 1);
    const keep = <T extends THREE.Material>(m: T) => { this.own.push(m); return m; }, trimMat = look ? keep(gloss(0xffffff, 0.1, 110, null, inStudio, 'custom', this.u, this.dents)) : (trims[inStudio ? 'studio' : 'street'] ??= gloss(0xffffff, 0.1, 110, null, inStudio)); this.paint = keep(gloss(look?.paint ?? color, 0.09, 150, R ? null : F, inStudio, look && !R ? 'custom' : 'plain', this.u, look ? this.dents : null)); this.tail = keep(lens(gloss(0x9a100e, 0.12, 150, null, inStudio, 'plain', this.u, look ? this.dents : null)));
    const cut = look && R ? splitGlass(R, seatOf(want)) : null, a = new THREE.Mesh(S.paint, this.paint), b = new THREE.Mesh(cut?.rest ?? S.trim, trimMat), c = new THREE.Mesh(S.tail, this.tail); this.body.add(a, b, c); this.root.add(this.body);
    if (look) {
      if (cut) { const g = new THREE.Mesh(cut.glass, keep(gloss(0xffffff, 0.1, 150, null, inStudio, 'glass', this.u, this.dents))); g.renderOrder = 1; this.body.add(g); } else a.renderOrder = 1;   // after the cabin behind the glass
      const at: Cabin = cut?.at ?? { z0: F.c0 + 0.1, z1: F.c1 - 0.1, half: F.CAB(0) - 0.05, belt: F.DECK(0), top: F.ROOF(0.4), f: seatOf(kind) }, cabin = cut?.cabin ?? cabins.get(kind) ?? cabins.set(kind, cabinGeo(at)).get(kind)!, lining = new THREE.Mesh(cut?.lining ?? S.paint, keep(new THREE.MeshBasicMaterial({ color: 0x08090a, side: THREE.BackSide }))); lining.material.onBeforeCompile = (q) => dentVertex(q, this.dents);
      this.seeIn = [new THREE.Mesh(cabin, trimMat), lining]; this.body.add(...this.seeIn); if (cut?.dark.getIndex()!.count) { this.black = new THREE.Mesh(cut.dark, trimMat); this.body.add(this.black); }
      let wide = 0; const P = S.paint.getAttribute('position'); for (let i = 0; i < P.count; i++) if (Math.abs(P.getZ(i)) < 0.5 && P.getY(i) > 0.4 && P.getY(i) < at.belt - 0.05) wide = Math.max(wide, Math.abs(P.getX(i)));
      this.door = doorOf(want, at, wide, R ? R.wheels[0][2] + R.wheels[0][3] : ZF + WR * big); this.doors = new Doors(this.body, this.body.children.filter((q) => q instanceof THREE.Mesh && q !== this.seeIn[0] && q !== c && q !== this.black) as THREE.Mesh[], this.door);
    }
    if (look) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128; const t = (this.plateT = new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const m = keep(new THREE.MeshPhongMaterial({ map: t, envMap: inStudio ? studioMap() : envMap(), combine: THREE.MixOperation, reflectivity: 0.05, specular: 0x555555, shininess: 45 }));
      if (!inStudio) m.onBeforeCompile = (q) => { q.uniforms.uNight = ENV.uNight; q.fragmentShader = q.fragmentShader.replace('void main() {', 'uniform float uNight;\nvoid main() {').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uNight * 0.55;'); };   // the plate lamp
      this.plates(want, R, holder(), m);
    } else if (R) this.plates(want, R, plates(), trimMat);
    this.ends = R ? [R.z[0], R.z[1]] : [F.z0, F.z1]; this.dents.uEnd.value.set(...this.ends); const top = R ? R.top : F.ROOF(0.35), z0 = R ? R.z[0] : F.z0, len = R ? R.z[1] - R.z[0] : F.z1 - F.z0;
    if (taxi) this.body.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.34, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 1.4).translate(0, top + 0.05, 0.35), new THREE.MeshBasicMaterial({ color: 0xffc928 })));
    this.stock = { geo: wheel, scale: big }; this.radius = R ? R.wheels[1][3] : WR * big;
    for (const [x, y, z] of (R ? R.wheels : [[0.8, WR * big, ZF], [0.8, WR * big, ZR]]).flatMap(([x, y, z]) => [[-x, y, z], [x, y, z]])) { const w = new THREE.Mesh(wheel, trimMat); w.position.set(x, y, z); w.scale.setScalar(this.stock.scale); w.scale.x *= Math.sign(x); w.rotation.order = 'YXZ'; this.wheels.push(w); this.root.add(w); }
    if (cast) { const m = new THREE.Mesh(caster(want, kind, S.paint, R ? R.wheels : [[0.8, WR * big, ZF, WR * big], [0.8, WR * big, ZR, WR * big]]), CASTER); m.castShadow = true; this.root.add(m); }
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.75, len * 1.24).rotateX(-Math.PI / 2).translate(0, 0, z0 + len / 2), keep(new THREE.MeshBasicMaterial({ map: blob(), transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 }))); this.shadow.position.y = 0.03; this.shadow.renderOrder = -1; this.root.add(this.shadow); this.root.rotation.order = 'YXZ';
    const lo0 = new THREE.Vector3(0, F.DECK(F.c0) + 0.05, F.c0 + 0.02), up = new THREE.Vector3(0, F.ROOF(F.c0 + 0.75), F.c0 + 0.75).sub(lo0); this.shapes = { trim: S.trim, tail: S.tail, glass: cut?.glass, screen: R ? null : { at: lo0.clone().add(new THREE.Vector3(0, 0.06, -0.06)), len: up.length() * 0.9, up: up.normalize() } };
    if (look) this.apply(look);
  }
  private plates(want: ModelRef, R: RealCar | undefined, g: THREE.BufferGeometry, mat: THREE.Material) {
    const kind = R ? (want as RealKind) : (FALLBACK[want as RealKind] ?? want); if (kind !== 'offroad' && !R) return;
    plateAt(kind as RealKind | 'offroad').forEach((q, i) => { const m = new THREE.Mesh(g, mat); m.position.copy(q.p); m.rotation.copy(q.r); m.name = i ? 'plate-rear' : 'plate-front'; this.body.add(m); this.tags.push({ m, z: q.p.z, tilt: q.r.z }); });
  }
  /** Lamp places and wipers are only needed for the player's car on the road, so they are worked out when first asked for. */
  private spotsAt: LampSpots | null = null; private pane: Pane | null = null; private wipers: Wipers | null = null; private shapes: { trim: THREE.BufferGeometry; tail?: THREE.BufferGeometry; glass?: THREE.BufferGeometry; screen: Pane | null };
  get lampSpots() { return (this.moved ??= this.move(this.soundSpots)); }
  private moved: LampSpots | null = null;
  private move(a: LampSpots): LampSpots { const w = this.dents.uDmg.value, at = (p: THREE.Vector3) => { const f = p.z < 0, by = crush(f ? w.x : w.y, p.y, f ? p.z - this.ends[0] : this.ends[1] - p.z, [-p.x, p.x]); return new THREE.Vector3(p.x, p.y, p.z + (f ? by : -by)); }; return { front: at(a.front), rear: at(a.rear), turnF: at(a.turnF), turnR: at(a.turnR), dead: w.x > 0.5 }; }
  private get soundSpots() {
    if (this.spotsAt) return this.spotsAt; const { trim, tail } = this.shapes, K = trim.getAttribute('kind'), F: THREE.Vector3[] = [], B: THREE.Vector3[] = []; const p = trim.getAttribute('position'); for (let i = 0; i < p.count; i++) if (K.getX(i) === LAMP_PART && p.getZ(i) < -1.3) F.push(new THREE.Vector3().fromBufferAttribute(p, i));
    const q = tail?.getAttribute('position'); if (q) for (let i = 0; i < q.count; i++) B.push(new THREE.Vector3().fromBufferAttribute(q, i)); return (this.spotsAt = spots(F, B, this.ends));
  }
  /** 0 parked and hidden, 1 fully swept */
  wipe(k: number) { if (!this.wipers) { if (!k) return; this.pane = windscreen(this.shapes.glass) ?? this.shapes.screen; if (!this.pane) return; this.wipers = new Wipers(this.pane, 1.24); this.body.add(this.wipers.group); } this.wipers.set(k); }
  private plateT: THREE.CanvasTexture | null = null; private plateS = '';
  /** Drawn only when the text changes, not on every step of a slider. */
  private drawPlate() { const t = this.plateT, p = this.look?.plate; if (!t || !p || p === this.plateS) return; this.plateS = p; drawPlate(t.image as HTMLCanvasElement, p); t.needsUpdate = true; }
  /** Change the look of a car made with one. Only colours and shared wheel shapes change, so it is cheap enough for a slider. */
  apply(look: Look) {
    this.look = look; this.paint.color.setHex(look.paint); const u = this.u, q = new THREE.Color(), rim = RIMS.find((r) => r.id === look.rim)!, lamp = LIGHTS.find((l) => l.id === look.lights)!;
    u.uTint.value = look.tint; if (rim.color === null) u.uRim.value.w = -1; else { q.setHex(rim.color); u.uRim.value.set(q.r, q.g, q.b, rim.shine); } if (lamp.color === null) u.uLamp.value.w = -1; else { q.setHex(lamp.color); u.uLamp.value.set(q.r, q.g, q.b, lamp.glow); } u.uSeat.value.setHex(INTERIORS.find((i) => i.id === look.interior)!.color);
    this.drawPlate(); for (const o of this.seeIn) o.visible = look.tint < 0.985; if (this.black) this.black.visible = look.tint >= 0.985;   // nothing to see behind black glass
    const w = look.wheels === 'original' ? this.stock : { geo: styled(look.wheels), scale: this.radius / 0.34 }; for (const m of this.wheels) { m.geometry = w.geo; const k = Math.sign(m.scale.x); m.scale.setScalar(w.scale); m.scale.x *= k; }
  }
  /** Show damage: dents, scratches, cracked glass, dead headlamps, a loose plate and bent wheels. Only numbers change, so it may be called often. */
  damage(c: Zones) {
    const w = this.dents.uDmg.value; this.bent = 1 - c.wheels; if (w.x === 1 - c.front && w.y === 1 - c.rear && w.z === 1 - c.left && w.w === 1 - c.right) return; w.set(1 - c.front, 1 - c.rear, 1 - c.left, 1 - c.right); this.moved = null;
    for (const { m, z, tilt } of this.tags) { const f = z < 0, d = f ? w.x : w.y, by = crush(d, m.position.y, f ? z - this.ends[0] : this.ends[1] - z); m.position.z = f ? z + by : z - by; m.rotation.z = tilt + Math.max(0, d - 0.3) * 0.3; }
  }
  /** Open a front door, 0 shut to 1 wide; after `pose`. */
  swing(side: Side, open: number) { this.doors?.set(side, open); }
  /** Meshes are shared between cars; only this car's own materials go. */
  dispose() { this.doors?.dispose(); this.wipers?.dispose(); this.root.removeFromParent(); for (const m of this.own) m.dispose(); this.plateT?.dispose(); this.plateT = null; this.shadow.geometry.dispose(); }
  /** `pitch` and `roll` are the slope of the road and carry the wheels; `dive` and `lean` move the body on its springs. Positive: nose up, right side up. */
  pose(yaw: number, pitch: number, roll: number, bounce: number, steer: number, spin: number, braking: boolean, dive = 0, lean = 0) {
    this.root.rotation.set(pitch, -yaw, roll); this.body.position.y = bounce; this.body.rotation.set(dive, 0, lean); const b = this.bent; this.wheels.forEach((w, i) => { const k = b * BEND[i], s = i % 2 ? -1 : 1; w.rotation.set(-spin, (i < 2 ? -steer : 0) + k * 0.5 * Math.sin(spin), s * k); });   // a bent wheel leans in and wobbles as it turns
    this.tail.emissive.setHex(braking ? 0xff2a1a : 0x4a0605);
  }
}
