/** From what was measured in an attempt to points, medal and coins. Pure functions: the same measurements always give the same result, and saved records are checked with them. */
import type { Fault } from '../school/marks';
import { FAULTS } from '../school/marks';
import type { Challenge, Type } from './challenges';

/** Steps of the simulation per second. All times are whole steps, so nothing depends on the frame rate. */
export const RATE = 60;
export interface Totals { steps: number; /** metres along the way */ metres: number; /** the same without what was gained above the speed limit */ credit: number; /** speed challenge: steps that count, points for them (0..1 each), and the sum of the deviations in km/h */ held: number; kept: number; dev: number; /** checkpoints reached in time */ gates: number; minor: number; major: number }
export const zero = (): Totals => ({ steps: 0, metres: 0, credit: 0, held: 0, kept: 0, dev: 0, gates: 0, minor: 0, major: 0 });
/** Mistakes after which the attempt is over and nothing is earned. Dangerous driving never pays. */
export const FATAL: ReadonlySet<Fault> = new Set<Fault>(['crash', 'bump', 'post', 'red', 'water', 'speeding', 'wrongside', 'oneway']);
/** Points off for the others. The safe-driving challenge counts them three times. */
export const COST = { minor: 20, major: 80 } as const;
export const costOf = (f: Fault, type: Type) => (FAULTS[f] === 'minor' ? COST.minor : COST.major) * (type === 'safe' ? 3 : 1);
export const FULL = 1000, MEDALS = [600, 800, 950] as const;
export type Medal = 0 | 1 | 2 | 3;
/** Points for the task itself, and points for driving without mistakes. */
export const PARTS: Record<Type, [number, number]> = { distance: [700, 300], time: [700, 300], speed: [700, 300], safe: [400, 600], endurance: [700, 300] };
/** Kept speed: full points up to 4 km/h beside the target, none from 18 on. */
export const keptAt = (kmh: number, hold: number) => clamp((18 - Math.abs(kmh - hold)) / 14);
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** How well the task was done, 0..1. There is no more than 1: being faster than the limits allow gains nothing. */
export function task(c: Challenge, t: Totals): number {
  if (c.type === 'time') return clamp((c.sec - t.steps / RATE) / (c.sec - c.par!));
  if (c.type === 'distance') return clamp((t.credit / c.target! - 0.5) / 0.5);
  if (c.type === 'speed') return t.held ? clamp(t.kept / t.held) : 0;
  return c.type === 'endurance' ? clamp(t.gates / c.gates!) : 1;
}
export interface Points { task: number; safety: number; /** taken off for mistakes */ off: number; total: number }
export function points(c: Challenge, t: Totals, x = task(c, t)): Points {
  const [a, b] = PARTS[c.type], q = Math.round(a * x), off = (t.minor * COST.minor + t.major * COST.major) * (c.type === 'safe' ? 3 : 1); return { task: q, safety: b, off, total: Math.max(0, q + b - off) };
}
/** The most that can still be reached, for the display on the way: it starts at 1000 and only falls. */
export function possible(c: Challenge, t: Totals): number {
  const left = Math.max(0, c.metres - t.metres), v = c.limit / 3.6, sec = t.steps / RATE; let x = 1;
  if (c.type === 'time') x = task(c, { ...t, steps: t.steps + (left / v) * RATE }); else if (c.type === 'distance') x = task(c, { ...t, credit: t.credit + Math.max(0, c.sec - sec) * v });
  else if (c.type === 'speed') { const n = (left / (c.hold! / 3.6)) * RATE; x = task(c, { ...t, held: t.held + n, kept: t.kept + n }); } else if (c.type === 'endurance') x = clamp((t.gates + c.gates! - Math.min(c.gates!, gateOf(c, t.metres))) / c.gates!);
  return points(c, t, x).total;
}
/** Number of checkpoints passed. */
export const gateOf = (c: Challenge, m: number) => (m >= c.metres - END ? c.gates! : Math.floor(m / (c.metres / c.gates!)));
/** The finish is crossed this far before the end of the way. */
export const END = 12;
export const medalOf = (score: number): Medal => (score >= MEDALS[2] ? 3 : score >= MEDALS[1] ? 2 : score >= MEDALS[0] ? 1 : 0);
/** Coins for a kilometre of the way: nothing, bronze, silver, gold. Kilometres in a challenge are not paid in any other way. */
const PAY = [0, 60, 110, 180];
export const coinsFor = (c: Challenge, m: Medal) => Math.round((PAY[m] * (c.target ?? c.metres)) / 10000) * 10;
