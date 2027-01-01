import * as THREE from 'three';
import { KINDS, type Pose } from '../traffic/fleet';
import { along, type Dir, type Link, offsetOf, type Spot } from '../traffic/lanes';
import type { Traffic } from '../traffic/traffic';
import type { DoorSpec } from '../vehicle/door';
import type { Ground } from '../world/ground';
import { seen } from '../world/pbr';
import { Board, toCar } from './board';
import { DRIVERS, Figure } from './figure';
import { CAST } from './people';
import { free, kerb } from './yard';
import { BODY, HL, shove, type Solid } from './walker';

/** A car of somebody else: it stops at the kerb, its owner gets out and walks away, comes back later, gets in and drives off into the traffic. */
export type Doing = 'arrive' | 'leaving' | 'away' | 'parked' | 'coming' | 'boarding' | 'wait' | 'depart';
interface Curve { p: Float64Array; L: number }
export interface Owned extends Solid { id: number; does: Doing; t: number; pose: Pose; board: Board; dress: number; /** the owner, while outside */ who: { x: number; y: number; z: number; yaw: number; speed: number } | null; path: { x: number; z: number }[]; curve: Curve | null; u: number; v: number; to: { link: Link; dir: Dir; at: number } | null; upset: number; fig: Figure | null; flash: number }
/** Doors of the traffic cars, near enough for a look from the street. */
export const GATE: DoorSpec = { x: 0.92, z0: -0.85, z1: 0.32, y0: 0.36, y1: 1.32, belt: 0.95, zt: -0.1, seat: [-0.38, 0.55, 0.2], roof: 1.45 }, DOOR_H = GATE.belt - GATE.y0, O: Spot = { x: 0, z: 0, tx: 0, tz: 0 };
const PACE = 1.45, COLORS = [0xe9e9e6, 0x1b1d20, 0x8d9398, 0x7a1f1f, 0x24406b, 0xc9c2b2, 0x51575c];
function curve(x0: number, z0: number, yaw0: number, x1: number, z1: number, yaw1: number): Curve { const D = Math.hypot(x1 - x0, z1 - z0), h = D * 0.42, ax = x0 + Math.sin(yaw0) * h, az = z0 - Math.cos(yaw0) * h, bx = x1 - Math.sin(yaw1) * h, bz = z1 + Math.cos(yaw1) * h, p = new Float64Array(66); let L = 0; for (let i = 0; i <= 32; i++) { const t = i / 32, q = 1 - t, a = q * q * q, b = 3 * q * q * t, c = 3 * q * t * t, d = t * t * t; p[i * 2] = a * x0 + b * ax + c * bx + d * x1; p[i * 2 + 1] = a * z0 + b * az + c * bz + d * z1; if (i) L += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); } return { p, L }; }
const onCurve = (c: Curve, u: number) => { const k = Math.min(31.999, Math.max(0, u * 32)), i = Math.floor(k), t = k - i, p = c.p, dx = p[i * 2 + 2] - p[i * 2], dz = p[i * 2 + 3] - p[i * 2 + 1]; return { x: p[i * 2] + dx * t, z: p[i * 2 + 1] + dz * t, yaw: Math.atan2(dx, -dz) }; };

/** The part of the street life that knows doors. Few at a time and only near the player, so it costs next to nothing. */
export class Owners {
  cars: Owned[] = []; /** people whose car somebody else has taken */ folk: Owned[] = []; group = new THREE.Group(); /** how many at a time */ max = 2; poses: Pose[] = []; private nextT = 3; private n = 0; private flap: { g: THREE.Group; door: THREE.Mesh; paint: THREE.MeshPhongMaterial; hole: THREE.Mesh } | null = null;
  constructor(private ground: Ground, private traffic: Traffic, private view: boolean, private rnd: () => number = Math.random, public onDoor: (shut: boolean, x: number, z: number) => void = () => {}) {}
  private make(x: number, z: number, yaw: number, kind: number, color: THREE.Color | number, taxi: boolean): Owned {
    const y = this.ground.height(x, z, Infinity), c = new THREE.Color(color), dress = Math.floor(this.rnd() * DRIVERS.length) % DRIVERS.length, o: Owned = { id: ++this.n, does: 'parked', t: 0, x, y, z, yaw, board: new Board(CAST[DRIVERS[dress]]), dress, who: null, path: [], curve: null, u: 0, v: 0, to: null, upset: 0, fig: null, flash: 0, pose: { kind, x, y, z, yaw, pitch: 0, spin: 0, steer: 0, color: c, brake: false, taxi, blink: 0, off: false } }; this.cars.push(o); return o;
  }
  private drop(o: Owned) { this.hide(o); this.cars.splice(this.cars.indexOf(o), 1); }
  private hide(o: Owned) { o.who = null; o.fig?.dispose(); o.fig = null; }
  private show(o: Owned) { if (this.view && !o.fig) { o.fig = new Figure(DRIVERS[o.dress], false, seen); this.group.add(o.fig.root); } }
  /** A car of the traffic pulls over to the kerb ahead of it. */
  arrive(solids: readonly Solid[], me: { x: number; z: number }, from = 22, to = 110): Owned | null {
    for (const a of this.traffic.agents) {
      if (!a.on || a.police || a.v > 15 || a.stun > 0 || a.far) continue; const d = Math.hypot(a.x - me.x, a.z - me.z); if (d < from || d > to || a.path.turns.length && a.path.turns[0].a < a.s + 40) continue; const L = a.path.leg(a.s), s = a.s + 16 + a.v * 1.3, E = a.path.leg(s); if (E.way.link !== L.way.link || L.k !== 0 || L.way.link.ring) continue;
      a.path.at(s, O); const side = L.way.link.hw + 0.95 - offsetOf(L.way.link, 0), x = O.x - O.tz * side, z = O.z + O.tx * side, yaw = Math.atan2(O.tx, -O.tz); if (Math.hypot(x - me.x, z - me.z) < 9 || !free(this.ground, x, z, yaw, solids)) continue;
      const o = this.make(a.x, a.z, a.yaw, a.kind, a.color, a.taxi); o.y = a.y; o.does = 'arrive'; o.curve = curve(a.x, a.z, a.yaw, x, z, yaw); o.v = Math.max(3, a.v); o.pose.spin = a.spin; o.pose.blink = 1; a.on = false; return o;
    } return null;
  }
  /** The driver gets out, wherever the car is, and leaves it. */
  /** The driver goes a step ahead of the door, or behind it, so that the player can reach the seat. */
  aside(o: Owned, k: number) { o.path.unshift(toCar(o, -2.1, GATE.z1 - 1.5 * k)); }
  evict(o: Owned) { if (o.does === 'leaving') return; Object.assign(o, { does: 'leaving', t: 0, v: 0, u: 0, curve: null, to: null, flash: 0 }); Object.assign(o.pose, { off: true, brake: false, steer: 0, blink: 0 }); if (o.board.stage !== 'shut') this.onDoor(false, o.x, o.z); o.board.leave(-1); this.show(o); }
  /** The same with a car of the traffic. */
  pull(a: Traffic['agents'][number]) { const o = this.make(a.x, a.z, a.yaw, a.kind, a.color, a.taxi); o.y = a.y; o.pose.spin = a.spin; a.on = false; this.evict(o); return o; }
  /** A car that simply stands there. */
  leave(kind: number, c: { x: number; y: number; z: number; yaw: number }, color: number) { const o = this.make(c.x, c.z, c.yaw, kind, color, false); o.y = c.y; o.pose.off = true; return o; }
  /** Somebody else drives away in it. Its owner, if about, stares and then goes on by foot. */
  lose(o: Owned) { const i = this.cars.indexOf(o); if (i < 0) return; this.cars.splice(i, 1); if (!o.who) { this.hide(o); return; } o.upset = 2.6; o.t = 0; o.does = 'away'; const w = o.who, far = o.path.at(-1), a = far && Math.hypot(far.x - o.x, far.z - o.z) > 20 ? null : { x: w.x - Math.sin(o.yaw) * 40, z: w.z + Math.cos(o.yaw) * 40 }; if (a) o.path = [a]; this.folk.push(o); }
  /** A car that already stands there, with its owner on the way to it. */
  stand(solids: readonly Solid[], me: { x: number; z: number }, from = 34, to = 80, away = 16): Owned | null {
    const p = kerb(this.ground, me.x, me.z, from, to, solids, this.rnd); if (!p) return null; const ready = KINDS.map((_, i) => i).filter((i) => !this.traffic.fleet || this.traffic.fleet.ready(i)); if (!ready.length) return null;
    const o = this.make(p.x, p.z, p.yaw, ready[Math.floor(this.rnd() * ready.length)], COLORS[Math.floor(this.rnd() * COLORS.length)], false); o.pose.off = true; if (away > 0) this.come(o, away); return o;
  }
  private come(o: Owned, away: number) { const p = toCar(o, 1.6, HL + away); o.does = 'coming'; o.t = 0; o.who = { x: p.x, y: this.ground.height(p.x, p.z, o.y + 2), z: p.z, yaw: o.yaw, speed: PACE }; o.board.go('free'); o.path = [toCar(o, 1.6, HL + 0.6), toCar(o, -1.5, HL + 0.6), toCar(o, -GATE.x - 0.55, GATE.z1 + 0.12)]; this.show(o); }
  /** Lane beside a parked car, and the place on it where the car joins. */
  private lane(o: Owned) { let best: { link: Link; dir: Dir; at: number } | null = null, c = 9; const hx = Math.sin(o.yaw), hz = -Math.cos(o.yaw); for (const l of this.traffic.graph.links) { if (Math.abs(l.ox - o.x) > 700 || Math.abs(l.oz - o.z) > 700 || l.ring || l.road.link) continue; const w = l.hw + 2.5; for (let s = 0; s <= l.len; s += 6) { along(l, s, 1, O); const d = Math.hypot(O.x - o.x, O.z - o.z); if (d > w + 4) continue; const f = O.tx * hx + O.tz * hz, dir: Dir = f > 0 ? 1 : -1; if (Math.abs(f) < 0.8 || (l.road.oneway && dir < 0)) continue; const along0 = ((o.x - O.x) * O.tx + (o.z - O.z) * O.tz), at = s + along0, e = Math.abs((o.x - O.x) * -O.tz + (o.z - O.z) * O.tx) - l.hw; if (e < c) { c = e; best = { link: l, dir, at }; } } } return best; }
  private clear(o: Owned, x: number, z: number, me: { x: number; z: number }) { const hx = Math.sin(o.yaw), hz = -Math.cos(o.yaw); if (Math.hypot(me.x - o.x - hx * 6, me.z - o.z - hz * 6) < 7) return false; for (const a of this.traffic.agents) { if (!a.on) continue; const dx = a.x - x, dz = a.z - z, f = dx * hx + dz * hz, s = Math.abs(-dx * hz + dz * hx); if (s < 3 && f < 12 && f > -14 - a.v * 2.5) return false; } return true; }
  /** The nearest of these cars and what it is about: `in` somebody sits inside. */
  static inside(o: Owned) { return o.does === 'arrive' || o.does === 'wait' || o.does === 'depart' || (o.does === 'boarding' && o.board.stage === 'shut'); }
  update(dt: number, me: { x: number; z: number }, solids: readonly Solid[], active: boolean, ox: number, oz: number) {
    if (!active) { if (this.cars.length || this.folk.length) this.clearAll(); return; } this.nextT -= dt;
    if (this.nextT <= 0) { this.nextT = 5; if (this.cars.length < this.max) { const o = this.rnd() < 0.55 ? this.arrive(solids, me) : null; if (!o) this.stand(solids, me); } }
    this.poses.length = 0; let flap: Owned | null = null; for (const o of [...this.cars]) { this.live(o, dt, me, solids); if (!this.cars.includes(o)) continue; const p = o.pose; p.x = o.x - ox; p.y = o.y + 0.05; p.z = o.z - oz; p.yaw = o.yaw; o.flash = Math.max(0, o.flash - dt); p.blink = o.flash > 0 ? (o.flash % 0.4 > 0.2 ? 1 : -1) : o.does === 'arrive' || o.does === 'wait' || o.does === 'depart' ? (this.traffic.time % 0.8 < 0.45 ? (o.does === 'arrive' ? 1 : -1) : 0) : 0; this.poses.push(p); if (o.board.door > 0 && !flap) flap = o; this.pose(o, dt, ox, oz); }
    for (const o of [...this.folk]) { o.t += dt; o.upset = Math.max(0, o.upset - dt); if (o.who) this.walk(o, dt, solids, me); if (!o.who || !o.path.length || o.t > 24 || Math.hypot(o.who.x - me.x, o.who.z - me.z) > 150) { this.hide(o); this.folk.splice(this.folk.indexOf(o), 1); } else this.pose(o, dt, ox, oz); }
    if (this.view) this.gate(flap, ox, oz);
  }
  private live(o: Owned, dt: number, me: { x: number; z: number }, solids: readonly Solid[]) {
    const D = Math.hypot(o.x - me.x, o.z - me.z); if (D > 190 || !this.ground.get(Math.floor(o.x / 500), Math.floor(o.z / 500))) return this.drop(o); o.t += dt; o.upset = Math.max(0, o.upset - dt); const others = () => solids.filter((s) => s !== o);
    switch (o.does) {
      case 'arrive': case 'depart': { const c = o.curve!, stop = o.does === 'arrive', left = (1 - o.u) * c.L; o.v = stop ? Math.max(0.35, Math.min(o.v, Math.sqrt(2 * 1.7 * left))) : Math.min(6.5, o.v + 1.8 * dt); o.pose.brake = stop && left < c.L * 0.8; const ahead = this.traffic.agents.some((a) => a.on && Math.hypot(a.x - o.x - Math.sin(o.yaw) * 5, a.z - o.z + Math.cos(o.yaw) * 5) < 3.4) || Math.hypot(me.x - o.x - Math.sin(o.yaw) * 4, me.z - o.z + Math.cos(o.yaw) * 4) < 2.8; if (ahead) { o.v = 0.01; o.pose.brake = true; } const m = o.v * dt; o.u = Math.min(1, o.u + m / c.L); const p = onCurve(c, o.u), e = Math.atan2(Math.sin(p.yaw - o.yaw), Math.cos(p.yaw - o.yaw)); o.x = p.x; o.z = p.z; o.yaw = p.yaw; o.pose.steer = Math.max(-0.5, Math.min(0.5, m > 1e-4 ? (e / m) * 2.7 : 0)); o.pose.spin += m / 0.33; const y = this.ground.height(o.x, o.z, o.y, 1.5); o.y += (y - o.y) * Math.min(1, dt * 12);
        if (o.u >= 1) { if (stop) { o.does = 'leaving'; o.t = 0; o.pose.off = true; o.pose.brake = false; o.pose.steer = 0; o.board.leave(-1); this.onDoor(false, o.x, o.z); this.show(o); } else { const a = this.traffic.agents.find((q) => !q.on), to = o.to!; if (a && this.traffic.graph.links.includes(to.link)) { a.kind = o.pose.kind; a.taxi = o.pose.taxi; this.traffic.place(a, to.link, to.dir, to.at, o.v, 0); a.color.copy(o.pose.color); a.x = o.x; a.z = o.z; } this.drop(o); } } break; }
      case 'leaving': { const b = o.board.update(dt); if (b === 'close') this.onDoor(true, o.x, o.z); if (b === 'free') { const p = o.board.show(GATE), s = toCar(o, -GATE.x - 0.55, GATE.z1 + 0.12); void p; o.who = { x: s.x, y: o.y, z: s.z, yaw: o.yaw + Math.PI, speed: PACE }; o.does = 'away'; o.t = 0; o.path = [toCar(o, -1.5, HL + 0.6), toCar(o, 1.7, HL + 0.6), toCar(o, 1.7, HL + 45)]; } break; }
      case 'away': if (o.t > 26 || !o.path.length) { this.hide(o); o.does = 'parked'; o.t = 0; } else this.walk(o, dt, others(), me); break;
      case 'parked': if (o.t > 22 + (o.id % 5) * 7) this.come(o, 18); break;
      case 'coming': if (o.t > 60) { this.hide(o); o.does = 'parked'; o.t = 0; break; } this.walk(o, dt, others(), me); if (!o.path.length) { o.does = 'boarding'; o.board.side = -1; o.board.go('open'); this.onDoor(false, o.x, o.z); } break;
      case 'boarding': { const b = o.board.update(dt); if (b === 'shut') this.onDoor(true, o.x, o.z); if (b === 'seated') { this.hide(o); o.board.go('free'); o.does = 'wait'; o.t = 0; o.pose.off = false; } break; }
      case 'wait': { if (o.t < 1.2) break; if (!o.to) { const l = this.lane(o); if (l) { const at = l.at + l.dir * 15; if (at > 9 && at < l.link.len - 9) { along(l.link, at, l.dir, O); const k = offsetOf(l.link, 0); o.to = { link: l.link, dir: l.dir, at }; o.curve = curve(o.x, o.z, o.yaw, O.x - O.tz * k, O.z + O.tx * k, Math.atan2(O.tx, -O.tz)); } } if (!o.to) { if (o.t > 25 && D > 45) this.drop(o); else if (o.t > 40) { o.does = 'leaving'; o.t = 0; o.pose.off = true; o.board.leave(-1); this.show(o); } break; } }
        if (this.clear(o, o.curve!.p[64], o.curve!.p[65], me)) { o.does = 'depart'; o.u = 0; o.v = 0.2; } break; }
    }
  }
  private walk(o: Owned, dt: number, solids: readonly Solid[], me: { x: number; z: number }) {
    const w = o.who!, p = o.path[0]; if (!p) return; const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz), v = o.upset > 0 ? 0 : Math.min(PACE, d / dt); w.speed = v; if (o.upset > 0) { const e = Math.atan2(me.x - w.x, -(me.z - w.z)); w.yaw = e; return; }
    if (d < 0.12) { o.path.shift(); return; } w.x += (dx / d) * v * dt; w.z += (dz / d) * v * dt; const e = Math.atan2(dx, -dz) - w.yaw; w.yaw += Math.atan2(Math.sin(e), Math.cos(e)) * Math.min(1, dt * 9); shove(w, BODY, solids); w.y = this.ground.height(w.x, w.z, w.y, 0.6); if (this.ground.walls(w.x, w.z, 0.2, w.y, []).length && o.does === 'away') o.path.length = 0;
  }
  private pose(o: Owned, dt: number, ox: number, oz: number) {
    const f = o.fig; if (!f) return; if (o.who) { f.root.position.set(o.who.x - ox, o.who.y + 0.07, o.who.z - oz); f.root.rotation.y = -o.who.yaw; f.root.scale.setScalar(1); f.play(o.upset > 0 ? 'shock' : o.who.speed > 0.2 ? 'walk' : 'idle', 0.2, o.upset > 0 ? 1 : o.who.speed / 1.6 || 1); } else { const s = o.board.show(GATE), p = toCar(o, s.x, s.z); f.root.position.set(p.x - ox, o.y + 0.05 + s.y, p.z - oz); f.root.rotation.y = -(o.yaw + s.turn); f.root.scale.setScalar(s.scale); f.play(s.clip, 0.12); } f.update(dt);
  }
  /** The door of a traffic car: a panel in its colour that swings in front of a dark opening. */
  private gate(o: Owned | null, ox: number, oz: number) {
    if (!o) { if (this.flap) this.flap.g.visible = false; return; }
    if (!this.flap) { const L = GATE.z1 - GATE.z0, paint = new THREE.MeshPhongMaterial({ shininess: 90, specular: 0x666666 }), door = new THREE.Mesh(new THREE.BoxGeometry(0.05, DOOR_H, L).translate(0, GATE.y0 + DOOR_H / 2, L / 2), paint), hole = new THREE.Mesh(new THREE.PlaneGeometry(L, DOOR_H).rotateY(-Math.PI / 2).translate(0, GATE.y0 + DOOR_H / 2, GATE.z0 + L / 2), new THREE.MeshBasicMaterial({ color: 0x08090a })), rim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, L * 0.8).translate(0.04, GATE.belt + 0.3, L * 0.55), paint), bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.03).translate(0.02, GATE.belt + 0.15, L * 0.95), paint), g = new THREE.Group(); door.add(rim, bar); door.position.set(-GATE.x, 0, GATE.z0); hole.position.x = -GATE.x - 0.012; g.add(door, hole); this.group.add(g); this.flap = { g, door, paint, hole }; }
    const F = this.flap; F.g.visible = true; F.paint.color.copy(o.pose.color); F.g.position.set(o.x - ox, o.y + 0.05, o.z - oz); F.g.rotation.y = -o.yaw; F.door.rotation.y = -o.board.door * 1.1;
  }
  clearAll() { for (const o of [...this.cars]) this.drop(o); for (const o of this.folk) this.hide(o); this.folk.length = 0; this.poses.length = 0; if (this.flap) this.flap.g.visible = false; this.nextT = 3; }
  dispose() { this.clearAll(); if (this.flap) for (const m of this.flap.g.children) m.traverse((q) => { if (q instanceof THREE.Mesh) { q.geometry.dispose(); (q.material as THREE.Material).dispose(); } }); this.group.removeFromParent(); }
}
