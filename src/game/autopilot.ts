import type { Car, Controls } from '../vehicle/physics';
import { steerLimit } from '../vehicle/physics';
/** Tracks progress along a polyline and can drive it (performance test, demo, soak tests). */
export class Follower {
  cum: Float32Array; i = 0; s = 0; off = 0; /** metres ahead in which the car is looked for; short where a route crosses itself */ reach = 160;
  constructor(public pts: Float32Array) { const n = pts.length / 2; this.cum = new Float32Array(n); for (let i = 1; i < n; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]); }
  get length() { return this.cum[this.cum.length - 1]; }
  update(x: number, z: number) { let b = Infinity; const P = this.pts, from = Math.max(0, this.i - 2); for (let k = from; k < P.length / 2 - 1 && this.cum[k] < this.s + this.reach; k++) { const ax = P[k * 2], az = P[k * 2 + 1], bx = P[k * 2 + 2] - ax, bz = P[k * 2 + 3] - az, l2 = bx * bx + bz * bz || 1, t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / l2)), d = Math.hypot(x - ax - bx * t, z - az - bz * t); if (d < b - 0.01) { b = d; this.i = k; this.s = this.cum[k] + Math.sqrt(l2) * t; } } this.off = b; }
  at(s: number): [number, number] { let k = this.i; while (k > 0 && this.cum[k] > s) k--; while (k < this.cum.length - 2 && this.cum[k + 1] < s) k++; const t = Math.min(1, Math.max(0, (s - this.cum[k]) / (this.cum[k + 1] - this.cum[k] || 1))), P = this.pts; return [P[k * 2] + (P[k * 2 + 2] - P[k * 2]) * t, P[k * 2 + 1] + (P[k * 2 + 3] - P[k * 2 + 1]) * t]; }
  private hdg(s: number) { const a = this.at(s), b = this.at(s + 4); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); }
  /** `red`: metres to a light that is not green. */
  drive(car: Car, vmax: number, red = Infinity): Controls {
    const c = car.s, v = Math.max(0, car.speed), look = this.at(this.s + 5 + v * 0.55), want = Math.atan2(look[0] - c.x, -(look[1] - c.z)); let e = want - c.yaw; e = Math.atan2(Math.sin(e), Math.cos(e));
    let lim = vmax; for (let d = 0; d < 12 + v * 3; d += 5) { let k = this.hdg(this.s + d + 5) - this.hdg(this.s + d); k = Math.abs(Math.atan2(Math.sin(k), Math.cos(k))) / 5; const vc = Math.sqrt(3.2 / Math.max(k, 1e-4)); lim = Math.min(lim, Math.sqrt(Math.max(3.5, vc) ** 2 + 2 * 3.5 * Math.max(0, d - 4))); }
    for (const o of car.obstacles) { const dx = o.x - c.x, dz = o.z - c.z, f = dx * Math.sin(c.yaw) - dz * Math.cos(c.yaw), l = Math.abs(dx * Math.cos(c.yaw) + dz * Math.sin(c.yaw)); if (f > 0 && f < 8 + v * 1.8 && l < 1.9) lim = Math.min(lim, Math.max(0, (f - 6.5) * 0.7)); }
    if (red - 3 > (v * v) / 9) lim = Math.min(lim, red < 6 ? 0 : Math.sqrt(2 * 2.6 * (red - 5)));   // too close to stop: drive on
    if (this.length - this.s < 40) lim = Math.min(lim, Math.max(0, (this.length - this.s - 3) * 0.5));
    const steer = Math.max(-1, Math.min(1, Math.atan2(2 * 2.7 * Math.sin(e), Math.max(5, 5 + v * 0.55)) / steerLimit(v, car.power.maxSteer)));
    return { throttle: v < lim ? Math.min(1, (lim - v) * 0.6 + 0.15) : 0, brake: v > lim + 0.8 ? Math.min(1, (v - lim) * 0.35) : 0, steer, hand: false, auto: true };
  }
}
