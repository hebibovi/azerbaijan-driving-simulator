/** Traffic lights: where they stand (real positions, see tools/place_signals.ts) and what they show. The timing is made up; every light is a pure function of the clock. */
import DATA from './signalData';

export type Light = 'red' | 'yellow' | 'green';
export interface Stop { id: number; junction: number; x: number; z: number; /** direction of travel, as a yaw */ h: number; /** half width of the road */ hw: number; oneway: boolean; phase: 0 | 1 }
export interface Junction { id: number; x: number; z: number; r: number; stops: Stop[] }
let n = 0; export const JUNCTIONS: readonly Junction[] = DATA.map(([x, z, r, ...s], id) => ({ id, x, z, r, stops: (s as [number, number, number, number, number][]).map(([sx, sz, h, hw, p]) => ({ id: n++, junction: id, x: sx, z: sz, h, hw: Math.abs(hw), oneway: hw < 0, phase: p ? 1 : 0 })) }));
/** Seconds: green for the main road, green for the other, yellow after each, then everyone waits. */
export const TIMES = { main: 18, side: 13, yellow: 3, clear: 2 }, CYCLE = TIMES.main + TIMES.side + 2 * (TIMES.yellow + TIMES.clear);
export function light(junction: number, phase: 0 | 1, t: number): Light {
  const T = TIMES, s = (((t + junction * 17.3) % CYCLE) + CYCLE) % CYCLE, a = phase ? s - T.main - T.yellow - T.clear : s, g = phase ? T.side : T.main; return a >= 0 && a < g ? 'green' : a >= g && a < g + T.yellow ? 'yellow' : 'red';
}
const CELL = 500, grid = new Map<string, Junction[]>(); for (const j of JUNCTIONS) { const k = Math.floor(j.x / CELL) + ',' + Math.floor(j.z / CELL); (grid.get(k) ?? grid.set(k, []).get(k)!).push(j); }
/** Junctions whose middle is within r. */
export function junctionsNear(x: number, z: number, r: number): Junction[] { const o: Junction[] = []; for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (const j of grid.get(a + ',' + b) ?? []) if (Math.hypot(j.x - x, j.z - z) < r) o.push(j); return o; }
/** Stops in a square of the map, and a little around it. */
export function stopsNear(x0: number, z0: number, size: number): Stop[] { const h = size / 2; return junctionsNear(x0 + h, z0 + h, h * 1.42 + 60).flatMap((j) => j.stops.filter((s) => s.x > x0 - 5 && s.x < x0 + size + 5 && s.z > z0 - 5 && s.z < z0 + size + 5)); }
