import type { Ground, Hit } from '../world/ground';

/** A standing or driving car as a box on the ground, for somebody on foot. */
export interface Solid { x: number; y: number; z: number; yaw: number; hw?: number; hl?: number }
export const BODY = 0.3, WALK = 1.7, RUN = 5.4, JUMP = 4.6, HW = 0.95, HL = 2.35;
const G = 12, STEP = 0.55;
/** Pushes a circle out of the boxes; true if one was touched. */
export function shove(p: { x: number; y: number; z: number }, r: number, solids: readonly Solid[], skip?: Solid | null) {
  let hit = false; for (const s of solids) {
    if (s === skip || Math.abs(s.y - p.y) > 2) continue; const c = Math.cos(s.yaw), q = Math.sin(s.yaw), dx = p.x - s.x, dz = p.z - s.z, a = dx * c + dz * q, f = dx * q - dz * c, hw = (s.hw ?? HW) + r, hl = (s.hl ?? HL) + r;   // right, forward
    if (Math.abs(a) >= hw || Math.abs(f) >= hl) continue; hit = true; const da = hw - Math.abs(a), df = hl - Math.abs(f); if (da < df) { const k = (Math.sign(a) || 1) * da; p.x += c * k; p.z += q * k; } else { const k = (Math.sign(f) || 1) * df; p.x += q * k; p.z -= c * k; }
  } return hit;
}
/** The player on foot: walks, runs, jumps, does not go through walls or cars or into the sea. */
export class Walker {
  x = 0; y = 0; z = 0; yaw = 0; vx = 0; vy = 0; vz = 0; /** metres per second over the ground */ speed = 0; air = false; /** seconds the player wanted to go on and could not */ stuck = 0; private hits: Hit[] = [];
  constructor(private ground: Pick<Ground, 'height' | 'walls' | 'water'>) {}
  place(x: number, z: number, yaw: number, y = Infinity) { Object.assign(this, { x, z, yaw, y: this.ground.height(x, z, y), vx: 0, vy: 0, vz: 0, speed: 0, air: false, stuck: 0 }); }
  jump() { if (this.air) return false; this.vy = JUMP; this.air = true; return true; }
  /** `wx`, `wz`: where to, at most 1 long, in world axes; `top`: how fast at full length. */
  update(dt: number, wx: number, wz: number, top: number, solids: readonly Solid[], skip?: Solid | null) {
    const n = Math.max(1, Math.ceil(dt / 0.034)), h = dt / n; for (let i = 0; i < n; i++) this.step(h, wx, wz, top, solids, skip);
  }
  private step(dt: number, wx: number, wz: number, top: number, solids: readonly Solid[], skip?: Solid | null) {
    const L = Math.hypot(wx, wz), k = L > 1 ? 1 / L : 1, a = 1 - Math.exp(-dt * (this.air ? 2 : 11)); this.vx += (wx * k * top - this.vx) * a; this.vz += (wz * k * top - this.vz) * a;
    if (L > 0.05) { const e = Math.atan2(wx, -wz) - this.yaw; this.yaw += Math.atan2(Math.sin(e), Math.cos(e)) * (1 - Math.exp(-dt * 11)); }
    const x0 = this.x, z0 = this.z; this.x += this.vx * dt; this.z += this.vz * dt; shove(this, BODY, solids, skip);
    for (let i = 0; i < 2; i++) for (const q of this.ground.walls(this.x, this.z, BODY, this.y, this.hits).slice()) { this.x += q.nx * q.depth; this.z += q.nz * q.depth; if (i) break; }
    // no swimming, and no way through something that pushes from both sides
    const back = this.ground.water(this.x, this.z, this.y) || Math.hypot(this.x - x0, this.z - z0) > 0.7 + top * dt; if (back) { this.x = x0; this.z = z0; }
    const d = Math.hypot(this.x - x0, this.z - z0); this.speed += (d / dt - this.speed) * Math.min(1, dt * 14); this.stuck = L > 0.3 && d < top * L * dt * 0.25 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2);
    if (d < Math.hypot(this.vx, this.vz) * dt * 0.5) { this.vx = (this.x - x0) / dt; this.vz = (this.z - z0) / dt; }
    const g = this.ground.height(this.x, this.z, this.y, STEP); this.vy -= G * dt; const y = this.y + this.vy * dt;
    if (y <= g || (!this.air && this.y - g < 0.5)) { this.y = g; this.vy = 0; this.air = false; } else { this.y = y; this.air = true; }
    if (!Number.isFinite(this.x + this.y + this.z)) this.place(x0, z0, 0);
  }
}
