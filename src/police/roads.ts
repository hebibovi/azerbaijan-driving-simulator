import { roadWidth } from '../core/geo';
import { along, type Dir, type LaneGraph, type Link, type Node, type Spot } from '../traffic/lanes';

export interface OnRoad { link: Link; at: number; d: number }
/** The piece of road closest to a point. */
export function closest(g: LaneGraph, x: number, z: number, max = 60): OnRoad | null {
  let b: OnRoad | null = null, D = max; for (const l of g.links) { const P = l.road.pts, X = x - l.ox, Z = z - l.oz, c = l.cum; if (Math.hypot(P[0] - X, P[1] - Z) > l.len + D) continue; for (let i = 0; i + 3 < P.length; i += 2) { const ax = P[i], az = P[i + 1], bx = P[i + 2] - ax, bz = P[i + 3] - az, q = bx * bx + bz * bz || 1, t = Math.min(1, Math.max(0, ((X - ax) * bx + (Z - az) * bz) / q)), d = Math.hypot(X - ax - bx * t, Z - az - bz * t); if (d < D) { D = d; b = { link: l, at: c[i / 2] + Math.sqrt(q) * t, d }; } } } return b;
}
const S: Spot = { x: 0, z: 0, tx: 0, tz: 0 };
/** Right-hand side of a two-way road, as far from the middle as a fast driver would be. */
const keep = (l: Link, right: boolean) => (right && !l.road.oneway ? roadWidth(l.road.cls, false, l.road.link) * 0.22 : 0);
function lay(out: number[], l: Link, a: number, b: number, right: boolean) { const n = Math.max(1, Math.ceil(Math.abs(b - a) / 9)), dir: Dir = b >= a ? 1 : -1, o = keep(l, right); for (let i = 0; i <= n; i++) { const p = along(l, a + ((b - a) * i) / n, dir, S), x = p.x - p.tz * o, z = p.z + p.tx * o, k = out.length; if (k && Math.hypot(out[k - 2] - x, out[k - 1] - z) < 2) continue; out.push(x, z); } }
/** A way through the streets as a line to follow, in world metres. Going against a one-way street is possible, but dear. null: the two places are not joined on the loaded map. */
export function way(g: LaneGraph, from: OnRoad, to: OnRoad, yaw: number): Float32Array | null {
  const out: number[] = []; if (from.link === to.link) { lay(out, from.link, from.at, to.at, true); return out.length > 2 ? Float32Array.from(out) : null; }
  const cost = new Map<Node, number>(), back = new Map<Node, { n: Node | null; link: Link; dir: Dir }>(), open: { n: Node; c: number; f: number }[] = [], E = along(to.link, to.at, 1, { x: 0, z: 0, tx: 0, tz: 0 }), ex = E.x, ez = E.z;
  const put = (n: Node | undefined, c: number, p: { n: Node | null; link: Link; dir: Dir }) => { if (!n || c >= (cost.get(n) ?? Infinity)) return; cost.set(n, c); back.set(n, p); const q = { n, c, f: c + Math.hypot(n.x - ex, n.z - ez) * 0.8 }; let i = open.length; open.push(q); while (i > 0) { const k = (i - 1) >> 1; if (open[k].f <= q.f) break; open[i] = open[k]; i = k; } open[i] = q; };
  const pop = () => { const top = open[0], q = open.pop()!; if (open.length) { let i = 0; for (;;) { let k = i * 2 + 1; if (k >= open.length) break; if (k + 1 < open.length && open[k + 1].f < open[k].f) k++; if (open[k].f >= q.f) break; open[i] = open[k]; i = k; } open[i] = q; } return top; };
  const wrong = (l: Link, dir: Dir) => (dir < 0 && l.road.oneway ? 2.5 : 1), slow = (l: Link) => 1 + l.road.cls * 0.06, F = from.link, T = to.link, p = along(F, from.at, 1, S), ahead = p.tx * Math.sin(yaw) - p.tz * Math.cos(yaw) > 0;
  put(g.end({ link: F, dir: 1 }), (F.len - from.at) * wrong(F, 1) + (ahead ? 0 : 25), { n: null, link: F, dir: 1 }); put(g.end({ link: F, dir: -1 }), from.at * wrong(F, -1) + (ahead ? 25 : 0), { n: null, link: F, dir: -1 });
  const a = g.end({ link: T, dir: -1 }), b = g.end({ link: T, dir: 1 }); let best = Infinity, last: { n: Node; dir: Dir } | null = null, k = 0;
  while (open.length && k++ < 4000) { const q = pop(); if (q.c > (cost.get(q.n) ?? 0)) continue; if (q.f >= best) break; if (q.n === a && q.c + to.at < best) { best = q.c + to.at; last = { n: q.n, dir: 1 }; } if (q.n === b) { const c = q.c + (T.len - to.at) * wrong(T, -1); if (c < best) { best = c; last = { n: q.n, dir: -1 }; } }
    for (const w of q.n.out) put(g.end(w), q.c + w.link.len * slow(w.link) * wrong(w.link, w.dir), { n: q.n, link: w.link, dir: w.dir }); for (const w of q.n.in) if (w.link.road.oneway) put(g.end({ link: w.link, dir: -1 }), q.c + w.link.len * slow(w.link) * 2.5, { n: q.n, link: w.link, dir: -1 }); }
  if (!last) return null; const legs: { link: Link; dir: Dir; n: Node | null }[] = []; for (let n: Node | null = last.n; n; ) { const q: { n: Node | null; link: Link; dir: Dir } = back.get(n)!; legs.push(q); n = q.n; if (legs.length > 900) return null; } legs.reverse();
  legs.forEach((q, i) => lay(out, q.link, i ? (q.dir > 0 ? 0 : q.link.len) : from.at, q.dir > 0 ? q.link.len : 0, true)); lay(out, T, last.dir > 0 ? 0 : T.len, to.at, true); return out.length > 2 ? Float32Array.from(out) : null;
}
