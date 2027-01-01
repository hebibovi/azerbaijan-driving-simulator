import type { Car } from '../vehicle/physics';
import type { Ground } from '../world/ground';
import type { Pose } from '../traffic/fleet';
import type { Traffic } from '../traffic/traffic';
import * as THREE from 'three';
import { Chase, clear, type Prey } from './chase';
import { type Bill, type Caught, Eyes, Wanted } from './law';

/** What the screen shows of the police. */
export interface PoliceView { stars: number; mood: 'called' | 'chase' | 'search'; /** seconds still to stay hidden */ hide: number; /** 0..1 on the way to being caught */ held: number }
const WHITE = new THREE.Color(0xf2f2f2), PATROL = 70;
/** Cameras, patrols and the chase, put together. Knows nothing about the screen: the game listens. */
export class Police {
  eyes = new Eyes(); wanted = new Wanted(); chase: Chase; /** nearest police car on the hunt, metres */ near = Infinity; onFine: (c: Caught) => void = () => {}; onStart: () => void = () => {}; onAway: () => void = () => {}; onCaught: (b: Bill) => void = () => {};
  private crashT = 0; private me: Prey | null = null; private poses: Pose[] = [];
  constructor(private ground: Ground, private traffic: Traffic, rnd: () => number = Math.random) {
    this.chase = new Chase(ground, traffic, rnd); this.chase.onRam = () => { if (this.crashT <= 0) { this.crashT = 3; this.report('police', true); } };
  }
  /** A new drive: nobody is after the player. */
  reset() { this.eyes.reset(); this.wanted.reset(); this.chase.clear(); this.traffic.loose.length = 0; this.near = Infinity; }
  /** A patrol that could have seen it. */
  private witness() { const m = this.me; if (!m) return null; for (const a of this.traffic.agents) if (a.on && a.police && Math.hypot(a.x - m.x, a.z - m.z) < PATROL && Math.abs(a.y - m.y) < 4 && clear(this.ground, a.x, a.y, a.z, m.x, m.y, m.z)) return a; return null; }
  private report(what: Parameters<Wanted['add']>[0], seen = false, k = 1, paid = false) { const w = this.wanted, was = w.stars, a = this.witness(); w.add(what, seen || !!a, k, paid); if (!was && w.stars) this.start(); }
  private start() { const m = this.me; if (m) { this.chase.last.x = m.x; this.chase.last.z = m.z; } const a = this.traffic.agents.find((q) => q.on && q.police && m && Math.hypot(q.x - m.x, q.z - m.z) < 160); if (a) { a.on = false; this.chase.add(a.x, a.z, a.yaw, a.y + 0.5, a.v); } this.onStart(); }
  /** The player's car hit somebody on foot, at v m/s. */
  person(v: number) { this.report('person', false, v > 8 ? 1.6 : 1); }
  /** The player's car hit another car. Whoever drove into the other is to blame. */
  knock(car: Car, a: Traffic['agents'][number], ix: number, iz: number) { const j = Math.hypot(ix, iz) || 1, p = car.prev, own = (p.vx * ix + p.vz * iz) / j, its = (Math.sin(a.yaw) * ix - Math.cos(a.yaw) * iz) * (-a.v / j); if (this.crashT > 0 || own < 3 || own < its) return; this.crashT = 3; this.report(a.police ? 'police' : 'crash', a.police, Math.min(2, own / 8)); }
  /** After the traffic of this frame. `watch`: the player drives, so cameras count. */
  update(dt: number, car: Car, me: Prey, watch: boolean) {
    this.me = me; this.crashT = Math.max(0, this.crashT - dt); const w = this.wanted; if (watch) { const c = this.eyes.look({ x: me.x, z: me.z, yaw: me.yaw, speed: car.speed }, this.traffic.time); if (c) { this.onFine(c); this.report(c.what, false, c.what === 'speed' ? 0.8 + Math.max(0, c.v - c.limit - 20) / 25 : 1, true); } } else this.eyes.reset();
    if (w.mood === 'called' || (w.stars && w.lost < 2.5)) { this.chase.last.x = me.x; this.chase.last.z = me.z; }   // people tell them where it goes, and a moment after a corner they still know
    const r = this.chase.update(dt, me, w.stars, car); this.near = r.near; const end = w.step(dt, r.sight, r.grip); if (end === 'away') { this.onAway(); } else if (end === 'caught') this.onCaught(w.settle());
    this.chase.solid(car, me); const L = this.traffic.loose; L.length = 0; for (const u of this.chase.units) L.push(u.car.s);
  }
  view(): PoliceView | null { const w = this.wanted; return w.stars ? { stars: w.stars, mood: w.mood === 'free' ? 'chase' : w.mood, hide: w.hide, held: Math.min(1, w.held / 3) } : null; }
  /** The chasing cars for the renderer, in scene space. */
  draw(ox: number, oz: number): Pose[] { this.poses.length = 0; for (const u of this.chase.units) { const s = u.car.s; this.poses.push({ kind: 1, x: s.x - ox, y: s.y + 0.09, z: s.z - oz, yaw: s.yaw, pitch: s.pitch, spin: s.wheel, steer: s.steer, color: WHITE, brake: u.stop, taxi: false, police: 2, blink: 0 }); } return this.poses; }
}
