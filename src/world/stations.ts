/** Filling and repair stations: where they are and what stands on a site. Positions come from tools/place_stations.ts.
 *  `brand` is set only for real stations taken from the chain's own list; every other station is made up for the game and says so. */
import DATA from './stationData';

export interface Station { id: number; kind: 'fuel' | 'repair'; /** middle of the site's road edge */ x: number; z: number; /** turns local +z, away from the road, into the world */ yaw: number; brand: string; /** metres between the real station and the free spot used here */ offset: number }
export const STATIONS: readonly Station[] = DATA.map(([k, x, z, yaw, brand, offset], id) => ({ id, kind: k ? 'repair' : 'fuel', x, z, yaw, brand, offset }));
/** half width along the road, depth */
export const PAD = { w: 15, d: 22 };
/** World point to site coordinates: x along the road, z away from it. */
export const toSite = (s: Station, x: number, z: number): [number, number] => { const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z; return [dx * c - dz * n, dx * n + dz * c]; };
export const fromSite = (s: Station, a: number, b: number): [number, number] => { const c = Math.cos(s.yaw), n = Math.sin(s.yaw); return [s.x + a * c + b * n, s.z - a * n + b * c]; };
export const onPad = (s: Station, x: number, z: number, m = 0) => { const [a, b] = toSite(s, x, z); return Math.abs(a) < PAD.w + m && b > -m && b < PAD.d + m; };
/** Close enough to a pump, or in front of or inside a repair bay. */
export const inService = (s: Station, x: number, z: number) => { const [a, b] = toSite(s, x, z); return s.kind === 'fuel' ? Math.abs(a) < 9 && b > 5.5 && b < 17 : Math.abs(a) < 8 && b > 4 && b < 21; };
const CELL = 2000, grid = new Map<string, Station[]>(); for (const s of STATIONS) { const k = Math.floor(s.x / CELL) + ',' + Math.floor(s.z / CELL); (grid.get(k) ?? grid.set(k, []).get(k)!).push(s); }
export function stationsNear(x: number, z: number, r: number): Station[] {
  const o: Station[] = []; for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (const s of grid.get(i + ',' + j) ?? []) if (Math.hypot(s.x - x, s.z - z) < r) o.push(s); return o;
}
export function nearestStation(kind: Station['kind'], x: number, z: number): Station { let b = STATIONS[0], d = Infinity; for (const s of STATIONS) { const q = Math.hypot(s.x - x, s.z - z); if (s.kind === kind && q < d) { d = q; b = s; } } return b; }
/** Solid parts, in site coordinates: x0, z0, x1, z1, height. */
const box = (x: number, z: number, w: number, d: number, h: number) => [[x - w, z - d, x + w, z - d, h], [x + w, z - d, x + w, z + d, h], [x + w, z + d, x - w, z + d, h], [x - w, z + d, x - w, z - d, h]];
export const PUMPS = [-4.2, 4.2] as const, PUMP_Z = 11.5;
const SOLID: Record<Station['kind'], number[][]> = {
  fuel: [...PUMPS.flatMap((x) => box(x, PUMP_Z, 1.5, 0.4, 1.7)), ...box(0, 20.4, 5, 1.5, 3), ...box(-13, 5.2, 0.7, 0.15, 5)],
  repair: [[-7.5, 21, 7.5, 21, 4], [-7.5, 12, -7.5, 21, 4], [7.5, 12, 7.5, 21, 4], [0, 12.2, 0, 21, 4], ...box(-13, 5.2, 0.7, 0.15, 5)],
};
export const solids = (s: Station, ground: number) => SOLID[s.kind].flatMap(([a, b, c, d, h]) => [...fromSite(s, a, b), ...fromSite(s, c, d), ground + h]);
