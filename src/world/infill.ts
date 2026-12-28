import { MISSIONS } from '../game/missions';
import { PLACES as SPOTS } from '../game/places';
import { CHALLENGES } from '../highway/challenges';
import { PLACES as JOBS } from '../jobs/jobs';
import { LESSONS } from '../school/lessons';
import { CHUNK, roadWidth, SEA, toWorld } from '../core/geo';
import { rng } from '../core/rng';
import type { ChunkInfra } from './infra';
import { SITES } from './landmarkData';
import { EXTRA, FOOT } from './landmarks';
import type { ChunkSrc, Road } from './pack';
import { onPad, stationsNear } from './stations';

/** The map knows only some of the houses. Along town streets the gaps are filled with made-up ones, and cars are parked in front of them.
 *  Everything follows from the chunk's own map data and its number, so a place always looks the same, near or far, today or tomorrow. */
export const TYPES = ['terrace', 'shophouse', 'panel', 'modern', 'house', 'office', 'stone', 'hall'] as const;
/** numbers per house: x, y, z (middle of the front, chunk-local, y absolute), yaw, width, height, depth, type, seed 0..1 */ export const LOT = 9;
/** numbers per parked car: x, y, z, yaw, seed 0..1 */ export const STAND = 5;
export interface Infill { lots: number[]; cars: number[] }
export interface InfillIn { cx: number; cz: number; src: ChunkSrc; /** the map around, only from the same file, so that the answer never depends on what happens to be loaded */ next: (dx: number, dz: number) => ChunkSrc | undefined; infra: ChunkInfra | null; cover: (x: number, z: number) => number; at: (x: number, z: number) => number; old: (x: number, z: number) => boolean }

/** width, depth, storeys: from, to */
const SIZE: Record<(typeof TYPES)[number], number[]> = { terrace: [10, 18, 9, 12, 2, 3], shophouse: [13, 24, 10, 13, 2, 5], panel: [22, 40, 11, 13, 5, 9], modern: [18, 28, 14, 18, 8, 14], house: [9, 13, 8, 11, 1, 2], office: [18, 30, 14, 18, 4, 9], stone: [16, 28, 11, 14, 3, 4], hall: [18, 32, 14, 20, 1, 1] };
/** Places that must stay open: tasks, lessons, start points, landmarks. World metres: x, z, radius. */
let open: [number, number, number][] | null = null;
function kept() {
  if (open) return open; open = [];
  for (const s of SITES) { let r = 14; for (let i = 0; i < s.ring.length; i += 2) r = Math.max(r, Math.hypot(s.ring[i], s.ring[i + 1])); open.push([s.x, s.z, r + 14]); }
  for (const e of EXTRA) { const [x, z] = toWorld(e.lon, e.lat); open.push([x, z, FOOT[e.kind] + 30]); } for (const p of SPOTS) { const [x, z] = toWorld(p.lon, p.lat); open.push([x, z, 12]); }
  for (const m of MISSIONS) for (const s of m.stops) open.push([s.x, s.z, 20]); for (const j of JOBS) open.push([j.x, j.z, 12], [j.px, j.pz, 10]); for (const c of CHALLENGES) open.push([c.start[0], c.start[1], 15]);
  for (const { course: c } of LESSONS) { open.push([c.start[0], c.start[1], 15]); for (const v of c.via) open.push([v[0], v[1], 12]); for (const b of c.bays ?? []) open.push([b.x, b.z, 24]); }
  return open;
}
const G = 2, N = CHUNK / G;
export const town = (r: Road) => r.cls >= 1 && r.cls <= 6 && !r.link && !r.unpaved;
/** from the middle of the road to the outer edge of the pavement, and to the house fronts */
export const pavementOf = (r: Road) => roadWidth(r.cls, r.oneway, r.link) / 2 + (r.cls <= 4 ? 2.6 : 1.4), frontOf = (r: Road) => pavementOf(r) + 3.3;

export function infill({ cx, cz, src, next, infra, cover, at, old }: InfillIn): Infill {
  const out: Infill = { lots: [], cars: [] }, roads = src.roads.filter(town); if (!roads.length) return out;
  const X = cx * CHUNK, Z = cz * CHUNK, used = new Uint8Array(N * N), R = rng((cx * 92837111) ^ (cz * 689287499) ^ 0x5f3759df);
  // 1 is taken for houses, 2 for parked cars
  const disc = (x: number, z: number, r: number, bit: number) => { const a = Math.max(0, Math.floor((x - r) / G)), b = Math.min(N - 1, Math.floor((x + r) / G)), c = Math.max(0, Math.floor((z - r) / G)), d = Math.min(N - 1, Math.floor((z + r) / G)); for (let v = c; v <= d; v++) for (let u = a; u <= b; u++) if (Math.hypot((u + 0.5) * G - x, (v + 0.5) * G - z) <= r + 0.7) used[v * N + u] |= bit; };
  const line = (P: ArrayLike<number>, i: number, j: number, ox: number, oz: number, r: number, bit: number) => { const ax = P[i] + ox, az = P[i + 1] + oz, bx = P[j] + ox - ax, bz = P[j + 1] + oz - az, l2 = bx * bx + bz * bz || 1, a = Math.max(0, Math.floor((Math.min(ax, ax + bx) - r) / G)), b = Math.min(N - 1, Math.floor((Math.max(ax, ax + bx) + r) / G)), c = Math.max(0, Math.floor((Math.min(az, az + bz) - r) / G)), d = Math.min(N - 1, Math.floor((Math.max(az, az + bz) + r) / G));
    for (let v = c; v <= d; v++) for (let u = a; u <= b; u++) { const x = (u + 0.5) * G - ax, z = (v + 0.5) * G - az, t = Math.min(1, Math.max(0, (x * bx + z * bz) / l2)); if (Math.hypot(x - bx * t, z - bz * t) <= r) used[v * N + u] |= bit; } };
  const poly = (P: ArrayLike<number>, a: number, m: number, ox: number, oz: number, bit: number) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = a; i < a + m; i++) { x0 = Math.min(x0, P[i * 2] + ox); x1 = Math.max(x1, P[i * 2] + ox); z0 = Math.min(z0, P[i * 2 + 1] + oz); z1 = Math.max(z1, P[i * 2 + 1] + oz); }
    if (x1 < 0 || z1 < 0 || x0 > CHUNK || z0 > CHUNK) return; for (let v = Math.max(0, Math.floor(z0 / G)); v <= Math.min(N - 1, Math.floor(z1 / G)); v++) for (let u = Math.max(0, Math.floor(x0 / G)); u <= Math.min(N - 1, Math.floor(x1 / G)); u++) { const x = (u + 0.5) * G - ox, z = (v + 0.5) * G - oz; let q = false; for (let i = a, j = a + m - 1; i < a + m; j = i++) { const zi = P[i * 2 + 1], zj = P[j * 2 + 1]; if (zi > z !== zj > z && x < ((P[j * 2] - P[i * 2]) * (z - zi)) / (zj - zi) + P[i * 2]) q = !q; } if (q) used[v * N + u] |= bit; } };
  let tall = 0, count = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const c = dx || dz ? next(dx, dz) : src, ox = dx * CHUNK, oz = dz * CHUNK;
    if (!c) { for (let k = 0; k < N; k++) for (let q = 0; q < 14; q++) { const u = dx < 0 ? q : dx > 0 ? N - 1 - q : k, v = dz < 0 ? q : dz > 0 ? N - 1 - q : dx ? k : 0; if (dx && dz) continue; used[v * N + u] |= 3; } continue; }   // unknown land beyond: keep away from it
    for (const r of c.roads) { const P = r.pts, hw = roadWidth(r.cls, r.oneway, r.link) / 2, w = town(r) ? frontOf(r) - 0.5 : hw + 3; for (let i = 0; i + 3 < P.length; i += 2) { line(P, i, i + 2, ox, oz, w, 1); line(P, i, i + 2, ox, oz, town(r) ? pavementOf(r) + 0.05 : hw + 1.5, 2); } }
    const B = c.bld; for (let b = 0; b < B.n; b++) { const a = B.start[b], m = B.start[b + 1] - a; if (c === src) { tall += Math.min(40, B.h[b]); count++; } poly(B.pts, a, m, ox, oz, 3); for (let i = a, j = a + m - 1; i < a + m; j = i++) line(B.pts, j * 2, i * 2, ox, oz, 1.1, 3); }
  }
  for (const [x, z, r] of kept()) if (x - X > -r && z - Z > -r && x - X < CHUNK + r && z - Z < CHUNK + r) disc(x - X, z - Z, r, 3);
  if (infra) { for (const q of infra.items) disc(q.x, q.z, 1.6, 3); for (const b of infra.boards) disc(b.x, b.z, 3, 3); for (const p of infra.parks) { poly(p.ring, 0, p.ring.length / 2, 0, 0, 3); for (let i = 0, m = p.ring.length; i < m; i += 2) line(p.ring, i, (i + 2) % m, 0, 0, 2, 3); } for (const l of infra.lines) for (let i = 0; i + 3 < l.pts.length; i += 2) line(l.pts, i, i + 2, 0, 0, 1.2, 3); }
  const pads = stationsNear(X + CHUNK / 2, Z + CHUNK / 2, 400), avg = count ? tall / count : 6, high = avg > 9;
  /** Is a rectangle free? Middle of its front, direction along the front (tx, tz), inwards (nx, nz). */
  const free = (x: number, z: number, tx: number, tz: number, nx: number, nz: number, w: number, d: number, bit: number) => {
    let lo = Infinity, hi = -Infinity; const nu = Math.ceil(w / 1.8), nv = Math.ceil(d / 1.8);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = (i / nu - 0.5) * (w - 0.6), b = 0.4 + (j / nv) * (d - 0.8), px = x + tx * a + nx * b, pz = z + tz * a + nz * b; if (px < 3 || pz < 3 || px > CHUNK - 3 || pz > CHUNK - 3 || used[(pz / G | 0) * N + (px / G | 0)] & bit) return null;
      if ((i === 0 || i === nu || i === nu >> 1) && (j === 0 || j === nv || j === nv >> 1)) { const c = cover(px, pz); if ((c !== 1 && c !== 6) || old(X + px, Z + pz) || pads.some((q) => onPad(q, X + px, Z + pz, 5))) return null; const h = at(px, pz); if (h < lo) lo = h; if (h > hi) hi = h; } }
    return lo > SEA + 1.6 ? [lo, hi] : null;
  };
  const claim = (x: number, z: number, tx: number, tz: number, nx: number, nz: number, w: number, d: number, bit: number) => { const P = [x - tx * w / 2, z - tz * w / 2, x + tx * w / 2, z + tz * w / 2, x + tx * w / 2 + nx * d, z + tz * w / 2 + nz * d, x - tx * w / 2 + nx * d, z - tz * w / 2 + nz * d]; poly(P, 0, 4, 0, 0, bit); };
  for (const row of [0, 1]) for (const r of roads) {
    const P = r.pts, cum = [0]; for (let i = 2; i < P.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1])); const L = cum[cum.length - 1]; if (L < 16) continue;
    const on = (s: number) => { let k = 0; while (k < cum.length - 2 && cum[k + 1] < s) k++; const t = (s - cum[k]) / (cum[k + 1] - cum[k] || 1); return [P[k * 2] + (P[k * 2 + 2] - P[k * 2]) * t, P[k * 2 + 1] + (P[k * 2 + 3] - P[k * 2 + 1]) * t, k]; };
    const up = (s: number) => { const k = on(s)[2]; return !!r.deck && (r.deck[k] > 0.05 || r.deck[k + 1] > 0.05); };
    for (const side of [1, -1]) {
      const F = frontOf(r) + (row ? 19 : 0), works = cover(...(on(L / 2).slice(0, 2) as [number, number])) === 6, terrace = R() < 0.5;
      for (let s = row ? 6 : 2; s < L - 8; ) {
        if (R() < (row ? 0.4 : 0.07)) { s += 6 + R() * 12; continue; }
        const q = R(), kind = works ? (q < 0.75 ? 7 : 5) : row ? (high ? (q < 0.55 ? 2 : 3) : q < 0.7 ? 4 : 2) : high ? (q < 0.12 ? 0 : q < 0.38 ? 1 : q < 0.56 ? 2 : q < 0.7 ? 3 : q < 0.78 ? 5 : q < 0.98 ? 6 : 7) : q < 0.26 ? 0 : q < 0.5 ? 1 : q < 0.58 ? 2 : q < 0.62 ? 3 : q < 0.84 ? 4 : q < 0.95 ? 6 : 7;
        let done = 0; const a = R(), b = R(), c = R(), seed = R(), gap = terrace && kind !== 4 && kind !== 3 ? 0.05 : 2 + R() * 4;
        for (const [k, small] of [[kind, 0], [0, 0], [1, 1], [0, 1], [1, 2]]) { // what does not fit is tried again as a small house, then as a low row of shops
          if (small && row) break; const [w0, w1, d0, d1, f0, f1] = small ? [small > 1 ? 5.5 : 8, small > 1 ? 7 : 12, small > 1 ? 4.2 : 6, small > 1 ? 5 : 8, 1, small > 1 ? 1 : 2] : SIZE[TYPES[k]], w = w0 + a * (w1 - w0), d = d0 + b * (d1 - d0), e = s + w; if (e > L - 2 || up(s) || up(e)) continue;
          const A = on(s), B = on(e), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, tx = (B[0] - A[0]) / l, tz = (B[1] - A[1]) / l, nx = -tz * side, nz = tx * side, M = on(s + w / 2), bend = Math.abs((M[0] - A[0]) * -tz + (M[1] - A[1]) * tx), x = (A[0] + B[0]) / 2 + nx * (F + bend), z = (A[1] + B[1]) / 2 + nz * (F + bend);
          const g = free(x, z, tx, tz, nx, nz, w, d, 1); if (!g || g[1] - g[0] > 2.6) continue;
          const n = f0 + Math.floor(c * (f1 - f0 + 0.999)), h = k === 7 ? 6 + c * 3 : k === 4 ? n * 3.1 + 0.4 : k === 5 ? n * 3.6 + 1 : n * 3.1 + (k === 1 || k === 3 ? 1.2 : 0.7) + seed * 0.5;
          claim(x, z, tx, tz, nx, nz, w, d, 3); out.lots.push(x, g[1], z, Math.atan2(-nx, nz), w, h, d, k, seed); done = w + gap; break;
        }
        s += done || 3;
      }
      if (row || r.cls > 6) continue;
      // parked cars in the strip between pavement and fronts, in the direction of the lane beside them
      for (let s = 9 + R() * 6; s < L - 9; s += 6.1 + R() * 0.8) {
        if (R() > (high ? 0.62 : 0.5) || up(s)) continue; const A = on(s - 2), B = on(s + 2), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, tx = (B[0] - A[0]) / l, tz = (B[1] - A[1]) / l, nx = -tz * side, nz = tx * side, o = pavementOf(r) + 0.35, x = (A[0] + B[0]) / 2 + nx * o, z = (A[1] + B[1]) / 2 + nz * o, g = free(x, z, tx, tz, nx, nz, 4.9, 2.1, 2); if (!g || g[1] - g[0] > 0.9) continue;
        claim(x, z, tx, tz, nx, nz, 5.4, 2.2, 2); const mx = x + nx * 1.05, mz = z + nz * 1.05, dir = r.oneway || side > 0 ? 1 : -1; out.cars.push(mx, at(mx, mz), mz, Math.atan2(tx * dir, -tz * dir) + (R() - 0.5) * 0.05, R());
      }
    }
  }
  return out;
}
/** Corners of a house, in order around it. */
export function corners(L: ArrayLike<number>, i: number): number[] { const x = L[i], z = L[i + 2], yaw = L[i + 3], w = L[i + 4] / 2, d = L[i + 6], c = Math.cos(yaw), s = Math.sin(yaw); return [[-w, 0], [w, 0], [w, d], [-w, d]].flatMap(([a, b]) => [x + a * c - b * s, z + a * s + b * c]); }
/** Walls around a parked car. */
export function around(L: ArrayLike<number>, i: number): number[] { const c = Math.cos(L[i + 3]), s = Math.sin(L[i + 3]); return [[-0.9, -2.2], [0.9, -2.2], [0.9, 2.2], [-0.9, 2.2]].flatMap(([a, b]) => [L[i] + a * c - b * s, L[i + 2] + a * s + b * c]); }
