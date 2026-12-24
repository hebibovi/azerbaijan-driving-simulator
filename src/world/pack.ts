import { CHUNK, chunkKey } from '../core/geo';

export interface Region { key: string; x0: number; z0: number; x1: number; z1: number; pack: number; tstep: number; cstep: number }
export interface Manifest {
  fmt: number; version: string; osm: string; overture: string; sea: number; heightsKnown: number; regions: Region[];
  far: { x0: number; z0: number; w: number; h: number; step: number }; packs: Record<string, number>;
  /** optional: neighbouring packs grouped n x n per region into bundle files (hosts with a file limit) */ bundle?: Record<string, number>;
}
export interface Road {
  cls: number; oneway: boolean; link: boolean; unpaved: boolean; j0: boolean; j1: boolean; speed: number; name: string;
  /** chunk-local x,z pairs in metres */ pts: Float32Array;
  /** height of the deck above terrain, per point */ deck: Float32Array | null; bridge: Uint8Array | null;
}
export interface Buildings { n: number; code: Uint16Array; h: Float32Array; start: Uint32Array; pts: Float32Array }
export interface ChunkSrc { cx: number; cz: number; roads: Road[]; bld: Buildings }
export interface Pack {
  region: Region; x0: number; z0: number;
  /** (tn+3)^2 heights with a one-sample apron */ tn: number; heights: Float32Array;
  cn: number; cover: Uint8Array; chunks: Map<string, ChunkSrc>;
}

export class Varints {
  p = 0;
  constructor(public b: Uint8Array) {}
  u() {
    const b = this.b; let v = 0, m = 1, c: number;
    do { if (this.p >= b.length) throw new Error('pack truncated'); c = b[this.p++]; v += (c & 127) * m; m *= 128; } while (c & 128);
    return v;
  }
  s() { const v = this.u(); return v % 2 ? -(v + 1) / 2 : v / 2; }
}
export function readGrid(r: Varints, w: number, h: number, scale: number) {
  const g = new Float32Array(w * h), up = new Float64Array(w + 1);
  for (let j = 0; j < h; j++) {
    let left = 0, ul = 0;
    for (let i = 0; i < w; i++) { const a = up[i + 1], v = r.s() + left + a - ul; ul = a; left = v; up[i + 1] = v; g[j * w + i] = v * scale; }
  }
  return g;
}
export function readRle(r: Varints, n: number) {
  const a = new Uint8Array(n); let i = 0;
  while (i < n) { const v = r.u(), k = r.u(); a.fill(v, i, i + k); i += k; }
  return a;
}
export function openHeader<T>(raw: Uint8Array): [T, Varints] {
  const hl = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  return [JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))), new Varints(raw.subarray(4 + hl))];
}
export async function gunzip(buf: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return u;     // a host may already have decoded it
  return new Uint8Array(await new Response(new Blob([u as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

export function decodePack(raw: Uint8Array, region: Region, pi: number, pj: number): Pack {
  const [{ s: names }, r] = openHeader<{ s: string[] }>(raw);
  const tn = region.pack / region.tstep, cn = region.pack / region.cstep + 1, per = region.pack / CHUNK;
  const heights = readGrid(r, tn + 3, tn + 3, 0.1), cover = readRle(r, cn * cn);
  const chunks = new Map<string, ChunkSrc>();
  for (let cj = 0; cj < per; cj++) for (let ci = 0; ci < per; ci++) {
    const roads: Road[] = [];
    for (let k = r.u(); k > 0; k--) {
      const cls = r.u(), f = r.u(), speed = r.u(), name = names[r.u()], n = r.u();
      const pts = new Float32Array(n * 2); let x = 0, z = 0;
      for (let i = 0; i < n; i++) { x += r.s(); z += r.s(); pts[i * 2] = x / 10; pts[i * 2 + 1] = z / 10; }
      let deck: Float32Array | null = null, bridge: Uint8Array | null = null;
      if (f & 32) { deck = new Float32Array(n); bridge = new Uint8Array(n); for (let i = 0; i < n; i++) { const v = r.u(); bridge[i] = v & 1; deck[i] = (v >> 1) / 10; } }
      roads.push({ cls, oneway: !!(f & 1), link: !!(f & 2), unpaved: !!(f & 4), j0: !!(f & 8), j1: !!(f & 16), speed, name, pts, deck, bridge });
    }
    const n = r.u(), code = new Uint16Array(n), h = new Float32Array(n), start = new Uint32Array(n + 1), pts: number[] = [];
    for (let b = 0; b < n; b++) {
      code[b] = r.u(); h[b] = r.u() / 10; const m = r.u(); let x = 0, z = 0;
      for (let i = 0; i < m; i++) { x += r.s(); z += r.s(); pts.push(x / 10, z / 10); }
      start[b + 1] = pts.length / 2;
    }
    const cx = pi * per + ci, cz = pj * per + cj;
    chunks.set(chunkKey(cx, cz), { cx, cz, roads, bld: { n, code, h, start, pts: new Float32Array(pts) } });
  }
  return { region, x0: pi * region.pack, z0: pj * region.pack, tn, heights, cn, cover, chunks };
}
/** Which pack holds a chunk (detail region wins); null when no pack was built there. */
export function packFor(m: Manifest, cx: number, cz: number): { name: string; region: Region; pi: number; pj: number } | null {
  const x = (cx + 0.5) * CHUNK, z = (cz + 0.5) * CHUNK;
  for (const g of m.regions) if (x >= g.x0 && x < g.x1 && z >= g.z0 && z < g.z1) {
    const pi = Math.floor(x / g.pack), pj = Math.floor(z / g.pack), name = `${g.key}${pi}_${pj}`;
    return name in m.packs ? { name, region: g, pi, pj } : null;
  }
  return null;
}

/** Country-wide coarse terrain: horizon silhouettes and fallback ground outside packs. */
export class Far {
  h: Float32Array; cover: Uint8Array;
  constructor(raw: Uint8Array, public m: Manifest['far']) {
    const r = new Varints(raw); this.h = readGrid(r, m.w, m.h, 1); this.cover = readRle(r, m.w * m.h);
  }
  at(x: number, z: number) {
    const { x0, z0, w, h, step } = this.m;
    const fx = Math.min(w - 1.001, Math.max(0, (x - x0) / step)), fz = Math.min(h - 1.001, Math.max(0, (z - z0) / step));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * w + i, H = this.h;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + w] * (1 - u) + H[k + w + 1] * u) * v;
  }
  coverAt(x: number, z: number) {
    const { x0, z0, w, h, step } = this.m;
    return this.cover[Math.min(h - 1, Math.max(0, Math.round((z - z0) / step))) * w + Math.min(w - 1, Math.max(0, Math.round((x - x0) / step)))];
  }
}

/** Bundle file holding a pack: `a1_-2` with n=4 lives in `b-a0_-1`. */
export const bundleOf = (name: string, n: number) => { const [i, j] = name.slice(1).split('_').map(Number); return `b-${name[0]}${Math.floor(i / n)}_${Math.floor(j / n)}`; };
export function splitBundle(raw: ArrayBuffer): Map<string, ArrayBuffer> {
  const n = new DataView(raw).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))) as Record<string, [number, number]>;
  return new Map(Object.entries(h).map(([k, [o, l]]) => { if (4 + n + o + l > raw.byteLength) throw new Error('bundle truncated'); return [k, raw.slice(4 + n + o, 4 + n + o + l)]; }));
}
