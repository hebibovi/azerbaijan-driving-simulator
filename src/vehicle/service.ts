/** Fuel, wear and money. Pure rules, no drawing: unit-tested, and used by Game with the fixed frame time. */
import type { Tune, Where } from './physics';
import { type FuelType, type Vehicle, VEHICLES, type VehicleId } from './registry';

export const PARTS = ['body', 'engine', 'chassis'] as const;
export type Part = (typeof PARTS)[number];
/** fuel in litres or kWh; parts from 0 (wrecked) to 1 (as new) */
export interface CarState { fuel: number; body: number; engine: number; chassis: number }
export interface Garage { money: number; cars: Partial<Record<VehicleId, CarState>> }
/** Manat per litre or kWh. AI-92 and AI-95 are the pump prices of 2026; the price of charging is made up for the game. */
export const PRICE: Record<FuelType, number> = { ai92: 1.15, ai95: 1.6, electric: 0.4 };
export const START_MONEY = 200, PER_KM = 1.5, LOW = 0.15;
/** A tank lasts hundreds of kilometres, a drive in the game a few. Burning this many times faster makes fuel matter. */
export const PACE = 5;
/** Fuel brought to a stranded car: share of the tank and its price. Someone without money gets it for what is left. */
export const RESCUE = { share: 0.1, price: 10 };
export const fresh = (v: Vehicle): CarState => ({ fuel: v.fuel.capacity, body: 1, engine: 1, chassis: 1 });
export const stateOf = (g: Garage, v: Vehicle & { id: VehicleId }) => (g.cars[v.id] ??= fresh(v));
const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
/** Whatever storage gave back, made safe. */
export function cleanGarage(x: unknown): Garage {
  const o = (x && typeof x === 'object' ? x : {}) as { money?: unknown; cars?: Record<string, Record<string, unknown>> }, cars: Garage['cars'] = {};
  for (const v of VEHICLES) { const c = o.cars?.[v.id]; if (c && typeof c === 'object') cars[v.id] = { fuel: num(c.fuel, 0, v.fuel.capacity, v.fuel.capacity), body: num(c.body, 0, 1, 1), engine: num(c.engine, 0, 1, 1), chassis: num(c.chassis, 0, 1, 1) }; }
  return { money: num(o.money, 0, 1e6, START_MONEY), cars };
}

/** Peak power in kW that follows from mass, pull and top speed of the car's own tuning. */
export const peakPower = (v: Vehicle) => (0.338 * v.mass * v.handling.engine * v.handling.top) / 1000;
/** Litres or kWh per hour at this speed (m/s) and throttle, before PACE. Work done by the engine plus what it needs to run at all. */
export function burnRate(v: Vehicle, speed: number, throttle: number) {
  const T = v.handling, s = Math.abs(speed), kw = (v.mass * T.engine * throttle * Math.max(0, 1 - (s / T.top) ** 1.6) * s) / 1000, peak = peakPower(v);
  return v.fuel.type === 'electric' ? 0.5 + kw * 0.55 : 0.5 + peak * (0.003 + 0.015 * throttle) + kw / 2.7;   // 8.9 kWh in a litre, 30% of it reaches the wheels; an electric car wins part of the work back when it slows
}
export const burn = (c: CarState, v: Vehicle, speed: number, throttle: number, dt: number) => { c.fuel = Math.max(0, c.fuel - (burnRate(v, speed, throttle) * PACE * dt) / 3600); };

/** Knocks below 3 m/s and landings below 5 m/s leave no mark. */
export function hurt(c: CarState, speed: number, where: Where) {
  const e = Math.max(0, speed - (where === 'down' ? 5 : 3)) ** 2; if (!e) return false; const hit = (p: Part, k: number) => { c[p] = Math.max(0, c[p] - e * k); };
  if (where === 'down') hit('chassis', 0.004); else { hit('body', 0.0021); if (where === 'front') hit('engine', 0.0012); if (where === 'side') hit('chassis', 0.0011); } return true;
}
/** What the car still gives. A worn car is slower and slides earlier but always drives. */
export function worn(T: Tune, c: CarState): Tune { const e = c.engine, h = c.chassis; return { ...T, engine: T.engine * (0.55 + 0.45 * e), top: T.top * (0.7 + 0.3 * e), grip: T.grip * (0.8 + 0.2 * h), brake: T.brake * (0.85 + 0.15 * h) }; }
/** Overall condition 0..1. */
export const condition = (c: CarState) => 0.4 * c.body + 0.35 * c.engine + 0.25 * c.chassis;
const FULL: Record<Part, number> = { body: 60, engine: 90, chassis: 50 };
/** Repair price per part, whole manat; a heavy or fast car costs more. */
export function quote(v: Vehicle, c: CarState) { const k = 0.4 + 0.6 * (v.mass / 1505) * (v.handling.engine / 7.2), p = Object.fromEntries(PARTS.map((q) => [q, Math.max(0, Math.ceil((1 - c[q]) * FULL[q] * k - 1e-9))])) as Record<Part, number>; return { ...p, total: PARTS.reduce((s, q) => s + p[q], 0) }; }
export function repair(g: Garage, v: Vehicle & { id: VehicleId }) { const c = stateOf(g, v), { total } = quote(v, c); if (!total || g.money < total) return false; g.money -= total; for (const p of PARTS) c[p] = 1; return true; }
/** Pour up to `amount`, as far as the tank and the money go. Returns what went in. */
export function pour(g: Garage, v: Vehicle & { id: VehicleId }, amount: number) { const c = stateOf(g, v), p = PRICE[v.fuel.type], n = Math.max(0, Math.min(amount, v.fuel.capacity - c.fuel, g.money / p)); c.fuel += n; g.money = Math.max(0, g.money - n * p); return n; }
export function rescue(g: Garage, v: Vehicle & { id: VehicleId }) { const c = stateOf(g, v); if (c.fuel > 0) return false; g.money -= Math.min(g.money, RESCUE.price); c.fuel = v.fuel.capacity * RESCUE.share; return true; }
