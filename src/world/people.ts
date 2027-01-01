import type * as THREE from 'three';
import type { ClipName } from '../foot/rig';
import { CHUNK, roadWidth } from '../core/geo';
import { Crowd, type Shown } from './crowd';
import type { Ground } from './ground';
import type { Road } from './pack';

/** A stretch of pavement: road points in world metres, and how far from the middle of the road people walk. */
interface Way { p: Float32Array; cum: Float32Array; len: number; off: number }
/** What somebody is doing: on their way, thrown down by a car, getting up again, or going back to the pavement. */
export type Doing = 'walk' | 'down' | 'up' | 'back';
export interface Walker extends Shown { way: Way; s: number; dir: 1 | -1; side: 1 | -1; v: number; /** direction they want to look */ h: number; /** step aside from the line they walk */ px: number; pz: number; /** seconds it still runs away */ fear: number; does: Doing; /** seconds in this state */ for: number; /** seconds of standing about */ rest: number; vx: number; vy: number; vz: number; /** height above the ground while thrown */ up: number; /** speed of the car that hit them, m/s */ blow: number }
export interface Mover { x: number; z: number; yaw: number; speed: number }
const REACH = 120, END = 9;
/** Half width and half length of the space a car keeps free of people. */
const HALF = { w: 1.35, l: 2.75 };
/** The car itself, with half a person around it; and the speed in m/s from which a knock throws somebody down. Below it they are only pushed aside. */
const BUMPER = { w: 1.15, l: 2.45 }; export const KNOCK = 2.5;
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Where people walk around a point: pavements of town streets. */
export function pavements(ground: Pick<Ground, 'chunks'>, x: number, z: number): Way[] {
  const out: Way[] = [];
  for (let j = Math.floor((z - REACH) / CHUNK); j <= Math.floor((z + REACH) / CHUNK); j++) for (let i = Math.floor((x - REACH) / CHUNK); i <= Math.floor((x + REACH) / CHUNK); i++) {
    const c = ground.chunks.get(i + ',' + j); if (!c?.cover || !c.cm) continue;
    for (const r of c.roads) { if (!walkable(r)) continue; const n = r.pts.length / 2, p = new Float32Array(n * 2), cum = new Float32Array(n); let near = false;
      const m = (n >> 1) * 2, cv = c.cover[Math.min(c.cm, Math.max(0, Math.round((r.pts[m + 1] / CHUNK) * c.cm))) * (c.cm + 1) + Math.min(c.cm, Math.max(0, Math.round((r.pts[m] / CHUNK) * c.cm)))]; if (cv !== 1 && cv !== 8 && cv !== 2) continue;
      for (let k = 0; k < n; k++) { p[k * 2] = r.pts[k * 2] + i * CHUNK; p[k * 2 + 1] = r.pts[k * 2 + 1] + j * CHUNK; if (k) cum[k] = cum[k - 1] + Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]); if (Math.hypot(p[k * 2] - x, p[k * 2 + 1] - z) < REACH) near = true; }
      if (near && cum[n - 1] > END * 2 + 14) out.push({ p, cum, len: cum[n - 1], off: roadWidth(r.cls, r.oneway, r.link) / 2 + (r.cls <= 4 ? 1.45 : 0.85) }); }
  }
  return out;
}
const walkable = (r: Road) => r.cls >= 1 && r.cls <= 6 && !r.link && !r.unpaved && !r.bridge?.some((b) => b) && !r.deck?.some((d) => d > 0.05);

/** People on the pavements: they walk up and down their street, stop now and then, and jump aside from a car if they see it in time. */
export class People {
  all: Walker[] = []; crowd: Crowd | null = null; private ways: Way[] = []; private at = { x: NaN, z: 0 }; private tick = 0;
  constructor(private ground: Pick<Ground, 'chunks' | 'height' | 'walls' | 'nearestRoad'>, private max: number, view: { cast: boolean; fine: number } | null = null, private rnd: () => number = Math.random) {
    for (let i = 0; i < max; i++) this.all.push({ on: false, way: null as unknown as Way, s: 0, dir: 1, side: 1, v: 1.3, x: 0, y: 0, z: 0, yaw: 0, h: 0, px: 0, pz: 0, look: 0, size: 1, fear: 0, does: 'walk', for: 0, rest: 0, vx: 0, vy: 0, vz: 0, up: 0, blow: 0, clip: 'walk', t: 0, was: 'walk', wasT: 0, fade: 0 }); if (view) this.crowd = new Crowd(max, view.cast, view.fine);
  }
  private spot(w: Walker) { // the place on the pavement, without any side step
    const { p, cum, off } = w.way; let k = 0; while (k < cum.length - 2 && cum[k + 1] < w.s) k++; const L = cum[k + 1] - cum[k] || 1, t = (w.s - cum[k]) / L, dx = (p[k * 2 + 2] - p[k * 2]) / L, dz = (p[k * 2 + 3] - p[k * 2 + 1]) / L;
    w.x = p[k * 2] + dx * L * t - dz * off * w.side; w.z = p[k * 2 + 1] + dz * L * t + dx * off * w.side; w.h = Math.atan2(dx * w.dir, -dz * w.dir);
  }
  /** a wall, or the carriageway of another road */
  private blocked(w: Walker) { return this.ground.walls(w.x, w.z, 0.45, w.y + 0.5, []).length > 0 || !!this.ground.nearestRoad(w.x, w.z, 0.35, undefined, (r) => roadWidth(r.cls, r.oneway, r.link) / 2); }
  /** somebody has just got a fright */ onScare: ((w: Walker) => void) | null = null; /** the player's car has thrown somebody down, at this speed in m/s */ onHit: ((w: Walker, v: number) => void) | null = null;
  private spawn(w: Walker, me: { x: number; z: number }, from: number) {
    const way = this.ways[(this.rnd() * this.ways.length) | 0]; if (!way) return; w.way = way; w.s = END + this.rnd() * (way.len - END * 2); w.side = this.rnd() < 0.5 ? 1 : -1; w.dir = this.rnd() < 0.5 ? 1 : -1; w.px = w.pz = 0; this.spot(w);
    const d = Math.hypot(w.x - me.x, w.z - me.z); if (d < from || d > REACH) return; w.y = this.ground.height(w.x, w.z, Infinity); if (this.blocked(w)) return; w.v = 1.1 + this.rnd() * 0.55; w.look = (this.rnd() * 9973) | 0; w.size = 0.96 + this.rnd() * 0.09; Object.assign(w, { on: true, yaw: w.h, fear: 0, does: 'walk', for: 0, rest: this.rnd() < 0.12 ? 3 + this.rnd() * 9 : 0, up: 0, clip: 'walk', t: this.rnd(), fade: 0 });
  }
  /** Go over into another movement within a moment; `t` is where it is now. */
  private play(w: Walker, c: ClipName, dt: number, step: number, from = 0) { if (w.clip !== c) { w.was = w.clip; w.wasT = w.t; w.fade = 1; w.clip = c; w.t = from; } w.fade = Math.max(0, w.fade - dt * 5); w.t += step; }
  private does(w: Walker, d: Doing) { w.does = d; w.for = 0; }
  /** Hit by a car that goes at v m/s in the direction fx, fz; `s` is how far to its side the person stood. */
  private knock(w: Walker, fx: number, fz: number, v: number, s: number) {
    const k = Math.sign(v), q = Math.abs(v), side = Math.sign(s) * (0.6 + q * 0.08); w.vx = fx * k * q * 0.8 - fz * side; w.vz = fz * k * q * 0.8 + fx * side; w.vy = Math.min(5.5, 1.2 + q * 0.17); w.up = 0.02; w.blow = q; w.fear = 0; w.rest = 0; w.px = w.pz = 0; const to = Math.atan2(w.vx, -w.vz), front = Math.cos(to - w.yaw) > 0; w.yaw = w.h = front ? to : to + Math.PI; this.does(w, 'down'); this.play(w, front ? 'fallF' : 'fallB', 0, 0); this.onHit?.(w, q);
    for (const o of this.all) if (o !== w && o.on && o.does === 'walk' && Math.hypot(o.x - w.x, o.z - w.z) < 24) this.flee(o, w.x, w.z, 4 + this.rnd() * 3);   // who sees it runs
  }
  /** Run along the pavement, away from x, z. */
  private flee(w: Walker, x: number, z: number, sec: number) { w.fear = sec; w.rest = 0; const s0 = w.s, d0 = Math.hypot(w.x - x, w.z - z), at = [w.x, w.z, w.h]; w.s += 0.5 * w.dir; this.spot(w); if (Math.hypot(w.x + w.px - x, w.z + w.pz - z) < d0) w.dir = -w.dir as 1 | -1; w.s = s0; [w.x, w.z, w.h] = at; }
  /** Thrown, lying, getting up, and back to the pavement. */
  private fallen(w: Walker, dt: number, me: { x: number; z: number }) {
    w.for += dt; const d = Math.hypot(w.x - me.x, w.z - me.z); if (w.does === 'back') {
      const x0 = w.x, z0 = w.z, a = w.yaw; this.spot(w); const dx = w.x - x0, dz = w.z - z0, l = Math.hypot(dx, dz), v = 3; if (l < 0.25) { w.px = w.pz = 0; this.does(w, 'walk'); w.fear = Math.max(w.fear, 2); w.yaw = a; return; } const m = Math.min(l, v * dt); w.x = x0 + (dx / l) * m; w.z = z0 + (dz / l) * m; w.h = Math.atan2(dx, -dz); w.yaw = a + turn(w.h - a) * Math.min(1, dt * 9); w.y = this.ground.height(w.x, w.z, w.y + 1); this.play(w, 'run', dt, (v * dt) / 2.97); if (w.t >= 1) w.t -= 1; if (w.for > 12 && d > 30) w.on = false; return; }
    if (w.does === 'up') { this.play(w, w.clip, dt, dt / 2.2); if (w.t >= 1) { w.fear = 5; this.does(w, 'back'); } return; }
    w.x += w.vx * dt; w.z += w.vz * dt; const hit = this.ground.walls(w.x, w.z, 0.4, w.y + 0.5, [])[0]; if (hit) { w.x += hit.nx * hit.depth; w.z += hit.nz * hit.depth; const n = w.vx * hit.nx + w.vz * hit.nz; if (n < 0) { w.vx -= hit.nx * n * 1.2; w.vz -= hit.nz * n * 1.2; } }
    if (w.up > 0) { w.vy -= 9.8 * dt; w.up = Math.max(0, w.up + w.vy * dt); } else { const v = Math.hypot(w.vx, w.vz), k = v > 0 ? Math.max(0, v - 7 * dt) / v : 0; w.vx *= k; w.vz *= k; } const g = this.ground.height(w.x, w.z, w.y - w.up + 1); w.y = g + w.up; this.play(w, w.clip, dt, dt / 0.75); w.t = Math.min(1, w.t);
    // after a light knock people get up by themselves; after a hard one they wait until nobody is looking
    if (w.up <= 0 && w.blow < 13 && w.for > 4 + (w.look % 5) * 0.8 && d > 3.5) { this.does(w, 'up'); w.y = g; this.play(w, w.clip === 'fallB' ? 'riseB' : 'riseF', 0, 0); } else if (w.for > 20 && d > 75) w.on = false;
  }
  /** `share` 0..1: how busy the streets are at this hour and in this weather. `others`: cars that people mind, but that never touch them. */
  update(dt: number, me: Mover, share: number, walker: { x: number; z: number; /** people run from it */ scary: boolean } | null = null, others: readonly Mover[] = []) {
    const mid = walker ?? me;
    const fresh = !(Math.hypot(mid.x - this.at.x, mid.z - this.at.z) < 200), want = Math.round(this.max * share); this.tick++;
    if (fresh) this.all.forEach((w) => (w.on = false)); if (fresh || !this.ways.length || Math.hypot(mid.x - this.at.x, mid.z - this.at.z) > 35) { if (fresh || this.tick % 20 === 0) { this.ways = pavements(this.ground, mid.x, mid.z); this.at = { x: mid.x, z: mid.z }; if (fresh && !this.ways.length) this.at.x = NaN; } }
    const fx = Math.sin(me.yaw), fz = -Math.cos(me.yaw), fast = Math.abs(me.speed); let n = 0;
    this.all.forEach((w, i) => {
      if (i >= want) { if (w.on && Math.hypot(w.x - mid.x, w.z - mid.z) > 60) w.on = false; if (!w.on) return; }
      if (!w.on) { if (fresh || (this.tick + i) % 15 === 0) for (let k = 0; k < (fresh ? 6 : 1) && !w.on; k++) this.spawn(w, mid, fresh ? 7 : 65); if (!w.on) return; }
      if (w.does !== 'walk') { this.fallen(w, dt, mid); n++; return; }
      const near = walker ? Math.hypot(w.x - walker.x, w.z - walker.z) : 99; if (walker && walker.scary && near < 4.2 && w.fear <= 0 && w.look % 5) { this.flee(w, walker.x, walker.z, 2.4); this.onScare?.(w); }
      w.fear = Math.max(0, w.fear - dt); w.rest = Math.max(0, w.rest - dt); if (w.fear <= 0 && w.rest <= 0 && this.rnd() < dt * 0.012) w.rest = 3 + this.rnd() * 7; const pace = w.fear > 0 ? 3.4 : w.rest > 0 ? 0 : w.v;
      w.s += pace * dt * w.dir; if (pace) this.play(w, w.fear > 0 ? 'run' : 'walk', dt, (pace * dt) / (w.fear > 0 ? 2.97 : 1.54) / w.size); else this.play(w, 'idle', dt, dt / 4); if (w.t >= 1) w.t -= 1; if (w.s < END || w.s > w.way.len - END) { w.s = Math.min(w.way.len - END, Math.max(END, w.s)); w.dir = -w.dir as 1 | -1; }
      this.spot(w); if ((this.tick + i) % 24 === 0) { if (Math.hypot(w.x - mid.x, w.z - mid.z) > REACH + 25) { w.on = false; return; } w.y = this.ground.height(w.x, w.z, w.y + 3); }
      if ((this.tick + i) % 12 === 0) { const s0 = w.s, now = Math.hypot(w.x - me.x, w.z - me.z); w.s = Math.min(w.way.len - END, Math.max(END, s0 + w.dir * (0.6 + w.v * 0.5))); this.spot(w); const ax = w.x - me.x, az = w.z - me.z, no = this.blocked(w) || (fast < 1 && Math.abs(ax * fx + az * fz) < HALF.l + 1.2 && Math.abs(az * fx - ax * fz) < HALF.w + 1.4 && Math.hypot(ax, az) < now); w.s = s0; if (no) w.dir = -w.dir as 1 | -1; this.spot(w); }   // looks ahead, and turns round before a wall, a road or a standing car
      const e = Math.exp(-dt * 0.9); w.px *= e; w.pz *= e; if (this.mind(w, me, dt, true)) { n++; return; } for (const o of others) this.mind(w, o, dt, false);
      if (walker && near < 1.2) { const ax = w.x + w.px - walker.x, az = w.z + w.pz - walker.z, d = Math.hypot(ax, az) || 1; if (d < 0.75) { const m = Math.max(0.5 - d, Math.min(0.75 - d, dt * 3)); w.px += (ax / d) * m; w.pz += (az / d) * m; } }
      w.yaw += turn(w.h - w.yaw) * Math.min(1, dt * 7); w.x += w.px; w.z += w.pz; w.y += (this.ground.height(w.x, w.z, w.y + 1.2) - w.y) * (Math.abs(w.px) + Math.abs(w.pz) > 0.1 || (this.tick + i) % 4 === 0 ? 1 : 0); n++;
    }); return n;
  }
  /** A step aside from a car. Someone who sees it late, or has too far to go, is hit: true. It eases back once the car has gone. */
  private mind(w: Walker, c: Mover, dt: number, real: boolean) {
    const fx = Math.sin(c.yaw), fz = -Math.cos(c.yaw), v = Math.abs(c.speed), dx = w.x + w.px - c.x, dz = w.z + w.pz - c.z, l = dx * fx + dz * fz, s = -dx * fz + dz * fx; if (Math.abs(l) > 40 || Math.abs(s) > 4) return false;
    const k = Math.sign(s) || 1, hard = real && v >= KNOCK, coming = l * c.speed > 0; if (hard && coming && Math.abs(l) < BUMPER.l && Math.abs(s) < BUMPER.w) { const way = w.x, at = w.z; w.x = way + w.px; w.z = at + w.pz; this.knock(w, fx, fz, c.speed, s); return true; }
    // some look up early, some only when it is almost there
    const sees = [0.55, 1.3, 0.8, 1.6, 1.1][w.look % 5], free = hard ? (coming ? BUMPER.l + v * sees : BUMPER.l) : HALF.l + (coming ? 1.6 * (1 + Math.min(4, v * 0.16)) : 0.4);
    if (Math.abs(l) < free && Math.abs(s) < HALF.w + 1.1) { const near = Math.abs(l) < HALF.l && Math.abs(s) < HALF.w, to = HALF.w + (near ? 0 : 1.1), m = hard ? Math.min(to - Math.abs(s), dt * 2.6) : near ? to - Math.abs(s) : Math.min(to - Math.abs(s), dt * (3 + v)); if (m > 0) { w.px -= fz * k * m; w.pz += fx * k * m; } } return false;
  }
  /** Nobody on the streets, for example during a race. */
  clear() { this.at.x = NaN; this.all.forEach((w) => (w.on = false)); }
  draw(cam: THREE.Camera, ox: number, oz: number) { return this.crowd?.draw(this.all, cam, ox, oz) ?? 0; }
  dispose() { this.crowd?.dispose(); }
}
