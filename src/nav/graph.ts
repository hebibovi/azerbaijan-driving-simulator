import { openHeader } from '../world/pack';

export interface Snap { edge: number; t: number; x: number; z: number; dist: number }
export interface Route { pts: Float32Array; length: number; time: number; turns: { at: number; dir: number; name: string }[] }
const SPEEDF = [0.95, 0.85, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.35];

/** Compact routable graph for the 2D map; files can be appended (Baku first, then the country). */
export class NavGraph {
  n = 0; edges = 0; a: number[] = []; b: number[] = []; cls: Uint8Array = new Uint8Array(0); one: Uint8Array = new Uint8Array(0); speed: Uint8Array = new Uint8Array(0); name: Uint32Array = new Uint32Array(0); start: Uint32Array = new Uint32Array(1); pts: Int32Array = new Int32Array(0); len: Float32Array = new Float32Array(0);
  names: string[] = []; private ids = new Map<number, number>(); nx: number[] = []; nz: number[] = []; private head: Int32Array = new Int32Array(0); private nxt: Int32Array = new Int32Array(0);
  grid = new Map<number, number[]>(); static CELL = 1000;
  static cell(x: number, z: number) { return (Math.floor(x / 1000) + 2000) * 4096 + Math.floor(z / 1000) + 2000; }
  add(raw: Uint8Array) {
    const [h, r] = openHeader<{ n: number; s: string[] }>(raw), E0 = this.edges, E = E0 + h.n, grow = <T extends Uint8Array | Uint32Array | Float32Array>(o: T, n: number) => { const q = new (o.constructor as new (n: number) => T)(n); q.set(o as never); return q; };
    this.cls = grow(this.cls, E); this.one = grow(this.one, E); this.speed = grow(this.speed, E); this.name = grow(this.name, E); this.start = grow(this.start, E + 1); this.len = grow(this.len, E);
    const nb = this.names.length; for (const s of h.s) this.names.push(s); const P: number[] = []; const base = this.pts.length; let last = 0;
    const id = (g: number, x: number, z: number) => { let i = this.ids.get(g); if (i === undefined) { i = this.n++; this.ids.set(g, i); this.nx.push(x); this.nz.push(z); } return i; };
    for (let e = E0; e < E; e++) {
      const f = r.u(); this.cls[e] = f & 15; this.one[e] = (f >> 4) & 1; this.speed[e] = r.u(); this.name[e] = nb + r.u(); const g0 = last + r.s(), g1 = g0 + r.s(); last = g0; const m = r.u(); let x = 0, z = 0, L = 0, x0 = 0, z0 = 0;
      const seen = new Set<number>();
      for (let i = 0; i < m; i++) { const dx = r.s(), dz = r.s(); x += dx; z += dz; if (i) L += Math.hypot(dx, dz); else { x0 = x; z0 = z; } P.push(x, z);
        const st = i ? Math.ceil(Math.hypot(dx, dz) / 700) : 1; for (let k = 1; k <= st; k++) { const c = NavGraph.cell(x - dx * (i ? 1 - k / st : 0), z - dz * (i ? 1 - k / st : 0)); if (!seen.has(c)) { seen.add(c); (this.grid.get(c) ?? this.grid.set(c, []).get(c)!).push(e); } } }
      this.a[e] = id(g0, x0, z0); this.b[e] = id(g1, x, z); this.len[e] = Math.max(1, L); this.start[e + 1] = (base + P.length) / 2;
    }
    const pts = new Int32Array(base + P.length); pts.set(this.pts); for (let i = 0; i < P.length; i++) pts[base + i] = P[i]; this.pts = pts; this.edges = E;
    this.head = new Int32Array(this.n).fill(-1); this.nxt = new Int32Array(E * 2).fill(-1); for (let e = 0; e < E; e++) { this.nxt[e * 2] = this.head[this.a[e]]; this.head[this.a[e]] = e * 2; if (!this.one[e]) { this.nxt[e * 2 + 1] = this.head[this.b[e]]; this.head[this.b[e]] = e * 2 + 1; } }
  }
  snap(x: number, z: number, max = 6000, hx = 0, hz = 0): Snap | null {
    let best: (Snap & { c: number }) | null = null;
    for (let ring = 0; ring * 1000 <= max; ring++) {
      if (best && best.c < (ring - 1) * 1000) break;
      for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        for (const e of this.grid.get(NavGraph.cell(x + i * 1000, z + j * 1000)) ?? []) { let s = 0; const P = this.pts;
          for (let k = this.start[e]; k < this.start[e + 1] - 1; k++) { const ax = P[k * 2], az = P[k * 2 + 1], bx = P[k * 2 + 2] - ax, bz = P[k * 2 + 3] - az, l = Math.hypot(bx, bz); if (!l) continue; const t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / (l * l))), X = ax + bx * t, Z = az + bz * t, d = Math.hypot(x - X, z - Z);
            const c = d + (this.one[e] && (hx || hz) && (bx * hx + bz * hz) / l < -0.3 ? 14 : 0); if (!best || c < best.c) best = { edge: e, t: (s + l * t) / this.len[e], x: X, z: Z, dist: d, c }; s += l; } } }
    }
    return best && best.dist <= max ? best : null;
  }
  private secs(e: number) { return this.len[e] / ((Math.max(15, this.speed[e]) / 3.6) * SPEEDF[this.cls[e]]); }
  route(x0: number, z0: number, x1: number, z1: number, hx = 0, hz = 0): Route | null {
    const A = this.snap(x0, z0, 6000, hx, hz), B = this.snap(x1, z1); if (!A || !B) return null; const N = this.n, dist = new Float64Array(N + 1).fill(Infinity), from = new Int32Array(N + 1).fill(-1), vmax = 30, H: number[] = [], K: number[] = [];
    const push = (n: number, k: number) => { let i = H.length; H.push(n); K.push(k); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; H[i] = H[p]; K[i] = K[p]; i = p; } H[i] = n; K[i] = k; };
    const pop = () => { const n = H[0], l = H.pop()!, k = K.pop()!; if (H.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && K[c + 1] < K[c]) c++; if (K[c] >= k) break; H[i] = H[c]; K[i] = K[c]; i = c; } H[i] = l; K[i] = k; } return n; };
    const est = (n: number) => Math.hypot(this.nx[n] - B.x, this.nz[n] - B.z) / vmax, relax = (n: number, d: number, f: number) => { if (d < dist[n] - 1e-9) { dist[n] = d; from[n] = f; push(n, d + (n === N ? 0 : est(n))); } };
    const sa = this.secs(A.edge), sb = this.secs(B.edge), GOAL = N; if (A.edge === B.edge && (B.t >= A.t || !this.one[A.edge])) return this.build([], A, B, Math.abs(B.t - A.t) * sa);
    relax(this.b[A.edge], (1 - A.t) * sa, -2); if (!this.one[A.edge]) relax(this.a[A.edge], A.t * sa, -3);
    const closed = new Uint8Array(N + 1);
    while (H.length) { const n = pop(); if (closed[n]) continue; closed[n] = 1; if (n === GOAL) break; const d = dist[n];
      if (n === this.a[B.edge]) relax(GOAL, d + B.t * sb, B.edge * 2); if (n === this.b[B.edge] && !this.one[B.edge]) relax(GOAL, d + (1 - B.t) * sb, B.edge * 2 + 1);
      for (let h = this.head[n]; h >= 0; h = this.nxt[h]) { const e = h >> 1; relax(h & 1 ? this.a[e] : this.b[e], d + this.secs(e), h); } }
    if (!isFinite(dist[GOAL])) return null; const path: number[] = []; let h = from[GOAL]; path.push(h); let n = h & 1 ? this.b[h >> 1] : this.a[h >> 1];
    while ((h = from[n]) >= 0) { path.push(h); n = h & 1 ? this.b[h >> 1] : this.a[h >> 1]; } path.push(A.edge * 2 + (h === -3 ? 1 : 0)); return this.build(path.reverse(), A, B, dist[GOAL]);
  }
  private build(path: number[], A: Snap, B: Snap, time: number): Route {
    const out: number[] = [], turns: Route['turns'] = [], P = this.pts; let L = 0; const put = (x: number, z: number) => { const n = out.length; if (n) { const d = Math.hypot(x - out[n - 2], z - out[n - 1]); if (d < 0.5) return; L += d; } out.push(x, z); };
    const piece = (h: number, t0: number, t1: number) => { const e = h >> 1, rev = h & 1, s = this.start[e], n = this.start[e + 1] - s, len = this.len[e]; let acc = 0, px = 0, pz = 0; const want0 = (rev ? 1 - t0 : t0) * len, want1 = (rev ? 1 - t1 : t1) * len;
      for (let i = 0; i < n; i++) { const k = (s + (rev ? n - 1 - i : i)) * 2, x = P[k], z = P[k + 1]; if (i) { const d = Math.hypot(x - px, z - pz), a = acc, b = acc + d; if (b > want0 && a < want1 && d > 0) { const u = Math.max(0, (want0 - a) / d), v = Math.min(1, (want1 - a) / d); put(px + (x - px) * u, pz + (z - pz) * u); put(px + (x - px) * v, pz + (z - pz) * v); } acc = b; } px = x; pz = z; } };
    if (!path.length) piece(A.edge * 2 + (B.t < A.t ? 1 : 0), A.t, B.t);
    else path.forEach((h, i) => { const n = out.length, rev = h & 1, t0 = i ? (rev ? 1 : 0) : A.t, t1 = i === path.length - 1 ? B.t : rev ? 0 : 1; const at = L; piece(h, t0, t1);
      if (n >= 4 && out.length >= n + 2) { const ax = out[n - 2] - out[n - 4], az = out[n - 1] - out[n - 3], bx = out[n] - out[n - 2], bz = out[n + 1] - out[n - 1], g = (Math.atan2(ax * bz - az * bx, ax * bx + az * bz) * 180) / Math.PI, node = h & 1 ? this.b[h >> 1] : this.a[h >> 1]; let deg = 0; for (let q = this.head[node]; q >= 0; q = this.nxt[q]) deg++; if (Math.abs(g) > 32 && deg > 1) turns.push({ at, dir: g, name: this.names[this.name[h >> 1]] }); } });
    return { pts: new Float32Array(out), length: L, time, turns };
  }
}
export const fold = (s: string) => s.toLowerCase().replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/i̇/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
