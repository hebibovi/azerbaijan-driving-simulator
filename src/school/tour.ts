/** Several routes joined into one, so that a course goes where the lesson needs it and not the fastest way. */
import type { Route, Step } from '../nav/graph';
export interface Tour extends Route { /** metres at which each point of the course is reached */ stops: number[] }
export type Finder = (from: number[], to: number[]) => Promise<Route | null> | Route | null;
export async function tour(find: Finder, from: [number, number, number], via: [number, number][]): Promise<Tour | null> {
  let at = [from[0], from[1], Math.sin(from[2]), -Math.cos(from[2])]; const R: Route[] = [];
  for (const p of via) { const r = await find(at, p); if (!r || r.pts.length < 4) return null; R.push(r); const n = r.pts.length, dx = r.pts[n - 2] - r.pts[n - 4], dz = r.pts[n - 1] - r.pts[n - 3], L = Math.hypot(dx, dz) || 1; at = [r.pts[n - 2], r.pts[n - 1], dx / L, dz / L]; }
  return join(R);
}
export function join(R: Route[]): Tour {
  const pts: number[] = [], when: number[] = [], path: number[] = [], turns: Step[] = [], stops: number[] = []; let L = 0, T = 0;
  R.forEach((r, i) => {
    for (let k = i ? 1 : 0; k < r.when.length; k++) { pts.push(r.pts[k * 2], r.pts[k * 2 + 1]); when.push(T + r.when[k]); } for (const e of r.path) if (path[path.length - 1] !== e) path.push(e);
    for (const t of r.turns) if ((t.kind !== 'start' || !i) && (t.kind !== 'end' || i === R.length - 1)) turns.push({ ...t, at: t.at + L }); L += r.length; T += r.time; stops.push(L);
  });
  return { pts: new Float32Array(pts), when: new Float32Array(when), path: Int32Array.from(path), length: L, time: T, gap: R[R.length - 1].gap, turns, stops };
}
