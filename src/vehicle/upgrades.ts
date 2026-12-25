/** Upgrades and the coins that pay for them. Coins are earned by driving only; nothing here can be bought with real money. */
import type { Ground } from '../world/ground';
import { Car, type Controls, DT, G, SPEC, type Tune } from './physics';
import { type Vehicle, type VehicleId, VEHICLES } from './registry';

export const PARTS = ['engine', 'brakes', 'tires', 'handling', 'suspension'] as const;
export type Part = (typeof PARTS)[number];
export type Levels = Record<Part, number>;
export const MAX_LEVEL = 4;
export const STOCK: Levels = { engine: 0, brakes: 0, tires: 0, handling: 0, suspension: 0 };

/** The stock figures of a car with its upgrades on top; this is what the physics gets. */
export function tuned(v: Pick<Vehicle, 'handling'>, l: Levels): Tune {
  const h = v.handling;
  return {
    engine: h.engine * (1 + 0.06 * l.engine), top: h.top * (1 + 0.015 * l.engine),
    brake: h.brake * (1 + 0.06 * l.brakes) * (1 + 0.015 * l.tires),
    grip: h.grip * (1 + 0.04 * l.tires), offroad: Math.min(1, h.offroad + 0.05 * l.tires),
    maxSteer: h.maxSteer * (1 + 0.02 * l.handling), response: 1 + 0.15 * l.handling,
    stability: l.suspension / MAX_LEVEL,
  };
}

// ---------------------------------------------------------------- economy
export const START_COINS = 1500;
/** Coins for each kilometre the player drives on a road, and the extra share for reaching a chosen destination. */
export const PER_KM = 100, ARRIVAL = 0.5;
const BASE: Record<Part, number> = { engine: 500, brakes: 300, tires: 350, handling: 300, suspension: 300 }, STEP = [1, 1.8, 3, 4.5];
/** Price of the next level, or null at the top. Faster cars cost more: from 0.75 of the base price for the LADA to 1.4 for the LFA. */
export function price(v: Pick<Vehicle, 'handling'>, part: Part, level: number): number | null {
  if (level >= MAX_LEVEL) return null; const k = 0.75 + (0.65 * (v.handling.engine - 4)) / 5.1; return Math.round((BASE[part] * STEP[level] * k) / 10) * 10;
}
export interface Career { coins: number; upgrades: Partial<Record<VehicleId, Levels>> }
export const newCareer = (): Career => ({ coins: START_COINS, upgrades: {} });
export const levelsOf = (c: Career, id: VehicleId): Levels => c.upgrades[id] ?? STOCK;
/** The career after buying the next level, or null when it is at the top or there are too few coins. */
export function buy(c: Career, v: Vehicle & { id: VehicleId }, part: Part): Career | null {
  const l = levelsOf(c, v.id), p = price(v, part, l[part]); if (p === null || c.coins < p) return null;
  return { coins: c.coins - p, upgrades: { ...c.upgrades, [v.id]: { ...l, [part]: l[part] + 1 } } };
}
/** Saved data may be missing, old or damaged. Coins and upgrades live in one record, so a purchase is saved whole or not at all. */
export function cleanCareer(raw: unknown): Career {
  if (!raw || typeof raw !== 'object') return newCareer(); const r = raw as { coins?: unknown; upgrades?: unknown }, up = (r.upgrades && typeof r.upgrades === 'object' ? r.upgrades : {}) as Record<string, unknown>, out = newCareer();
  if (typeof r.coins === 'number' && Number.isFinite(r.coins) && r.coins >= 0) out.coins = Math.min(1e9, Math.floor(r.coins));
  for (const v of VEHICLES) { const q = up[v.id] as Record<string, unknown> | undefined; if (!q || typeof q !== 'object') continue; const l = { ...STOCK }; for (const p of PARTS) if (Number.isInteger(q[p])) l[p] = Math.min(MAX_LEVEL, Math.max(0, q[p] as number)); if (PARTS.some((p) => l[p])) out.upgrades[v.id] = l; }
  return out;
}

// ---------------------------------------------------------------- figures for the garage
export interface Figures { /** km/h */ top: number; /** s, 0-100 km/h */ sprint: number; /** m, 100-0 km/h */ stop: number; /** cornering limit, g */ grip: number; /** s until the car turns after the wheel is thrown over at 50 km/h */ answer: number; /** body lean in that bend, degrees */ lean: number; /** s until a handbrake slide is over */ settle: number }
/** What each part changes, in the order shown; every one is better when lower except `top` and `grip`. */
export const SHOWS: Record<Part, readonly (keyof Figures)[]> = { engine: ['sprint', 'top'], brakes: ['stop'], tires: ['grip', 'stop'], handling: ['answer'], suspension: ['lean', 'settle'] };
const FLAT = { height: () => 0, walls: (_x: number, _z: number, _r: number, _y: number, out: unknown[]) => { out.length = 0; return out; } } as unknown as Ground;
const done = new Map<string, Figures>();
/** Drives the real car physics on a flat test track, so the garage never promises something the road does not give. Takes about a millisecond. */
export function measure(t: Tune): Figures {
  const key = Object.values(t).join(), old = done.get(key); if (old) return old;
  const go = (v: number) => { const c = new Car(FLAT); c.power = t; c.place(0, 0, 0); c.s.vz = -v; return c; }, K = (o: Partial<Controls>): Controls => ({ throttle: 0, brake: 0, steer: 0, hand: false, ...o }), side = (c: Car) => Math.abs(c.s.vx * Math.cos(c.s.yaw) + c.s.vz * Math.sin(c.s.yaw));
  /** steps until `end` is true, in seconds */ const until = (c: Car, k: Controls, end: () => boolean, max = 40) => { let s = 0; while (s < max && !end()) { c.step(k); s += DT; } return s; };
  let lo = 0, hi = t.top; for (let i = 0; i < 30; i++) { const v = (lo + hi) / 2; if (t.engine * (1 - (v / t.top) ** 1.6) > SPEC.roll + SPEC.drag * v * v) lo = v; else hi = v; }
  const a = go(0), sprint = until(a, K({ throttle: 1 }), () => a.speed * 3.6 >= 100), b = go(100 / 3.6); until(b, K({ brake: 1 }), () => b.speed <= 0.01);
  let before = 0; const v0 = 50 / 3.6, turn = K({ steer: 1, throttle: 0.4 }), c = go(v0), full = (t.grip * 1.02) / v0, t1 = until(c, turn, () => { if (c.s.yawRate >= full * 0.9) return true; before = c.s.yawRate; return false; }, 3), answer = t1 - (DT * (c.s.yawRate - full * 0.9)) / Math.max(1e-6, c.s.yawRate - before); until(c, turn, () => false, 1.2 - t1); const lean = Math.abs(c.s.lean) * 57.3;
  const d = go(20); until(d, K({ steer: 1, hand: true }), () => false, 0.7); const settle = until(d, K({}), () => d.s.drift < 0.02 && side(d) < 0.3, 8);
  const f = { top: lo * 3.6, sprint, stop: -b.s.z, grip: (t.grip * 1.02) / G, answer, lean, settle }; if (done.size > 300) done.clear(); done.set(key, f); return f;
}
