/** Judges one parking bay. The bay lies in a car park of the map; `yaw` points from the lane into the bay. */
import type { Judge } from './marks';
import { wrap } from './place';

export interface Bay { x: number; z: number; yaw: number; reverse: boolean }
export const BAY = { w: 2.5, d: 5 };
const HL = 2.25, HW = 0.92, HOLD = 1.2;
export type ParkState = 'drive' | 'inside' | 'turned' | 'done';
export class ParkTask {
  state: ParkState = 'drive'; /** seconds the car has stood in place */ still = 0; private way = 0; private changes = 0; private told = false;
  constructor(readonly bay: Bay, private judge: Judge) {}
  tick(dt: number, d: { x: number; z: number; yaw: number; speed: number }) {
    if (this.state === 'done') return; const b = this.bay, s = Math.sin(b.yaw), c = Math.cos(b.yaw), dx = d.x - b.x, dz = d.z - b.z, u = dx * c + dz * s, v = dx * s - dz * c, a = wrap(d.yaw - b.yaw - (b.reverse ? Math.PI : 0));
    if (Math.abs(d.speed) > 0.4) { const w = Math.sign(d.speed); if (this.way && w !== this.way && Math.hypot(dx, dz) < 12) { this.changes++; if (this.changes > 6 && !this.told) { this.told = true; this.judge.fault('shuffle'); } } this.way = w; }
    // how far the corners reach, whichever way round the car stands
    const ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a)), wide = Math.abs(u) + HW * ca + HL * sa, long = Math.abs(v) + HL * ca + HW * sa, inside = wide < BAY.w / 2 + 0.22 && long < BAY.d / 2 + 0.35; if (!inside) { this.state = 'drive'; this.still = 0; return; }
    if (Math.abs(a) > Math.PI / 2) { this.state = 'turned'; this.still = 0; return; } this.state = 'inside'; this.still = Math.abs(d.speed) < 0.12 ? this.still + dt : 0; if (this.still < HOLD) return;
    this.state = 'done'; if (Math.abs(a) > 0.105) this.judge.fault('crooked'); if (wide > BAY.w / 2 + 0.02 || long > BAY.d / 2 + 0.12) this.judge.fault('overline'); this.judge.deed('bay', 1);
  }
}
