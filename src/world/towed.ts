import { CHUNK } from '../core/geo';
import { around, STAND } from './infill';

/** Cars at the roadside that somebody has driven away in: they stay gone until the page is loaded anew, also when their part of the map is built again. */
interface Part { cx: number; cz: number; parked: Float32Array }
const gone = new Set<string>(), key = (m: Part, i: number) => `${Math.round((m.cx * CHUNK + m.parked[i]) * 4)},${Math.round((m.cz * CHUNK + m.parked[i + 2]) * 4)}`, FAR = 1e8;
/** Out of the list of cars, and its walls out of the ground. */
function strike(m: Part, i: number, edges: Float32Array | undefined) {
  const Q = around(m.parked, i), near = (a: number, b: number) => Math.abs(a - b) < 0.02; if (edges) for (let e = 0; e < edges.length; e += 5) for (let q = 0, j = 3; q < 4; j = q++) if (near(edges[e], Q[j * 2]) && near(edges[e + 1], Q[j * 2 + 1]) && near(edges[e + 2], Q[q * 2]) && near(edges[e + 3], Q[q * 2 + 1])) edges[e + 4] = -FAR; m.parked[i] = FAR;
}
export function tow(m: Part, i: number, edges?: Float32Array) { gone.add(key(m, i)); strike(m, i, edges); }
/** For a part of the map that has just been built. */
export function towed(m: Part, edges?: Float32Array) { if (gone.size) for (let i = 0; i < m.parked.length; i += STAND) if (gone.has(key(m, i))) strike(m, i, edges); }
