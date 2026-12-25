/** The learner's head: looks at the road like a driver and works the pedals, the wheel and the indicator. No Node imports: the browser test drives the real game with it. */
import { conflict, wrap } from '../../src/school/place';
import type { Session } from '../../src/school/session';
import type { Sign } from '../../src/school/examiner';
import { type LaneGraph, type Way, along, offsetOf } from '../../src/traffic/lanes';
import { Path } from '../../src/traffic/path';
import { light } from '../../src/traffic/signals';
import type { Traffic } from '../../src/traffic/traffic';
import type { Signals } from '../../src/vehicle/signals';
import { type Car, type Controls, steerLimit } from '../../src/vehicle/physics';
import { SIGNS } from '../../src/world/infra';

export interface Habits { noSignal?: boolean; runRed?: boolean; rollStop?: boolean; hurry?: number; trafficMax?: number; /** changes lanes when the lesson asks for it */ lanes?: boolean; /** motorway driving: the speed to keep in m/s, overtaking slower cars */ cruise?: number; /** never overtakes */ stay?: boolean }
const O = { x: 0, z: 0, tx: 0, tz: 1 };
import { rng } from '../../src/core/rng';
export { rng };
export interface Eyes { pts: Float32Array; start: [number, number, number]; car: Car; traffic: Traffic; signs: () => Sign[]; signals: Signals; session: { goals: Session['goals']; step: number } }
export function pilot({ pts: P, start, car, traffic: T, signs, signals: sig, session }: Eyes, H: Habits = {}): (dt: number) => Controls {
  const G = T.graph, cum = [0]; for (let i = 2; i < P.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]));
  const near = (x: number, z: number, from: number, to: number) => { let b = Infinity, s = from; for (let i = 0; i + 3 < P.length; i += 2) { const k = i / 2; if (cum[k + 1] < from || cum[k] > to) continue; const bx = P[i + 2] - P[i], bz = P[i + 3] - P[i + 1], l2 = bx * bx + bz * bz || 1, t = Math.min(1, Math.max(0, ((x - P[i]) * bx + (z - P[i + 1]) * bz) / l2)), d = Math.hypot(x - P[i] - bx * t, z - P[i + 1] - bz * t); if (d < b - 0.01) { b = d; s = cum[k] + Math.sqrt(l2) * t; } } return { d: b, s }; };
  // the traffic's own way of laying a line through lanes and junctions, but the way is that of the course
  let rs = 0; const guided = Object.create(G) as LaneGraph; guided.choose = (w: Way) => { const n = G.end(w); if (!n) return null; rs = near(n.x, n.z, Math.max(0, rs - 5), rs + 400).s; let best: Way | null = null, cost = Infinity; for (const o of n.out) { if (o.link === w.link) continue; let e = 0; for (const m of H.cruise ? [5, 12, 22, 45, 90] : [5, 12, 22]) { const q = Math.min(m, o.link.len), p = along(o.link, o.dir > 0 ? q : o.link.len - q, o.dir, O), r = near(p.x, p.z, rs, rs + (H.cruise ? 130 : 60)); e += r.d + Math.max(0, q * 0.6 - (r.s - rs)); } if (e < cost) { cost = e; best = o; } } return best; };
  const path = new Path(guided, rng(3));
  let way: Way | null = null, at = 0, k = 0, cost = Infinity; for (const l of G.links) for (let s = 1; s < l.len; s += 2) for (const dir of l.road.oneway ? [1 as const] : [1 as const, -1 as const]) for (let q = 0; q < l.lanes; q++) { const p = along(l, s, dir, O), off = offsetOf(l, q), x = p.x - p.tz * off, z = p.z + p.tx * off, d = Math.hypot(x - start[0], z - start[1]) + 6 * (1 - Math.cos(Math.atan2(p.tx, -p.tz) - start[2])); if (d < cost) { cost = d; way = { link: l, dir }; at = s; k = q; } }
  let ps = path.start(way!, k, at), swap = 0, again = 0; const stopped = new Map<Sign, number>();
  const cars = () => T.agents.filter((a) => a.on).map((a) => ({ x: a.x, z: a.z, yaw: a.yaw, v: a.v }));
  return (dt) => {
    const s = car.s, v = car.speed; path.extend(ps); again -= dt;
    if (H.cruise && again < 0 && path.marks.some((m) => m.kind === 'end')) { again = 1; path.change(ps, path.leg(ps).k); }   // the map ended there when the line was laid; more of it has arrived since
    // where the car is on its line
    { let b = Infinity, q = ps; for (let e = ps - 2; e < ps + 6; e += 0.25) { const p = path.at(Math.max(0, e), O), d = Math.hypot(p.x - s.x, p.z - s.z); if (d < b) { b = d; q = e; } } ps = Math.max(0, q); }
    let lim = H.cruise ?? 25; const slow = (d: number, to: number, a = 2.2) => { lim = Math.min(lim, Math.sqrt(to * to + 2 * a * Math.max(0, d))); }; for (let i = path.from(ps); i < path.n && path.s[i] < ps + (H.cruise ? 105 : 60); i++) { const w = path.v[i]; if (!H.cruise || w < Math.min(22, (path.leg(path.s[i]).way.link.road.speed / 3.6) * 0.9) - 0.1) slow(path.s[i] - ps - 1, w * (H.hurry ?? 1)); }
    if (H.cruise) lim = Math.min(lim, path.leg(ps).way.link.road.speed / 3.6, path.leg(ps + 90).way.link.road.speed / 3.6 + 1);
    const nose = ps + 2.25, hx = Math.sin(s.yaw), hz = -Math.cos(s.yaw), C = cars(), me = { x: s.x, z: s.z, yaw: s.yaw, v };
    for (const m of path.marks) { if (m.kind === 'light' && m.stop && !H.runRed) { const d = m.s - nose, col = light(m.stop.junction, m.stop.phase, T.time); if (d > -1 && (col === 'red' || (col === 'yellow' && (v * v) / (2 * Math.max(0.1, d)) < 3))) slow(d - 1.5, 0); } if (m.kind === 'give' && m.s - nose > -1 && m.s - nose < 12 && C.some((b) => conflict({ ...me, x: s.x + hx * 4, z: s.z + hz * 4 }, b, 3.5))) slow(m.s - nose, 0); }
    for (const q of signs()) { const p = SIGNS[q.p]; if (p !== 'stop' && p !== 'give' && p !== 'ringgive') continue; const dx = q.x - s.x, dz = q.z - s.z, f = dx * hx + dz * hz - 2.25, r = dx * -hz + dz * hx; if (Math.cos(q.yaw - s.yaw) < 0.75 || r < 0.5 || r > 11 || f > 45 || f < -3) continue; const clash = f < 6 && C.some((b) => conflict(me, b, 3.4)); if (p === 'stop') { const w = stopped.get(q) ?? 0; if (H.rollStop) slow(f, 4); else if (w < 0.6 || clash) { slow(f - 0.5, 0); if (Math.abs(v) < 0.2 && f < 6) stopped.set(q, w + dt); } } else { slow(f, 7); if (clash && f > -0.5) slow(f - 0.3, 0); } }
    for (const b of C) { const d = Math.hypot(b.x - s.x, b.z - s.z); if (d > (H.cruise ? 95 : 45)) continue; for (let e = 3; e < (H.cruise ? 90 : 40); e += 2) { const p = path.at(ps + e, O); if (Math.hypot(p.x - b.x, p.z - b.z) < 2) { const same = Math.max(0, b.v * Math.cos(b.yaw - s.yaw)); slow(e - 8 - Math.max(0, v) * 1.1, e < 7 + v ? same * 0.8 : same); break; } } }
    if (H.cruise) {   // a slower car ahead: signal, look, move over; back to the right when it is free
      const L = path.leg(ps), n = L.way.link.lanes, wide = (L.way.link.hw * 2) / n, rel = C.filter((b) => Math.cos(b.yaw - s.yaw) > 0.8).map((b) => ({ f: (b.x - s.x) * hx + (b.z - s.z) * hz, r: (b.x - s.x) * -hz + (b.z - s.z) * hx, v: b.v })), held = rel.some((b) => Math.abs(b.r) < 1.8 && b.f > 0 && b.f < 90 && b.v < H.cruise! - 1.5);
      const clear = (d: number) => !rel.some((b) => Math.abs(b.r - d * wide) < 1.9 && b.f < 30 + Math.max(0, v - b.v) * 5 && b.f > -18 - Math.max(0, b.v - v) * 5), want = swap < 0 || H.stay ? 0 : held && L.k < n - 1 && clear(-1) ? -1 : held && L.k > 0 && clear(1) ? 1 : 0, far = L.s + L.way.link.len - Math.abs(L.at - (L.way.dir > 0 ? 0 : L.way.link.len)) - ps;
      if (swap < 0) { swap += dt; if (swap > -0.05) swap = 0; if (swap > -3 && sig.turn) sig.indicate(sig.turn as 1 | -1); } else if (want && far > 60) { if (sig.turn !== want) { sig.indicate(want); swap = 0; } swap += dt; if (swap > 1.2) { path.change(ps, L.k - want); swap = -6; } } else if (path.shifts[0] && ps > path.shifts[0].a - 45) { if (sig.turn !== path.shifts[0].dir) sig.indicate(path.shifts[0].dir); } else if (swap || (sig.turn && !path.shifts[0])) { swap = 0; if (sig.turn) sig.indicate(sig.turn as 1 | -1); }
    }
    // lane changes on request: signal first, then move
    if (H.lanes) { const g0 = session.goals[session.step]; if (g0 && (g0.deed === 'laneL' || g0.deed === 'laneR')) { const d = g0.deed === 'laneL' ? -1 : 1, L = path.leg(ps), to = L.k + (d < 0 ? 1 : -1); if (to >= 0 && to < L.way.link.lanes) { const left = path.marks[0] ? path.marks[0].s - ps : 99, r = (d * L.way.link.hw * 2) / (L.way.link.road.oneway ? L.way.link.lanes : L.way.link.lanes * 2), free = !C.some((b) => { const f = (b.x - s.x) * hx + (b.z - s.z) * hz, q = (b.x - s.x) * -hz + (b.z - s.z) * hx; return Math.abs(q - r) < 1.7 && f < 14 && f > -10 - Math.max(0, b.v - v) * 3; }); if (sig.turn !== d) sig.indicate(d); swap += dt; if (swap > 1.5 && free && left > 45) { path.change(ps, to); swap = -9; } } } else if (swap) { swap = 0; if (sig.turn) sig.indicate(sig.turn as 1 | -1); } }
    else if (!H.noSignal && !H.cruise && path.shifts[0] && ps > path.shifts[0].a - 30) { if (sig.turn !== path.shifts[0].dir) sig.indicate(path.shifts[0].dir); }
    else if (!H.noSignal && !H.cruise) { const q = path.turns[0]; if (q && ps > q.a - 14 && ps < q.b && sig.turn !== q.dir && !(q.b < Infinity && ps > q.b - 6)) sig.indicate(q.dir); }
    const look = path.at(ps + 3 + Math.max(0, v) * 0.5, O), want = Math.atan2(look.x - s.x, -(look.z - s.z)), e = wrap(want - s.yaw), steer = Math.max(-1, Math.min(1, Math.atan2(2 * 2.7 * Math.sin(e), Math.max(3, 3 + v * 0.5)) / steerLimit(v))), stop = lim < 0.35;
    return { throttle: !stop && v < lim ? Math.min(1, (lim - v) * 0.5 + 0.12) : 0, brake: v > lim + 0.4 || (stop && v > 0.05) ? Math.min(0.6, (v - lim) * 0.25 + 0.05) : 0, steer, hand: stop && v < 0.3, auto: true };
  };
}
