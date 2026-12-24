import * as THREE from 'three';
import { CHUNK, laneOffset, roadLanes } from '../core/geo';
import { CarModel, type RealKind } from '../vehicle/carModel';
import type { Car } from '../vehicle/physics';
import type { Ground } from '../world/ground';
import type { Road } from '../world/pack';

interface Lane { road: Road; ox: number; oz: number; len: number; cum: Float32Array }
interface Agent { model: CarModel; on: boolean; lane: Lane; dir: 1 | -1; s: number; v: number; x: number; y: number; z: number; yaw: number; spin: number; k: number; next: { lane: Lane; dir: 1 | -1 } | null; stun: number; stuck: number; ob: Car['obstacles'][number] }
const key = (x: number, z: number) => Math.round(x) + ',' + Math.round(z);
const COLORS = [0xe9e9e6, 0x1b1d20, 0x8d9398, 0x7a1f1f, 0x24406b, 0xc9c2b2, 0x51575c, 0xf2f2f2];
const FLEET: RealKind[] = ['lada', 'q3', 'veloster', 'lada', 'q3', 'veloster'], TAXI = 4;   // one purple Baku taxi
/** Meshes that must stay loaded while traffic exists. */
export const TRAFFIC_CARS: readonly RealKind[] = [...new Set(FLEET)];
const ok = (r: Road) => r.cls <= 6 && !r.unpaved;

export class Traffic {
  agents: Agent[] = []; group = new THREE.Group(); private ends = new Map<string, { lane: Lane; end: 0 | 1 }[]>(); private lanes: Lane[] = []; private t = 0; private spawnT = 0; max = 4;
  constructor(private ground: Ground, cast: boolean) {
    for (let i = 0; i < 6; i++) { const model = new CarModel(FLEET[i], { color: i === TAXI ? 0x5b2a6e : COLORS[(i * 5 + 3) % COLORS.length], cast, lo: true, taxi: i === TAXI }); model.root.visible = false; this.group.add(model.root); const a = { model, on: false, v: 0, x: 0, y: 0, z: 0, stun: 0 } as Agent; a.ob = { x: 0, y: 0, z: 0, vx: 0, vz: 0, r: 1.15, hit: () => { a.stun = 3; a.v *= 0.3; } }; this.agents.push(a); }
  }
  /** Rebuild the lane graph from loaded chunks. */
  rebuild() {
    this.ends.clear(); this.lanes = [];
    for (const [k, p] of this.ground.chunks) {
      const [cx, cz] = k.split(',').map(Number);
      for (const road of p.roads) {
        if (!ok(road)) continue; const P = road.pts, cum = new Float32Array(P.length / 2); for (let i = 1; i < cum.length; i++) cum[i] = cum[i - 1] + Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
        const lane = { road, ox: cx * CHUNK, oz: cz * CHUNK, len: cum[cum.length - 1], cum }; if (lane.len < 1) continue; this.lanes.push(lane);
        for (const end of [0, 1] as const) { const i = end ? P.length - 2 : 0, q = key(P[i] + lane.ox, P[i + 1] + lane.oz); (this.ends.get(q) ?? this.ends.set(q, []).get(q)!).push({ lane, end }); }
      }
    }
  }
  private at(l: Lane, s: number, dir: number) {
    const P = l.road.pts, c = l.cum; let i = 1; while (i < c.length - 1 && c[i] < s) i++; const t = Math.min(1, Math.max(0, (s - c[i - 1]) / (c[i] - c[i - 1] || 1))), dx = P[i * 2] - P[i * 2 - 2], dz = P[i * 2 + 1] - P[i * 2 - 1], L = Math.hypot(dx, dz) || 1;
    return { x: l.ox + P[i * 2 - 2] + dx * t, z: l.oz + P[i * 2 - 1] + dz * t, tx: (dx / L) * dir, tz: (dz / L) * dir };
  }
  private pose(a: Agent) { const p = this.at(a.lane, a.s, a.dir), r = a.lane.road, o = laneOffset(r.cls, r.oneway, r.link, a.k % roadLanes(r.cls, r.oneway, r.link) ? (r.oneway ? 1 : roadLanes(r.cls, false, r.link) > 2 ? 1 : 0) : 0); return { x: p.x - p.tz * o, z: p.z + p.tx * o, yaw: Math.atan2(p.tx, -p.tz) }; }
  private choose(a: Agent) {
    const P = a.lane.road.pts, i = a.dir > 0 ? P.length - 2 : 0, q = this.at(a.lane, a.dir > 0 ? a.lane.len : 0, a.dir), X = P[i] + a.lane.ox, Z = P[i + 1] + a.lane.oz, opt: { lane: Lane; dir: 1 | -1; w: number }[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const e of this.ends.get(key(X + dx, Z + dz)) ?? []) {
      if (e.lane === a.lane || (e.lane.road.oneway && e.end === 1)) continue; const dir = e.end ? -1 : 1, t = this.at(e.lane, e.end ? e.lane.len : 0, dir), dot = t.tx * q.tx + t.tz * q.tz; if (dot < -0.75) continue;
      opt.push({ lane: e.lane, dir, w: (dot > 0.8 ? 5 : 1) * (e.lane.road.cls <= a.lane.road.cls ? 2 : 0.7) });
    }
    let r = Math.random() * opt.reduce((s, o) => s + o.w, 0); for (const o of opt) if ((r -= o.w) <= 0) return o; return opt[0] ?? null;
  }
  private spawn(a: Agent, px: number, pz: number, fx: number, fz: number, view: number) {
    for (let k = 0; k < 14; k++) {
      const l = this.lanes[(Math.random() * this.lanes.length) | 0]; if (!l) return; const s = Math.random() * l.len, dir = l.road.oneway || Math.random() < 0.5 ? 1 : -1, p = this.at(l, s, dir), d = Math.hypot(p.x - px, p.z - pz), front = ((p.x - px) * fx + (p.z - pz) * fz) / (d || 1);
      if (d < (front > 0.4 ? 170 : 60) || d > Math.min(380, view * 0.5) || (l.road.cls > 5 && Math.random() < 0.7) || this.agents.some((b) => b.on && Math.hypot(b.x - p.x, b.z - p.z) < 18)) continue;
      Object.assign(a, { on: true, lane: l, dir, s, v: 6, next: null, stun: 0, stuck: 0, k: (Math.random() * 2) | 0, spin: 0 }); const q = this.pose(a); a.x = q.x; a.z = q.z; a.yaw = q.yaw; a.y = this.ground.height(q.x, q.z, Infinity); if (this.agents.indexOf(a) !== TAXI) a.model.paint.color.setHex(COLORS[(Math.random() * COLORS.length) | 0]); a.model.root.visible = true; return;
    }
  }
  update(dt: number, car: Car, view: number, ox: number, oz: number) {
    const s = car.s, fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw); this.t += dt; this.spawnT -= dt;
    // denser where there are many roads around (cities), sparse in the countryside
    const target = Math.min(this.max, this.lanes.length > 60 ? this.max : this.lanes.length > 12 ? Math.ceil(this.max * 0.6) : Math.min(2, this.lanes.length)); let n = this.agents.filter((a) => a.on).length; car.obstacles.length = 0;
    for (const a of this.agents) {
      if (!a.on) { if (n < target && this.spawnT <= 0) { this.spawnT = 0.4; this.spawn(a, s.x, s.z, fx, fz, view); if (a.on) n++; } if (!a.on) continue; }
      const D = Math.hypot(a.x - s.x, a.z - s.z); if (D > Math.min(480, view * 0.65) || a.stuck > 12 || !this.ground.get(Math.floor(a.x / CHUNK), Math.floor(a.z / CHUNK)) || n > target + 1) { if (D > 60) { a.on = false; a.model.root.visible = false; n--; continue; } }
      const rest = a.dir > 0 ? a.lane.len - a.s : a.s; if (!a.next && rest < 45) a.next = this.choose(a);
      const ax = Math.sin(a.yaw), az = -Math.cos(a.yaw); let v = Math.min(22, (a.lane.road.speed / 3.6) * 0.82);
      if (a.next) { const p = this.at(a.next.lane, a.next.dir > 0 ? 0 : a.next.lane.len, a.next.dir), turn = 1 - (p.tx * ax + p.tz * az); if (turn > 0.12) v = Math.min(v, 4.5 + rest * 0.35); } else if (rest < 45) v = Math.min(v, rest * 0.3);
      // keep distance to the player and to other traffic
      const look = (x: number, z: number, ov: number, y: number) => { const dx = x - a.x, dz = z - a.z, f = dx * ax + dz * az, l = Math.abs(dx * -az + dz * ax); if (f > 0 && f < 9 + a.v * 1.7 && l < 1.9 + f * 0.03 && Math.abs(y - a.y) < 3) v = Math.min(v, Math.max(0, ov * 0.9 + (f - 7) * 0.7)); };
      look(s.x, s.z, Math.max(0, s.vx * ax + s.vz * az), s.y); for (const b of this.agents) if (b !== a && b.on) look(b.x, b.z, Math.max(0, b.v * (Math.sin(b.yaw) * ax - Math.cos(b.yaw) * az)), b.y);
      if (a.stun > 0) { a.stun -= dt; v = 0; } const brake = v < a.v - 0.6; a.v += Math.max(-8 * dt, Math.min(2.6 * dt, v - a.v)); a.stuck = a.v < 0.3 ? a.stuck + dt : 0; a.s += a.v * dt * a.dir;
      const over = a.dir > 0 ? a.s - a.lane.len : -a.s; if (over > 0) { const q = a.next ?? this.choose(a); if (!q) { a.v = 0; a.s = a.dir > 0 ? a.lane.len : 0; a.stuck += dt * 4; } else { a.lane = q.lane; a.dir = q.dir; a.s = q.dir > 0 ? over : q.lane.len - over; a.next = null; } }
      const p = this.pose(a), e = 1 - Math.exp(-dt * Math.max(1.2, a.v * 0.55)); a.x += (p.x - a.x) * Math.min(1, e * 1.4); a.z += (p.z - a.z) * Math.min(1, e * 1.4); let dy = p.yaw - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.yaw += dy * Math.min(1, e * 1.2);
      const hf = this.ground.height(a.x + ax * 1.3, a.z + az * 1.3, a.y, 1.5), hr = this.ground.height(a.x - ax * 1.3, a.z - az * 1.3, a.y, 1.5); a.y += ((hf + hr) / 2 - a.y) * Math.min(1, dt * 14); a.spin += (a.v * dt) / 0.33;
      a.model.root.position.set(a.x - ox, a.y + 0.09, a.z - oz); a.model.pose(a.yaw, Math.atan((hf - hr) / 2.6), 0, 0, dy * 0.8, a.spin, brake || a.v < 0.2);
      if (D < 30) { Object.assign(a.ob, { x: a.x, y: a.y, z: a.z, vx: ax * a.v, vz: az * a.v }); for (const o of [-1.2, 1.2]) car.obstacles.push({ ...a.ob, x: a.x + ax * o, z: a.z + az * o }); }
    }
  }
  clear() { for (const a of this.agents) { a.on = false; a.model.root.visible = false; } }
}
