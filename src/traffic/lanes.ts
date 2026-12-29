import { CHUNK, laneOffset, roadLanes, roadWidth } from '../core/geo';
import type { Road } from '../world/pack';
import { type Stop, stopsNear } from './signals';

/** Lanes that go one way on a road; lane 0 is at the kerb. */
export const lanesPerWay = (r: Road) => (r.oneway ? roadLanes(r.cls, true, r.link) : Math.max(1, roadLanes(r.cls, false, r.link) >> 1));
export type Dir = 1 | -1;
/** A piece of road between two nodes, as loaded. `rank`: lower goes first where roads meet without lights. */
export interface Link { road: Road; ox: number; oz: number; cum: Float32Array; len: number; hw: number; lanes: number; rank: number; ring: boolean; /** the nodes at its two ends */ ends: [string, string]; /** lights met driving forwards, and backwards */ stops: { at: number; stop: Stop }[][] }
export interface Way { link: Link; dir: Dir }
export interface Node { x: number; z: number; /** ways that leave from here */ out: Way[]; /** ways that end here */ in: Way[]; /** roads that meet: 2 where one road only continues */ arms: number }
export interface Spot { x: number; z: number; tx: number; tz: number }

export const usable = (r: Road) => r.cls <= 6 && !r.unpaved;
const key = (x: number, z: number) => Math.round(x * 10) + ',' + Math.round(z * 10);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Point and direction of travel at `s` metres from the first point of a link. */
export function along(l: Link, s: number, dir: Dir, o: Spot): Spot {
  const P = l.road.pts, c = l.cum; let lo = 1, hi = c.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; }
  const t = Math.min(1, Math.max(0, (s - c[lo - 1]) / (c[lo] - c[lo - 1] || 1))), dx = P[lo * 2] - P[lo * 2 - 2], dz = P[lo * 2 + 1] - P[lo * 2 - 1], L = Math.hypot(dx, dz) || 1;
  o.x = l.ox + P[lo * 2 - 2] + dx * t; o.z = l.oz + P[lo * 2 - 1] + dz * t; o.tx = (dx / L) * dir; o.tz = (dz / L) * dir; return o;
}
const A: Spot = { x: 0, z: 0, tx: 0, tz: 0 }, B: Spot = { x: 0, z: 0, tx: 0, tz: 0 };
/** Direction of a way where it starts or ends, over its first or last metres, so that a short kink at the node does not count. */
const turns = new WeakMap<Link, number[]>();
export function heading(w: Way, atEnd: boolean): number {
  let T = turns.get(w.link); if (!T) turns.set(w.link, (T = [])); const i = (w.dir > 0 ? 2 : 0) + (atEnd ? 1 : 0); return (T[i] ??= measure(w, atEnd));   // asked for again and again, and a road does not move
}
function measure(w: Way, atEnd: boolean): number {
  const l = w.link, d = Math.min(9, l.len), far = atEnd === w.dir > 0, a = along(l, far ? l.len - d : 0, 1, A), b = along(l, far ? l.len : d, 1, B); return Math.atan2((b.x - a.x) * w.dir, -(b.z - a.z) * w.dir);
}
/** Change of direction from one way to the next, in radians, right positive. */
export const bend = (a: Way, b: Way) => wrap(heading(b, false) - heading(a, true));
export const offsetOf = (l: Link, k: number) => laneOffset(l.road.cls, l.road.oneway, l.road.link, k);

/** The drivable graph of the loaded map. Nodes are the ends of the road pieces, which the map cuts at every junction. */
/** side: 1 the slip road is to the right of the main road, -1 to the left */
export interface Beside { side: 1 | -1; push: Float32Array }
export class LaneGraph {
  nodes = new Map<string, Node>(); links: Link[] = []; /** main roads */ main: Link[] = []; private made = new WeakMap<Road[], Link[]>();
  /** Links are kept while their chunk is loaded, so cars on them drive on through a rebuild. */
  rebuild(chunks: Iterable<[string, { roads: Road[] }]>, later = false) {
    this.nodes.clear(); this.links = []; this.main = []; this.besides.clear();
    for (const [k, p] of chunks) { const L = this.make(k, p.roads); for (const l of L) { this.links.push(l); if (l.road.cls <= 4) this.main.push(l); } }
    for (const l of this.links) for (const end of [0, 1] as const) { const n = this.node(l, end, true)!; if (end === 0 || !l.road.oneway) n.out.push({ link: l, dir: end ? -1 : 1 }); if (end === 1 || !l.road.oneway) n.in.push({ link: l, dir: end ? 1 : -1 }); }
    for (const n of this.nodes.values()) n.arms = new Set([...n.out, ...n.in].map((w) => w.link)).size;
    this.search = this.rings(); if (!later) this.step(Infinity);
  }
  private search: Generator<void, void> | null = null;
  /** Looks for roundabouts for so many milliseconds. Going through a whole city at once would stop the picture; until it is done, what was known stays. */
  step(ms: number) { if (!this.search) return; const end = performance.now() + ms; do if (this.search.next().done) { this.search = null; return; } while (performance.now() < end); }
  private *rings(): Generator<void, void> { const all = this.links, done = new Set<Link>(); let n = 0; for (const l of all) if (l.road.oneway && l.len < 250 && !done.has(l)) { const r = this.loop(l); if (r) for (const q of r) done.add(q); if (++n % 8 === 0) yield; } for (const l of all) l.ring = done.has(l); }
  private make(k: string, roads: Road[]): Link[] {
    let L = this.made.get(roads); if (L) return L; const [cx, cz] = k.split(',').map(Number), near = stopsNear(cx * CHUNK, cz * CHUNK, CHUNK);
    L = roads.filter(usable).map((r) => this.link(r, cx * CHUNK, cz * CHUNK, near)).filter((l) => l.len > 0.3); this.made.set(roads, L); return L;
  }
  /** Does the work of the next rebuild for one new chunk; true if there was one. */
  prepare(chunks: Iterable<[string, { roads: Road[] }]>) { for (const [k, p] of chunks) if (!this.made.has(p.roads)) { this.make(k, p.roads); return true; } return false; }
  private link(road: Road, ox: number, oz: number, near: Stop[]): Link {
    const P = road.pts, n = P.length / 2, cum = new Float32Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
    const l: Link = { road, ox, oz, cum, len: cum[n - 1], hw: roadWidth(road.cls, road.oneway, road.link) / 2, lanes: lanesPerWay(road), rank: road.cls + (road.link ? 2 : 0), ring: false, ends: [key(P[0] + ox, P[1] + oz), key(P[n * 2 - 2] + ox, P[n * 2 - 1] + oz)], stops: [[], []] };
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < n; i++) { const x = P[i * 2] + ox, z = P[i * 2 + 1] + oz; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (const stop of near) { if (stop.x < x0 - 4 || stop.x > x1 + 4 || stop.z < z0 - 4 || stop.z > z1 + 4) continue; let d = 4, at = -1; for (let s = 0; s <= l.len; s += 1) { const p = along(l, s, 1, A), q = Math.hypot(p.x - stop.x, p.z - stop.z); if (q < d) { d = q; at = s; } } if (at < 0) continue; const p = along(l, at, 1, A), f = p.tx * Math.sin(stop.h) - p.tz * Math.cos(stop.h); if (Math.abs(f) > 0.7 && (f > 0 || !road.oneway)) l.stops[f > 0 ? 0 : 1].push({ at, stop }); }
    return l;
  }
  private node(l: Link, end: 0 | 1, make = false) { const k = l.ends[end]; let n = this.nodes.get(k); if (!n && make) { const P = l.road.pts, i = end ? P.length - 2 : 0; this.nodes.set(k, (n = { x: P[i] + l.ox, z: P[i + 1] + l.oz, out: [], in: [], arms: 0 })); } return n; }
  /** The node a way leads to; undefined once its chunk is gone. */
  end(w: Way) { return this.node(w.link, w.dir > 0 ? 1 : 0); }
  private besides = new Map<Link, Beside | null>();
  /** Slip roads are drawn from the middle of the main road. Where one still lies on it, drivers keep to the outer lane: how far to move over, every 4 m. Fast roads only: in town the pieces are too short to change lanes in. */
  beside(l: Link): Beside | null {
    if (!l.road.link || !l.road.oneway) return null; let r = this.besides.get(l); if (r !== undefined) return r; const n = Math.ceil(l.len / 4) + 1, e = new Float32Array(n).fill(99), w = new Float32Array(n); let far = 0;
    for (let i = 0; i < n; i++) { const p = along(l, Math.min(l.len, i * 4), 1, A), x = p.x, z = p.z, tx = p.tx, tz = p.tz; for (const m of this.main) {
      if (m.road.link || !m.road.oneway || m.road.speed < 70) continue; const P = m.road.pts, X = x - m.ox, Z = z - m.oz; for (let k = 0; k + 3 < P.length; k += 2) { const bx = P[k + 2] - P[k], bz = P[k + 3] - P[k + 1], L = Math.hypot(bx, bz) || 1, t = ((X - P[k]) * bx + (Z - P[k + 1]) * bz) / L; if (t < -1 || t > L + 1 || (bx * tx + bz * tz) / L < 0.8) continue; const q = ((Z - P[k + 1]) * bx - (X - P[k]) * bz) / L; if (Math.abs(q) < Math.min(m.hw + 1, Math.abs(e[i]))) { e[i] = q; w[i] = offsetOf(m, 0); } } }
      if (e[i] < 90 && Math.abs(e[i]) > Math.abs(far)) far = e[i]; }
    const side = far < -0.7 ? -1 : 1; let any = false; const push = new Float32Array(n); for (let i = 0; i < n; i++) if (e[i] < 90 && e[i] * side < w[i]) { push[i] = side * w[i] - e[i]; any = true; }
    r = any ? { side, push } : null; this.besides.set(l, r); return r;
  }
  /** The roundabout a one-way link is part of: a small loop driven anticlockwise and close to a circle. */
  private loop(first: Link): Link[] | null {
    const q = [first], start = this.node(first, 0); let L = first.len, c = first;
    while (this.node(c, 1) !== start) { if (q.length > 24 || L > 500) return null; const w: Way = { link: c, dir: 1 }; let best: Link | null = null, g = 1e9; for (const o of this.node(c, 1)!.out) if (o.link.road.oneway && !q.includes(o.link)) { const b = bend(w, o); if (b < g) { g = b; best = o.link; } } if (!best) return null; q.push(best); L += best.len; c = best; }
    if (L < 30 || L > 500) return null; let S = 0; for (const l of q) { const P = l.road.pts, ox = l.ox - first.ox, oz = l.oz - first.oz; for (let i = 0; i + 3 < P.length; i += 2) S += (P[i] + ox) * (P[i + 3] + oz) - (P[i + 2] + ox) * (P[i + 1] + oz); } return (4 * Math.PI * (S / -2)) / (L * L) > 0.8 ? q : null;
  }
  /** Where a driver goes next: mostly on along the same or a bigger road, never back, and not into a dead end if there is another way. `leave`: it has gone round a roundabout long enough. */
  choose(w: Way, rnd: () => number, leave = false): Way | null {
    const n = this.end(w); if (!n) return null; let sum = 0; const opt: { w: Way; p: number }[] = [];
    for (const o of n.out) { if (o.link === w.link) continue; const b = Math.abs(bend(w, o)); if (b > 2.6) continue; const far = this.end(o), blind = !far || (o.link.len < 200 && !far.out.some((q) => q.link !== o.link)); let p = (b < 0.6 ? 4 : 1) * (o.link.rank <= w.link.rank ? 2 : 0.7) * (blind ? 0.01 : 1); if (w.link.ring && o.link.ring) p = leave ? 0.001 : 2; else if (w.link.ring) p = 1.6; opt.push({ w: o, p }); sum += p; }
    let r = rnd() * sum; for (const o of opt) if ((r -= o.p) <= 0) return o.w; return opt[opt.length - 1]?.w ?? null;
  }
}
