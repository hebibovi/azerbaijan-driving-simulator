// Pure geometry generation; runs in the chunk worker and in unit tests. No three.js, no DOM.
import { onPad, stationsNear } from './stations';
import { CHUNK, SEA, roadLanes, roadWidth, toWorld } from '../core/geo';
import { type BoardAt, type ChunkInfra, K, KINDS, SOLID } from './infra';
import { around, corners, infill, LOT, STAND } from './infill';
import { OLD, OTHER_H, SITES, SPLIT, WALLS } from './landmarkData';
import { EXTRA, FOOT } from './landmarks';
import type { ChunkSrc, Far, Pack, Road } from './pack';

export const SUN: [number, number, number] = [-0.5, 0.72, 0.48];
export interface Geo { pos: Float32Array; idx: Uint32Array; nor?: Int8Array; uv?: Float32Array; a4?: Float32Array; ends?: Float32Array; col?: Uint8Array }
export interface Phys {
  n: number; h: Float32Array;
  /** x0,z0,y0,x1,z1,y1,halfWidth - chunk-local, y absolute */ decks: Float32Array;
  /** x0,z0,x1,z1,top */ edges: Float32Array; cellStart: Uint32Array; cellIdx: Uint32Array; roads: Road[];
  /** land cover grid, (cm+1)^2 samples over the chunk */ cover?: Uint8Array; cm?: number;
}
export interface ChunkMesh {
  cx: number; cz: number; lod: number; terrain: Geo; texN: number; tex: Uint8Array;
  road: Geo | null; walk: Geo | null; conc: Geo | null; bld: Geo | null; trees: Float32Array; /** roadside objects, PROP numbers each (see infra.ts) */ props: Float32Array; boards: BoardAt[]; /** made-up houses and parked cars, LOT and STAND numbers each (see infill.ts) */ lots: Float32Array; parked: Float32Array;
  /** street light: lamp heads (x,y,z) and light on the ground: LN x LN pairs of lamp light and morning shade */ glow: Float32Array; lit: Uint8Array; phys: Phys; ms: number;
}
export interface MeshOpts { lod: number; trees: number; lamps: boolean; texN: number }
export const LN = 128;
export const CELL = 25, CELLS = CHUNK / CELL;

/** Height on the same triangulation that is rendered (diagonal b-c). */
export function gridHeight(h: ArrayLike<number>, w: number, off: number, step: number, x: number, z: number) {
  const n = w - 1 - (off ? 2 : 0);
  const fx = Math.min(n - 1e-6, Math.max(0, x / step)), fz = Math.min(n - 1e-6, Math.max(0, z / step));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = (j + off) * w + i + off;
  const b = h[k + 1], c = h[k + w];
  if (u + v < 1) { const a = h[k]; return a + (b - a) * u + (c - a) * v; }
  const d = h[k + w + 1]; return d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
function hash(a: number, b: number) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const edge0 = (v: number) => v < 0.06 || v > CHUNK - 0.06;
class Rng { constructor(private s: number) {} n() { this.s = (this.s + 0x6d2b79f5) | 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } }

class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; a4: number[] = []; ends: number[] = []; col: number[] = []; idx: number[] = [];
  get n() { return this.pos.length / 3; }
  geo(): Geo | null {
    if (!this.idx.length) return null;
    const g: Geo = { pos: new Float32Array(this.pos), idx: new Uint32Array(this.idx) };
    if (this.nor.length) g.nor = new Int8Array(this.nor);
    if (this.uv.length) g.uv = new Float32Array(this.uv);
    if (this.a4.length) g.a4 = new Float32Array(this.a4);
    if (this.ends.length) g.ends = new Float32Array(this.ends);
    if (this.col.length) g.col = new Uint8Array(this.col);
    return g;
  }
}

/** Simple ear clipping for small simple polygons; pts = [x,z,...], returns indices with the input winding. */
export function earclip(p: ArrayLike<number>, n: number): number[] {
  let area = 0; for (let i = 0, j = n - 1; i < n; j = i++) area += p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1];
  const sg = area > 0 ? 1 : -1, v = Array.from({ length: n }, (_, i) => i), out: number[] = [];
  const cr = (a: number, b: number, c: number) => sg * ((p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[b * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]));
  let guard = n * n;
  while (v.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < v.length; i++) {
      const a = v[(i + v.length - 1) % v.length], b = v[i], c = v[(i + 1) % v.length];
      if (cr(a, b, c) <= 1e-9) continue;
      let ok = true;
      for (const q of v) if (q !== a && q !== b && q !== c && cr(a, b, q) >= 0 && cr(b, c, q) >= 0 && cr(c, a, q) >= 0) { ok = false; break; }
      if (!ok) continue;
      out.push(a, b, c); v.splice(i, 1); cut = true; break;
    }
    if (!cut) { // degenerate: drop the flattest corner
      let bi = 0, bv = Infinity; for (let i = 0; i < v.length; i++) { const q = Math.abs(cr(v[(i + v.length - 1) % v.length], v[i], v[(i + 1) % v.length])); if (q < bv) { bv = q; bi = i; } }
      v.splice(bi, 1);
    }
  }
  if (v.length === 3) out.push(v[0], v[1], v[2]);
  return out;
}

// steppe, urban, grass, forest, crop, sand, industrial, water, plaza, rock, sea, scrub
const COVER: [number, number, number][] = [[178, 160, 122], [158, 152, 138], [108, 122, 74], [82, 102, 60], [158, 148, 92], [208, 190, 148], [146, 140, 130], [62, 104, 120], [172, 166, 154], [140, 130, 116], [96, 116, 112], [142, 136, 96]];
const TREED = [0.004, 0.26, 0.42, 1, 0.03, 0, 0, 0, 0.04, 0, 0, 0.08];
type RGB = [number, number, number];
const STYLE_TINT: RGB[][] = [
  [[224, 211, 184], [212, 196, 166], [232, 222, 200], [206, 194, 172]],     // classic limestone
  [[208, 203, 193], [194, 191, 184], [212, 200, 180], [188, 194, 197]],     // panel
  [[150, 176, 194], [134, 158, 174], [168, 186, 196], [124, 142, 156]],     // glass
  [[228, 218, 198], [216, 202, 178], [236, 230, 216], [208, 194, 174]],     // house
  [[176, 180, 182], [160, 168, 174], [190, 184, 172], [152, 160, 152]],     // industrial
  [[214, 200, 172], [222, 210, 186], [202, 188, 162], [230, 220, 200]],     // stone
  [[226, 219, 205], [208, 197, 178], [234, 231, 224], [192, 180, 163]],     // modern
  [[120, 168, 206], [120, 168, 206], [120, 168, 206], [120, 168, 206]],     // flame
  [[244, 244, 242], [244, 244, 242], [244, 244, 242], [244, 244, 242]],     // dome
  [[220, 208, 186], [200, 196, 190], [226, 214, 196], [188, 176, 160]],     // shop
];
const HIP: RGB[] = [[150, 78, 58], [134, 92, 72], [108, 112, 118], [92, 116, 104], [160, 96, 66]];
const FLAT: RGB[] = [[158, 152, 142], [140, 138, 134], [172, 164, 150], [126, 124, 122]];

/** Buildings that get their own shape, by the centre of their mapped outline (metres). */
const LANDMARKS: [string, number, number, number][] = [['stadium', 5894, -3339, 40], ['crystal', 23, 6208, 40]];
/** drawn by landmarkView.ts; walls, shade and room for trees still come from here */
const isSite = (x: number, z: number, h: number) => SITES.some((s) => Math.abs(x - s.x) < 0.6 && Math.abs(z - s.z) < 0.6 && Math.abs(h - s.h) < 1) || isIn(OTHER_H, x, z, h);
const isIn = (L: number[][], x: number, z: number, h: number) => L.some((s) => Math.abs(x - s[0]) < 0.6 && Math.abs(z - s[1]) < 0.6 && Math.abs(h - s[2]) < 1);
/** inside the Old City? Its houses are of stone, at most four floors high, without shop signs; its lanes are paved */
export const inOld = (x: number, z: number) => { if (x < -1540 || x > -1000 || z < 3470 || z > 4040) return false; let c = false; for (let i = 0, j = OLD.length - 2; i < OLD.length; j = i, i += 2) if (OLD[i + 1] > z !== OLD[j + 1] > z && x < ((OLD[j] - OLD[i]) * (z - OLD[i + 1])) / (OLD[j + 1] - OLD[i + 1]) + OLD[i]) c = !c; return c; };
const landmark = (x: number, z: number) => LANDMARKS.find((l) => Math.hypot(x - l[1], z - l[2]) < l[3])?.[0] ?? '';
export interface Env { pack: Pack | null; far: Far; /** roadside objects of this chunk */ infra?: ChunkInfra | null; cx: number; cz: number; neighbour: (cx: number, cz: number) => ChunkSrc | undefined }

/** Ground heights of a chunk. The survey grid is 31 or 62 m; drawn as flat triangles it has hard creases that roads and cars cut
 *  into, so it is refined to 7.8 m with a smooth curve through the same points. `sub` = 1 keeps the plain grid (distant chunks). */
export function terrainOf(env: Env, sub = 0) {
  const { pack, far, cx, cz } = env, X = cx * CHUNK, Z = cz * CHUNK, cs = pack ? pack.region.tstep : 62.5, cn = CHUNK / cs, cw = cn + 3, C = new Float32Array(cw * cw);
  if (pack) {
    const pw = pack.tn + 3, i0 = (X - pack.x0) / cs, j0 = (Z - pack.z0) / cs;
    for (let j = 0; j < cw; j++) for (let i = 0; i < cw; i++) C[j * cw + i] = pack.heights[(j0 + j) * pw + i0 + i];
  } else for (let j = 0; j < cw; j++) for (let i = 0; i < cw; i++) C[j * cw + i] = far.at(X + (i - 1) * cs, Z + (j - 1) * cs);
  const k = sub || Math.round(cs / 7.8125), n = cn * k, step = cs / k, PAD = k > 1 ? 2 : 1, w = n + 1 + 2 * PAD;
  if (k === 1) return { n, w, step, H: C, pad: 1, at: (x: number, z: number) => gridHeight(C, cw, 0, cs, x + cs, z + cs) };
  // Catmull-Rom, rows first, then columns; one sample is extrapolated beyond the apron
  const T = new Float32Array(w * cw), H = new Float32Array(w * w), cub = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const line = (src: Float32Array, o: number, st: number, i: number) => { const f = (i - PAD) / k, c = Math.floor(f + 1e-6), t = Math.max(0, f - c), g = (q: number) => (q < 0 ? 2 * src[o] - src[o + st] : q > cw - 1 ? 2 * src[o + (cw - 1) * st] - src[o + (cw - 2) * st] : src[o + q * st]); return cub(g(c), g(c + 1), g(c + 2), g(c + 3), t); };
  for (let j = 0; j < cw; j++) for (let i = 0; i < w; i++) T[j * w + i] = line(C, j * cw, 1, i);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) H[j * w + i] = line(T, i, w, j);
  if (pack) level(H, w, step, PAD, pack, cx, cz, X, Z);
  return { n, w, step, H, pad: PAD, /* valid a little beyond the border too */ at: (x: number, z: number) => gridHeight(H, w, 0, step, x + PAD * step, z + PAD * step) };
}

/** Metres of slope between a road's level bed and the untouched hillside. */
const BANK = 14;
/** A road on a hillside is cut into it: across its width the ground takes the height of the middle of the road, beside it a bank leads back to the
 *  hillside. Along the road nothing changes. The roads of the chunks around count too, so chunks agree at their borders; at the border of a pack,
 *  whose neighbour may not be loaded, the bed fades out. */
function level(H: Float32Array, w: number, step: number, PAD: number, pack: Pack, cx: number, cz: number, X: number, Z: number) {
  const B = H.slice(), sum = new Float32Array(w * w), wt = new Float32Array(w * w), most = new Float32Array(w * w), size = pack.tn * pack.region.tstep;
  // the smooth hillside itself, straight from the survey points, so that it can be asked beyond this chunk
  const cs = pack.region.tstep, pw = pack.tn + 3, K = pack.heights, Ox = X - pack.x0, Oz = Z - pack.z0, top = pw - 1, cub = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const at = (x: number, z: number) => { const f = Math.min(top - 1, Math.max(0, (x + Ox) / cs + 1)), g = Math.min(top - 1, Math.max(0, (z + Oz) / cs + 1)), i = Math.floor(f), j = Math.floor(g), row = (v: number) => { const o = Math.min(top, Math.max(0, v)) * pw; return cub(K[o + Math.max(0, i - 1)], K[o + i], K[o + i + 1], K[o + Math.min(top, i + 2)], f - i); }; return cub(row(j - 1), row(j), row(j + 1), row(j + 2), g - j); };
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) for (const r of pack.chunks.get(cx + di + ',' + (cz + dj))?.roads ?? []) {
    if (r.cls > 7) continue; const hw = roadWidth(r.cls, r.oneway, r.link) / 2 + (r.cls <= 4 ? 2.6 : 1.4), R = hw + step * 0.75, far = R + BANK, P = r.pts, ox = di * CHUNK, oz = dj * CHUNK;
    for (let i = 0; i + 3 < P.length; i += 2) {
      if (r.bridge && r.bridge[i / 2] && r.bridge[i / 2 + 1]) continue; const ax = P[i] + ox, az = P[i + 1] + oz, bx = P[i + 2] + ox - ax, bz = P[i + 3] + oz - az, l2 = bx * bx + bz * bz; if (l2 < 1e-4) continue;
      const u0 = Math.max(0, Math.ceil((Math.min(ax, ax + bx) - far) / step + PAD)), u1 = Math.min(w - 1, Math.floor((Math.max(ax, ax + bx) + far) / step + PAD)), v0 = Math.max(0, Math.ceil((Math.min(az, az + bz) - far) / step + PAD)), v1 = Math.min(w - 1, Math.floor((Math.max(az, az + bz) + far) / step + PAD));
      for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
        const x = (u - PAD) * step, z = (v - PAD) * step, t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / l2)), qx = ax + bx * t, qz = az + bz * t, d = Math.hypot(x - qx, z - qz); if (d >= far) continue;
        const e = Math.max(0, d - hw), k = Math.max(0, 1 - Math.max(0, d - R) / BANK), g = k * k * (3 - 2 * k), m = g / (0.02 + e * e * e * 0.05 + d * d * 0.0004), q = v * w + u;
        sum[q] += m * at(qx, qz); wt[q] += m; if (g > most[q]) most[q] = g;
      }
    }
  }
  for (let v = 0; v < w; v++) for (let u = 0; u < w; u++) { const q = v * w + u; if (!wt[q]) continue; const x = X + (u - PAD) * step - pack.x0, z = Z + (v - PAD) * step - pack.z0, edge = Math.min(1, Math.max(0, Math.min(x, z, size - x, size - z) / 40)); H[q] = B[q] + (sum[q] / wt[q] - B[q]) * most[q] * edge; }
}

export function buildChunk(env: Env, o: MeshOpts): ChunkMesh {
  const t0 = performance.now(), { cx, cz, pack, far } = env, T = terrainOf(env, o.lod ? 1 : 0), { n, w, step, H, at, pad } = T;
  const src = pack?.chunks.get(cx + ',' + cz), roads = src?.roads ?? [], near = o.lod === 0;
  // ---------------------------------------------------------------- terrain mesh with skirts
  const V = (n + 1) * (n + 1), sk = 4 * (n + 1), pos = new Float32Array((V + sk) * 3), nor = new Int8Array((V + sk) * 4), idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const k = (j + pad) * w + i + pad, v = j * (n + 1) + i;
    pos[v * 3] = i * step; pos[v * 3 + 1] = H[k]; pos[v * 3 + 2] = j * step;
    const dx = (H[k - 1] - H[k + 1]) / (2 * step), dz = (H[k - w] - H[k + w]) / (2 * step), l = 127 / Math.hypot(dx, 1, dz);
    nor[v * 4] = dx * l; nor[v * 4 + 1] = l; nor[v * 4 + 2] = dz * l;
  }
  // Flat ground gets large blocks, curved ground small ones. A block is a fan around its middle that takes in every corner its
  // neighbours put on its border, so blocks of different size meet without cracks. Heights for driving stay on the full grid.
  { const leaf: number[] = [], used = new Uint8Array(V), Y = (i: number, j: number) => pos[(j * (n + 1) + i) * 3 + 1], top = n >= 32 ? 8 : 1;
    const flat = (i: number, j: number, q: number) => { const a = Y(i, j), b = Y(i + q, j), c = Y(i, j + q), d = Y(i + q, j + q); for (let v = 0; v <= q; v++) for (let u = 0; u <= q; u++) { const s = u / q, t = v / q; if (Math.abs((a + (b - a) * s) * (1 - t) + (c + (d - c) * s) * t - Y(i + u, j + v)) > 0.02) return false; } return Math.abs(a + d - b - c) < 0.08; };
    const split = (i: number, j: number, q: number) => { if (q > 1 && !flat(i, j, q)) { const e = q / 2; split(i, j, e); split(i + e, j, e); split(i, j + e, e); split(i + e, j + e, e); return; } leaf.push(i, j, q); for (const [u, v] of [[0, 0], [q, 0], [0, q], [q, q]]) used[(j + v) * (n + 1) + i + u] = 1; };
    for (let j = 0; j < n; j += top) for (let i = 0; i < n; i += top) split(i, j, top);
    for (let k = 0; k <= n; k++) used[k] = used[n * (n + 1) + k] = used[k * (n + 1)] = used[k * (n + 1) + n] = 1;   // the skirt uses every border point
    for (let l = 0; l < leaf.length; l += 3) {
      const i = leaf[l], j = leaf[l + 1], q = leaf[l + 2], a = j * (n + 1) + i; if (q === 1) { idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); continue; }
      const ring: number[] = [], put = (v: number) => { if (used[v]) ring.push(v); }; for (let k = 0; k < q; k++) put(a + k * (n + 1)); for (let k = 0; k < q; k++) put(a + q * (n + 1) + k); for (let k = 0; k < q; k++) put(a + (q - k) * (n + 1) + q); for (let k = 0; k < q; k++) put(a + q - k);
      if (ring.length === 4) idx.push(ring[0], ring[1], ring[3], ring[3], ring[1], ring[2]); else { const m = a + (q / 2) * (n + 2); for (let k = 0; k < ring.length; k++) idx.push(m, ring[k], ring[(k + 1) % ring.length]); }
    } }
  let s = V;
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i <= n; i++) {
      const v = side === 0 ? i : side === 1 ? n * (n + 1) + i : side === 2 ? i * (n + 1) : i * (n + 1) + n;
      pos.set([pos[v * 3], pos[v * 3 + 1] - 9, pos[v * 3 + 2]], (s + i) * 3); nor.set(nor.subarray(v * 4, v * 4 + 4), (s + i) * 4);
      if (i < n) { const v2 = v + (side < 2 ? 1 : n + 1); if (side === 0 || side === 3) idx.push(v, v2, s + i, v2, s + i + 1, s + i); else idx.push(v, s + i, v2, v2, s + i, s + i + 1); }
    }
    s += n + 1;
  }
  const h = new Float32Array((n + 1) * (n + 1)); for (let v = 0; v < V; v++) h[v] = pos[v * 3 + 1];

  // ---------------------------------------------------------------- roads
  const road = new Mesh(), walk = new Mesh(), conc = new Mesh(), decks: number[] = [], ed: number[] = [], props: number[] = [], boards: BoardAt[] = [], real = (env.infra?.items ?? []).filter((q) => q.kind === K.lamp), glow: number[] = [], rng = new Rng((cx * 73856093) ^ (cz * 19349663));
  const lines: { r: Road; p: number[]; hw: number }[] = [];
  const quad = (m: Mesh, a: number[], b: number[], c: number[], d: number[], nx: number, ny: number, nz: number, col: RGB) => {
    const k = m.n; m.pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) { m.nor.push(nx * 127, ny * 127, nz * 127, 0); m.col.push(...col, 255); }
    m.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const coverAt = (x: number, z: number) => {
    if (!pack) return far.coverAt(cx * CHUNK + x, cz * CHUNK + z);
    const cs = pack.region.cstep, i = Math.round((cx * CHUNK + x - pack.x0) / cs), j = Math.round((cz * CHUNK + z - pack.z0) / cs);
    return pack.cover[Math.min(pack.cn - 1, Math.max(0, j)) * pack.cn + Math.min(pack.cn - 1, Math.max(0, i))];
  };
  // which road covers each 2 m cell, so kerbs are not drawn where carriageways run into each other
  const GC = CHUNK / 2, plan = new Uint16Array(GC * GC), own = near ? plan : null, rows: number[] = [];
  roads.forEach((r, id) => { const hw = roadWidth(r.cls, r.oneway, r.link) / 2, P = r.pts; for (let i = 0; i + 3 < P.length; i += 2) { const dx = P[i + 2] - P[i], dz = P[i + 3] - P[i + 1], L = Math.hypot(dx, dz) || 1, k = Math.ceil(L / 1.6); for (let c = 0; c <= k; c++) for (let o = -hw; o <= hw + 0.01; o += Math.min(1.6, hw)) { const u = (P[i] + (dx * c) / k - (dz / L) * o) / 2 | 0, v = (P[i + 1] + (dz * c) / k + (dx / L) * o) / 2 | 0; if (u < 0 || v < 0 || u >= GC || v >= GC) continue; const q = v * GC + u; plan[q] = plan[q] === 0 || plan[q] === id + 1 ? id + 1 : 65535; } } });
  // a lamp must not stand in a sign or hide a board or a light from the drivers it is for
  const posts = (env.infra?.items ?? []).filter((q) => q.kind === K.sign || q.kind === K.signal || q.kind === K.stop), clearView = (x: number, z: number) => !posts.some((q) => Math.hypot(q.x - x, q.z - z) < 3) && !(env.infra?.boards ?? []).some((q) => { const dx = q.x - x, dz = q.z - z, f = dx * Math.sin(q.yaw) - dz * Math.cos(q.yaw), s = dx * Math.cos(q.yaw) + dz * Math.sin(q.yaw); return f > -3 && f < 45 && Math.abs(s) < 3.5; });
  let rid = 0;
  for (const r of roads) {
    rid++; const kerb = (x: number, z: number) => { if (!own) return 0; const u = x / 2 | 0, v = z / 2 | 0; if (u < 0 || v < 0 || u >= GC || v >= GC) return 1; const q = own[v * GC + u]; return q === 0 || q === rid ? 1 : 0; };
    const hw = roadWidth(r.cls, r.oneway, r.link) / 2, lanes = roadLanes(r.cls, r.oneway, r.link), P = r.pts, m = P.length / 2;
    // resample so the strip follows the terrain
    const q: number[] = [], qd: number[] = [], qb: number[] = [], qs: number[] = []; let S = 0; const st = near ? 6 : step * 0.7;
    for (let i = 0; i < m - 1; i++) {
      const x0 = P[i * 2], z0 = P[i * 2 + 1], x1 = P[i * 2 + 2], z1 = P[i * 2 + 3], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.02) continue;
      const k = Math.max(1, Math.ceil(L / st)), ax = (x1 - x0) / L, az = (z1 - z0) / L, prof = (c: number) => { const x = x0 + ((x1 - x0) * c) / k, z = z0 + ((z1 - z0) * c) / k, o = hw + 1; return [at(x, z), at(x - az * o, z + ax * o), at(x + az * o, z - ax * o), kerb(x - az * o, z + ax * o) * 9, kerb(x + az * o, z - ax * o) * 9]; };
      let from = 0; const R = near && k > 1 ? Array.from({ length: k + 1 }, (_, c) => prof(c)) : null, straight = (a: number, b: number) => { for (let c = a + 1; c < b; c++) for (let e = 0; e < 5; e++) if (Math.abs(R![a][e] + ((R![b][e] - R![a][e]) * (c - a)) / (b - a) - R![c][e]) > 0.02) return false; return true; };
      for (let c = 0; c < k; c++) { if (c && R) { if (c + 1 - from <= 4 && straight(from, c + 1)) continue; from = c; }   // rows only where the ground bends or a kerb begins
        const t = c / k; q.push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); qs.push(S + L * t); qd.push(r.deck ? r.deck[i] + (r.deck[i + 1] - r.deck[i]) * t : 0); qb.push(r.bridge && r.bridge[i] && r.bridge[i + 1] ? 1 : 0); }
      S += L;
    }
    if (!q.length) continue;
    q.push(P[m * 2 - 2], P[m * 2 - 1]); qs.push(S); qd.push(r.deck ? r.deck[m - 1] : 0); qb.push(qb[qb.length - 1]);
    lines.push({ r, p: q.slice(), hw });
    // pieces cut at a chunk border overlap slightly so no seam shows
    const ext = (i: number, j: number) => { if (!edge0(q[i * 2]) && !edge0(q[i * 2 + 1])) return; const dx = q[i * 2] - q[j * 2], dz = q[i * 2 + 1] - q[j * 2 + 1], l = Math.hypot(dx, dz) || 1; q[i * 2] += (dx / l) * 0.8; q[i * 2 + 1] += (dz / l) * 0.8; };
    if (q.length >= 4) { ext(0, 1); ext(q.length / 2 - 1, q.length / 2 - 2); }
    const N = q.length / 2, urban = !r.unpaved && r.cls >= 1 && r.cls <= 6 && !r.link && [1, 8, 2].includes(coverAt(q[N - (N % 2)] ?? q[0], q[N - (N % 2) + 1] ?? q[1]));
    let sinceTree = 5, treeSide = 1; let lastRow = 0; let lastW = 0; const sw = hw + (r.cls <= 4 ? 2.6 : 1.4); let pl: number[] | null = null, pr: number[] | null = null, py = 0, sinceLamp = 12;
    for (let i = 0; i < N; i++) {
      const x = q[i * 2], z = q[i * 2 + 1];
      let dx0 = 0, dz0 = 0, dx1 = 0, dz1 = 0;
      if (i > 0) { dx0 = x - q[i * 2 - 2]; dz0 = z - q[i * 2 - 1]; const l = Math.hypot(dx0, dz0) || 1; dx0 /= l; dz0 /= l; }
      if (i < N - 1) { dx1 = q[i * 2 + 2] - x; dz1 = q[i * 2 + 3] - z; const l = Math.hypot(dx1, dz1) || 1; dx1 /= l; dz1 /= l; }
      if (i === 0) { dx0 = dx1; dz0 = dz1; } if (i === N - 1) { dx1 = dx0; dz1 = dz0; }
      let tx = dx0 + dx1, tz = dz0 + dz1; const tl = Math.hypot(tx, tz); if (tl < 0.2) { tx = dx1; tz = dz1; } else { tx /= tl; tz /= tl; }
      const mit = Math.min(1.8, 1 / Math.max(0.3, tx * dx1 + tz * dz1)), rx = -tz * mit, rz = tx * mit;   // right-hand normal
      const d = qd[i], yc = at(x, z), f = Math.min(1, d), lift = 0.09;
      const y = (off: number) => { const g = at(x + rx * off, z + rz * off); return g + (yc - g) * f + d + lift; };
      const L = [x - rx * hw, y(-hw), z - rz * hw], Rr = [x + rx * hw, y(hw), z + rz * hw];
      const mid = near && hw > 2.5; road.pos.push(...L); if (mid) road.pos.push(x, y(0), z); road.pos.push(...Rr); for (const u of mid ? [-hw, 0, hw] : [-hw, hw]) road.a4.push(u, qs[i], hw, r.unpaved ? -1 : lanes);
      const e0 = r.j0 ? qs[i] : 1e3, e1 = r.j1 ? S - qs[i] : 1e3, fl = (r.oneway ? 1 : 0) + (r.cls <= 1 ? 4 : 0) + (r.cls >= 6 || r.link ? 8 : 0) + (urban && near ? 16 : 0);
      { const kl = kerb(x - rx * (hw + 1), z - rz * (hw + 1)), kr = kerb(x + rx * (hw + 1), z + rz * (hw + 1)); road.ends.push(e0, e1, fl, kl); if (mid) road.ends.push(e0, e1, fl, (kl + kr) / 2); road.ends.push(e0, e1, fl, kr); }
      { const m2 = mid ? 3 : 2, b = road.n - m2; if (i) for (let q = 0, a = lastRow; q < m2 - 1; q++) road.idx.push(a + q, a + q + 1, b + q, a + q + 1, b + q + 1, b + q); lastRow = b; }
      if (near && urban) {
        for (const u of [-sw, -hw, hw, sw]) { walk.pos.push(x + rx * u, y(u) - 0.03, z + rz * u); walk.a4.push(u, qs[i], sw, 0); }
        { const b = walk.n - 4, a = lastW; if (i) for (let q = 0; q < 3; q++) walk.idx.push(a + q, a + q + 1, b + q, a + q + 1, b + q + 1, b + q); lastW = b; }
      }
      if (urban && r.cls <= 5) { // where a row of street trees could stand: along the outer edge of the pavement, in turns left and right
        sinceTree += i ? qs[i] - qs[i - 1] : 0;
        if (sinceTree > 8.5 && e0 > 15 && e1 > 15 && d < 0.05) { sinceTree = 0; treeSide = -treeSide; const o_ = treeSide * (hw + (r.cls <= 4 ? 2.2 : 1.5)), px = x + rx * o_, pz = z + rz * o_, on = px > 0 && pz > 0 && px < CHUNK && pz < CHUNK ? plan[(pz / 2 | 0) * GC + (px / 2 | 0)] : 0; if ((on === 0 || on === rid) && clearView(px, pz) && !real.some((q) => Math.hypot(q.x - px, q.z - pz) < 2.5)) rows.push(px, pz, r.pts.length * 7 + Math.round(r.pts[0])); }
      }
      if (urban) {
        const gap = i ? qs[i] - qs[i - 1] : 0; sinceLamp += gap;
        if (r.cls <= 5 && sinceLamp > 27 && x > 12 && z > 12 && x < CHUNK - 12 && z < CHUNK - 12 && e0 > 9 && e1 > 9 && d < 0.3) {
          sinceLamp = 0; const side = r.oneway ? 1 : (i & 1) ? 1 : -1;
          const px = x + rx * side * (hw + 0.8), pz = z + rz * side * (hw + 0.8), on = own ? own[(pz / 2 | 0) * GC + (px / 2 | 0)] : 0;
          // a made-up lamp gives way to a mapped one, to another carriageway and to a station
          if ((!own || on === 0 || on === rid) && !real.some((q) => Math.hypot(q.x - px, q.z - pz) < 22) && clearView(px, pz) && !stationsNear(x + cx * CHUNK, z + cz * CHUNK, 40).some((q) => onPad(q, px + cx * CHUNK, pz + cz * CHUNK, 0.5))) {
            glow.push(x + rx * side * (hw - 1.4), y(side * hw) + 8.2, z + rz * side * (hw - 1.4)); if (o.lamps) { props.push(K.lamp, px, y(side * hw), pz, Math.atan2(side * rx, -side * rz), 0, 0); ed.push(px - 0.05, pz, px + 0.05, pz, y(side * hw) + 4); }
          }
        }
      }
      if (i && (d > 0.02 || qd[i - 1] > 0.02)) decks.push(q[i * 2 - 2], q[i * 2 - 1], py, x, z, yc + d, hw + 0.3);
      if (i && pl && pr && d > 0.3 && qd[i - 1] > 0.3) {
        const br = qb[i - 1], col: RGB = br ? [176, 172, 164] : [158, 150, 136], jn = Math.min(e0, e1) < 14;
        for (const [a, b, sg] of [[pl, L, -1], [pr, Rr, 1]] as [number[], number[], number][]) {
          const lo = (p: number[]) => (br ? p[1] - 1.1 : at(p[0], p[2]) - 0.4), nx = rx / mit * sg, nz = rz / mit * sg;
          const A = [a[0], lo(a), a[2]], B = [b[0], lo(b), b[2]];
          sg > 0 ? quad(conc, a, A, B, b, nx, 0, nz, col) : quad(conc, b, B, A, a, nx, 0, nz, col);
          if (!jn && d > 1.2) { // parapet, both faces
            const a1 = [a[0], a[1] + 0.8, a[2]], b1 = [b[0], b[1] + 0.8, b[2]];
            quad(conc, a1, a, b, b1, nx, 0, nz, [196, 192, 184]); quad(conc, b1, b, a, a1, -nx, 0, -nz, [188, 184, 176]);
          }
        }
        if (br) {
          quad(conc, [pl[0], pl[1] - 1.1, pl[2]], [L[0], L[1] - 1.1, L[2]], [Rr[0], Rr[1] - 1.1, Rr[2]], [pr[0], pr[1] - 1.1, pr[2]], 0, -1, 0, [120, 118, 114]);
          if (d > 2.5 && Math.floor(qs[i] / 26) !== Math.floor(qs[i - 1] / 26)) for (const k of [-0.55, 0.55]) {
            const px = x + rx * hw * k, pz = z + rz * hw * k, b = at(px, pz) - 0.5, t = yc + d - 1, e = 0.55, c = [[-e, -e], [e, -e], [e, e], [-e, e]];
            for (let g = 0; g < 4; g++) { const u = c[g], v = c[(g + 1) % 4]; quad(conc, [px + u[0], t, pz + u[1]], [px + v[0], t, pz + v[1]], [px + v[0], b, pz + v[1]], [px + u[0], b, pz + u[1]], g === 1 ? 1 : g === 3 ? -1 : 0, 0, g === 2 ? 1 : g === 0 ? -1 : 0, [168, 164, 156]); }
          }
        }
      }
      pl = L; pr = Rr; py = yc + d;
      // round caps fill the wedge gaps at junctions and at chunk borders
      const cutEnd = (i === 0 && !r.j0) || (i === N - 1 && !r.j1) ? edge0(P[i ? m * 2 - 2 : 0]) || edge0(P[i ? m * 2 - 1 : 1]) : false;
      const jEnd = (i === 0 && r.j0) || (i === N - 1 && r.j1);
      if (cutEnd || jEnd) for (const [M, w, l] of near && urban ? [[walk, sw, 0.035], [road, hw, jEnd ? 0.088 : 0.075]] as const : [[road, hw, jEnd ? 0.088 : 0.075]] as const) {
        const sgn = i === 0 ? -1 : 1, RN = near ? 2 : 1, KN = near ? 6 : 5, c0 = M.n, ln = M === road ? (r.unpaved ? -1 : lanes) : 0; M.pos.push(x, yc + d + l, z); M.a4.push(0, qs[i], w, ln); if (M === road) road.ends.push(0, 0, fl, 0);
        for (let ring = 1; ring <= RN; ring++) for (let k = 0; k <= KN; k++) {
          const a = -Math.PI / 2 + (Math.PI * k) / KN, R = (w * ring) / RN, c = Math.cos(a) * R * sgn, u = Math.sin(a) * R, X = x + tx * c - tz * u, Z = z + tz * c + tx * u, g = at(X, Z), v = c0 + 1 + (ring - 1) * (KN + 1) + k;
          M.pos.push(X, g + (yc - g) * f + d + l, Z); M.a4.push(u * 0.9, qs[i], w, ln); if (M === road) road.ends.push(0, 0, fl, 0); if (!k) continue;
          const T = ring === 1 ? [c0, v - 1, v] : [v - KN - 2, v - 1, v, v - KN - 2, v, v - KN - 1]; for (let q = 0; q < T.length; q += 3) sgn < 0 ? M.idx.push(T[q], T[q + 1], T[q + 2]) : M.idx.push(T[q], T[q + 2], T[q + 1]);
        }
      }
    }
  }

  // ---------------------------------------------------------------- baked shade (alpha) and occupancy
  const TN = o.texN, occ = new Uint8Array(TN * TN), shade = new Float32Array(TN * TN), px = (TN - 1) / CHUNK, am = new Uint8Array(LN * LN), pl = (LN - 1) / CHUNK;
  const fill = (P: ArrayLike<number>, a: number, m: number, dx: number, dz: number, bit: number, occ_ = occ, TN_ = TN, px_ = px) => {
    let z0 = Infinity, z1 = -Infinity; for (let i = 0; i < m; i++) { const z = (P[(a + i) * 2 + 1] + dz) * px_; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const xs: number[] = [];
    for (let y = Math.max(0, Math.ceil(z0 - 0.5)); y <= Math.min(TN_ - 1, Math.floor(z1 + 0.5)); y++) {
      xs.length = 0; const yy = Math.min(z1 - 1e-4, Math.max(z0 + 1e-4, y));
      for (let i = 0, j = m - 1; i < m; j = i++) { const ya = (P[(a + j) * 2 + 1] + dz) * px_, yb = (P[(a + i) * 2 + 1] + dz) * px_; if ((ya > yy) !== (yb > yy)) { const xa = (P[(a + j) * 2] + dx) * px_, xb = (P[(a + i) * 2] + dx) * px_; xs.push(xa + ((yy - ya) / (yb - ya)) * (xb - xa)); } }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.round(xs[k])); x <= Math.min(TN_ - 1, Math.round(xs[k + 1])); x++) occ_[y * TN_ + x] |= bit;
    }
  };
  const abs0 = env.pack?.region.key === 'a', sx = -SUN[0] / SUN[1], sz = -SUN[2] / SUN[1], tmp = new Float32Array(8), early = (P: ArrayLike<number>, a: number, m: number, dx: number, dz: number) => fill(P, a, m, dx, dz, 1, am, LN, pl);   // morning: the same sun height from the east, so the shadow is mirrored
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const c = di || dj ? env.neighbour(cx + di, cz + dj) : src; if (!c) continue;
    const B = c.bld, ox = di * CHUNK, oz = dj * CHUNK;
    for (let b = 0; b < B.n; b++) {
      const a = B.start[b], m = B.start[b + 1] - a, L = Math.min(55, B.h[b] > 13 && c === src && abs0 && inOld(B.pts[a * 2] + cx * CHUNK, B.pts[a * 2 + 1] + cz * CHUNK) ? 11 : B.h[b]), x = B.pts[a * 2] + ox, z = B.pts[a * 2 + 1] + oz;
      if ((di || dj) && (x < -90 || z < -90 || x > CHUNK + 90 || z > CHUNK + 90)) continue;
      const ex = sx * L, ez = sz * L; fill(B.pts, a, m, ox, oz, 3); fill(B.pts, a, m, ox + ex, oz + ez, 1); early(B.pts, a, m, ox, oz); early(B.pts, a, m, ox - ex, oz + ez);
      for (let i = 0, j = m - 1; i < m; j = i++) {
        const x0 = B.pts[(a + j) * 2] + ox, z0 = B.pts[(a + j) * 2 + 1] + oz, x1 = B.pts[(a + i) * 2] + ox, z1 = B.pts[(a + i) * 2 + 1] + oz;
        tmp.set([x0, z0, x1, z1, x1 + ex, z1 + ez, x0 + ex, z0 + ez]); fill(tmp, 0, 4, 0, 0, 1); tmp[4] = x1 - ex; tmp[6] = x0 - ex; early(tmp, 0, 4, 0, 0);
      }
    }
  }
  // the made-up houses throw their shadow like all others
  const made = src && pack ? infill({ cx, cz, src, next: (a, b) => pack.chunks.get(cx + a + ',' + (cz + b)), infra: env.infra ?? null, cover: coverAt, at, old: (x, z) => abs0 && inOld(x, z) }) : { lots: [], cars: [] };
  for (let i = 0; i < made.lots.length; i += LOT) {
    const Q = corners(made.lots, i), L = Math.min(55, made.lots[i + 5]), ex = sx * L, ez = sz * L; fill(Q, 0, 4, 0, 0, 3); fill(Q, 0, 4, ex, ez, 1); early(Q, 0, 4, 0, 0); early(Q, 0, 4, -ex, ez);
    for (let q = 0, j = 3; q < 4; j = q++) { tmp.set([Q[j * 2], Q[j * 2 + 1], Q[q * 2], Q[q * 2 + 1], Q[q * 2] + ex, Q[q * 2 + 1] + ez, Q[j * 2] + ex, Q[j * 2 + 1] + ez]); fill(tmp, 0, 4, 0, 0, 1); tmp[4] = Q[q * 2] - ex; tmp[6] = Q[j * 2] - ex; early(tmp, 0, 4, 0, 0); if (near) ed.push(Q[j * 2], Q[j * 2 + 1], Q[q * 2], Q[q * 2 + 1], made.lots[i + 1] + made.lots[i + 5]); }
  }
  for (let i = 0; near && i < made.cars.length; i += STAND) { const Q = around(made.cars, i); fill(Q, 0, 4, 0, 0, 17); for (let q = 0, j = 3; q < 4; j = q++) ed.push(Q[j * 2], Q[j * 2 + 1], Q[q * 2], Q[q * 2 + 1], made.cars[i + 1] + 1.4); }
  for (let i = 0; i < shade.length; i++) shade[i] = occ[i] & 1;
  for (let pass = 0; pass < 2; pass++) { // separable blur: soft edges and contact darkening
    const g = shade.slice();
    for (let y = 0; y < TN; y++) for (let x = 0; x < TN; x++) { const k = y * TN + x; shade[k] = pass ? (g[Math.max(0, y - 1) * TN + x] + 2 * g[k] + g[Math.min(TN - 1, y + 1) * TN + x]) / 4 : (g[k - (x > 0 ? 1 : 0)] + 2 * g[k] + g[k + (x < TN - 1 ? 1 : 0)]) / 4; }
  }
  for (const { p, hw } of lines) for (let i = 0; i < p.length - 2; i += 2) { // road occupancy for props
    const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), k = Math.max(1, Math.ceil(L * px)), R = Math.ceil((hw + 1.2) * px);
    for (let c = 0; c <= k; c++) { const x = Math.round((p[i] + ((p[i + 2] - p[i]) * c) / k) * px), y = Math.round((p[i + 1] + ((p[i + 3] - p[i + 1]) * c) / k) * px); for (let v = Math.max(0, y - R); v <= Math.min(TN - 1, y + R); v++) for (let u = Math.max(0, x - R); u <= Math.min(TN - 1, x + R); u++) occ[v * TN + u] |= 4; }
  }
  // paving reaches from the pavement to the house fronts along town streets
  const pave = new Float32Array(near ? TN * TN : 0); if (near) for (const { r, p, hw } of lines) if (r.cls >= 1 && r.cls <= 6 && !r.link && !r.unpaved) for (let i = 0; i < p.length - 2; i += 2) {
    if (![1, 8].includes(coverAt(p[i], p[i + 1]))) continue; const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), k = Math.max(1, Math.ceil(L * px)), W = (hw + (r.cls <= 4 ? 11 : 6)) * px, R = Math.ceil(W);
    for (let c = 0; c <= k; c++) { const X = (p[i] + ((p[i + 2] - p[i]) * c) / k) * px, Y = (p[i + 1] + ((p[i + 3] - p[i + 1]) * c) / k) * px; for (let v = Math.max(0, Math.round(Y) - R); v <= Math.min(TN - 1, Math.round(Y) + R); v++) for (let u = Math.max(0, Math.round(X) - R); u <= Math.min(TN - 1, Math.round(X) + R); u++) { const q = Math.min(1, W - Math.hypot(u - X, v - Y)); if (q > pave[v * TN + u]) pave[v * TN + u] = q; } }
  }
  // the Old City is paved from wall to wall
  if (near && env.pack?.region.key === 'a' && cx >= -4 && cx <= -3 && cz >= 6 && cz <= 8) for (let y = 0; y < TN; y++) for (let x = 0; x < TN; x++) if (inOld(cx * CHUNK + x / px, cz * CHUNK + y / px)) pave[y * TN + x] = Math.max(pave[y * TN + x], 0.88);
  if (near && env.pack?.region.key === 'a') for (let i = 0; i < WALLS.length; i += 5) { const L = Math.hypot(WALLS[i + 2] - WALLS[i], WALLS[i + 3] - WALLS[i + 1]); for (let q = 0; q <= L; q++) { const x = Math.round((WALLS[i] + ((WALLS[i + 2] - WALLS[i]) * q) / L - cx * CHUNK) * px), y = Math.round((WALLS[i + 1] + ((WALLS[i + 3] - WALLS[i + 1]) * q) / L - cz * CHUNK) * px), R = Math.ceil(1.6 * px); for (let v = Math.max(0, y - R); v <= Math.min(TN - 1, y + R); v++) for (let u = Math.max(0, x - R); u <= Math.min(TN - 1, x + R); u++) occ[v * TN + u] |= 4; } } // no trees in the walls
  if (env.infra) infrastructure(env.infra);
  const tex = new Uint8Array(TN * TN * 4), cs = pack ? pack.region.cstep : 62.5, cm = CHUNK / cs, cg = new Uint8Array((cm + 1) ** 2);
  for (let j = 0; j <= cm; j++) for (let i = 0; i <= cm; i++) cg[j * (cm + 1) + i] = coverAt(i * cs, j * cs);
  for (let y = 0; y < TN; y++) for (let x = 0; x < TN; x++) {
    const wx = Math.round(cx * CHUNK + x / px), wz = Math.round(cz * CHUNK + y / px);
    const fx = Math.min(cm - 1e-4, (x / (TN - 1)) * cm), fy = Math.min(cm - 1e-4, (y / (TN - 1)) * cm), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * (cm + 1) + i;
    const A = COVER[cg[k]], B = COVER[cg[k + 1]], C = COVER[cg[k + cm + 1]], D = COVER[cg[k + cm + 2]], n1 = hash(wx, wz), n2 = Math.sin(wx * 0.021 + Math.sin(wz * 0.017) * 2) * Math.sin(wz * 0.019 + Math.sin(wx * 0.013) * 2), g = 0.93 + n1 * 0.1 + n2 * 0.06, t = (y * TN + x) * 4;
    for (let c = 0; c < 3; c++) tex[t + c] = Math.min(255, ((A[c] * (1 - u) + B[c] * u) * (1 - v) + (C[c] * (1 - u) + D[c] * u) * v) * g);
    if (near && pave[y * TN + x] > 0) { const q = pave[y * TN + x], v = g * 0.5 + 0.5; tex[t] += (150 * v - tex[t]) * q; tex[t + 1] += (146 * v - tex[t + 1]) * q; tex[t + 2] += (140 * v - tex[t + 2]) * q; }
    if (occ[y * TN + x] & 8) { const v = 96 * g; tex[t] = v; tex[t + 1] = v; tex[t + 2] = v * 1.02; }
    tex[t + 3] = 255 - shade[y * TN + x] * 118;
  }

  const lit = new Uint8Array(LN * LN * 2); for (let y = 0; y < LN; y++) for (let x = 0; x < LN; x++) { let v = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) v += am[Math.min(LN - 1, Math.max(0, y + b)) * LN + Math.min(LN - 1, Math.max(0, x + a))] * (a || b ? 1 : 4); lit[(y * LN + x) * 2 + 1] = (v / 12) * 255; }
  if (glow.length) {
    const q = (LN - 1) / CHUNK, R = 17;
    for (let i = 0; i < glow.length; i += 3) for (let v = Math.max(0, Math.ceil((glow[i + 2] - R) * q)); v <= Math.min(LN - 1, (glow[i + 2] + R) * q); v++) for (let u = Math.max(0, Math.ceil((glow[i] - R) * q)); u <= Math.min(LN - 1, (glow[i] + R) * q); u++) { const d = Math.hypot(u / q - glow[i], v / q - glow[i + 2]) / R; if (d < 1) lit[(v * LN + u) * 2] = Math.min(255, lit[(v * LN + u) * 2] + 215 * (1 - d) * (1 - d) * (1 + 2 * d)); }
  }

  /** light of a shop window on the pavement in front of it */
  const spill = (x: number, z: number) => { const q = (LN - 1) / CHUNK, R = 7; for (let v = Math.max(0, Math.ceil((z - R) * q)); v <= Math.min(LN - 1, (z + R) * q); v++) for (let u = Math.max(0, Math.ceil((x - R) * q)); u <= Math.min(LN - 1, (x + R) * q); u++) { const d = Math.hypot(u / q - x, v / q - z) / R, i = (v * LN + u) * 2; if (d < 1) lit[i] = Math.max(lit[i], Math.min(150, lit[i] + 60 * (1 - d))); } };

  // ---------------------------------------------------------------- buildings
  for (const e of EXTRA) { const [x, z] = toWorld(e.lon, e.lat), X = x - cx * CHUNK, Z = z - cz * CHUNK, f = FOOT[e.kind]; if (near && X >= 0 && Z >= 0 && X < CHUNK && Z < CHUNK) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, b = a + Math.PI / 4; ed.push(X + Math.cos(a) * f, Z + Math.sin(a) * f, X + Math.cos(b) * f, Z + Math.sin(b) * f, at(X, Z) + 8); } }
  if (near && env.pack?.region.key === 'a') for (let i = 0; i < WALLS.length; i += 5) { const [x0, z0, x1, z1] = [WALLS[i] - cx * CHUNK, WALLS[i + 1] - cz * CHUNK, WALLS[i + 2] - cx * CHUNK, WALLS[i + 3] - cz * CHUNK]; if (Math.max(x0, x1) >= 0 && Math.max(z0, z1) >= 0 && Math.min(x0, x1) < CHUNK && Math.min(z0, z1) < CHUNK) ed.push(x0, z0, x1, z1, Math.max(at(x0, z0), at(x1, z1)) + WALLS[i + 4]); }
  const bm = new Mesh(), B = src?.bld;
  if (B) for (let b = 0; b < B.n; b++) {
    const code = B.code[b], s0 = code & 15, hip = (code >> 4) & 3, tint = code >> 6, a = B.start[b], m = B.start[b + 1] - a, P = B.pts.subarray(a * 2, (a + m) * 2), h0 = B.h[b];
    let y0 = Infinity, y1 = -Infinity, ar = 0, mx = 0, mz = 0;
    for (let i = 0, j = m - 1; i < m; j = i++) { const g = at(P[i * 2], P[i * 2 + 1]); if (g < y0) y0 = g; if (g > y1) y1 = g; ar += P[j * 2] * P[i * 2 + 1] - P[i * 2] * P[j * 2 + 1]; mx += P[i * 2] / m; mz += P[i * 2 + 1] / m; }
    const wx = cx * CHUNK + mx, wz = cz * CHUNK + mz, abs = env.pack?.region.key === 'a', site = abs && isSite(wx, wz, h0), old = abs && !site && inOld(wx, wz), st = old && s0 !== 3 ? 5 : s0, hh = old && h0 > 13 ? 8 + (tint % 4) * 1.5 : h0; if (abs && isIn(SPLIT, wx, wz, h0)) continue;
    const top = Math.max(y0 + hh, y1 + 2.2), sg = ar > 0 ? 1 : -1;
    for (let i = 0, j = m - 1; i < m; j = i++) ed.push(P[j * 2], P[j * 2 + 1], P[i * 2], P[i * 2 + 1], top);
    if (site) continue;       // has a model of its own (landmarkView.ts)
    if (!near && hh < 7 && Math.abs(ar) < 500) continue;       // mid LOD: small masses vanish into the ground tint
    const T4 = STYLE_TINT[st][tint & 3], vr = 0.92 + (tint >> 2) * 0.05, tc: RGB = [T4[0] * vr, T4[1] * vr, T4[2] * vr].map((v) => Math.min(255, v)) as RGB;
    const bricks = !old && (st === 3 || st === 9 || st === 6 || st === 4) && (tint * 7 + b) % 5 < 2;
    const own = 20 + ((tint * 53 + b * 37 + Math.round(Math.abs(ar))) >>> 0) % 230; // every house lights other windows
    let fh = 3.1; // height of a floor in the picture of the front
    const wall = (x0: number, z0: number, yb0: number, yt0: number, x1: number, z1: number, yb1: number, yt1: number, layer: number, u0: number, u1: number) => {
      let nx = (z1 - z0) * sg, nz = -(x1 - x0) * sg; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const k = bm.n;
      bm.pos.push(x0, yb0, z0, x1, yb1, z1, x1, yt1, z1, x0, yt0, z0);
      for (let c = 0; c < 4; c++) { bm.nor.push(nx * 127, 0, nz * 127, layer); const f = c < 2 ? 0.72 : 1; bm.col.push(tc[0] * f, tc[1] * f, tc[2] * f, bricks && layer < 16 ? 2 : own); }
      const v = fh * 4; bm.uv.push(u0, (yb0 - top) / v, u1, (yb1 - top) / v, u1, (yt1 - top) / v, u0, (yt0 - top) / v);
      sg > 0 ? bm.idx.push(k, k + 2, k + 1, k, k + 3, k + 2) : bm.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    /** what stands out from a shop front: the box of the sign (kind 10), or a striped awning over every fourth bay of the quiet ones (39). Pictures: see `facadeTexture` */
    const front = (X: number, Z: number, ux: number, uz: number, nx: number, nz: number, w: number, from: number, len: number, lay: number, u0: number, row: number, lo: number, hi: number) => {
      const Y = (v: number) => lo + (hi - lo) * v, P3 = (s: number, y: number, o: number) => [X + ux * s + nx * o, y, Z + uz * s + nz * o];
      const face = (s0: number, s1: number, ya: number, oa: number, yb: number, ob: number, n: number[], layer: number, uv: number[]) => { const k = bm.n; bm.pos.push(...P3(s0, ya, oa), ...P3(s1, ya, oa), ...P3(s1, yb, ob), ...P3(s0, yb, ob)); for (let c = 0; c < 4; c++) { bm.nor.push(n[0], n[1], n[2], layer); bm.col.push(0, 0, 0, 0); } bm.uv.push(...uv); (sg > 0) !== (n[3] < 0) ? bm.idx.push(k, k + 2, k + 1, k, k + 3, k + 2) : bm.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
      const plain = [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3], tex = (u: number, n: number, a: number, b: number) => [u / 4, (row + a) / 4, (u + n) / 4, (row + a) / 4, (u + n) / 4, (row + b) / 4, u / 4, (row + b) / 4];
      if (lay === 10) { const s0 = w * from + 0.12, s1 = w * (from + len) - 0.12, d = 0.24, a = Y(0.735), b = Y(0.945), e = 0.12 / w, q = tex(u0 + e, len - 2 * e, 0.735, 0.945); face(s0, s1, a, d, b, d, [nx * 127, 0, nz * 127, 1], 10, q); face(s0, s1, b, d, b, 0, [0, 127, 0, 1], 15, plain); face(s0, s1, a, 0, a, d, [0, -127, 0, 1], 15, plain); return; }
      for (let b = 0; b < len; b++) if (((u0 + b) & 3) === 1) { const s0 = w * (from + b + 0.06), s1 = w * (from + b + 0.94), a = Math.max(Y(0.7), hi - 1.3), t = Y(0.83) + 0.1, d = 1.05, q = tex(1.08, 0.84, 0.655, 0.79); if (a - Math.max(...[s0, s1].map((e) => at(X + ux * e + nx * d, Z + uz * e + nz * d))) < 2.3) continue; /* the ground rises in front */ face(s0, s1, a, d, t, 0.02, [nx * 60, 112, nz * 60, 1], 39, q); face(s0, s1, a, d, t, 0.02, [-nx * 60, -112, -nz * 60, -1], 15, plain); face(s0, s1, a - 0.24, d, a, d, [nx * 127, 0, nz * 127, 1], 39, tex(1.08, 0.84, 0.66, 0.7)); }
    };
    const roof = (Q: ArrayLike<number>, y: number, c: RGB, layer = 15) => {
      const k = bm.n; for (let i = 0; i < m; i++) { bm.pos.push(Q[i * 2], y, Q[i * 2 + 1]); bm.nor.push(0, 127, 0, layer); bm.col.push(c[0], c[1], c[2], 255); bm.uv.push(Q[i * 2] / 12, Q[i * 2 + 1] / 12); }
      const t = earclip(Q, m); for (let i = 0; i < t.length; i += 3) sg > 0 ? bm.idx.push(k + t[i], k + t[i + 2], k + t[i + 1]) : bm.idx.push(k + t[i], k + t[i + 1], k + t[i + 2]);
    };
    const lm = env.pack?.region.key === 'a' ? landmark(cx * CHUNK + mx, cz * CHUNK + mz) : '';
    if (lm === 'stadium' || lm === 'crystal') { // rings of the real outline: [outward scale, height]; the last ring is left open over a pitch, or closed
      const st2 = lm === 'stadium', H2 = st2 ? 46 : 26, RG = st2 ? [[0.97, 0], [1, 0.3], [1.02, 0.86], [0.98, 1], [0.66, 0.9], [0.63, 0.86], [0.42, 0.04]] : [[1, 0], [0.95, 0.35], [1.04, 0.75], [0.9, 1], [0.45, 1.12], [0.02, 1.16]], yb = y0 - 1;
      for (let k = 1; k < RG.length; k++) for (let i = 0, j = m - 1; i < m; j = i++) {
        const pt = (q: number, g: number[], z = 0) => [mx + (P[q * 2] - mx) * g[0], yb + g[1] * H2 + (!st2 && k < 5 && z ? (q % 2) * 3.2 : 0), mz + (P[q * 2 + 1] - mz) * g[0]], A = pt(j, RG[k - 1], k - 1), Cc = pt(i, RG[k - 1], k - 1), D = pt(i, RG[k], k), E = pt(j, RG[k], k), q = bm.n;
        const e1 = [Cc[0] - A[0], Cc[1] - A[1], Cc[2] - A[2]], e2 = [D[0] - A[0], D[1] - A[1], D[2] - A[2]]; let N = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = (Math.hypot(...N) || 1) * -sg; N = N.map((v) => (v / l) * 127);
        const col: RGB = st2 ? (k <= 3 ? (i % 2 ? [214, 224, 232] : [186, 202, 216]) : k <= 5 ? [232, 234, 236] : [52, 104, 158]) : i % 2 ? [222, 230, 238] : [176, 196, 214]; bm.pos.push(...A, ...Cc, ...D, ...E); for (let c = 0; c < 4; c++) { bm.nor.push(N[0], N[1], N[2], 15); bm.col.push(...col, 255); } bm.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        sg > 0 ? bm.idx.push(q, q + 2, q + 1, q, q + 3, q + 2) : bm.idx.push(q, q + 1, q + 2, q, q + 2, q + 3);
      }
      if (st2) roof(P.map((v, i) => (i % 2 ? mz + (v - mz) * 0.43 : mx + (v - mx) * 0.43)), yb + 2.2, [74, 128, 56]);
      continue;
    }
    /** which face of its kind this building has: texture layer (32 and up: see `building` in materials.ts) */
    const kin = (tint * 7 + m * 5 + Math.round(Math.abs(ar))) >>> 0, face = old || !near && st !== 6 && st !== 1 ? st : st === 0 ? [0, 32, 38, 0, 32][kin % 5] : st === 1 ? (kin % 5 < 2 ? 36 : 1) : st === 2 ? (kin % 3 ? 2 : 37) : st === 6 ? (hh > 17 ? [33, 6, 33, 33, 37][kin % 5] : [6, 33, 37][kin % 3]) : st, stacks = near && !old && hh > 9 && (face === 1 || face === 36 || ((face === 33 || face === 6) && kin % 4 > 0) || (face === 0 && kin % 3 === 0));
    const parapet = near && !hip && hh > 8 ? 0.7 : 0;
    // street level: shops and entrances under flats and offices, on ground that is level enough
    const shop = near && !hip && !old && face !== 37 && hh > 9 && y1 - y0 < 1.6 && (st === 0 || st === 1 || st === 5 || st === 6 || st === 9) ? y1 + 3.7 : 0;
    { const H = top - (shop || y1), n = Math.max(1, Math.round(H / 3.1)); if (st !== 4) fh = Math.min(4, Math.max(2.5, H / n)); } // whole floors: no window is cut by the ground
    const cornice = near && !hip && hh > 7 && (st === 0 || st === 5 || face === 33);
    for (let i = 0, j = m - 1; i < m; j = i++) {
      const L = Math.hypot(P[i * 2] - P[j * 2], P[i * 2 + 1] - P[j * 2 + 1]), u = L < 2.2 ? 0.02 : Math.max(1, Math.round(L / 3.2)) / 4;
      const X0 = P[j * 2], Z0 = P[j * 2 + 1], X1 = P[i * 2], Z1 = P[i * 2 + 1], ux = (X1 - X0) / (L || 1), uz = (Z1 - Z0) / (L || 1), nx = uz * sg, nz = -ux * sg, sh = shop && L > 5, yb = sh ? shop : y0 - 0.6;
      wall(X0, Z0, yb, top + parapet, X1, Z1, yb, top + parapet, face, 0, u);
      if (sh) { // street level. Shops, in groups, only where the wall looks on a town street; elsewhere flats with an entrance
        let street = false; for (const f of [0.25, 0.5, 0.75]) for (let d = 1.5; d < 9 && !street; d += 1.5) { const q = Math.round((Z0 + uz * L * f + nz * d) * px), t = Math.round((X0 + ux * L * f + nx * d) * px); if (q >= 0 && t >= 0 && q < TN && t < TN && pave[q * TN + t] > 0) street = true; }
        const n = Math.max(1, Math.round(L / 4.4)), w = L / n; let at = 0, turn = (kin + i * 3) % 7; while (at < n) {
          const trade = street && st !== 1 ? turn % 3 !== 2 : street && turn % 3 === 0, len = Math.min(n - at, trade ? 1 + ((turn * 5 + kin) % 4) : street ? 1 + (turn % 2) : n), lay = trade ? ((turn + kin) % 3 ? 39 : 10) : 35, row = (kin + turn) & 3, u0 = (kin + at + i) & 3; at += len;
          wall(X0 + ux * w * (at - len), Z0 + uz * w * (at - len), y0 - 0.6, shop, X0 + ux * w * at, Z0 + uz * w * at, y0 - 0.6, shop, lay, 0, 0); bm.uv.splice(bm.uv.length - 8, 8, u0 / 4, row / 4, (u0 + len) / 4, row / 4, (u0 + len) / 4, (row + 1) / 4, u0 / 4, (row + 1) / 4); turn++;
          if (trade) for (let k = at - len; k < at; k++) spill(X0 + ux * w * (k + 0.5) + nx * 2.5, Z0 + uz * w * (k + 0.5) + nz * 2.5);
          const first = bm.col.length - 16; if (trade) front(X0, Z0, ux, uz, nx, nz, w, at - len, len, lay, u0, row, y0 - 0.6, shop);
          for (let c = first; c < bm.col.length; c += 4) { bm.col[c] = tc[0]; bm.col[c + 1] = tc[1]; bm.col[c + 2] = tc[2]; bm.col[c + 3] = own; }
        }
      }
      if (stacks && L > 10) { // balconies one above the other stand out from the wall
        const n = Math.max(1, Math.round(L / 3.2)), w = L / n, D = 1.15, hi = top - 0.25, every = 3 + (kin % 3); for (let k = 1 + (kin >> 2) % 2; k < n - 1; k += every) {
          const G = Math.max(y1, ...[0, 0.5, 1].map((e) => at(X0 + ux * w * (k + e) + nx * D, Z0 + uz * w * (k + e) + nz * D))), lo = top - Math.floor((top - Math.max(G + 2.2, yb)) / fh + 0.01) * fh; if (hi - lo < 5.8) continue; // clear of the ground, also on a slope
          const a0 = X0 + ux * w * k, b0 = Z0 + uz * w * k, a1 = a0 + ux * w, b1 = b0 + uz * w, uu = ((k + kin) & 3) / 4; wall(a0 + nx * D, b0 + nz * D, lo, hi, a1 + nx * D, b1 + nz * D, lo, hi, 34, uu, uu + 0.25); wall(a0, b0, lo, hi, a0 + nx * D, b0 + nz * D, lo, hi, 34, uu, uu + 0.02); wall(a1 + nx * D, b1 + nz * D, lo, hi, a1, b1, lo, hi, 34, uu, uu + 0.02);
          for (const [y, ny, f] of [[hi, 127, 0.92], [lo, -127, 0.45]]) { const q = bm.n; bm.pos.push(a0, y, b0, a1, y, b1, a1 + nx * D, y, b1 + nz * D, a0 + nx * D, y, b0 + nz * D); for (let c = 0; c < 4; c++) { bm.nor.push(0, ny, 0, 15); bm.col.push(tc[0] * f, tc[1] * f, tc[2] * f, 255); bm.uv.push(0.3, 0.3); } (sg > 0) === (ny > 0) ? bm.idx.push(q, q + 1, q + 2, q, q + 2, q + 3) : bm.idx.push(q, q + 2, q + 1, q, q + 3, q + 2); }
        }
      }
      if (cornice && L > 4) {
        const e = 0.45, X0 = P[j * 2] + nx * e, Z0 = P[j * 2 + 1] + nz * e, X1 = P[i * 2] + nx * e, Z1 = P[i * 2 + 1] + nz * e, t = top + parapet;
        const strip = (q: number[][], n: number[], f: number) => { const k = bm.n; for (const v of q) { bm.pos.push(...v); bm.nor.push(n[0], n[1], n[2], 15); bm.col.push(...tc.map((c) => Math.min(255, c * f)), 255); bm.uv.push(0.3, 0.3); } sg > 0 ? bm.idx.push(k, k + 2, k + 1, k, k + 3, k + 2) : bm.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
        strip([[X0, t - 0.55, Z0], [X1, t - 0.55, Z1], [X1, t + 0.05, Z1], [X0, t + 0.05, Z0]], [nx * 127, 0, nz * 127], 1.08);
        strip([[P[j * 2], t - 0.7, P[j * 2 + 1]], [P[i * 2], t - 0.7, P[i * 2 + 1]], [X1, t - 0.55, Z1], [X0, t - 0.55, Z0]], [nx * 60, -100, nz * 60], 0.6);
        strip([[X0, t + 0.05, Z0], [X1, t + 0.05, Z1], [P[i * 2], t + 0.05, P[i * 2 + 1]], [P[j * 2], t + 0.05, P[j * 2 + 1]]], [0, 127, 0], 1);
      }
    }
    if (hip) {
      const c = HIP[tint % HIP.length], rh = top + Math.min(3, Math.sqrt(Math.abs(ar / 2)) * 0.2), k = bm.n;
      for (let i = 0, j = m - 1; i < m; j = i++) {
        const A = [P[j * 2], top, P[j * 2 + 1]], C = [P[i * 2], top, P[i * 2 + 1]]; let nx = (C[2] - A[2]) * sg, nz = -(C[0] - A[0]) * sg; const l = Math.hypot(nx, nz) || 1, q = bm.n;
        bm.pos.push(...A, ...C, mx, rh, mz); for (let v = 0; v < 3; v++) { bm.nor.push((nx / l) * 50, 116, (nz / l) * 50, 14); bm.col.push(c[0], c[1], c[2], 255); } bm.uv.push(0, 0, L1(A, C), 0, L1(A, C) / 2, Math.hypot(mx - (A[0] + C[0]) / 2, mz - (A[2] + C[2]) / 2, rh - top) / 3);
        sg > 0 ? bm.idx.push(q, q + 2, q + 1) : bm.idx.push(q, q + 1, q + 2);
      } void k;
    } else {
      const c = FLAT[tint & 3]; roof(P, top, c);
      if (near && hh > 14 && Math.abs(ar) > 500) { // lift housing
        const e = 2.4, c4 = [[-e, -e], [e, -e], [e, e], [-e, e]];
        for (let g = 0; g < 4; g++) { const u = c4[g], v = c4[(g + 1) % 4]; quad(bm as Mesh, [mx + u[0], top + 2.6, mz + u[1]], [mx + v[0], top + 2.6, mz + v[1]], [mx + v[0], top, mz + v[1]], [mx + u[0], top, mz + u[1]], g === 1 ? 1 : g === 3 ? -1 : 0, 0, g === 2 ? 1 : g === 0 ? -1 : 0, tc); bm.uv.push(0, 0, 0, 0, 0, 0, 0, 0); for (let q = 1; q <= 4; q++) bm.nor[bm.nor.length - q * 4 + 3] = 15; }
        const k = bm.n; for (const [u, v] of c4) { bm.pos.push(mx + u, top + 2.6, mz + v); bm.nor.push(0, 127, 0, 15); bm.col.push(...c, 255); bm.uv.push(0, 0); } bm.idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
    }
  }
  // collision grid
  const E = ed.length / 5, cells: number[][] = Array.from({ length: CELLS * CELLS }, () => []), cl = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.floor(v / CELL)));
  for (let e = 0; e < E; e++) { const [x0, z0, x1, z1] = [ed[e * 5], ed[e * 5 + 1], ed[e * 5 + 2], ed[e * 5 + 3]]; for (let j = cl(Math.min(z0, z1) - 2.5); j <= cl(Math.max(z0, z1) + 2.5); j++) for (let i = cl(Math.min(x0, x1) - 2.5); i <= cl(Math.max(x0, x1) + 2.5); i++) cells[j * CELLS + i].push(e); }
  const cellStart = new Uint32Array(CELLS * CELLS + 1); cells.forEach((c, i) => (cellStart[i + 1] = cellStart[i] + c.length));

  // ---------------------------------------------------------------- vegetation
  /** soft shadow of a tree on the ground */
  function spot(x: number, z: number, s: number, kind: number) {
    const R = (kind === 0 ? 2.6 : 1.5) * s * px, X = (x + sx * 2.6 * s) * px, Z = (z + sz * 2.6 * s) * px;   // soft ground shadow
      for (let v = Math.max(0, Math.floor(Z - R)); v <= Math.min(TN - 1, Math.ceil(Z + R)); v++) for (let u = Math.max(0, Math.floor(X - R)); u <= Math.min(TN - 1, Math.ceil(X + R)); u++) { const d = Math.hypot(u - X, v - Z) / R, i = (v * TN + u) * 4 + 3; if (d < 1.2) tex[i] = Math.max(120, tex[i] - 95 * Math.min(1, 1.2 - d)); }
  }
  const trees: number[] = [];
  if (o.trees > 0) for (let i = 0; i < rows.length; i += 3) { // a street has one kind of tree: broad crowns, or palms by the sea
    const x = rows[i], z = rows[i + 1], y = at(x, z), h = Math.abs(rows[i + 2]) % 7, cell = (a: number, b: number) => occ[Math.min(TN - 1, Math.max(0, Math.round((z + b) * px))) * TN + Math.min(TN - 1, Math.max(0, Math.round((x + a) * px)))] & 10; if (y < SEA + 1 || x < 2 || z < 2 || x > CHUNK - 2 || z > CHUNK - 2 || cell(0, 0) || cell(1.7, 0) || cell(-1.7, 0) || cell(0, 1.7) || cell(0, -1.7) || rng.n() > 0.35 + o.trees) continue; if (stationsNear(x + cx * CHUNK, z + cz * CHUNK, 60).some((q) => onPad(q, x + cx * CHUNK, z + cz * CHUNK, 3))) continue;
    const kind = pack?.region.key === 'a' && y < SEA + 9 && h < 4 ? 2 : 0, s = (kind === 0 ? 1.1 : 0.95) + rng.n() * 0.35; trees.push(x, y - 0.05, z, s, kind); if (near) spot(x, z, s, kind);
  }
  if (o.trees > 0) {
    const pads = stationsNear((cx + 0.5) * CHUNK, (cz + 0.5) * CHUNK, 390), free = (x: number, z: number) => !pads.some((q) => onPad(q, x + cx * CHUNK, z + cz * CHUNK, 2.5)) && x > 3 && z > 3 && x < CHUNK - 3 && z < CHUNK - 3 && !(occ[Math.round(z * px) * TN + Math.round(x * px)] & 30);
    // kinds: 0 broadleaf, 1 cypress, 2 palm (seafront only), 3 bush
    const add = (x: number, z: number, bush = false) => {
      const y = at(x, z); if (y < SEA + 1.3 || !free(x, z)) return; const k = rng.n(), coast = near && pack?.region.key === 'a' && y < SEA + 9;
      const kind = bush ? 3 : coast && k > 0.55 ? 2 : k < 0.28 ? 1 : 0, s = 0.75 + rng.n() * 0.6; trees.push(x, y - 0.1, z, s, kind);
      if (near && kind !== 3) spot(x, z, s, kind); };
    for (const { r, p, hw } of lines) if (r.cls >= 1 && r.cls <= 6 && !r.link && near) { let acc = 0;
      for (let i = 0; i < p.length - 2; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz) || 1; acc += L; if (acc < 9 / o.trees) continue; acc = 0; if (![1, 2, 8, 3].includes(coverAt(p[i], p[i + 1]))) continue; const sd = rng.n() < 0.5 ? 1 : -1; add(p[i] - (dz / L) * sd * (hw + 3.4), p[i + 1] + (dx / L) * sd * (hw + 3.4)); } }
    const tries = Math.round(620 * o.trees * (near ? 1 : 0.35));
    for (let i = 0; i < tries; i++) { const x = rng.n() * CHUNK, z = rng.n() * CHUNK; if (rng.n() < TREED[coverAt(x, z)]) add(x, z); }
    if (near) for (let i = 0; i < 260 * o.trees; i++) { const x = rng.n() * CHUNK, z = rng.n() * CHUNK, c = coverAt(x, z); if (rng.n() < (c === 3 || c === 2 ? 0.8 : c === 1 ? 0.22 : c === 11 ? 0.3 : c === 0 ? 0.08 : 0)) add(x, z, true); }
  }
  /** Roadside objects: markings go into the road mesh, lines (rails, walls ...) into the concrete mesh, everything else is handed over as a list. */
  /** like quad, for corners given in either order: the side of the normal is the front */
  function slab(a: number[], b: number[], c: number[], d: number[], nx: number, ny: number, nz: number, col: RGB) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if ((u[1] * v[2] - u[2] * v[1]) * nx + (u[2] * v[0] - u[0] * v[2]) * ny + (u[0] * v[1] - u[1] * v[0]) * nz < 0) quad(conc, d, c, b, a, nx, ny, nz, col); else quad(conc, a, b, c, d, nx, ny, nz, col);
  }
  function infrastructure(I: ChunkInfra) {
    const X0 = cx * CHUNK, Z0 = cz * CHUNK, pads = stationsNear(X0 + CHUNK / 2, Z0 + CHUNK / 2, 390), cell = (x: number, z: number) => occ[Math.min(TN - 1, Math.max(0, Math.round(z * px))) * TN + Math.min(TN - 1, Math.max(0, Math.round(x * px)))];
    const free = (x: number, z: number, m = 0.5) => !(cell(x, z) & 2) && !pads.some((q) => onPad(q, x + X0, z + Z0, m)), keepOff = (x: number, z: number, R: number) => { for (let v = Math.max(0, Math.floor((z - R) * px)); v <= Math.min(TN - 1, Math.ceil((z + R) * px)); v++) for (let u = Math.max(0, Math.floor((x - R) * px)); u <= Math.min(TN - 1, Math.ceil((x + R) * px)); u++) occ[v * TN + u] |= 16; };
    /** painted patch on the road: local x to the right of travel, y ahead; the shader draws the pattern named by `code` */
    const paint = (x: number, z: number, yaw: number, us: number[], vs: number[], hw: number, code: number, p = 0, lift = 0.12) => {
      const s = Math.sin(yaw), c = Math.cos(yaw), k = road.n, w = us.length;
      for (const v of vs) for (const u of us) { const X = x + c * u + s * v, Z = z + s * u - c * v; road.pos.push(X, at(X, Z) + lift, Z); road.a4.push(u, v, hw, code); road.ends.push(p, 0, 0, 0); }
      for (let j = 0; j + 1 < vs.length; j++) for (let i = 0; i + 1 < w; i++) { const a = k + j * w + i; road.idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    };
    // parking areas first: signs and trees keep off them
    for (const P of I.parks) {
      const m = P.ring.length / 2; fill(P.ring, 0, m, 0, 0, 8); if (!near) continue;
      const s = Math.sin(P.angle), c = Math.cos(P.angle); let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let i = 0; i < m; i++) { const u = P.ring[i * 2] * c + P.ring[i * 2 + 1] * s, v = -P.ring[i * 2] * s + P.ring[i * 2 + 1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const inside = (x: number, z: number) => { let q = false; for (let i = 0, j = m - 1; i < m; j = i++) { const zi = P.ring[i * 2 + 1], zj = P.ring[j * 2 + 1]; if (zi > z !== zj > z && x < ((P.ring[j * 2] - P.ring[i * 2]) * (z - zi)) / (zj - zi) + P.ring[i * 2]) q = !q; } return q && !(cell(x, z) & 6) && x > -9 && z > -9 && x < CHUNK + 9 && z < CHUNK + 9; };
      // rows of bays 5 m deep on both sides of a 6 m lane, bays 2.5 m wide
      const depth = v1 - v0, rows = Math.max(1, Math.round(depth / 16)), start = v0 + (depth - rows * 16) / 2, yaw = P.angle + Math.PI;   // the bays open towards the lane
      for (let q = 0; q < rows * 3; q++) { const bay = q % 3 !== 1, a = start + Math.floor(q / 3) * 16 + [0, 5, 11][q % 3], d = bay ? 5 : 6; if (!bay) continue;
        for (let u = u0; u + 5 <= u1 + 0.01; u += 5) { const cu = u + 2.5, cv = a + d / 2, W = (e: number, f: number) => inside((cu + e) * c - (cv + f) * s, (cu + e) * s + (cv + f) * c); if (W(-2.4, -2.4) && W(2.4, -2.4) && W(2.4, 2.4) && W(-2.4, 2.4)) paint(cu * c - cv * s, cu * s + cv * c, yaw, [-2.5, 2.5], [-2.5, 2.5], 2.5, 24, q % 3 ? 1 : 0, 0.07); } }
    }
    for (const q of I.items) {
      const { kind, x, z, yaw, p } = q, w = p / 10, s = Math.sin(yaw), c = Math.cos(yaw), name = KINDS[kind];
      if (!near) { if (name === 'pylon' && free(x, z)) props.push(kind, x, at(x, z), z, yaw, p, 1); continue; }
      if (name === 'zebra') { paint(x, z, yaw, [-w, 0, w], [-2, 2], w, 20); continue; }
      if (name === 'line') { paint(x, z, yaw, [-w, w], [-0.2, 0.2], w, 21); continue; }
      if (name === 'yield') { paint(x, z, yaw, [-w, w], [-0.35, 0.35], w, 22); continue; }
      if (name === 'arrow') { paint(x, z, yaw, [-1.1, 1.1], [0, 5], 1.1, 23, p); continue; }
      if (name === 'island') { island(x, z, w); continue; }
      const put = (x: number, z: number, yaw: number, p = 0) => {
        if (!free(x, z, 0.3)) return; const y = at(x, z); if (y < SEA + 0.6) return; props.push(kind, x, y, z, yaw, p, q.real ? 1 : 0); keepOff(x, z, name === 'pylon' ? 4 : 1.6);
        const S = Math.sin(yaw), C = Math.cos(yaw); for (const e of SOLID[name] ?? []) ed.push(x + C * e[0] - S * e[1], z + S * e[0] + C * e[1], x + C * e[2] - S * e[3], z + S * e[2] + C * e[3], y + e[4]);
      };
      if (name === 'gate') { put(x + c * (w + 0.5), z + s * (w + 0.5), yaw); put(x - c * (w + 0.5), z - s * (w + 0.5), yaw); }
      else if (name === 'lift') put(x + c * (w + 0.6), z + s * (w + 0.6), yaw);
      else { put(x, z, yaw, p); if (name === 'lamp') glow.push(x - s * 2.2, at(x, z) + 8.2, z + c * 2.2); }
    }
    for (const b of I.boards) { if (!near || !free(b.x, b.z)) continue; const y = at(b.x, b.z), h = b.style === 2 ? 0.8 : 1.7, s = Math.sin(b.yaw), c = Math.cos(b.yaw); boards.push({ ...b, y }); keepOff(b.x, b.z, 2.5); for (const e of [0, 2 * h]) ed.push(b.x + c * e - 0.05, b.z + s * e, b.x + c * e + 0.05, b.z + s * e, y + 4); }
    for (const l of I.lines) barrier(l.kind, l.pts);
  }
  function island(x: number, z: number, r: number) {
    const n = near ? Math.max(12, Math.min(40, Math.round(r * 2))) : 10, g: RGB = [112, 130, 62], P = (a: number, q: number, h: number) => { const X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; return [X, at(X, Z) + h, Z]; };
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, mx = Math.cos((a + b) / 2), mz = Math.sin((a + b) / 2);
      slab(P(a, r, 0.27), P(b, r, 0.27), P(b, r, 0), P(a, r, 0), mx, 0, mz, [196, 194, 188]); slab(P(a, r - 0.35, 0.27), P(b, r - 0.35, 0.27), P(b, r, 0.27), P(a, r, 0.27), 0, 1, 0, [206, 204, 198]);
      if (r > 1 && r < 16) { slab(P(a, r / 2, 0.3), P(b, r / 2, 0.3), P(b, r - 0.35, 0.24), P(a, r - 0.35, 0.24), 0, 1, 0, g); const k = conc.n; conc.pos.push(...P(0, 0, 0.34), ...P(b, r / 2, 0.3), ...P(a, r / 2, 0.3)); for (let v = 0; v < 3; v++) { conc.nor.push(0, 127, 0, 0); conc.col.push(...g, 255); } conc.idx.push(k, k + 1, k + 2); } }
  }
  function barrier(kind: number, P: Float32Array) {
    const top = [0.76, 2, 1.4, 1.15, 0.85][kind], t = [0.05, 0.11, 0.03, 0.35, 0.1][kind], col = ([[176, 182, 186], [198, 186, 162], [92, 112, 100], [92, 116, 62], [188, 186, 180]] as RGB[])[kind], step = near ? 8 : 24;
    for (let i = 0; i + 3 < P.length; i += 2) {
      const L = Math.hypot(P[i + 2] - P[i], P[i + 3] - P[i + 1]); if (L < 0.2) continue; const n = Math.ceil(L / step), dx = (P[i + 2] - P[i]) / L, dz = (P[i + 3] - P[i + 1]) / L, nx = -dz, nz = dx;
      const V = (s: number, o: number, h: number) => { const X = P[i] + dx * s, Z = P[i + 1] + dz * s; return [X + nx * o, at(X, Z) + h, Z + nz * o]; };
      const face = (a: number, b: number, o: number, lo: number, hi: number, cl: RGB) => { slab(V(a, o, hi), V(b, o, hi), V(b, o, lo), V(a, o, lo), nx, 0, nz, cl); slab(V(b, -o, hi), V(a, -o, hi), V(a, -o, lo), V(b, -o, lo), -nx, 0, -nz, cl); };
      for (let k = 0; k < n; k++) {
        const a = (L * k) / n, b = (L * (k + 1)) / n;
        if (kind === 0) face(a, b, t, 0.44, top, col); else if (kind === 2) { face(a, b, t, 1.2, 1.32, col); if (near) face(a, b, t, 0.3, 0.42, col); } else face(a, b, t, -0.3, top, col);
        if (near && (kind === 1 || kind > 2)) slab(V(a, -t, top), V(b, -t, top), V(b, t, top), V(a, t, top), 0, 1, 0, col);
        if (near && (kind === 0 || kind === 2)) for (let s = a + 0.2; s < b; s += kind ? 2.6 : 4) face(s, s + 0.12, kind ? 0.02 : 0.03, 0, kind ? top : 0.7, [120, 124, 126]);
        if (near) { const A = V(a, 0, 0), B = V(b, 0, 0); ed.push(A[0], A[2], B[0], B[2], Math.max(A[1], B[1]) + top); }
      }
    }
  }
  void SEA;
  return {
    cx, cz, lod: o.lod, terrain: { pos, nor, idx: new Uint32Array(idx) }, texN: TN, tex, road: road.geo(), walk: walk.geo(), conc: conc.geo(), bld: bm.geo(),
    trees: new Float32Array(trees), props: new Float32Array(props), boards, lots: new Float32Array(made.lots), parked: new Float32Array(near ? made.cars : []), glow: new Float32Array(glow), lit,
    phys: { n, h, decks: new Float32Array(decks), edges: new Float32Array(ed), cellStart, cellIdx: new Uint32Array(cells.flat()), roads, cover: cg, cm }, ms: performance.now() - t0,
  };
}
const L1 = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[2] - b[2]) / 3;
export function transferables(m: ChunkMesh): ArrayBuffer[] {
  const s = new Set<ArrayBuffer>(), add = (g: Geo | null) => { if (g) for (const v of Object.values(g)) if (v) s.add((v as Float32Array).buffer as ArrayBuffer); };
  add(m.terrain); add(m.road); add(m.walk); add(m.conc); add(m.bld); const p = m.phys;
  for (const a of [m.tex, m.trees, m.props, m.lots, m.parked, m.glow, p.h, p.decks, p.edges, p.cellStart, p.cellIdx]) s.add(a.buffer as ArrayBuffer);
  s.add(m.lit.buffer as ArrayBuffer); if (p.cover) s.add(p.cover.buffer as ArrayBuffer);
  return [...s];
}
