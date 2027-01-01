import * as THREE from 'three';
import { Fleet, type Pose } from './fleet';
import { along, type Dir, LaneGraph, type Link, type Spot } from './lanes';
import { type Mark, Path } from './path';
import { junctionsNear, light } from './signals';
import { CHUNK } from '../core/geo';
import type { Car } from '../vehicle/physics';
import type { Ground } from '../world/ground';

/** One slot of the pool. `s` is the middle of the car on its path. */
export interface Agent { on: boolean; kind: number; color: THREE.Color; taxi: boolean; /** a police car on its round */ police: boolean; path: Path; s: number; v: number; acc: number; /** share of the speed limit this driver uses */ zeal: number; x: number; y: number; z: number; yaw: number; pitch: number; steer: number; spin: number; /** seconds it has been standing, red lights not counted */ wait: number; /** held by a red light */ held: boolean; /** the junction this car has been let into: it drives on, the others wait */ go: Mark | null; blocked: number; /** the car in front */ by: Agent | null; /** two cars stood in each other's way and this one was picked to go first: the other one */ past: Agent | null; stun: number; brake: boolean; blink: -1 | 0 | 1; think: number; far: boolean; ob: Car['obstacles'][number][] }
/** Anything on the road that a driver has to mind. The player has no path, only a direction. */
interface Body { x: number; z: number; y: number; vx: number; vz: number; hx: number; hz: number; agent: Agent | null }
const COLORS = [0xe9e9e6, 0x1b1d20, 0x8d9398, 0x7a1f1f, 0x24406b, 0xc9c2b2, 0x51575c, 0xf2f2f2];
const MIX = [0, 0, 1, 1, 1, 2, 2, 3, 4, 5];   // how often each kind turns up
const SLOTS = 24, REACH = 300, DETAIL = 130, NOSE = 2.35, STAND = 2.2, HEADWAY = 1.4, ACC = 1.9, BRAKE = 2.8;
const O: Spot = { x: 0, z: 0, tx: 0, tz: 0 }, Q: Spot = { x: 0, z: 0, tx: 0, tz: 0 };

export class Traffic {
  /** The pool: slots, their paths and buffers are made once and reused. */
  agents: Agent[] = []; fleet: Fleet | null = null; group = new THREE.Group(); graph = new LaneGraph(); max = 4; /** share of the dry grip: drivers slow down and leave more room */ mu = 1; /** seconds, the clock of every traffic light */ time = 0; /** work done in the last update, for tests */ stats = { near: 0, far: 0, thoughts: 0 };
  /** other things on or beside the road: cars that stand for now, and somebody on foot */ solids: readonly { x: number; y: number; z: number; yaw: number }[] = []; walker: { x: number; y: number; z: number; vx: number; vz: number } | null = null; /** cars that follow no lane, with the speed they have */ loose: { x: number; y: number; z: number; yaw: number; vx: number; vz: number }[] = []; /** one in so many new cars is the police */ patrols = 0; /** the player ran into this car; the blow in m/s */ onKnock: ((a: Agent, ix: number, iz: number) => void) | null = null; private spare: Car['obstacles'][number][] = [];
  private parked: { x: number; y: number; z: number; yaw: number; kind: number; color: THREE.Color; ob: Car['obstacles'][number][] }[] = [];
  private spawnT = 0; private fill = 0; private tick = 0; private poses: Pose[] = []; private bodies: Body[] = []; private me: Body = { x: 0, z: 0, y: 0, vx: 0, vz: 0, hx: 0, hz: 0, agent: null };
  constructor(private ground: Pick<Ground, 'chunks' | 'height' | 'get'>, view: { cast: boolean; glow: THREE.ShaderMaterial } | null, private source: () => number = Math.random) {
    if (view) { this.fleet = new Fleet(view.cast, view.glow); this.group.add(this.fleet.group); }
    for (let i = 0; i < SLOTS; i++) this.agents.push(this.slot());
  }
  private rnd = () => this.source();
  /** Start again from nothing with this source of chance: the same source gives the same traffic. */
  restart(source: () => number = Math.random) { this.source = source; this.clear(); this.time = this.spawnT = this.tick = 0; for (const a of this.agents) a.path = null as unknown as Path; }
  private slot(): Agent {
    const hit = (ix: number, iz: number) => { this.onKnock?.(a, ix, iz); a.stun = 3; a.v *= 0.3; }, ob = () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, r: 1.15, hit });
    const a: Agent = { on: false, kind: 0, color: new THREE.Color(), taxi: false, police: false, path: null as unknown as Path, s: 0, v: 0, acc: 0, zeal: 1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, steer: 0, spin: 0, wait: 0, held: false, go: null, blocked: 0, by: null, past: null, stun: 0, brake: false, blink: 0, think: 0, far: false, ob: [ob(), ob()] }; return a;
  }
  /** The loaded map changed. */
  rebuild(later = false) { this.graph.rebuild(this.ground.chunks, later); }
  prepare() { this.graph.prepare(this.ground.chunks); }

  // ---------------------------------------------------------------- pool
  /** Put a car on a lane. Used by the spawner and by tests. */
  place(a: Agent, link: Link, dir: Dir, at: number, v = 8, k = (this.rnd() * link.lanes) | 0) {
    a.path ??= new Path(this.graph, this.rnd); a.s = a.path.start({ link, dir }, k, at - dir * 6 < 0 || at - dir * 6 > link.len ? at : at - dir * 6);
    Object.assign(a, { on: true, v, acc: 0, zeal: 0.88 + this.rnd() * 0.17, wait: 0, blocked: 0, held: false, go: null, by: null, past: null, stun: 0, think: 0, blink: 0, spin: 0 }); a.path.extend(a.s); const p = a.path.at(a.s, O); a.x = p.x; a.z = p.z; a.yaw = Math.atan2(p.tx, -p.tz); a.y = this.ground.height(p.x, p.z, Infinity); a.color.setHex(a.taxi ? 0x5b2a6e : COLORS[(this.rnd() * COLORS.length) | 0]);
  }
  private spawn(a: Agent, px: number, pz: number, fx: number, fz: number) {
    const from = this.fill > 0 ? 42 : 0;   // right after a start the street is filled at once, later cars only appear far off or behind
    const pick = this.fleet ? MIX.filter((q) => this.fleet!.ready(q)) : MIX, G = this.graph; if (!pick.length) return; let best: { l: Link; s: number; dir: Dir } | null = null, cost = Infinity, seen = 0;
    for (let k = 0; k < 40 && seen < 5; k++) {   // of a few free spots take the one most likely to be met: near, and ahead rather than behind
      const pool = G.main.length && this.rnd() < 0.7 ? G.main : G.links, l = pool[(this.rnd() * pool.length) | 0]; if (!l) return; if (l.len < 14 || l.ring) continue; const s = 6 + this.rnd() * (l.len - 12), dir: Dir = l.road.oneway || this.rnd() < 0.5 ? 1 : -1, p = along(l, s, dir, O), d = Math.hypot(p.x - px, p.z - pz), front = ((p.x - px) * fx + (p.z - pz) * fz) / (d || 1);
      if (d < (from || (front > 0.4 ? 170 : 60)) || d > REACH || (l.road.cls > 5 && this.rnd() < 0.7) || this.agents.some((b) => b.on && Math.hypot(b.x - p.x, b.z - p.z) < 18)) continue;
      const c = d * (1.5 - front * 0.6); seen++; if (c < cost) { cost = c; best = { l, s, dir }; }
    }
    if (!best) return; a.police = this.patrols > 0 && pick.includes(1) && Math.random() < this.patrols && !this.agents.some((b) => b.on && b.police); a.taxi = this.rnd() < 0.14; a.kind = a.taxi && pick.includes(3) ? 3 : pick[(this.rnd() * pick.length) | 0]; if (a.police) { a.kind = 1; a.taxi = false; } this.place(a, best.l, best.dir, best.s); if (a.police) a.color.setHex(0xf2f2f2); const m = a.path.marks[0]; if (m) a.v = Math.min(a.v, Math.sqrt(4 * Math.max(0, m.s - a.s - NOSE)));   // slow enough to stop at a junction close by
  }
  /** Cars that stand still for good, as solid as the others: x, z, yaw. */
  park(list: readonly (readonly [number, number, number])[]) { this.parked = list.map(([x, z, yaw], i) => ({ x, z, yaw, y: NaN, kind: [1, 3, 5][i % 3], color: new THREE.Color(COLORS[(i * 3 + 2) % COLORS.length]), ob: [-1.2, 1.2].map((e) => ({ x: x + Math.sin(yaw) * e, y: 0, z: z - Math.cos(yaw) * e, vx: 0, vz: 0, r: 1 })) })); }
  clear() { for (const a of this.agents) a.on = false; this.fill = 3; }

  // ---------------------------------------------------------------- driving
  /** `at` is where the player is, if not in the car. */
  update(dt: number, car: Car, at: { x: number; z: number; yaw: number; vx: number; vz: number } = car.s) {
    const c = car.s, s = at, fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw), pv = Math.hypot(s.vx, s.vz), G = this.graph; this.spawnT -= dt; this.fill -= dt; this.tick++; this.time += dt; this.stats.near = this.stats.far = this.stats.thoughts = 0;
    // denser where there are many roads around (cities), sparse in the countryside
    const target = Math.min(this.max, G.links.length > 60 ? this.max : G.links.length > 12 ? Math.ceil(this.max * 0.6) : Math.min(2, G.links.length)); let n = 0; for (const a of this.agents) if (a.on) n++; car.obstacles.length = 0;
    for (const p of this.parked) { const y = this.ground.height(p.x, p.z, Infinity); p.y = y; for (const b of p.ob) { b.y = y; car.obstacles.push(b); } }
    Object.assign(this.me, { x: c.x, z: c.z, y: c.y, vx: c.vx, vz: c.vz, hx: Math.sin(c.yaw), hz: -Math.cos(c.yaw) }); this.bodies.length = 0; this.bodies.push(this.me); const w = this.walker; if (w) this.bodies.push({ x: w.x, z: w.z, y: w.y, vx: w.vx, vz: w.vz, hx: 0, hz: 0, agent: null });
    for (const q of this.loose) this.bodies.push({ x: q.x, z: q.z, y: q.y, vx: q.vx, vz: q.vz, hx: Math.sin(q.yaw), hz: -Math.cos(q.yaw), agent: null });
    this.solids.forEach((q, i) => { const hx = Math.sin(q.yaw), hz = -Math.cos(q.yaw); this.bodies.push({ x: q.x, z: q.z, y: q.y, vx: 0, vz: 0, hx, hz, agent: null }); for (const e of [-1.2, 1.2]) { const b = (this.spare[i * 2 + (e > 0 ? 1 : 0)] ??= { x: 0, y: 0, z: 0, vx: 0, vz: 0, r: 1 }); b.x = q.x + hx * e; b.y = q.y; b.z = q.z + hz * e; car.obstacles.push(b); } });
    for (const a of this.agents) if (a.on) { const hx = Math.sin(a.yaw), hz = -Math.cos(a.yaw); this.bodies.push({ x: a.x, z: a.z, y: a.y, vx: hx * a.v, vz: hz * a.v, hx, hz, agent: a }); }
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i]; if (!a.on) { if (i < this.max && n < target && this.spawnT <= 0) { this.spawnT = this.fill > 0 ? 0 : 0.35; this.spawn(a, s.x, s.z, fx, fz); if (a.on) n++; } continue; }
      // back to the pool: too far, left behind by a moving player, stuck out of sight, over the limit, or off the loaded map
      const dx = a.x - s.x, dz = a.z - s.z, D = Math.hypot(dx, dz), gone = D > REACH + 50 || (pv > 6 && D > 170 && dx * fx + dz * fz < 0) || (a.wait > 14 && D > 60) || !this.ground.get(Math.floor(a.x / CHUNK), Math.floor(a.z / CHUNK)); if (n > target || gone) { if (D > 60 || n > target + 2 || D > REACH) { a.on = false; n--; continue; } }
      a.far = D > DETAIL; if (a.far) this.stats.far++; else this.stats.near++;
      // far cars decide about eight times a second and lie flat on the road; near ones look around on every other frame, lean, steer and indicate
      a.think -= dt; if (a.think <= 0) { a.think = a.far ? 0.12 : 0.03; this.decide(a); this.stats.thoughts++; }
      if (a.stun > 0) { a.stun -= dt; a.acc = -8; } a.v = Math.max(0, a.v + a.acc * dt); const moved = a.v * dt; a.s += moved; a.wait = a.v < 0.3 && !a.held ? a.wait + dt : 0; a.brake = a.acc < -0.9 || a.v < 0.2; this.pose(a, i, dt, moved);
      if (Math.hypot(a.x - c.x, a.z - c.z) < 30) for (let k = 0; k < 2; k++) { const o = k ? 1.2 : -1.2, hx = Math.sin(a.yaw), hz = -Math.cos(a.yaw), b = a.ob[k]; b.x = a.x + hx * o; b.y = a.y; b.z = a.z + hz * o; b.vx = hx * a.v; b.vz = hz * a.v; car.obstacles.push(b); }
    }
  }
  /** Set the acceleration: the intelligent driver model for the road ahead, the car in front and the next line to stop at. */
  private decide(a: Agent) {
    const P = a.path; P.extend(a.s); const v = a.v; let free = 40; const i0 = P.from(a.s), reach = Math.max(20, (v * v) / (2 * BRAKE) + v * 2 + 12);
    for (let i = Math.max(0, i0 - 1); i < P.n && P.s[i] - a.s < reach; i++) { const d = Math.max(0, P.s[i] - a.s - 1), m = P.v[i]; free = Math.min(free, Math.sqrt(m * m * a.zeal * a.zeal + 2 * 1.9 * d)); }
    free *= 0.55 + 0.45 * this.mu; let acc = v > free ? Math.max(-4, (free - v) * 1.6) : ACC * (1 - (v / Math.max(0.5, free)) ** 4);
    const keep = (gap: number, ov: number, stand: number, time: number) => { const want = stand + Math.max(0, v * time + (v * (v - ov)) / (2 * Math.sqrt(ACC * BRAKE))); acc = Math.min(acc, gap < 0.1 ? -8 : ACC * (1 - (v / Math.max(0.5, free)) ** 4 - (want / gap) ** 2)); if (gap < stand && ov < 0.3) acc = Math.min(acc, -2); };
    // the nearest thing on the line this car is going to drive
    if (a.past && (!a.past.on || Math.hypot(a.past.x - a.x, a.past.z - a.z) > 9)) a.past = null; a.by = null; let gap = Infinity, ov = 0; const look = 10 + v * 3.2; for (const b of this.bodies) {
      if (b.agent === a || (a.past && b.agent === a.past) || Math.abs(b.y - a.y) > 3.5 || Math.hypot(b.x - a.x, b.z - a.z) > look + 6) continue; let g = this.ahead(a, b, look, b.agent || a.far ? 0 : 0.7); if (g === Infinity && b.agent) g = this.merging(a, b, b.agent); if (g < gap) { gap = g; P.at(a.s + g + NOSE, O); ov = Math.max(0, b.vx * O.tx + b.vz * O.tz); a.by = b.agent; }
    }
    if (gap < Infinity) keep(gap, ov, STAND, HEADWAY / Math.max(0.55, this.mu));
    if (a.by && a.by.by === a && a.wait > 2 && a.by.wait > 2 && !a.by.past) a.past = a.by;
    // about to move over: not into the player's way
    const q = P.shifts[0]; if (q && !a.far && a.s > q.a - 4 - v * 0.4 && a.s < q.a + (q.b - q.a) * 0.3) { const m = this.me, dx = m.x - a.x, dz = m.z - a.z, hx = Math.sin(a.yaw), hz = -Math.cos(a.yaw), f = dx * hx + dz * hz, r = (dx * -hz + dz * hx) * q.dir, pv = m.vx * hx + m.vz * hz; if (Math.abs(m.y - a.y) < 3 && r > 1.2 && r < 5.4 && f < 10 + Math.max(0, v - pv) * 2 && f > -9 - Math.max(0, pv - v) * 3.5) P.stay(a.s, q.from); }
    // lights and junctions
    a.held = false; const nose = a.s + NOSE; for (const m of P.marks) { const d = m.s - nose; if (d < -0.6) continue; if (d > (v * v) / (2 * 1.8) + 14) break; if (this.stopAt(a, m, d)) { keep(Math.max(0.05, d + 0.4), 0, 0.4, 0.5); break; } }
    a.acc = Math.max(-8 * Math.max(0.5, this.mu), Math.min(ACC, acc));
    // a standing car in the lane: go round it where there is a second lane
    a.blocked = v < 1 && gap < 9 && ov < 0.5 && !a.held ? a.blocked + (a.far ? 0.12 : 0.03) : 0; if (a.blocked > 2 && !a.far) { a.blocked = 0; this.pass(a); }
  }
  /** Metres from the nose of `a` to the nearest end of `b` along the path of `a`; Infinity if b is not on it. `soon` also tests where b will be in that many seconds. */
  private ahead(a: Agent, b: Body, look: number, soon: number) {
    const P = a.path; let best = Infinity; for (let i = P.from(a.s + 1); i < P.n; i++) {
      const s1 = P.s[i], x0 = i ? P.x[i - 1] : P.x[i], z0 = i ? P.z[i - 1] : P.z[i], dx = P.x[i] - x0, dz = P.z[i] - z0, L = Math.hypot(dx, dz) || 1, s0 = s1 - L; if (s0 - a.s > look + 4 || s0 - a.s > best + 4) break;
      for (let k = soon && Math.hypot(b.vx, b.vz) > 2 ? 5 : 2; k >= 0; k--) { const e = ((k % 3) - 1) * 1.7, f = k > 2 ? soon : 0, x = b.x + b.hx * e + b.vx * f - x0, z = b.z + b.hz * e + b.vz * f - z0, t = (x * dx + z * dz) / L; if (t < 0 || t > L) continue; if (Math.abs(x * dz - z * dx) / L > 1.75) continue; const at = s0 + t - a.s; if (at > 0.5) best = Math.min(best, at - NOSE - 0.6); }
    } return best < look ? Math.max(0, best) : Infinity;
  }
  /** A car beside or a little ahead, going the same way, whose lane is about to run into ours: leave it the gap it needs. */
  private merging(a: Agent, b: Body, o: Agent) {
    const hx = Math.sin(a.yaw), hz = -Math.cos(a.yaw), dx = b.x - a.x, dz = b.z - a.z, f = dx * hx + dz * hz; if (b.hx * hx + b.hz * hz < 0.5 || f < -0.5 || f > 9 + a.v || (f < 0.5 && this.agents.indexOf(o) > this.agents.indexOf(a))) return Infinity;
    for (let t = 6; t < 8 + a.v * 2.2; t += 3) { a.path.at(a.s + t, O); const to = (O.x - b.x) * b.hx + (O.z - b.z) * b.hz; for (let q = Math.max(0, to - 4); q <= to + 4; q += 2) { o.path.at(o.s + q, Q); if ((Q.x - O.x) ** 2 + (Q.z - O.z) ** 2 < 2.9) return Math.max(0.6, f - 2 * NOSE); } } return Infinity;
  }
  private stopAt(a: Agent, m: Mark, d: number): boolean {
    const need = d > 0 ? (a.v * a.v) / (2 * d) : a.v > 0.5 ? 99 : 0; if (m.kind === 'end') return true;
    if (m.stop) { const c = light(m.stop.junction, m.stop.phase, this.time); if (c === 'red' ? need < 9 : c === 'yellow' && need < 3.2) { a.held = true; return true; } }
    if (a.go === m || need > 4.5) return false;   // let in already, or too late to stop
    for (const b of this.bodies) if (b.agent !== a && this.yields(a, m, b)) return true; if (d < 3) { a.go = m; a.wait = 0; } return false;
  }
  /** Does `a` have to let `b` go first at this mark? Only if their ways cross within the next seconds. */
  private yields(a: Agent, m: Mark, b: Body): boolean {
    const o = b.agent, speed = Math.hypot(b.vx, b.vz), hx = Math.sin(m.h), hz = -Math.cos(m.h); const rx = b.x - a.x, rz = b.z - a.z; if (rx * rx + rz * rz > 75 * 75 || Math.abs(b.y - a.y) > 4) return false;
    const own = o?.path.marks.find((q) => q.s > o.s + NOSE - 1 && q.s < o.s + 60 && q.kind !== 'end' && (m.node ? q.node === m.node : q.stop?.junction === m.stop!.junction)), entered = !!own && o!.go === own;
    if (entered && o!.wait > 3) return false;   // let in, but cannot move on
    if (speed < 0.5 && !entered && (!o || o.held || o.stun > 0 || (a.wait > 3 && (a.wait > o.wait || (a.wait === o.wait && this.agents.indexOf(a) < this.agents.indexOf(o)))))) return false;   // it stands for another reason, or both wait and this one came first; the car-in-front rule keeps the distance
    const facing = b.hx * hx + b.hz * hz, side = b.hx * -hz + b.hz * hx; let first: boolean;
    if (!o) first = facing < 0.8 || rx * hx + rz * hz > 0;
    else {
      const L = o.path.leg(o.s); if (L.way.link === m.way.link && L.way.dir === m.way.dir) return false;
      if (own?.stop && light(own.stop.junction, own.stop.phase, this.time) === 'red') return false;
      const inside = entered || (!own && Math.hypot(b.x - a.x, b.z - a.z) < 40 && speed > 0.5), left = m.turn < -0.6, itsLeft = !!own && own.turn < -0.6;
      if (m.stop) first = inside || (left && facing < -0.5 && !itsLeft); else if (L.way.link.ring !== m.way.link.ring) first = L.way.link.ring; else { const r = L.way.link.rank - m.way.link.rank; first = inside || (r ? r < 0 : side < -0.5 || (left && facing < -0.5 && !itsLeft)); if (r < 0 && itsLeft && !left && facing < -0.5) first = false; }
    }
    if (!first) return false; const P = a.path, far = Math.min(45, Math.max(9, speed * 4.5));   // where both will be
    for (let t = 1; t < 24; t += 2.5) { P.at(m.s + t, O); for (let q = 0; q <= far; q += 3) { let x: number, z: number; if (o) { o.path.at(o.s + q, Q); x = Q.x; z = Q.z; } else { x = b.x + b.hx * q; z = b.z + b.hz * q; } if ((x - O.x) ** 2 + (z - O.z) ** 2 < 9) return true; } } return false;
  }
  private pass(a: Agent) {
    const P = a.path, L = P.leg(a.s), l = L.way.link, m = P.marks[0]; if (l.lanes < 2 || (m && m.s - a.s < 30)) return; const k = L.k ? L.k - 1 : 1, at = L.at + (a.s - L.s) * L.way.dir, left = L.way.dir > 0 ? l.len - at : at; if (left < 30) return;
    const w = (l.hw * 2) / (l.road.oneway ? l.lanes : l.lanes * 2), to = (k > L.k ? -1 : 1) * w, hx = Math.sin(a.yaw), hz = -Math.cos(a.yaw); for (const b of this.bodies) { if (b.agent === a) continue; const dx = b.x - a.x, dz = b.z - a.z, f = dx * hx + dz * hz, r = -dx * hz + dz * hx; if (Math.abs(r - to) < 1.7 && f < 16 && f > -8 - Math.hypot(b.vx, b.vz) * 2) return; } P.change(a.s, k);
  }
  /** The axles follow the path, so the body turns like a car does. */
  private pose(a: Agent, i: number, dt: number, moved: number) {
    const P = a.path, f = P.at(a.s + 1.35, O), fx = f.x, fz = f.z, r = P.at(Math.max(P.s[0], a.s - 1.35), Q), L = Math.hypot(fx - r.x, fz - r.z); a.x = (fx + r.x) / 2; a.z = (fz + r.z) / 2; if (L > 0.5) a.yaw = Math.atan2(fx - r.x, -(fz - r.z)); a.spin += moved / 0.33;
    const g = this.ground; if (a.far) { if ((this.tick + i) % 4 === 0) { const y = g.height(a.x, a.z, a.y, 1.5); a.y += (y - a.y) * Math.min(1, dt * 40); a.pitch = 0; } a.steer = 0; a.blink = 0; return; }
    const hf = g.height(fx, fz, a.y, 1.5), hr = g.height(r.x, r.z, a.y, 1.5), mid = g.height(a.x, a.z, a.y, 1.5); a.y += (Math.max((hf + hr) / 2, mid - 0.08) - a.y) * Math.min(1, dt * 14); a.pitch = Math.atan((hf - hr) / 2.7);
    const n = P.at(a.s + 3, O), y = Math.atan2(n.tx, -n.tz) - a.yaw; a.steer = Math.max(-0.6, Math.min(0.6, Math.atan2(Math.sin(y), Math.cos(y)) * 1.1)); const t = P.turns[0]; const c = P.shifts[0]; a.blink = t && a.s > t.a && a.s < t.b ? t.dir : c && a.s > c.a - 25 ? c.dir : 0;
  }
  /** Metres to a red or yellow light on this road ahead of a car that is not part of the traffic (the autopilot); Infinity if there is none. */
  red(x: number, z: number, yaw: number): number {
    const hx = Math.sin(yaw), hz = -Math.cos(yaw); let best = Infinity; for (const j of junctionsNear(x, z, 130)) for (const q of j.stops) { if (Math.cos(q.h - yaw) < 0.8) continue; const dx = q.x - x, dz = q.z - z, f = dx * hx + dz * hz; if (f < 0.5 || f > 90 || Math.abs(dx * -hz + dz * hx) > q.hw + 1 || light(q.junction, q.phase, this.time) === 'green') continue; best = Math.min(best, f); } return best;
  }
  eachLamp(f: Parameters<Fleet['eachLamp']>[0]) { this.fleet?.eachLamp(f); }
  /** Hand this frame's cars to the renderer. */
  /** Cars near a point with their headlights towards it, nearest first. */
  lights(x: number, z: number, r: number, n: number) { return this.agents.filter((a) => a.on).map((a) => ({ x: a.x + Math.sin(a.yaw) * 2.2, y: a.y, z: a.z - Math.cos(a.yaw) * 2.2, dx: Math.sin(a.yaw), dz: -Math.cos(a.yaw), d: Math.hypot(a.x - x, a.z - z) })).filter((a) => a.d < r).sort((a, b) => a.d - b.d).slice(0, n); }
  /** The rear axles of the nearest moving cars. */
  wakes(x: number, z: number, r: number, n: number) { return this.agents.filter((a) => a.on && a.v > 5 && Math.hypot(a.x - x, a.z - z) < r).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, n).map((a) => ({ x: a.x - Math.sin(a.yaw) * 1.45, y: a.y, z: a.z + Math.cos(a.yaw) * 1.45, yaw: a.yaw, v: a.v })); }
  draw(cam: THREE.Camera, ox: number, oz: number, still: Pose[] = []) {
    this.poses.length = 0; const on = this.time % 0.8 < 0.45; for (const a of this.agents) if (a.on) this.poses.push({ kind: a.kind, x: a.x - ox, y: a.y + 0.09, z: a.z - oz, yaw: a.yaw, pitch: a.pitch, spin: a.spin, steer: a.steer, color: a.color, brake: a.brake, taxi: a.taxi, police: a.police ? 1 : 0, blink: on ? a.blink : 0 }); for (const p of this.parked) if (p.y === p.y) this.poses.push({ kind: p.kind, x: p.x - ox, y: p.y + 0.02, z: p.z - oz, yaw: p.yaw, pitch: 0, spin: 0, steer: 0, color: p.color, brake: false, taxi: false, blink: 0 }); for (const p of still) this.poses.push(p); this.fleet?.draw(this.poses, cam);
  }
  dispose() { this.fleet?.dispose(); }
}
