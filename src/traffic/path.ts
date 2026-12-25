import { along, bend, type LaneGraph, type Link, type Node, offsetOf, type Spot, type Way } from './lanes';
import { junctionsNear, type Stop } from './signals';

const N = 512, STEP = 10, AHEAD = 110, SIDE = 2.4;
/** Something on the way that may ask for a stop. `s` is where the nose has to be. */
export interface Mark { s: number; kind: 'light' | 'give' | 'end'; stop: Stop | null; node: Node | null; /** change of direction there, right positive */ turn: number; way: Way; h: number }
/** A stretch of the path on one link: path metres from `s`, link metres from `at`. */
export interface Leg { s: number; way: Way; k: number; at: number }
const A: Spot = { x: 0, z: 0, tx: 0, tz: 0 }, B: Spot = { x: 0, z: 0, tx: 0, tz: 0 }, C: Spot = { x: 0, z: 0, tx: 0, tz: 0 };
const ease = (t: number) => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };

/** The line one car is going to drive: lane centres joined by curves through the junctions, planned about 110 m ahead. Buffers are reused for the whole life of the pool. */
export class Path {
  x = new Float64Array(N); z = new Float64Array(N); s = new Float64Array(N); /** highest speed at each point, m/s */ v = new Float32Array(N); n = 0; marks: Mark[] = []; legs: Leg[] = []; /** stretches with a turn, for the indicators */ turns: { a: number; b: number; dir: 1 | -1 }[] = []; /** moves to another lane of the same road, from a to b; they can still be called off with stay() */ shifts: { a: number; b: number; from: number; dir: 1 | -1 }[] = []; private next: Way | null = null; private open = false; private i = 0; private slow = 0; private round = 0;
  constructor(private g: LaneGraph, private rnd: () => number = Math.random) {}
  get end() { return this.n ? this.s[this.n - 1] : 0; }
  /** Begin on a lane, `at` metres along the link. Returns the path position of the car. */
  start(way: Way, k: number, at: number): number { this.n = this.i = this.slow = 0; this.marks.length = this.legs.length = this.turns.length = this.shifts.length = 0; this.open = true; this.next = null; this.emit(way, k, at); this.extend(0); return Math.min(6, this.end / 2); }
  /** Move over to lane k of the same road, starting at path position s. */
  change(s: number, k: number, from = -1): void {
    const L = this.leg(s), at = L.at + (s - L.s) * L.way.dir, p = this.at(s, { ...A }); let m = 0; while (m < this.n && this.s[m] < s) m++; this.n = m; this.put(p.x, p.z, 14);
    this.marks.length = 0; this.turns.length = 0; this.shifts.length = 0; this.legs.length = this.legs.indexOf(L); this.open = true; this.next = null; this.i = Math.max(0, Math.min(this.i, this.n - 2)); this.slow = Math.min(this.slow, this.n - 1); this.emit(L.way, from < 0 ? L.k : from, at + 1.5 * L.way.dir, k, from >= 0); this.extend(s);
  }
  /** Somebody is beside: remain in the lane and drive on straight ahead instead. */
  stay(s: number, k: number) { this.change(s, k, k); }
  leg(s: number) { let L = this.legs[0]; for (const q of this.legs) if (q.s <= s) L = q; return L; }
  private put(x: number, z: number, v: number) { const n = this.n; let d = 0; if (n) { d = Math.hypot(x - this.x[n - 1], z - this.z[n - 1]); if (d < 0.25) { this.v[n - 1] = Math.min(this.v[n - 1], v); return; } } if (n >= N) return; this.x[n] = x; this.z[n] = z; this.s[n] = n ? this.s[n - 1] + d : 0; this.v[n] = v; this.n++; }
  /** Point of the path; also gives the direction there. */
  at(s: number, o: Spot): Spot { let i = Math.min(this.i, Math.max(0, this.n - 2)); while (i > 0 && this.s[i] > s) i--; while (i < this.n - 2 && this.s[i + 1] < s) i++; const d = this.s[i + 1] - this.s[i] || 1, t = (s - this.s[i]) / d, dx = this.x[i + 1] - this.x[i], dz = this.z[i + 1] - this.z[i]; o.x = this.x[i] + dx * t; o.z = this.z[i] + dz * t; o.tx = dx / d; o.tz = dz / d; return o; }
  /** First index at or after s, from where the car is. */
  from(s: number) { let i = this.i; while (i < this.n && this.s[i] < s) i++; return i; }
  /** Keep the plan long enough and forget what lies behind. */
  extend(s: number) {
    while (this.i < this.n - 2 && this.s[this.i + 1] < s - 6) this.i++;
    if (this.i > 90) { const c = this.i; for (const b of [this.x, this.z, this.s, this.v]) b.copyWithin(0, c, this.n); this.n -= c; this.slow = Math.max(0, this.slow - c); this.i = 0; }
    while (this.marks.length && this.marks[0].s < s - 1) this.marks.shift(); while (this.turns.length && this.turns[0].b < s) this.turns.shift(); while (this.shifts.length && this.shifts[0].b < s) this.shifts.shift(); while (this.legs.length > 1 && this.legs[1].s < s - 8) this.legs.shift();
    while (this.open && this.end - s < AHEAD && this.n < N - 90) { const L = this.legs[this.legs.length - 1], w = this.next; if (!w) { this.open = false; break; } this.emit(w, this.enter(L, w), -1); }
    this.bends();
  }
  /** The road that leads on with the least turn. */
  private on(w: Way): Way | null { let best: Way | null = null, c = Infinity; for (const o of this.g.end(w)?.out ?? []) { if (o.link === w.link) continue; const b = Math.abs(bend(w, o)); if (b < c) { c = b; best = o; } } return best; }
  /** The lane a car arrives in: the kerb lane after a right turn, the inner one after a left turn. */
  private enter(L: Leg, w: Way) { const b = bend(L.way, w), m = w.link.lanes - 1; if (L.way.link.road.link && !w.link.road.link && this.g.beside(L.way.link)?.side === -1) return m; return b > 0.6 ? 0 : b < -0.6 ? (w.link.ring ? 0 : m) : Math.min(m, L.k); }
  /** How far before a node the straight part of a lane stops. */
  private trim(n: Node | undefined, own: Link, other: Link | null, b: number) { if (!other || !n) return 0; const a = Math.abs(b); return a < 0.12 && Math.abs(offsetOf(own, 0) - offsetOf(other, 0)) < 0.3 ? 0.5 : a < 0.6 ? 4 : other.hw + SIDE + (b < 0 ? 1.5 : 0.5); }
  /** Lay the line along one link: from lane k0 at `at` (-1: joined to the last link) to the lane the next turn needs, or to lane `shift` at once. */
  private emit(w: Way, k0: number, at: number, shift = -1, straight = false) {
    const l = w.link, node = this.g.end(w), nx = straight ? this.on(w) : this.g.choose(w, this.rnd, (this.round = l.ring ? this.round + 1 : 0) > 3), prev = at < 0 ? this.legs[this.legs.length - 1] : null, b0 = prev ? bend(prev.way, w) : 0, b1 = nx ? bend(w, nx) : 0;
    const k1 = shift >= 0 ? shift : !nx ? k0 : b1 > 0.6 || (l.ring && !nx.link.ring) ? 0 : b1 < -0.6 || (!l.road.link && nx.link.road.link && this.g.beside(nx.link)?.side === -1) ? l.lanes - 1 : Math.min(k0, nx.link.lanes - 1);
    let t0 = prev ? this.trim(undefined, l, null, 0) + this.trim(this.g.end(prev.way), l, prev.way.link, b0) : 0, t1 = this.trim(node, l, nx?.link ?? null, b1); if (t0 + t1 > l.len * 0.9) { const q = (l.len * 0.9) / (t0 + t1); t0 *= q; t1 *= q; }
    const d = w.dir, a0 = prev ? (d > 0 ? t0 : l.len - t0) : Math.min(l.len, Math.max(0, at)), a1 = d > 0 ? l.len - t1 : t1, run = Math.max(0, (a1 - a0) * d), o0 = offsetOf(l, k0), o1 = offsetOf(l, k1), lim = Math.min(22, (l.road.speed / 3.6) * 0.9), blend = Math.min(lim > 17 ? lim * 3.2 : shift < 0 ? 32 : 22, run), wait = shift < 0 ? Math.max(0, Math.min(30, run - blend)) : 0;
    const push = this.g.beside(l)?.push;
    const lane = (s: number, o: Spot) => { along(l, Math.max(0, s - 1.5), 1, A); along(l, Math.min(l.len, s + 1.5), 1, B); const tx = (B.x - A.x) * d, tz = (B.z - A.z) * d, L = Math.hypot(tx, tz) || 1; along(l, s, d, o); o.tx = tx / L; o.tz = tz / L; const f = o0 + (o1 - o0) * ease(((s - a0) * d - wait) / (blend || 1)) + (push ? push[Math.min(push.length - 1, Math.round(s / 4))] : 0); o.x -= o.tz * f; o.z += o.tx * f; return o; };
    const p = lane(a0, C), px = p.x, pz = p.z, ptx = p.tx, ptz = p.tz;
    if (this.n > 1) {   // a smooth curve from the end of the last lane into this one
      const n = this.n, x0 = this.x[n - 1], z0 = this.z[n - 1]; let ux = x0 - this.x[n - 2], uz = z0 - this.z[n - 2]; const U = Math.hypot(ux, uz) || 1; ux /= U; uz /= U; const D = Math.hypot(px - x0, pz - z0), h = D * (0.36 + 0.1 * Math.abs(b0) / 1.57), m = Math.max(1, Math.ceil(D / 1.4)); if (D > 0.6) for (let i = 1; i < m; i++) { const t = i / m, q = 1 - t, a = q * q * q, b = 3 * q * q * t, c = 3 * q * t * t, e = t * t * t; this.put(a * x0 + b * (x0 + ux * h) + c * (px - ptx * h) + e * px, a * z0 + b * (z0 + uz * h) + c * (pz - ptz * h) + e * pz, lim); }
      const turn = this.turns[this.turns.length - 1]; if (turn && turn.b === Infinity) turn.b = this.end + D * 0.2;
    }
    this.put(px, pz, lim); const s1 = this.end; if (k0 !== k1) this.shifts.push({ a: s1 + wait, b: s1 + wait + blend, from: k0, dir: o1 > o0 ? 1 : -1 }); this.legs.push({ s: s1, way: w, k: k1, at: a0 });
    // vertices of the road, and enough points in between for bends of the lane
    const c = l.cum, m = c.length; let i = d > 0 ? 0 : m - 1; while (i >= 0 && i < m && (c[i] - a0) * d <= 0.5) i += d; let s = a0; while ((a1 - s) * d > 0.3) { let q = i >= 0 && i < m ? c[i] : a1; if ((q - a1) * d > 0) q = a1; const gap = (q - s) * d; if (gap > STEP) s += STEP * d; else { s = q; i += d; } const o = lane(s, C); this.put(o.x, o.z, lim); }
    const e = this.end, h = headingAt(this, e);
    // where to wait: at the lights, or before the kerb line of the road that is met
    let lit = false; for (const q of l.stops[d > 0 ? 0 : 1]) { const t = (q.at - a0) * d; if (t > 1) { this.marks.push({ s: Math.min(e, s1 + (t * (e - s1)) / (run || 1)), kind: 'light', stop: q.stop, node: null, turn: b1, way: w, h: q.stop.h }); lit = true; } }
    if (nx) { if (node && node.arms > 2 && !(lit || junctionsNear(node.x, node.z, 48).some((j) => Math.hypot(j.x - node.x, j.z - node.z) < j.r))) { let side = 0; for (const q of [...node.in, ...node.out]) if (q.link !== l && q.link !== nx.link) side = Math.max(side, q.link.hw); if (Math.abs(b1) > 0.6) side = Math.max(side, nx.link.hw); this.marks.push({ s: Math.max(s1, e - Math.max(0, Math.min(l.len * 0.6, side + 1.5) - t1)), kind: 'give', stop: null, node, turn: b1, way: w, h }); }
      const ring = nx.link.ring !== l.ring && (nx.link.ring || l.ring); if (Math.abs(b1) > 0.6 || (ring && l.ring)) this.turns.push({ a: e - 32, b: Infinity, dir: b1 > 0 || l.ring ? 1 : -1 }); }
    else this.marks.push({ s: e, kind: 'end', stop: null, node: null, turn: 0, way: w, h }); this.marks.sort((p, q) => p.s - q.s); this.next = nx;
  }
  /** Bends set the speed: about a quarter of what the tyres could hold. */
  private bends() {
    const n = this.n; let i = this.slow; for (; i < n; i++) { if (this.open && this.s[n - 1] - this.s[i] < 5 && i > 0) break; let a = i, b = i; while (a > 0 && this.s[i] - this.s[a] < 4) a--; while (b < n - 1 && this.s[b] - this.s[i] < 4) b++; if (a === i || b === i) continue; const k = Math.atan2((this.x[i] - this.x[a]) * (this.z[b] - this.z[i]) - (this.z[i] - this.z[a]) * (this.x[b] - this.x[i]), (this.x[i] - this.x[a]) * (this.x[b] - this.x[i]) + (this.z[i] - this.z[a]) * (this.z[b] - this.z[i])), r = (this.s[b] - this.s[a]) / 2; if (Math.abs(k) > 0.03) this.v[i] = Math.min(this.v[i], Math.max(3.2, Math.sqrt((2.3 * r) / Math.abs(k)))); } this.slow = Math.max(0, i);
  }
}
const headingAt = (p: Path, s: number) => { const o = p.at(s, { x: 0, z: 0, tx: 0, tz: 0 }); return Math.atan2(o.tx, -o.tz); };
