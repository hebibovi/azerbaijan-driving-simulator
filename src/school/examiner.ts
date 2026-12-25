/** The examiner in the passenger seat: watches the car on the real roads, lights, signs and traffic of the game and reports mistakes and things done right.
 *  Knows nothing about lessons, drawing or the browser, so the tests drive with the same one. */
import type { LaneGraph } from '../traffic/lanes';
import { junctionsNear, light, type Light } from '../traffic/signals';
import { SIGNS } from '../world/infra';
import type { Judge } from './marks';
import { type Body, conflict, junctionAt, laneOf, laneWidth, locate, type On, wrap } from './place';

export interface Sign { x: number; z: number; yaw: number; p: number }
/** The player's car. `turn` is the indicator lever, not the blinking lamp. */
export interface Driver { x: number; z: number; yaw: number; speed: number; yawRate: number; onRoad: boolean; drift: number; turn: -1 | 0 | 1; lit: boolean; dark: boolean }
export interface World { graph: LaneGraph; /** the clock of the traffic lights */ time: number; signs: readonly Sign[]; cars: readonly Body[] }
const NOSE = 2.25, STOP = SIGNS.indexOf('stop'), GIVE = SIGNS.indexOf('give'), RING = SIGNS.indexOf('ringgive');
interface Lamp { f: number; was: Light; /** where and how fast the car was when the light turned yellow */ at: { f: number; v: number } | null; waited: boolean; seen: number }
interface Post { f: number; slow: number; seen: number; done: boolean }
interface Crossing { yaw: number; lane: number; lanes: number; ring: boolean; /** the indicator was on in time, checked when the car starts to turn */ told: boolean | null; fast: boolean; out: number }

export class Examiner {
  t = 0; /** the road under the car, for the display */ on: On | null = null; limit = 0; /** seconds a condition has lasted */ private held: Record<string, number> = {}; private last: Record<string, number> = {};
  private lamps = new Map<number, Lamp>(); private posts = new Map<Sign, Post>(); private cross: Crossing | null = null; private lane = -1; private sig = [0, 0]; private sigEnd = [-99, -99]; private grace = 0; private zone = 0; private zoneOk = true; private speeds: [number, number][] = []; private keep = 0; private clean = 0;
  constructor(private judge: Judge, /** also watch how gently the car is driven */ private strict = false) {}

  /** Report a mistake, but not again within `again` seconds. */
  private fault(id: Parameters<Judge['fault']>[0], again = 5) { if (this.t - (this.last[id] ?? -99) < again) return; this.last[id] = this.t; this.clean = 0; this.judge.fault(id); }
  /** True once a condition has lasted `sec` seconds. */
  private lasts(key: string, on: boolean, dt: number, sec: number) { const v = (this.held[key] = on ? (this.held[key] ?? 0) + dt : 0); return v >= sec; }

  tick(dt: number, d: Driver, w: World) {
    this.t += dt; const v = d.speed, fast = Math.abs(v);
    for (const [i, s] of [[0, -1], [1, 1]]) { if (d.turn === s) { this.sig[i] += dt; if (this.sig[i] > 0.5) this.sigEnd[i] = this.t; } else this.sig[i] = 0; }
    const was = this.on, on = (this.on = locate(w.graph, d.x, d.z, d.yaw, was)), node = on && junctionAt(w.graph, on, d.x, d.z);
    this.lights(d, w); this.signs(d, w); if (on) { this.turning(d, on, !!node, dt); this.lanes(d, on, was, !!node, dt, w); if (!node) this.limits(on, v, dt); }
    this.cars(d, w, dt);
    if (this.lasts('off', !d.onRoad && fast > 1, dt, 0.8)) this.fault('offroad', 6);
    if (this.lasts('dark', d.dark && !d.lit && v > 2, dt, 5)) this.fault('dark', 25);
    if (this.lasts('drift', d.drift > 0.5 && fast > 5, dt, 0.3)) this.fault('drift', 8);
    // most drivers brake at 2 to 4 m/s²; more than 8 throws the passengers forward
    this.speeds.push([this.t, v]); while (this.speeds[0][0] < this.t - 1) this.speeds.shift(); if (this.strict && this.speeds[0][1] > 11 && this.speeds[0][1] - v > 8.3) this.fault('harsh', 5);
    if (v > 0 && d.onRoad && on) { this.keep += v * dt * (this.steady ? 1 : 0); this.clean += v * dt; if (this.keep >= 10) { this.judge.deed('keep', 10); this.keep -= 10; } if (this.clean >= 50) { this.judge.deed('clean', 50); this.clean -= 50; } }
  }
  private steady = false;

  /** The car touched something. `along` is the direction it was pushed in: 1 forward, -1 back. */
  hit(v: number, along: number, speed: number) { if (v < 0.5 || (along > 0.6 && speed > -0.3)) return; /* run into from behind */ if (v > 4) this.fault('crash', 3); else this.fault('bump', 3); }
  post() { this.fault('post', 2); }
  reset() { this.fault('reset', 0); this.on = null; this.cross = null; this.lane = -1; this.lamps.clear(); this.posts.clear(); this.speeds.length = 0; }

  private lights(d: Driver, w: World) {
    const hx = Math.sin(d.yaw), hz = -Math.cos(d.yaw);
    for (const j of junctionsNear(d.x, d.z, 90)) for (const q of j.stops) {
      const dx = q.x - d.x, dz = q.z - d.z, f = dx * hx + dz * hz - NOSE; if (Math.cos(q.h - d.yaw) < 0.7 || Math.abs(dx * -hz + dz * hx) > q.hw + 1 || f > 60 || f < -5) continue;
      const c = light(q.junction, q.phase, w.time), l = this.lamps.get(q.id); if (!l) { if (f > 0) this.lamps.set(q.id, { f, was: c, at: null, waited: false, seen: this.t }); continue; }
      if (c === 'yellow' && l.was === 'green') l.at = { f: Math.max(0.1, f), v: d.speed }; if (c === 'red' && f < 25 && Math.abs(d.speed) < 0.4) l.waited = true;
      // the nose may stand a little over the line, but not drive on
      if (f <= -1.2 && l.f > -1.2) { if (c === 'red') this.fault('red', 3); else if (c === 'yellow' && l.at && (l.at.v * l.at.v) / (2 * l.at.f) < 3) this.fault('yellow', 3); else { this.judge.deed('light', 1); if (l.waited) this.judge.deed('waited', 1); } }
      l.f = f; l.was = c; l.seen = this.t;
    }
    for (const [k, l] of this.lamps) if (this.t - l.seen > 4) this.lamps.delete(k);
  }
  private signs(d: Driver, w: World) {
    const hx = Math.sin(d.yaw), hz = -Math.cos(d.yaw);
    for (const q of w.signs) {
      if (q.p !== STOP && q.p !== GIVE && q.p !== RING) continue; const dx = q.x - d.x, dz = q.z - d.z; if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue;
      const f = dx * hx + dz * hz - NOSE, side = dx * -hz + dz * hx; let p = this.posts.get(q); if (Math.cos(q.yaw - d.yaw) < 0.75 || side < 0.5 || side > 11 || f > 30 || f < -8) { if (!p || p.done) continue; } else if (p) p.seen = this.t;
      if (!p) { if (f > 0) this.posts.set(q, { f, slow: 99, seen: this.t, done: false }); continue; }
      if (p.done) continue; if (f < 14) p.slow = Math.min(p.slow, Math.abs(d.speed));
      if (q.p === STOP ? f < -3.5 : f < -0.5) {
        p.done = true; const clash = w.cars.some((b) => conflict({ x: d.x, z: d.z, yaw: d.yaw, v: d.speed }, b)); if (clash) this.fault('noyield', 4);
        if (q.p === STOP) { if (p.slow < 0.4) { if (!clash) this.judge.deed('stop', 1); } else this.fault('nostop', 3); } else if (d.speed > 10.5) this.fault('fastGive', 4); else if (!clash) this.judge.deed('give', 1);
      }
      p.f = f;
    }
    for (const [k, p] of this.posts) if (this.t - p.seen > 8) this.posts.delete(k);
  }
  /** One pass through a junction: from the heading on the way in to the heading on the way out. */
  private turning(d: Driver, on: On, inside: boolean, dt: number) {
    let c = this.cross; if (inside && !c) { const l = laneOf(on); c = this.cross = { yaw: d.yaw, lane: Math.abs(l.dev) < laneWidth(on.link) * 0.45 ? l.k : -1, lanes: on.link.lanes, ring: false, told: null, fast: false, out: 0 }; }
    if (!c) return; const e = wrap(d.yaw - c.yaw), i = e > 0 ? 1 : 0; c.ring ||= on.link.ring; if (Math.abs(e) > 0.35 && c.told === null) c.told = this.sig[i] > 0.7; if (Math.abs(d.yawRate) > 0.25 && d.speed > 10.5) c.fast = true;
    if (inside) { c.out = 0; return; } c.out += dt; if (c.out < 0.35) return; this.cross = null; this.lane = -1; if (Math.abs(e) < 0.6 || Math.abs(e) > 2.4 || c.ring || d.speed < 0) return;
    let ok = true; if (!c.told) { this.fault('nosignal', 1); ok = false; } if (c.lanes > 1 && c.lane >= 0 && c.lane !== (e > 0 ? 0 : c.lanes - 1)) { this.fault('turnLane', 1); ok = false; } if (c.fast) { this.fault('fastTurn', 1); ok = false; }
    if (ok) this.judge.deed(e > 0 ? 'right' : 'left', 1);
  }
  private lanes(d: Driver, on: On, was: On | null, inside: boolean, dt: number, w: World) {
    const { k, dev } = laneOf(on), lw = laneWidth(on.link), n = on.link.lanes, back = on.link.road.oneway && on.dir < 0; this.steady = !inside && !back && Math.abs(dev) < Math.min(1, lw * 0.3);
    if (this.lasts('oneway', back && d.speed > 1.5 && !inside, dt, 1)) this.fault('oneway', 6);
    if (this.lasts('left', !on.link.road.oneway && on.off < -0.3 && d.speed > 2 && !inside, dt, 1.6)) this.fault('wrongside', 6);
    if (inside || back || this.cross) { this.held.line = 0; return; }
    if (this.lasts('line', n > 1 && on.off > 0 && Math.abs(dev) > lw * 0.34 && d.speed > 3, dt, 2.8)) this.fault('straddle', 6);
    if (was && was.link !== on.link && was.link.lanes !== n) this.lane = -1; if (Math.abs(dev) > lw * 0.25) return;
    if (this.lane >= 0 && k !== this.lane && n > 1) {
      const left = k > this.lane, i = left ? 0 : 1, hx = Math.sin(d.yaw), hz = -Math.cos(d.yaw), cut = w.cars.some((b) => { const f = (b.x - d.x) * hx + (b.z - d.z) * hz, r = (b.x - d.x) * -hz + (b.z - d.z) * hx; return Math.abs(r) < 1.4 && f < -3 && f > -5.5 - Math.max(0, b.v - d.speed) * 1.5 && Math.cos(b.yaw - d.yaw) > 0.8 && b.v > 1; });
      if (cut) this.fault('noyield', 4); if (this.t - this.sigEnd[i] > 4) this.fault('laneSignal', 2); else if (!cut) this.judge.deed(left ? 'laneL' : 'laneR', 1);
    }
    this.lane = k;
  }
  private limits(on: On, v: number, dt: number) {
    const L = on.link.road.speed; if (L !== this.limit) { if (L < this.limit) this.grace = this.t + 4; this.limit = L; this.zone = 0; this.zoneOk = true; } if (!L) return; const over = v * 3.6 - L, easy = this.t < this.grace;
    if (this.lasts('much', over > 20 && !easy, dt, 0.6)) { this.zoneOk = false; this.fault('speeding', 8); } else if (this.lasts('over', over > 4 && !easy, dt, 1.2)) { this.zoneOk = false; if (this.t - (this.last.speeding ?? -99) > 8) this.fault('speed', 8); }
    if (this.zone >= 0 && v > 0) { this.zone += v * dt; if (this.zone > 120) { if (this.zoneOk) this.judge.deed('zone', 1); this.zone = -1; } }
  }
  private cars(d: Driver, w: World, dt: number) {
    const hx = Math.sin(d.yaw), hz = -Math.cos(d.yaw); let near = false; for (const b of w.cars) { const dx = b.x - d.x, dz = b.z - d.z, f = dx * hx + dz * hz; if (f > 4 && f < 30 && Math.abs(dx * -hz + dz * hx) < 1.3 && Math.cos(b.yaw - d.yaw) > 0.9 && (f - 4.7) / Math.max(1, d.speed) < 0.8) near = true; }
    if (this.lasts('near', near && d.speed > 6.5, dt, 2)) this.fault('close', 8);
  }
}
