import { roadWidth } from '../core/geo';
import { type VehicleId, VEHICLES } from '../vehicle/registry';
import type { Ground } from '../world/ground';
import { fromCar } from './board';
import { HL, HW, shove, type Solid } from './walker';

/** A car of the player that stands somewhere in the world. Fuel, wear and look belong to the car's id and are kept elsewhere, so they stay as they were. */
export interface Parked { id: VehicleId; x: number; y: number; z: number; yaw: number; /** paint it came with, if it was somebody else's */ hue?: number }
/** This many of the player's cars may stand close together: each one is a full mesh. */
export const NEAR = 3, CLOSE = 170;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export function cleanYard(raw: unknown): Parked[] {
  const out: Parked[] = []; if (Array.isArray(raw)) for (const q of raw as Partial<Parked>[]) if (q && VEHICLES.some((v) => v.id === q.id) && num(q.x) && num(q.z) && num(q.yaw) && !out.some((p) => p.id === q.id)) out.push({ id: q.id!, x: q.x, y: num(q.y) ? q.y : 0, z: q.z, yaw: q.yaw, ...(Number.isInteger(q.hue) && q.hue! >= 0 && q.hue! <= 0xffffff ? { hue: q.hue } : {}) }); return out;
}
export const without = (y: readonly Parked[], id: string) => y.filter((p) => p.id !== id);
/** Metres from a point to the side of a car. */
export function gapTo(c: { x: number; z: number; y: number; yaw: number }, x: number, z: number) { const p = fromCar(c, x, z), a = Math.max(0, Math.abs(p.x) - HW), b = Math.max(0, Math.abs(p.z) - HL); return Math.hypot(a, b); }
/** The nearest car within `reach` metres of its sides. */
export function nearest<T extends { x: number; y: number; z: number; yaw: number }>(list: Iterable<T>, x: number, y: number, z: number, reach: number): T | null { let best: T | null = null, d = reach; for (const c of list) { if (Math.abs(c.y - y) > 2.5) continue; const q = gapTo(c, x, z); if (q < d) { d = q; best = c; } } return best; }
/** Is there room for a car here, and for a door to open on its left? */
export function free(ground: Ground, x: number, z: number, yaw: number, solids: readonly Solid[]) {
  const y = ground.height(x, z, Infinity), fx = Math.sin(yaw), fz = -Math.cos(yaw); for (const o of [-1.5, 0, 1.5]) if (ground.walls(x + fx * o, z + fz * o, 1.12, y, []).length || ground.water(x + fx * o, z + fz * o, y) || Math.abs(ground.height(x + fx * o, z + fz * o, y + 1) - y) > 0.8) return false;
  for (const s of solids) if (Math.hypot(s.x - x, s.z - z) < 7) for (const o of [-2.1, -1, 0, 1, 2.1]) if (shove({ x: x + fx * o, y: s.y, z: z + fz * o }, 1.15, [s])) return false; return true;
}
/** A place at the edge of the street near a point, along the road: at least `from` and at most `to` metres away. */
export function kerb(ground: Ground, x: number, z: number, from: number, to: number, solids: readonly Solid[], rnd = () => 0.5): { x: number; z: number; yaw: number } | null {
  const tries = 26, first = rnd() * Math.PI * 2; for (let i = 0; i < tries; i++) {
    const d = from + ((to - from) * (i + 0.5)) / tries, a = first + i * 2.4, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, r = ground.nearestRoad(px, pz, 14, (q) => q.cls >= 2 && q.cls <= 7 && !q.link, undefined); if (!r) continue;
    const w = roadWidth(r.road.cls, r.road.oneway, r.road.link) / 2, s = r.road.oneway || (px - r.x) * -r.tz + (pz - r.z) * r.tx > 0 ? 1 : -1; for (const off of [w + 0.95, w - 0.75]) { const X = r.x - r.tz * off * s, Z = r.z + r.tx * off * s, yaw = Math.atan2(r.tx * s, -r.tz * s), D = Math.hypot(X - x, Z - z); if (D < from * 0.8 || D > to + 6) continue; if (free(ground, X, Z, yaw, solids)) { const o = ground.nearestRoad(X, Z, 1, (q) => q !== r.road, (q) => roadWidth(q.cls, q.oneway, q.link) / 2); if (o) continue; return { x: X, z: Z, yaw }; } }
  } return null;
}
