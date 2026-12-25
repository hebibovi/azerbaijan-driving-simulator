/** Where a car is on the road network, and what it is about to run into. Pure geometry on the graph that the traffic drives on. */
import { along, type Dir, type LaneGraph, type Link, type Node, offsetOf, type Spot } from '../traffic/lanes';

export interface Body { x: number; z: number; yaw: number; v: number }
export interface On { link: Link; dir: Dir; /** metres from the first point of the link */ s: number; /** metres to the right of the middle of the road, seen in the direction of travel */ off: number }
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The road a car is on. The last road is preferred, so that crossing streets do not take over in the middle of a junction. */
export function locate(g: LaneGraph, x: number, z: number, yaw: number, last: On | null): On | null {
  const hx = Math.sin(yaw), hz = -Math.cos(yaw); let best: On | null = null, cost = Infinity;
  for (const l of g.links) {
    const lx = x - l.ox, lz = z - l.oz; if (lx < -20 || lz < -20 || lx > 520 || lz > 520) continue;
    const P = l.road.pts;
    for (let i = 0; i + 3 < P.length; i += 2) {
      const bx = P[i + 2] - P[i], bz = P[i + 3] - P[i + 1], L = Math.hypot(bx, bz); if (L < 1e-3) continue;
      const t = Math.min(1, Math.max(0, ((lx - P[i]) * bx + (lz - P[i + 1]) * bz) / (L * L))), dx = lx - P[i] - bx * t, dz = lz - P[i + 1] - bz * t, d = Math.hypot(dx, dz); if (d > l.hw + 3) continue;
      const cos = (bx * hx + bz * hz) / L, dir: Dir = cos < 0 ? -1 : 1, c = Math.max(0, d - l.hw) * 2 + d * 0.15 + (1 - Math.abs(cos)) * 9 + (l.road.oneway && cos < 0 ? 4 : 0) - (last?.link === l ? 1.2 : 0);
      if (c < cost) { cost = c; best = { link: l, dir, s: l.cum[i / 2] + L * t, off: ((bx * dz - bz * dx) / L) * dir }; }
    }
  }
  return best;
}
const reach = (n: Node) => { let r = 0; for (const w of [...n.in, ...n.out]) r = Math.max(r, w.link.hw); return r + 4; };
/** The junction the car is in, if any. A node where one road only continues is not one. */
export function junctionAt(g: LaneGraph, on: On, x: number, z: number): Node | null {
  for (const dir of [1, -1] as const) { const n = g.end({ link: on.link, dir }); if (n && n.arms > 2 && Math.hypot(n.x - x, n.z - z) < reach(n)) return n; } return null;
}
export const laneWidth = (l: Link) => (l.hw * 2) / (l.road.oneway ? l.lanes : l.lanes * 2);
/** Lane nearest to the car (0 at the kerb) and how far the car is from its middle. */
export function laneOf(on: On): { k: number; dev: number } {
  let k = 0, dev = Infinity; for (let i = 0; i < on.link.lanes; i++) { const d = on.off - offsetOf(on.link, i); if (Math.abs(d) < Math.abs(dev)) { dev = d; k = i; } } return { k, dev };
}
/** Would a crossing car and this one be in the same place within `sec` seconds if both simply drive on? */
export function conflict(me: Body, b: Body, sec = 2.6): boolean {
  const cos = Math.cos(b.yaw - me.yaw); if (b.v < 1.5 || Math.abs(cos) > 0.8 || Math.hypot(b.x - me.x, b.z - me.z) > 45) return false;
  const v = Math.max(3.5, me.v), ax = Math.sin(me.yaw) * v, az = -Math.cos(me.yaw) * v, bx = Math.sin(b.yaw) * b.v, bz = -Math.cos(b.yaw) * b.v;
  for (let t = 0; t <= sec; t += 0.2) if (Math.hypot(b.x + bx * t - me.x - ax * t, b.z + bz * t - me.z - az * t) < 2.7) return true; return false;
}
const O: Spot = { x: 0, z: 0, tx: 0, tz: 0 };
/** Middle of a lane, `s` metres along a link, as a place to put a car. */
export function onLane(l: Link, dir: Dir, s: number, k: number): { x: number; z: number; yaw: number } { along(l, s, dir, O); const f = offsetOf(l, k); return { x: O.x - O.tz * f, z: O.z + O.tx * f, yaw: Math.atan2(O.tx, -O.tz) }; }
