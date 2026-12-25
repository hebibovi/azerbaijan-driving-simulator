import { openHeader } from '../world/pack';
import { fullName } from './names';

export interface Snap { edge: number; t: number; x: number; z: number; dist: number }
/** One manoeuvre. dir is the change of heading in degrees, right positive; exit counts roundabout exits. */
export interface Step { at: number; kind: 'start' | 'turn' | 'keep' | 'exit' | 'merge' | 'ring' | 'uturn' | 'end'; dir: number; name: string; exit: number }
/** when: seconds from the start at every point. path: the edges driven, id * 2, plus 1 against the drawn direction. gap: from the end of the route to the chosen point. */
export interface Route { pts: Float32Array; when: Float32Array; path: Int32Array; length: number; time: number; gap: number; turns: Step[] }
/** Parts of the network with fewer nodes than this are dead ends of the data: yards, islands of track. */
const CORE = 500, UTURN = 25;
const deg = (ax: number, az: number, bx: number, bz: number) => (Math.atan2(ax * bz - az * bx, ax * bx + az * bz) * 180) / Math.PI;
const SPEEDF = [0.95, 0.85, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.35];

/** Compact routable graph for the 2D map; files can be appended (Baku first, then the country). */
export class NavGraph {
  n = 0; edges = 0; a: number[] = []; b: number[] = []; cls: Uint8Array = new Uint8Array(0); one: Uint8Array = new Uint8Array(0); link: Uint8Array = new Uint8Array(0); speed: Uint8Array = new Uint8Array(0); name: Uint32Array = new Uint32Array(0); start: Uint32Array = new Uint32Array(1); pts: Int32Array = new Int32Array(0); len: Float32Array = new Float32Array(0);
  names: string[] = []; private ids = new Map<number, number>(); nx: number[] = []; nz: number[] = []; private head: Int32Array = new Int32Array(0); private nxt: Int32Array = new Int32Array(0); private vmax = 30;
  /** Strongly connected part of every node (each node of a part can drive to each other one), and its size. */
  comp: Int32Array = new Int32Array(0); size: number[] = []; private rings = new Map<number, number[] | null>(); /** why the last route was null: no road near, or the two roads are not joined */ why: '' | 'far' | 'split' = '';
  grid = new Map<number, number[]>(); static CELL = 1000;
  static cell(x: number, z: number) { return (Math.floor(x / 1000) + 2000) * 4096 + Math.floor(z / 1000) + 2000; }
  add(raw: Uint8Array) {
    const [h, r] = openHeader<{ n: number; s: string[] }>(raw), E0 = this.edges, E = E0 + h.n, grow = <T extends Uint8Array | Uint32Array | Float32Array>(o: T, n: number) => { const q = new (o.constructor as new (n: number) => T)(n); q.set(o as never); return q; };
    this.cls = grow(this.cls, E); this.one = grow(this.one, E); this.link = grow(this.link, E); this.speed = grow(this.speed, E); this.name = grow(this.name, E); this.start = grow(this.start, E + 1); this.len = grow(this.len, E);
    const nb = this.names.length; for (const s of h.s) this.names.push(fullName(s)); const P: number[] = []; const base = this.pts.length; let last = 0;
    const id = (g: number, x: number, z: number) => { let i = this.ids.get(g); if (i === undefined) { i = this.n++; this.ids.set(g, i); this.nx.push(x); this.nz.push(z); } return i; };
    for (let e = E0; e < E; e++) {
      const f = r.u(); this.cls[e] = f & 15; this.one[e] = (f >> 4) & 1; this.link[e] = (f >> 5) & 1; this.speed[e] = r.u(); this.name[e] = nb + r.u(); const g0 = last + r.s(), g1 = g0 + r.s(); last = g0; const m = r.u(); let x = 0, z = 0, L = 0, x0 = 0, z0 = 0;
      const seen = new Set<number>();
      for (let i = 0; i < m; i++) { const dx = r.s(), dz = r.s(); x += dx; z += dz; if (i) L += Math.hypot(dx, dz); else { x0 = x; z0 = z; } P.push(x, z);
        const st = i ? Math.ceil(Math.hypot(dx, dz) / 700) : 1; for (let k = 1; k <= st; k++) { const c = NavGraph.cell(x - dx * (i ? 1 - k / st : 0), z - dz * (i ? 1 - k / st : 0)); if (!seen.has(c)) { seen.add(c); (this.grid.get(c) ?? this.grid.set(c, []).get(c)!).push(e); } } }
      this.a[e] = id(g0, x0, z0); this.b[e] = id(g1, x, z); this.len[e] = Math.max(1, L); this.start[e + 1] = (base + P.length) / 2;
    }
    const pts = new Int32Array(base + P.length); pts.set(this.pts); for (let i = 0; i < P.length; i++) pts[base + i] = P[i]; this.pts = pts; this.edges = E;
    this.head = new Int32Array(this.n).fill(-1); this.nxt = new Int32Array(E * 2).fill(-1); for (let e = 0; e < E; e++) { this.nxt[e * 2] = this.head[this.a[e]]; this.head[this.a[e]] = e * 2; if (!this.one[e]) { this.nxt[e * 2 + 1] = this.head[this.b[e]]; this.head[this.b[e]] = e * 2 + 1; } }
    for (let e = E0; e < E; e++) this.vmax = Math.max(this.vmax, this.len[e] / this.secs(e)); this.rings.clear(); this.parts();
  }
  private end(h: number) { return h & 1 ? this.a[h >> 1] : this.b[h >> 1]; }
  /** Tarjan without recursion. */
  private parts() {
    const N = this.n, id = new Int32Array(N).fill(-1), lo = new Int32Array(N), it = Int32Array.from(this.head), st = new Int32Array(N), call = new Int32Array(N), comp = new Int32Array(N).fill(-1); this.size = []; let k = 0, sp = 0;
    for (let r = 0; r < N; r++) { if (id[r] >= 0) continue; let cp = 0; call[cp++] = r; id[r] = lo[r] = k++; st[sp++] = r;
      while (cp) { const n = call[cp - 1], h = it[n]; if (h >= 0) { it[n] = this.nxt[h]; const m = this.end(h); if (id[m] < 0) { id[m] = lo[m] = k++; st[sp++] = m; call[cp++] = m; } else if (comp[m] < 0 && id[m] < lo[n]) lo[n] = id[m]; }
        else { cp--; if (lo[n] === id[n]) { let c = 0, m; do { m = st[--sp]; comp[m] = this.size.length; c++; } while (m !== n); this.size.push(c); } if (cp && lo[n] < lo[call[cp - 1]]) lo[call[cp - 1]] = lo[n]; } } }
    this.comp = comp;
  }
  /** The part an edge lies in, or -1 between parts. */
  part(e: number) { const c = this.comp[this.a[e]]; return c === this.comp[this.b[e]] ? c : -1; }
  snap(x: number, z: number, max = 6000, hx = 0, hz = 0, ok?: (e: number) => boolean): Snap | null {
    let best: (Snap & { c: number }) | null = null;
    for (let ring = 0; ring * 1000 <= max; ring++) {
      if (best && best.c < (ring - 1) * 1000) break;
      for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        for (const e of this.grid.get(NavGraph.cell(x + i * 1000, z + j * 1000)) ?? []) { if (ok && !ok(e)) continue; let s = 0; const P = this.pts;
          for (let k = this.start[e]; k < this.start[e + 1] - 1; k++) { const ax = P[k * 2], az = P[k * 2 + 1], bx = P[k * 2 + 2] - ax, bz = P[k * 2 + 3] - az, l = Math.hypot(bx, bz); if (!l) continue; const t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / (l * l))), X = ax + bx * t, Z = az + bz * t, d = Math.hypot(x - X, z - Z);
            const c = d + (this.one[e] && (hx || hz) && (bx * hx + bz * hz) / l < -0.3 ? 14 : 0); if (!best || c < best.c) best = { edge: e, t: (s + l * t) / this.len[e], x: X, z: Z, dist: d, c }; s += l; } } }
    }
    return best && best.dist <= max ? best : null;
  }
  private secs(e: number) { return this.len[e] / ((Math.max(15, this.speed[e]) / 3.6) * SPEEDF[this.cls[e]]); }
  /** Fastest way over connected roads, one-way streets respected. A point whose nearest road is cut off from the network uses the nearest road that is joined to it. */
  route(x0: number, z0: number, x1: number, z1: number, hx = 0, hz = 0): Route | null {
    const A = this.snap(x0, z0, 6000, hx, hz), B = this.snap(x1, z1); this.why = 'far'; if (!A || !B) return null; let r = this.find(A, B, hx, hz);
    if (!r) { const big = (e: number) => { const c = this.part(e); return c >= 0 && this.size[c] >= CORE; }, A2 = big(A.edge) ? A : this.snap(x0, z0, 6000, hx, hz, big); this.why = 'split'; if (!A2) return null; const c = this.part(A2.edge); if (big(B.edge) && this.part(B.edge) !== c) return null;
      const B2 = this.part(B.edge) === c ? B : this.snap(x1, z1, 6000, 0, 0, (e) => this.part(e) === c); if (!B2) return null; r = this.find(A2, B2, hx, hz); if (r) r.gap = Math.hypot(B2.x - x1, B2.z - z1); if (!r) return null; } else r.gap = B.dist;
    this.why = ''; const n = r.pts.length, P = r.pts, last = r.turns[r.turns.length - 1]; if (r.gap > 8 && n > 3) { const g = deg(P[n - 2] - P[n - 4], P[n - 1] - P[n - 3], x1 - P[n - 2], z1 - P[n - 1]); if (Math.abs(g) > 25 && Math.abs(g) < 155) last.dir = g; } return r;
  }
  /** Which way an edge runs near a snapped point: 1 along the heading, -1 against it, 0 unknown. */
  private along(s: Snap, hx: number, hz: number) { if (!hx && !hz) return 0; const p = this.at(s.edge, Math.max(0, s.t * this.len[s.edge] - 3)), q = this.at(s.edge, Math.min(this.len[s.edge], s.t * this.len[s.edge] + 3)), d = (q[0] - p[0]) * hx + (q[1] - p[1]) * hz; return Math.sign(d); }
  private at(e: number, d: number): [number, number] { const P = this.pts; let k = this.start[e], a = 0; const n = this.start[e + 1] - 1; for (; k < n; k++) { const l = Math.hypot(P[k * 2 + 2] - P[k * 2], P[k * 2 + 3] - P[k * 2 + 1]); if (a + l >= d && l) { const t = (d - a) / l; return [P[k * 2] + (P[k * 2 + 2] - P[k * 2]) * t, P[k * 2 + 1] + (P[k * 2 + 3] - P[k * 2 + 1]) * t]; } a += l; } return [P[n * 2], P[n * 2 + 1]]; }
  private find(A: Snap, B: Snap, hx: number, hz: number): Route | null {
    const way = this.along(A, hx, hz), vmax = this.vmax * 1.001; const N = this.n, dist = new Float64Array(N + 1).fill(Infinity), from = new Int32Array(N + 1).fill(-1), H: number[] = [], K: number[] = [];
    const push = (n: number, k: number) => { let i = H.length; H.push(n); K.push(k); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; H[i] = H[p]; K[i] = K[p]; i = p; } H[i] = n; K[i] = k; };
    const pop = () => { const n = H[0], l = H.pop()!, k = K.pop()!; if (H.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && K[c + 1] < K[c]) c++; if (K[c] >= k) break; H[i] = H[c]; K[i] = K[c]; i = c; } H[i] = l; K[i] = k; } return n; };
    const est = (n: number) => Math.hypot(this.nx[n] - B.x, this.nz[n] - B.z) / vmax, relax = (n: number, d: number, f: number) => { if (d < dist[n] - 1e-9) { dist[n] = d; from[n] = f; push(n, d + (n === N ? 0 : est(n))); } };
    const sa = this.secs(A.edge), sb = this.secs(B.edge), GOAL = N; if (A.edge === B.edge && (B.t >= A.t || !this.one[A.edge])) return this.build([A.edge * 2 + (B.t < A.t ? 1 : 0)], A, B, way);
    relax(this.b[A.edge], (1 - A.t) * sa + (way < 0 ? UTURN : 0), -2); if (!this.one[A.edge]) relax(this.a[A.edge], A.t * sa + (way > 0 ? UTURN : 0), -3);
    const closed = new Uint8Array(N + 1);
    while (H.length) { const n = pop(); if (closed[n]) continue; closed[n] = 1; if (n === GOAL) break; const d = dist[n];
      if (n === this.a[B.edge]) relax(GOAL, d + B.t * sb, B.edge * 2); if (n === this.b[B.edge] && !this.one[B.edge]) relax(GOAL, d + (1 - B.t) * sb, B.edge * 2 + 1);
      for (let h = this.head[n]; h >= 0; h = this.nxt[h]) { const e = h >> 1; relax(h & 1 ? this.a[e] : this.b[e], d + this.secs(e), h); } }
    if (!isFinite(dist[GOAL])) return null; const path: number[] = []; let h = from[GOAL]; path.push(h); let n = h & 1 ? this.b[h >> 1] : this.a[h >> 1];
    while ((h = from[n]) >= 0) { path.push(h); n = h & 1 ? this.b[h >> 1] : this.a[h >> 1]; } path.push(A.edge * 2 + (h === -3 ? 1 : 0)); return this.build(path.reverse(), A, B, way);
  }
  private build(path: number[], A: Snap, B: Snap, way: number): Route {
    const out: number[] = [], when: number[] = [], P = this.pts, at: number[] = []; let L = 0, T = 0; const put = (x: number, z: number, v: number) => { const n = out.length; if (n) { const d = Math.hypot(x - out[n - 2], z - out[n - 1]); if (d < 0.5) return; L += d; T += d / v; } out.push(x, z); when.push(T); };
    const piece = (h: number, t0: number, t1: number) => { const e = h >> 1, rev = h & 1, s = this.start[e], n = this.start[e + 1] - s, len = this.len[e], sp = len / this.secs(e); let acc = 0, px = 0, pz = 0; const want0 = (rev ? 1 - t0 : t0) * len, want1 = (rev ? 1 - t1 : t1) * len;
      for (let i = 0; i < n; i++) { const k = (s + (rev ? n - 1 - i : i)) * 2, x = P[k], z = P[k + 1]; if (i) { const d = Math.hypot(x - px, z - pz), a = acc, b = acc + d; if (b > want0 && a < want1 && d > 0) { const u = Math.max(0, (want0 - a) / d), v = Math.min(1, (want1 - a) / d); put(px + (x - px) * u, pz + (z - pz) * u, sp); put(px + (x - px) * v, pz + (z - pz) * v, sp); } acc = b; } px = x; pz = z; } };
    path.forEach((h, i) => { const rev = h & 1; at.push(L); piece(h, i ? (rev ? 1 : 0) : A.t, i === path.length - 1 ? B.t : rev ? 0 : 1); }); at.push(L);
    const back = way !== 0 && way !== (path[0] & 1 ? -1 : 1), turns: Step[] = [{ at: back ? 12 : 0, kind: back ? 'uturn' : 'start', dir: back ? -180 : 0, name: this.label(path[0]), exit: 0 }, ...this.steps(path, at), { at: L, kind: 'end', dir: 0, name: '', exit: 0 }];
    return { pts: new Float32Array(out), when: new Float32Array(when), path: Int32Array.from(path), length: L, time: T, gap: B.dist, turns };
  }
  private label(h: number) { return this.names[this.name[h >> 1]]; }
  /** Direction of a driven edge at its start (or end), over at most 18 m so that a short kink does not count. */
  private heading(h: number, last: boolean): [number, number] { const e = h >> 1, l = this.len[e], d = Math.min(18, l), rev = !!(h & 1), low = rev === last, p = this.at(e, low ? 0 : l - d), q = this.at(e, low ? d : l); return rev ? [p[0] - q[0], p[1] - q[1]] : [q[0] - p[0], q[1] - p[1]]; }
  /** Edges of the roundabout an edge belongs to: a small one-way loop, driven anticlockwise and close to a circle (a square block of one-way streets is not). */
  ring(e: number): number[] | null {
    const had = this.rings.get(e); if (had !== undefined) return had; let res: number[] | null = null;
    if (this.one[e] && this.len[e] < 500) { const q = [e]; let L = this.len[e], c = e; while (q.length < 24 && this.b[c] !== this.a[e] && L < 500) { const [ax, az] = this.heading(c * 2, true); let bg = 1e9, bh = -1; for (let h = this.head[this.b[c]]; h >= 0; h = this.nxt[h]) { if (h & 1 || !this.one[h >> 1]) continue; const [bx, bz] = this.heading(h, false), g = deg(ax, az, bx, bz); if (g < bg) { bg = g; bh = h; } } if (bh < 0 || q.includes(bh >> 1)) break; c = bh >> 1; q.push(c); L += this.len[c]; }
      if (this.b[c] === this.a[e] && L > 30 && L < 500) { let S = 0; for (const k of q) for (let i = this.start[k]; i < this.start[k + 1] - 1; i++) S += this.pts[i * 2] * this.pts[i * 2 + 3] - this.pts[i * 2 + 2] * this.pts[i * 2 + 1]; S /= -2; if ((4 * Math.PI * S) / (L * L) > 0.82) res = q; } }
    if (res) for (const k of res) this.rings.set(k, res); else this.rings.set(e, null); return res;
  }
  /** Other ways to leave a junction, with their angle; the way back does not count. */
  private others(a: number, b: number) { const v = this.heading(a, true), r: { h: number; g: number }[] = []; for (let h = this.head[this.end(a)]; h >= 0; h = this.nxt[h]) { if (h === b || h >> 1 === a >> 1) continue; const w = this.heading(h, false); r.push({ h, g: deg(...v, ...w) }); } return r; }
  private steps(path: number[], at: number[]): Step[] {
    const R: Step[] = [], n = path.length, bend = (a: number, b: number) => deg(...this.heading(a, true), ...this.heading(b, false)), add = (i: number, kind: Step['kind'], dir: number, to: number, exit = 0) => R.push({ at: at[i], kind, dir, name: this.label(path[Math.min(n - 1, to)]), exit });
    for (let i = 1; i < n; i++) {
      const a = path[i - 1], b = path[i], ea = a >> 1, eb = b >> 1, ring = this.ring(eb);
      if (ring && !ring.includes(ea)) { let j = i, exits = 0; while (j < n && ring.includes(path[j] >> 1)) { for (let h = this.head[this.end(path[j])]; h >= 0; h = this.nxt[h]) if (!ring.includes(h >> 1)) { exits++; break; } j++; } if (j < n) { add(i, 'ring', deg(...this.heading(a, true), ...this.heading(path[j], false)), j, Math.max(1, exits)); i = j; continue; } i = j; continue; }
      const alt = this.others(a, b), g = bend(a, b); if (!alt.length) continue;
      if (this.link[eb] && !this.link[ea]) { let j = i; while (j < n - 1 && this.link[path[j] >> 1]) j++; const len = at[j] - at[i], main = alt.reduce((p, q) => (Math.abs(q.g) < Math.abs(p.g) ? q : p)), whole = bend(a, path[j]);
        if (len < 200 && !this.link[path[j] >> 1]) { if (Math.abs(whole) > 30) add(i, Math.abs(whole) > 160 ? 'uturn' : 'turn', whole, j); i = j; continue; }
        add(i, 'exit', g >= main.g ? Math.max(20, g) : Math.min(-20, g), j); continue; }
      if (this.link[ea] && !this.link[eb] && Math.abs(g) < 40) { add(i, 'merge', g || 1, i); continue; }
      const near = alt.filter((q) => Math.abs(q.g) < 40 && this.cls[q.h >> 1] <= this.cls[eb] + 1 && (!this.link[q.h >> 1] || this.link[eb])), same = !!this.label(a) && this.label(a) === this.label(b);
      if (Math.abs(g) < 30) { if (near.length && this.cls[eb] <= 5 && !(same && near.every((q) => Math.abs(q.g) > Math.abs(g))) && near.some((q) => Math.abs(q.g) < Math.abs(g) + 25 && (this.link[eb] || !same))) { const q = near.reduce((p, k) => (Math.abs(k.g - g) < Math.abs(p.g - g) ? k : p)); add(i, 'keep', g > q.g ? 25 : -25, i); } continue; }
      // the road itself bends and only smaller roads leave it
      if (Math.abs(g) < 60 && (same || this.cls[ea] === this.cls[eb]) && alt.every((q) => Math.abs(q.g) > Math.abs(g) && this.cls[q.h >> 1] >= this.cls[eb])) continue;
      // both halves of a divided road count as one turn
      let sum = g, j = i; while (j + 1 < n && at[j + 1] - at[i] < 34 && at[j + 1] > at[j]) { const k = bend(path[j], path[j + 1]); if (Math.abs(k) >= 20 && Math.sign(k) !== Math.sign(g)) break; sum += k; j++; if (Math.abs(sum) > 190) break; }
      while (j > i && Math.abs(bend(path[j - 1], path[j])) < 20) { sum -= bend(path[j - 1], path[j]); j--; } add(i, Math.abs(sum) > 160 ? 'uturn' : 'turn', sum, j); i = j;
    }
    return R;
  }
}
