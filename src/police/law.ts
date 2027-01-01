import { junctionsNear, light, type Stop } from '../traffic/signals';
import DATA from './radarData';

/** The rules of the road that cost money, and how wanted the player is. Nothing here draws or moves anything. */
export type Offence = 'light' | 'speed' | 'person' | 'crash' | 'police';
export interface Radar { id: number; x: number; z: number; /** direction of travel it looks at */ h: number; hw: number; oneway: boolean; limit: number }
export const RADARS: readonly Radar[] = DATA.map(([x, z, h, hw, limit], id) => ({ id, x, z, h, hw: Math.abs(hw), oneway: hw < 0, limit }));
/** km/h over the limit that no camera minds */
export const LEEWAY = 9;
/** Fines in coins, paid at once when a camera saw it. */
export const FINE = { light: 200, speed: (over: number) => (over <= 20 ? 100 : over <= 40 ? 200 : over <= 60 ? 350 : 600), star: 250, person: 400, crash: 100, police: 200 };
/** Warning before a camera, metres. */
export const AHEAD = 320;
const NOSE = 2.25, CELL = 1000, grid = new Map<string, Radar[]>(); for (const r of RADARS) { const k = Math.floor(r.x / CELL) + ',' + Math.floor(r.z / CELL); (grid.get(k) ?? grid.set(k, []).get(k)!).push(r); }
export function radarsNear(x: number, z: number, r: number): Radar[] { const o: Radar[] = []; for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (const q of grid.get(a + ',' + b) ?? []) if (Math.hypot(q.x - x, q.z - z) < r) o.push(q); return o; }

export interface Drive { x: number; z: number; yaw: number; /** m/s */ speed: number }
export interface Caught { what: 'light' | 'speed'; fine: number; /** km/h, and what was allowed */ v: number; limit: number }
/** Looks at every metre the car drives: did it cross a stop line at red, or pass a camera too fast? */
export class Eyes {
  private was: Drive | null = null; /** the next camera on this road */ next: { radar: Radar; d: number } | null = null; private seen = new Map<number, number>();
  /** Cameras around a point. */ near = radarsNear;
  reset() { this.was = null; this.next = null; }
  /** `time` is the clock of the lights. */
  look(c: Drive, time: number): Caught | null {
    const w = this.was; this.was = { ...c }; const hx = Math.sin(c.yaw), hz = -Math.cos(c.yaw); this.next = null; for (const r of radarsNear(c.x, c.z, AHEAD)) { const f = (r.x - c.x) * hx + (r.z - c.z) * hz, rx = Math.sin(r.h), rz = -Math.cos(r.h), side = Math.abs((c.x - r.x) * -rz + (c.z - r.z) * rx), dir = hx * rx + hz * rz; if (f > 0 && side < r.hw + 14 && (r.oneway ? dir : Math.abs(dir)) > 0.75 && (!this.next || f < this.next.d)) this.next = { radar: r, d: f }; }
    if (!w || Math.hypot(c.x - w.x, c.z - w.z) > 12) return null;   // put somewhere else
    if (c.speed < 1) return null; const s = this.line(w, c, time); if (s) return { what: 'light', fine: FINE.light, v: Math.round(c.speed * 3.6), limit: 0 };
    for (const r of radarsNear(c.x, c.z, 60)) { const rx = Math.sin(r.h), rz = -Math.cos(r.h), a = (w.x - r.x) * rx + (w.z - r.z) * rz, b = (c.x - r.x) * rx + (c.z - r.z) * rz; if (a * b > 0 || a === b || (r.oneway && b < a) || Math.abs(hx * rx + hz * rz) < 0.75 || Math.abs((c.x - r.x) * -rz + (c.z - r.z) * rx) > r.hw + 1) continue; const v = Math.round(c.speed * 3.6); if (v > r.limit + LEEWAY) return { what: 'speed', fine: FINE.speed(v - r.limit), v, limit: r.limit }; }
    return null;
  }
  /** The nose went over a stop line, a metre past it, while the light had been red for a moment. One junction counts once. */
  private line(w: Drive, c: Drive, time: number): Stop | null {
    const hx = Math.sin(c.yaw), hz = -Math.cos(c.yaw); for (const j of junctionsNear(c.x, c.z, 70)) for (const q of j.stops) {
      const qx = Math.sin(q.h), qz = -Math.cos(q.h); if (hx * qx + hz * qz < 0.8) continue; const a = (w.x + Math.sin(w.yaw) * NOSE - q.x) * qx + (w.z - Math.cos(w.yaw) * NOSE - q.z) * qz, X = c.x + hx * NOSE - q.x, Z = c.z + hz * NOSE - q.z, b = X * qx + Z * qz; if (a > 1 || b <= 1 || Math.abs(X * -qz + Z * qx) > q.hw + 1) continue;
      if (light(q.junction, q.phase, time) !== 'red' || light(q.junction, q.phase, time - 0.4) !== 'red' || time - (this.seen.get(q.junction) ?? -99) < 8) continue; this.seen.set(q.junction, time); return q; } return null;
  }
}

/** How much one offence makes the police want the player; 1 is a star. */
const HEAT: Record<Offence, number> = { light: 0.4, speed: 0.25, person: 1, crash: 0.34, police: 1 };
/** Seconds out of sight after which the police give up, by stars. */
export const HIDE = [0, 12, 18, 25], /** seconds of standing next to a police car */ HOLD = 3, /** metres */ GRIP = 8.5;
/** Seconds after which they look for the player even if they have not met yet. */
const SLOW = 40;
export type Mood = 'free' | 'called' | 'chase' | 'search';
export interface Bill { stars: number; fine: number; list: { what: Offence; n: number }[] }
/** Wanted or not. `heat` cools down by itself; from 1 on they come, and then only getting away or getting caught ends it. */
export class Wanted {
  heat = 0; stars = 0; mood: Mood = 'free'; /** seconds the police have not seen the player */ lost = 0; /** seconds the player has stood next to them */ held = 0; private since = 0; private due = 0; private list = new Map<Offence, number>(); /** seconds of peace after it is over */ private calm = 0;
  reset() { this.since = this.heat = this.stars = this.lost = this.held = this.due = this.calm = 0; this.mood = 'free'; this.list.clear(); }
  /** `seen`: a police car looked on. `k`: how bad it was, 1 is usual. `paid`: a camera has already sent the bill. */
  add(what: Offence, seen = false, k = 1, paid = false) {
    if (this.calm > 0) return; this.list.set(what, (this.list.get(what) ?? 0) + 1); if (!paid) this.due += what === 'person' ? FINE.person : what === 'crash' ? FINE.crash : what === 'police' ? FINE.police : what === 'light' ? FINE.light : 100; this.heat = Math.min(3.6, this.heat + HEAT[what] * k); if (seen) this.heat = Math.max(1, this.heat);
    const s = Math.min(3, Math.floor(this.heat + 1e-6)); if (s > this.stars) { if (!this.stars) { this.lost = this.since = 0; this.mood = seen ? 'chase' : 'called'; } this.stars = s; }
  }
  /** Once a frame: do they see the player, and does the player stand within their reach? Says when it is over. */
  step(dt: number, sight: boolean, grip: boolean): 'away' | 'caught' | null {
    this.calm = Math.max(0, this.calm - dt); if (!this.stars) { this.heat = Math.max(0, this.heat - dt / 75); if (this.heat <= 0) { this.list.clear(); this.due = 0; } return null; }
    this.since += dt; if (sight) { this.lost = 0; this.mood = 'chase'; } else if (this.mood !== 'called' || this.since > SLOW) { this.lost += dt; if (this.lost > 2) this.mood = 'search'; } this.held = grip ? this.held + dt : Math.max(0, this.held - dt * 2); if (this.held >= HOLD) return 'caught'; if (this.lost >= HIDE[this.stars]) { this.reset(); this.calm = 2; return 'away'; } return null;
  }
  /** Seconds still to hide. */ get hide() { return this.mood === 'search' ? Math.ceil(HIDE[this.stars] - this.lost) : 0; }
  /** Caught: what it costs. Afterwards the sheet is clean. */
  settle(): Bill { const b = { stars: this.stars, fine: this.stars * FINE.star + this.due, list: [...this.list].map(([what, n]) => ({ what, n })) }; this.reset(); this.calm = 6; return b; }
}
