/** Road trips from city to city: the plan, the run, the reward and what is saved. Pure rules; src/game/tripRun.ts connects them to the game. */
import { toWorld } from '../core/geo';
import type { Route } from '../nav/graph';
import { COAST, G, SPEC } from '../vehicle/physics';
import type { Vehicle } from '../vehicle/registry';
import { burnRate, TRIP_PACE } from '../vehicle/service';
import { PER_KM } from '../vehicle/upgrades';
import { type CityId, cityOf } from './cities';

export const pointOf = (id: CityId) => { const c = cityOf(id)!; return toWorld(c.lon, c.lat); };
const STEP = 12;
/** Litres or kWh that a normal drive along a route takes: at the speeds the arrival time is worked out with, slower in bends, speeding up again after them, and up and down the hills. The throttle of a keyboard is on or off, so between two presses the engine holds the car back. `height` gives the ground. */
export function fuelFor(v: Vehicle, r: Pick<Route, 'pts' | 'when'>, height: (x: number, z: number) => number): number {
  const T = v.handling, P = r.pts, X: number[] = [], V: number[] = []; let d = 0, next = 0;
  for (let i = 1; i < P.length / 2; i++) { const ax = P[i * 2 - 2], az = P[i * 2 - 1], dx = P[i * 2] - ax, dz = P[i * 2 + 1] - az, l = Math.hypot(dx, dz), t = r.when[i] - r.when[i - 1]; for (; next < d + l; next += STEP) { const u = (next - d) / l; X.push(ax + dx * u, az + dz * u); V.push(t > 0 ? l / t : 10); } d += l; }
  const n = V.length; if (n < 3) return 0; V[0] = V[n - 1] = 2;
  for (let i = 1; i < n - 1; i++) { const a = X[i * 2] - X[i * 2 - 2], b = X[i * 2 + 1] - X[i * 2 - 1], c = X[i * 2 + 2] - X[i * 2], e = X[i * 2 + 3] - X[i * 2 + 1], k = Math.abs(Math.atan2(a * e - b * c, a * c + b * e)) / STEP; V[i] = Math.min(V[i], Math.max(3.5, Math.sqrt(3.2 / Math.max(k, 1e-5)))); }
  for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] ** 2 + 6 * STEP)); for (let i = 1; i < n; i++) V[i] = Math.min(V[i], Math.sqrt(V[i - 1] ** 2 + 4 * STEP));
  const W = 12, H: number[] = []; for (let i = 0; i <= Math.ceil(n / W); i++) { const j = Math.min(n - 1, i * W); H.push(height(X[j * 2], X[j * 2 + 1])); }   // hills, not the bumps between two points
  let sum = 0; for (let i = 1; i < n; i++) { const s = (V[i] + V[i - 1]) / 2, w = Math.floor((i - 1) / W), slope = Math.max(-0.12, Math.min(0.12, (H[w + 1] - H[w]) / (W * STEP))), need = SPEC.roll + SPEC.drag * s * s + G * slope + (V[i] ** 2 - V[i - 1] ** 2) / (2 * STEP), pull = T.engine * Math.max(0.1, 1 - (s / T.top) ** 1.6), on = Math.min(1, Math.max(0, (need + COAST) / (pull + COAST))); sum += (burnRate(v, s, on) * STEP) / s / 3600; }
  return sum * TRIP_PACE;
}
/** How often to fill up on the way, leaving a small reserve every time. */
export const stopsFor = (need: number, now: number, tank: number) => (need <= now * 0.95 ? 0 : Math.ceil((need - now * 0.95) / (tank * 0.85)));

/** One trip on the way; plain data, stored as it is. `len`, `time` and `need` are the plan; `m`, `s` and `fuel` what was really driven, taken and burnt; `left` metres still to go; `at` where the car stands. `live`: the last drive was this one. */
export interface Trip { from: CityId; to: CityId; len: number; time: number; need: number; m: number; s: number; fuel: number; left: number; eta: number; hits: number; at: [number, number, number]; live: boolean }
/** A new trip, with the car on the first metres of the route and looking along it. */
export function newTrip(from: CityId, to: CityId, r: Pick<Route, 'pts' | 'length' | 'time'>, need: number): Trip {
  const P = r.pts; let i = 1; while (i < P.length / 2 - 1 && Math.hypot(P[i * 2] - P[0], P[i * 2 + 1] - P[1]) < 8) i++;
  return { from, to, len: r.length, time: r.time, need, m: 0, s: 0, fuel: 0, left: r.length, eta: r.time, hits: 0, at: [P[0], P[1], Math.atan2(P[i * 2] - P[0], -(P[i * 2 + 1] - P[1]))], live: true };
}
/** HERE: metres from the point in the centre that count as arrived. */
export const HERE = 40;
/** One moment of driving. Arrival needs the place and the way there: nobody gets from city to city in fewer metres than the straight line. */
export function step(t: Trip, x: number, z: number, speed: number, dt: number): boolean {
  const v = Math.abs(speed); if (t.s === 0 && v < 0.5) return false; t.s += dt; t.m += v * dt; const [bx, bz] = pointOf(t.to); if (Math.hypot(x - bx, z - bz) > HERE) return false;
  const [ax, az] = pointOf(t.from); return t.m >= (Math.hypot(bx - ax, bz - az) - HERE) * 0.97;
}
/** 0..1, by what is still ahead: a detour does not count as progress. */
export const share = (t: Trip) => Math.min(1, Math.max(0, 1 - t.left / t.len));
/** Coins for arriving, on top of what every driven km earns: as much again as the planned km the first time, half of that on a repeat. */
export const reward = (len: number, again: boolean) => Math.round(((len / 1000) * PER_KM * (again ? 0.5 : 1)) / 10) * 10;

export interface TripResult { from: CityId; to: CityId; m: number; s: number; time: number; len: number; fuel: number; hits: number; coins: number; first: boolean; when: number }
/** `done`: how often each trip was finished, by `from-to`. */
export interface Trips { now: Trip | null; log: TripResult[]; done: Record<string, number> }
export const LOG = 30, keyOf = (t: { from: CityId; to: CityId }) => `${t.from}-${t.to}`, newTrips = (): Trips => ({ now: null, log: [], done: {} });
export function finish(all: Trips, t: Trip, when: number): { all: Trips; result: TripResult } {
  const k = keyOf(t), n = all.done[k] ?? 0, result: TripResult = { from: t.from, to: t.to, m: t.m, s: t.s, time: t.time, len: t.len, fuel: t.fuel, hits: t.hits, coins: reward(t.len, n > 0), first: !n, when };
  return { all: { now: null, log: [result, ...all.log].slice(0, LOG), done: { ...all.done, [k]: n + 1 } }, result };
}
const num = (v: unknown, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(hi, v) : 0), obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null);
const pair = (q: Record<string, unknown> | null) => { const a = cityOf(q?.from), b = cityOf(q?.to); return a && b && a !== b ? { from: a.id, to: b.id } : null; };
/** No road between two of the cities is longer than this. */
const FAR = 1e6;
/** Whatever storage gave back, made safe. */
export function cleanTrips(raw: unknown): Trips {
  const o = newTrips(), q = obj(raw); if (!q) return o;
  if (Array.isArray(q.log)) for (const e of q.log.slice(0, LOG)) { const l = obj(e), p = pair(l); if (l && p) o.log.push({ ...p, m: num(l.m), s: num(l.s), time: num(l.time), len: num(l.len, FAR), fuel: num(l.fuel), hits: Math.floor(num(l.hits)), coins: num(l.coins), first: l.first === true, when: num(l.when) }); }
  const D = obj(q.done) ?? {}; for (const k of Object.keys(D)) { const [from, to] = k.split('-'), p = pair({ from, to }), n = Math.floor(num(D[k])); if (p && n) o.done[keyOf(p)] = n; }
  const t = obj(q.now), p = pair(t), at = t?.at; if (t && p && Array.isArray(at) && at.length === 3 && at.every((v) => Number.isFinite(v)) && num(t.len) && num(t.len) <= FAR && num(t.time)) o.now = { ...p, len: num(t.len), time: num(t.time), need: num(t.need), m: num(t.m), s: num(t.s), fuel: num(t.fuel), left: num(t.left), eta: num(t.eta), hits: Math.floor(num(t.hits)), at: at as [number, number, number], live: t.live === true };
  return o;
}
