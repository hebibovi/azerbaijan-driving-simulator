import type { DoorSpec, Side } from '../vehicle/door';
import type { ClipName } from './rig';
import { HL } from './walker';

/** Getting in: walk round to the door, open it, sit down, shut it. Getting out: the same the other way round. */
export type Stage = 'walk' | 'open' | 'in' | 'shut' | 'seated' | 'unlatch' | 'out' | 'close' | 'free';
const SEC: Partial<Record<Stage, number>> = { open: 0.6, in: 0.95, shut: 0.45, unlatch: 0.45, out: 0.9, close: 0.5 };
const NEXT: Partial<Record<Stage, Stage>> = { open: 'in', in: 'shut', shut: 'seated', unlatch: 'out', out: 'close', close: 'free' };
export interface CarAt { x: number; y: number; z: number; yaw: number }
type P = { x: number; z: number };
const ease = (t: number) => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };
/** From the frame of the car (right, back) to the world. */
export const toCar = (c: CarAt, x: number, z: number): P => ({ x: c.x + Math.cos(c.yaw) * x - Math.sin(c.yaw) * z, z: c.z + Math.sin(c.yaw) * x + Math.cos(c.yaw) * z });
export const fromCar = (c: CarAt, x: number, z: number): P => { const dx = x - c.x, dz = z - c.z, q = Math.cos(c.yaw), s = Math.sin(c.yaw); return { x: dx * q + dz * s, z: -dx * s + dz * q }; };
const GAP = 0.55;
/** Beside the open door. */
export const stand = (d: DoorSpec, side: Side): P => ({ x: side * (d.x + GAP), z: d.z1 + 0.12 });
/** Points to walk through, in the frame of the car, from (x, z) to the door without crossing the car. */
export function way(d: DoorSpec, side: Side, x: number, z: number): P[] {
  const to = stand(d, side), X = d.x + GAP; if (x * side > d.x + 0.28) return [to]; const over = HL + 0.55, cost = (e: number) => Math.abs(z - e * over) + Math.abs(to.z - e * over), e = Math.abs(z) > HL + 0.25 ? Math.sign(z) : cost(-1) < cost(1) ? -1 : 1, out: P[] = [];
  if (Math.abs(z) < HL + 0.25) out.push({ x: Math.sign(x || -side) * Math.max(X, Math.abs(x)), z: e * over }); out.push({ x: side * X, z: e * over }, to); return out;
}
/** How the figure looks at this moment, in the frame of the car: x right, y up from the ground, z back. */
export interface Shown { x: number; y: number; z: number; /** turn against the car */ turn: number; scale: number; clip: ClipName }

export class Board {
  stage: Stage = 'free'; t = 0; side: Side = -1; path: P[] = [];
  constructor(/** the figure: hips above the ground, and from there to the top of the head */ public size: { hips: number; tall: number }) {}
  /** 0 shut .. 1 wide */
  get door() { const k = this.t / (SEC[this.stage] ?? 1); switch (this.stage) { case 'open': return ease((k - 0.35) / 0.65); case 'in': return 1; case 'shut': return 1 - ease(k); case 'unlatch': return ease(k); case 'out': return 1; case 'close': return 1 - ease((k - 0.2) / 0.8); default: return 0; } }
  /** Under way: the player has no say over the figure. */ get busy() { return this.stage !== 'free' && this.stage !== 'seated'; }
  enter(d: DoorSpec, side: Side, at: P) { this.side = side; this.path = way(d, side, at.x, at.z); this.go('walk'); }
  leave(side: Side) { this.side = side; this.go('unlatch'); }
  go(s: Stage) { this.stage = s; this.t = 0; }
  /** Advance; returns the stage that has just begun, if one has. */
  update(dt: number): Stage | null { const sec = SEC[this.stage]; if (sec === undefined) return null; this.t += dt; if (this.t < sec) return null; const rest = this.t - sec; this.go(NEXT[this.stage]!); this.t = Math.min(rest, 0.1); return this.stage; }
  /** Size in the seat: nobody's head goes through the roof. */ fit(d: DoorSpec) { return Math.min(1, (d.roof - 0.07 - d.seat[1]) / this.size.tall); }
  show(d: DoorSpec): Shown {
    const s = this.side, k = Math.min(1, this.t / (SEC[this.stage] ?? 1)), fit = this.fit(d), S = stand(d, s), E = { x: s * (d.x + 0.2), z: Math.min(d.z1 - 0.1, d.seat[2] + 0.18) }, X = d.seat[0], inside = { x: X, y: d.seat[1] - this.size.hips * fit, z: d.seat[2] }, face = -s * Math.PI / 2;   // towards the car
    const seated: Shown = { ...inside, turn: 0, scale: fit, clip: 'sit' }, step = (q: number, clip: ClipName): Shown => { const a = ease(q / 0.42), b = ease((q - 0.38) / 0.62), x = S.x + (E.x - S.x) * a, z = S.z + (E.z - S.z) * a; return { x: x + (X - x) * b, y: inside.y * b, z: z + (inside.z - z) * b, turn: face * (0.75 - 0.35 * a) * (1 - b), scale: 1 + (fit - 1) * b, clip }; };
    switch (this.stage) { case 'open': return { x: S.x, y: 0, z: S.z, turn: face * 0.75, scale: 1, clip: 'door' }; case 'in': return step(k, 'getin'); case 'out': return step(1 - k, 'getout'); case 'close': return { x: S.x, y: 0, z: S.z, turn: face * 0.75, scale: 1, clip: 'door' }; case 'free': case 'walk': return { x: S.x, y: 0, z: S.z, turn: face * 0.75, scale: 1, clip: 'idle' }; default: return seated; }
  }
}
