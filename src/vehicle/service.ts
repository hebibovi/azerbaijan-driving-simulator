/** Fuel and damage, paid with the coins of upgrades.ts. Pure rules, no drawing: unit-tested, and used by Game with the fixed frame time. */
import type { Tune } from './physics';
import { type FuelType, type Vehicle, VEHICLES, type VehicleId } from './registry';

export const PARTS = ['front', 'rear', 'left', 'right', 'wheels'] as const;
export type Part = (typeof PARTS)[number];
/** every part from 0 (wrecked) to 1 (as new) */
export type Zones = Record<Part, number>;
/** fuel in litres or kWh */
export interface CarState extends Zones { fuel: number }
export type Fleet = Partial<Record<VehicleId, CarState>>;
/** Coins per litre or kWh, 10 coins for a manat. AI-92 and AI-95 follow the pump prices of 2026 (1.15 and 1.60 manat); the price of charging is made up. */
export const PRICE: Record<FuelType, number> = { ai92: 11.5, ai95: 16, electric: 4 };
export const LOW = 0.15;
/** A tank lasts hundreds of kilometres, a drive in the game a few. Burning this many times faster makes fuel matter. */
export const PACE = 5;
/** A road trip is hundreds of kilometres long, so there fuel burns at its natural pace: every car gets from one filling station to the next. */
export const TRIP_PACE = 1;
/** Fuel brought to a stranded car: share of the tank and its price. A player with fewer coins gets it for what is left. */
export const RESCUE = { share: 0.1, price: 100 };
export const fresh = (v: Vehicle): CarState => ({ fuel: v.fuel.capacity, front: 1, rear: 1, left: 1, right: 1, wheels: 1 });
export const stateOf = (g: Fleet, v: Vehicle & { id: VehicleId }) => (g[v.id] ??= fresh(v));
const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
/** Whatever storage gave back, made safe. */
export function cleanFleet(x: unknown): Fleet {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, Record<string, unknown>>, cars: Fleet = {};
  for (const v of VEHICLES) { const c = o[v.id]; if (!c || typeof c !== 'object') continue; const p = (q: unknown) => num(q, 0, 1, 1), n = (cars[v.id] = { fuel: num(c.fuel, 0, v.fuel.capacity, v.fuel.capacity), front: p(c.front), rear: p(c.rear), left: p(c.left), right: p(c.right), wheels: p(c.wheels) });
    if (c.front === undefined && c.body !== undefined) { n.front = Math.min(p(c.body), p(c.engine)); n.wheels = p(c.chassis); } }   // saved before damage had zones
  return cars;
}

/** Peak power in kW that follows from mass, pull and top speed of the car's own tuning. */
export const peakPower = (v: Vehicle) => (0.338 * v.mass * v.handling.engine * v.handling.top) / 1000;
/** Litres or kWh per hour at this speed (m/s) and throttle, before PACE. Work done by the engine plus what it needs to run at all. */
export function burnRate(v: Vehicle, speed: number, throttle: number) {
  const T = v.handling, s = Math.abs(speed), kw = (v.mass * T.engine * throttle * Math.max(0, 1 - (s / T.top) ** 1.6) * s) / 1000, peak = peakPower(v);
  return v.fuel.type === 'electric' ? 0.5 + kw * 0.55 : 0.5 + peak * (0.003 + 0.015 * throttle) + kw / 2.7;   // 8.9 kWh in a litre, 30% of it reaches the wheels; an electric car wins part of the work back when it slows
}
export const burn = (c: CarState, v: Vehicle, speed: number, throttle: number, dt: number, pace = PACE) => { c.fuel = Math.max(0, c.fuel - (burnRate(v, speed, throttle) * pace * dt) / 3600); };

/** A knock below 3 m/s (11 km/h) leaves no mark; above that damage grows with the square of the speed. `along` and `side` say which way the car was pushed, so a hit on a corner is shared by two zones. */
export function hurt(c: Zones, speed: number, along: number, side: number) {
  const e = Math.max(0, speed - 3) ** 2; if (!e) return false; const hit = (p: Part, k: number) => { c[p] = Math.max(0, c[p] - e * k); }, a = along * along, b = side * side;
  hit(along < 0 ? 'front' : 'rear', 0.0026 * a); hit(side > 0 ? 'left' : 'right', 0.0032 * b); hit('wheels', 0.0014 * b); return true;
}
/** Landings below 5 m/s are what springs are for. */
export function land(c: Zones, speed: number) { const e = Math.max(0, speed - 5) ** 2; c.wheels = Math.max(0, c.wheels - e * 0.004); return e > 0; }
/** What the car still gives. Front: engine. Wheels: grip, brakes, steering. Rear: a little grip and braking. A damaged side pulls the car that way. It always drives. */
export function worn(T: Tune, c: Zones): Tune {
  const f = 1 - c.front, r = 1 - c.rear, l = 1 - c.left, d = 1 - c.right, w = 1 - c.wheels, pull = 0.1 * (d - l) - 0.03 * w, out: Tune = { ...T, engine: T.engine * (1 - 0.4 * f), top: T.top * (1 - 0.25 * f), grip: T.grip * (1 - 0.18 * w - 0.05 * r), brake: T.brake * (1 - 0.14 * w - 0.05 * r), maxSteer: T.maxSteer * (1 - 0.12 * w) };
  if (pull) out.pull = pull; return out;
}
const WEIGHT: Zones = { front: 0.3, rear: 0.15, left: 0.15, right: 0.15, wheels: 0.25 };
/** Overall condition 0..1. */
export const condition = (c: Zones) => 1 - PARTS.reduce((s, p) => s + WEIGHT[p] * (1 - c[p]), 0);
const FULL: Zones = { front: 700, rear: 400, left: 350, right: 350, wheels: 400 };
/** Repair price per part, whole coins; a heavy or fast car costs more. */
export function quote(v: Vehicle, c: Zones) { const k = 0.4 + 0.6 * (v.mass / 1505) * (v.handling.engine / 7.2), p = Object.fromEntries(PARTS.map((q) => [q, Math.max(0, Math.ceil((1 - c[q]) * FULL[q] * k - 1e-6))])) as Zones; return { ...p, total: PARTS.reduce((s, q) => s + p[q], 0) }; }
/** Full repair for the full sum. Returns what it cost, 0 when nothing was done. */
export function repair(g: Fleet, v: Vehicle & { id: VehicleId }, coins: number) { const c = stateOf(g, v), { total } = quote(v, c); if (!total || coins < total) return 0; for (const p of PARTS) c[p] = 1; return total; }
/** Pour up to `amount`, as far as the tank and the coins go. Returns what went in. */
export function pour(g: Fleet, v: Vehicle & { id: VehicleId }, amount: number, coins: number) { const c = stateOf(g, v), n = Math.max(0, Math.min(amount, v.fuel.capacity - c.fuel, coins / PRICE[v.fuel.type])); c.fuel += n; return n; }
export function rescue(g: Fleet, v: Vehicle & { id: VehicleId }) { const c = stateOf(g, v); if (c.fuel > 0) return false; c.fuel = v.fuel.capacity * RESCUE.share; return true; }
