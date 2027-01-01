import { Follower } from '../game/autopilot';
import type { Traffic } from '../traffic/traffic';
import { Car, type Controls, steerLimit, type Tune } from '../vehicle/physics';
import type { Ground, Hit } from '../world/ground';
import { along, type Spot } from '../traffic/lanes';
import { closest, way } from './roads';
import { GRIP } from './law';
import { laneOffset, roadWidth } from '../core/geo';

/** Whoever is being looked for: in a car or on foot. World metres. */
export interface Prey { x: number; y: number; z: number; yaw: number; vx: number; vz: number; foot: boolean }
/** Top speed by stars, m/s: a good car gets away on a straight, a small one has to use the corners. */
const TOP = [0, 25, 31, 38], RANGE = [0, 95, 115, 140], TUNE: Tune = { engine: 7.6, top: 62, brake: 12, grip: 10.4, maxSteer: 0.6, offroad: 0.35, response: 1.2, stability: 0.6 };
export interface Unit { car: Car; path: Follower | null; /** seconds to the next look at the map */ think: number; stuck: number; /** how often it has had to back out without getting on */ fails: number; /** seconds it still backs out */ back: number; turn: number; sees: boolean; eye: number; /** seconds far from everything that matters */ idle: number; duty: boolean; wheel: number; stop: boolean }
const S: Spot = { x: 0, z: 0, tx: 0, tz: 0 }, hits: Hit[] = [], wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Nothing higher than a person between two points? */
export function clear(ground: Pick<Ground, 'walls'>, ax: number, ay: number, az: number, bx: number, by: number, bz: number) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 3); for (let i = 1; i < n; i++) { const t = i / n; if (ground.walls(ax + (bx - ax) * t, az + (bz - az) * t, 1.6, ay + (by - ay) * t + 1.4, hits).length) return false; } return true; }

/** The police cars that are after the player: each one is a car with the same physics as the player's. */
export class Chase {
  units: Unit[] = []; /** where the player was last seen */ last = { x: 0, z: 0 }; private wait = 0; /** how far away the next one may start; wider where there are few streets */ private reach = 190; private obs: Car['obstacles'] = []; /** the player ran into one of them, m/s */ onRam: (v: number) => void = () => {};
  constructor(private ground: Ground, private traffic: Traffic, private rnd: () => number = Math.random) {}
  private road = (x: number, z: number) => this.ground.nearestRoad(x, z, 9, undefined, (r) => roadWidth(r.cls, r.oneway, r.link) / 2)?.dist ?? 9;
  add(x: number, z: number, yaw: number, y = Infinity, v = 0): Unit { const car = new Car(this.ground, this.road); car.power = TUNE; car.mu = this.traffic.mu; car.place(x, z, yaw, y); car.s.vx = Math.sin(yaw) * v; car.s.vz = -Math.cos(yaw) * v; const u: Unit = { car, path: null, think: 0, stuck: 0, fails: 0, back: 0, turn: 1, sees: false, eye: this.rnd() * 0.25, idle: 0, duty: true, wheel: 0, stop: false }; this.units.push(u); return u; }
  clear() { this.units.length = 0; this.wait = 0; }
  /** Another car joins from a street near where the player was last seen, out of sight of the player. */
  private join(me: Prey, from: number, to: number) {
    const G = this.traffic.graph; for (let k = 0; k < 250; k++) { const l = G.links[(this.rnd() * G.links.length) | 0]; if (!l) return false; if (l.len < 14 || l.ring) continue; const p = along(l, 5 + this.rnd() * (l.len - 10), l.road.oneway || this.rnd() < 0.5 ? 1 : -1, S), d = Math.hypot(p.x - this.last.x, p.z - this.last.z), D = Math.hypot(p.x - me.x, p.z - me.z); if (d < from || d > to || D < 70) continue;
      const fx = Math.sin(me.yaw), fz = -Math.cos(me.yaw), o = laneOffset(l.road.cls, l.road.oneway, l.road.link, 0), x = p.x - p.tz * o, z = p.z + p.tx * o, y = this.ground.height(x, z, Infinity); if ((x - me.x) * fx + (z - me.z) * fz > 0 && D < 150 && clear(this.ground, me.x, me.y, me.z, x, y, z)) continue; if (this.traffic.agents.some((a) => a.on && Math.hypot(a.x - x, a.z - z) < 9) || this.units.some((u) => Math.hypot(u.car.s.x - x, u.car.s.z - z) < 12)) continue; const a = closest(G, p.x, p.z), b = closest(G, this.last.x, this.last.z, 200), P = a && b && way(G, a, b, 0); if (!P) continue; /* it starts out the way it has to go */ const u = this.add(P[0], P[1], Math.atan2(P[2] - P[0], -(P[3] - P[1])), y, 9); u.path = new Follower(P); u.path.reach = 60; u.think = 1.5; return true; } return false;
  }
  /** Drive them all. `stars` 0: it is over, they stand until nobody is near. Returns whether one sees the player and whether one is close enough to hold them. */
  update(dt: number, me: Prey, stars: number, player: Car): { sight: boolean; grip: boolean; near: number } {
    this.wait -= dt; if (stars && this.units.filter((u) => u.duty).length < stars && this.wait <= 0) { if (this.join(me, 60, this.reach)) { this.wait = 2.5; this.reach = 190; } else { this.wait = 0.4; this.reach = Math.min(600, this.reach + 70); } } let sight = false, grip = false, near = Infinity;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i], s = u.car.s, D = Math.hypot(s.x - me.x, s.z - me.z), flat = Math.abs(s.y - me.y) < 4; if (!stars) u.duty = false; if (!u.duty && D > 45) { this.units.splice(i, 1); continue; }
      u.eye -= dt; if (u.eye <= 0) { u.eye = 0.25; u.sees = u.duty && flat && D < RANGE[stars] && clear(this.ground, s.x, s.y, s.z, me.x, me.y, me.z); } if (u.sees) { sight = true; this.last.x = me.x; this.last.z = me.z; } if (u.duty) near = Math.min(near, D); if (u.duty && flat && D < GRIP) grip = true;
      this.around(u, me, player); const c = u.duty ? this.steer(u, me, stars, D, dt) : { throttle: 0, brake: 1, steer: 0, hand: true, auto: true }; u.car.update(dt, c); u.wheel = s.wheel; u.stop = c.brake > 0.1 && u.back <= 0;
      // lost far away, or wedged where nobody looks: another one takes over
      u.idle = u.duty && !u.sees && (Math.hypot(s.x - this.last.x, s.z - this.last.z) > 260 || u.fails > 4) ? u.idle + dt : 0; if (u.idle > 2 && D > 60) this.units.splice(i, 1);
    }
    if (stars && Math.hypot(me.vx, me.vz) > 2.5 && !me.foot) grip = false; return { sight, grip, near };
  }
  /** What a police car can bump into: traffic, the player, the others. */
  private around(u: Unit, me: Prey, player: Car) {
    const s = u.car.s, O = u.car.obstacles; O.length = 0; let n = 0; const put = (x: number, y: number, z: number, yaw: number, vx: number, vz: number, hit?: (ix: number, iz: number) => void) => { const d = Math.hypot(x - s.x, z - s.z); if (d > 45) return; for (const e of [-1.2, 1.2]) { const b = (this.obs[n++] ??= { x: 0, y: 0, z: 0, vx: 0, vz: 0, r: 1.05 }); b.x = x + Math.sin(yaw) * e; b.y = y; b.z = z - Math.cos(yaw) * e; b.vx = vx; b.vz = vz; b.hit = hit; O.push({ ...b }); } };
    for (const a of this.traffic.agents) if (a.on) put(a.x, a.y, a.z, a.yaw, Math.sin(a.yaw) * a.v, -Math.cos(a.yaw) * a.v, () => { a.stun = 2; a.v *= 0.4; }); for (const q of this.traffic.solids) put(q.x, q.y, q.z, q.yaw, 0, 0); const p = player.s; if (!this.traffic.solids.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1)) put(p.x, p.y, p.z, p.yaw, p.vx, p.vz); if (me.foot) O.push({ x: me.x, y: me.y, z: me.z, vx: me.vx, vz: me.vz, r: 1.6 }); for (const o of this.units) if (o !== u) put(o.car.s.x, o.car.s.y, o.car.s.z, o.car.s.yaw, o.car.s.vx, o.car.s.vz);
  }
  private steer(u: Unit, me: Prey, stars: number, D: number, dt: number): Controls {
    const s = u.car.s, v = Math.max(0, u.car.speed), pv = Math.hypot(me.vx, me.vz), fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw); if (u.back > 0) { u.back -= dt; return { throttle: 0, brake: 1, steer: u.turn, hand: false, again: true, auto: true }; }
    let ax: number, az: number, lim = TOP[stars]; const direct = u.sees && D < 40 && Math.abs(s.y - me.y) < 2.5;
    if (direct) {   // behind the player, or beside one who has stopped
      const t = Math.min(0.9, D / Math.max(8, v)); ax = me.x + me.vx * t; az = me.z + me.vz * t; u.path = null; u.think = 0; lim = Math.min(lim, pv + Math.max(0, (D - 6.2) * 0.75)); if (pv < 3 && D < 6.4) lim = 0;
    } else {
      u.think -= dt; if (u.think <= 0) { u.think = 1 + this.rnd() * 0.6; const G = this.traffic.graph; let to = u.sees ? me : this.last; if (!u.sees && Math.hypot(s.x - to.x, s.z - to.z) < 25) { const a = this.rnd() * 6.283, r = 50 + this.rnd() * 110; to = { x: to.x + Math.sin(a) * r, z: to.z + Math.cos(a) * r }; u.think = 6; }   // nothing here: look in the streets around
        const a = closest(G, s.x, s.z), b = closest(G, to.x, to.z, 90), P = a && b && way(G, a, b, s.yaw); if (P) { u.path = new Follower(P); u.path.reach = 60; } else if (!u.path) u.think = 0.5; }
      const F = u.path; if (!F) return { throttle: 0, brake: 0.5, steer: 0, hand: false, auto: true }; F.update(s.x, s.z); [ax, az] = F.at(F.s + 5 + v * 0.5); const h = (q: number) => { const a = F.at(q), b = F.at(q + 5); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); };
      for (let d = 0; d < 10 + v * 2.6; d += 6) { const k = Math.abs(wrap(h(F.s + d + 6) - h(F.s + d))) / 6; lim = Math.min(lim, Math.sqrt(Math.max(4, Math.sqrt(5 / Math.max(k, 1e-4))) ** 2 + 2 * 6 * Math.max(0, d - 4))); } const left = F.length - F.s; if (left < 30) lim = Math.min(lim, 5 + left * 0.5);
    }
    // round whatever stands in the way, on the side with more room
    let aside = 0, best = 8 + v * 1.5; for (const o of u.car.obstacles) { const dx = o.x - s.x, dz = o.z - s.z, f = dx * fx + dz * fz, r = -dx * fz + dz * fx; if (f < 1 || f > best || Math.abs(r) > 2.3 || Math.abs(o.y - s.y) > 3 || (direct && Math.hypot(o.x - me.x, o.z - me.z) < 2.5)) continue; const ov = o.vx * fx + o.vz * fz; if (ov > v - 1 && f > 7) continue; best = f; aside = r > 0 ? r - 2.9 : r + 2.9; if (f < 5.5 + v * 0.3) lim = Math.min(lim, Math.max(2.5, ov + 2)); }
    if (aside) { const l = Math.hypot(ax - s.x, az - s.z) || 1, k = clamp(best / l, 0, 1); ax = s.x + (ax - s.x) * k - fz * aside; az = s.z + (az - s.z) * k + fx * aside; }
    const e = wrap(Math.atan2(ax - s.x, -(az - s.z)) - s.yaw), behind = Math.abs(e) > 2 && v < 6, steer = behind ? Math.sign(e) : clamp(Math.atan2(2 * 2.7 * Math.sin(clamp(e, -1.5, 1.5)), Math.max(5, 5 + v * 0.5)) / steerLimit(v, TUNE.maxSteer), -1, 1); if (Math.abs(e) > 0.9) lim = Math.min(lim, 7);
    u.stuck = v < 0.9 && lim > 1.5 ? u.stuck + dt : Math.max(0, u.stuck - dt * 0.5); if (v > 7) u.fails = 0; if (u.stuck > 1.1 || (behind && direct && D < 14 && v < 1 && pv < 3 && D > 7)) { u.back = 1.1 + this.rnd() * 0.6; u.stuck = 0; u.fails++; u.turn = -Math.sign(steer || 1); }
    return { throttle: v < lim ? clamp((lim - v) * 0.7 + 0.15, 0, 1) : 0, brake: lim < 0.1 || v > lim + 1 ? clamp((v - lim) * 0.35 + 0.15, 0, 1) : 0, steer, hand: lim === 0 && v < 0.5, auto: true };
  }
  /** As things the player's car can hit. `hit` tells how hard the player ran into it. */
  solid(player: Car, me: Prey) { for (const u of this.units) { const s = u.car.s; if (Math.hypot(s.x - me.x, s.z - me.z) > 40) continue; for (const e of [-1.2, 1.2]) player.obstacles.push({ x: s.x + Math.sin(s.yaw) * e, y: s.y, z: s.z - Math.cos(s.yaw) * e, vx: s.vx, vz: s.vz, r: 1.05, hit: (ix, iz) => { const j = Math.hypot(ix, iz) || 1, p = player.prev, own = (p.vx * ix + p.vz * iz) / j, its = -(s.vx * ix + s.vz * iz) / j; s.vx += ix * 0.45; s.vz += iz * 0.45; if (own > 3 && own > its) this.onRam(own); } }); } }
}
