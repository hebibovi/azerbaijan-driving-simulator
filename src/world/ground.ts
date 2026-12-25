import { CHUNK, SEA } from '../core/geo';
import { CELL, CELLS, gridHeight, type Phys } from './mesher';
import type { Far, Road } from './pack';

export interface Hit { x: number; z: number; nx: number; nz: number; depth: number }
export interface RoadHit { road: Road; cx: number; cz: number; dist: number; x: number; z: number; tx: number; tz: number; hw: number }
/** Physics-side view of the loaded world: terrain, bridge decks, walls, road lookup. */
export class Ground {
  chunks = new Map<string, Phys>(); /** walls that are not part of the map: x0,z0,x1,z1,top in world metres */ extra: number[] = [];
  constructor(public far: Far) {}
  get(cx: number, cz: number) { return this.chunks.get(cx + ',' + cz); }
  terrain(x: number, z: number) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), p = this.get(cx, cz);
    return p ? gridHeight(p.h, p.n + 1, 0, CHUNK / p.n, x - cx * CHUNK, z - cz * CHUNK) : this.far.at(x, z);
  }
  /** Sea or lake at this point? Bridges are not water: pass the height of what stands there. */
  water(x: number, z: number, y: number) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), p = this.get(cx, cz), t = this.terrain(x, z); if (!p || y > Math.max(t, SEA) + 1.5) return false; if (t < SEA - 0.15) return true;
    if (!p.cover || !p.cm) return false; const c = p.cover[Math.round(((z - cz * CHUNK) / CHUNK) * p.cm) * (p.cm + 1) + Math.round(((x - cx * CHUNK) / CHUNK) * p.cm)]; return c === 7 || (c === 10 && t < SEA + 0.6);
  }
  /** Highest surface not more than `reach` above y, so cars can pass under bridges. */
  height(x: number, z: number, y = Infinity, reach = 1.2) {
    let best = this.terrain(x, z);
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), lx = x - cx * CHUNK, lz = z - cz * CHUNK;
    for (let j = lz < 9 ? -1 : 0; j <= (lz > CHUNK - 9 ? 1 : 0); j++) for (let i = lx < 9 ? -1 : 0; i <= (lx > CHUNK - 9 ? 1 : 0); i++) {
      const p = this.get(cx + i, cz + j); if (!p) continue;
      const D = p.decks, px = lx - i * CHUNK, pz = lz - j * CHUNK;
      for (let k = 0; k < D.length; k += 7) {
        const ax = D[k], az = D[k + 1], bx = D[k + 3] - ax, bz = D[k + 4] - az, hw = D[k + 6], ux = px - ax, uz = pz - az, l2 = bx * bx + bz * bz;
        if (l2 < 1e-6) continue; const t = (ux * bx + uz * bz) / l2, e = 0.12 / Math.sqrt(l2); if (t < -e || t > 1 + e) continue;
        const c = ux * bz - uz * bx; if (c * c > hw * hw * l2) continue;
        const h = D[k + 2] + (D[k + 5] - D[k + 2]) * Math.min(1, Math.max(0, t)); if (h > best && h <= y + reach) best = h;
      }
    }
    return best;
  }
  /** Wall contacts for a circle; walls whose roof is below y are ignored (flyovers). */
  walls(x: number, z: number, r: number, y: number, out: Hit[]) {
    out.length = 0; const cx0 = Math.floor(x / CHUNK), cz0 = Math.floor(z / CHUNK);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const lx = x - (cx0 + i) * CHUNK, lz = z - (cz0 + j) * CHUNK; if (lx < -25 || lz < -25 || lx > CHUNK + 25 || lz > CHUNK + 25) continue;
      const p = this.get(cx0 + i, cz0 + j); if (!p) continue;
      const ci = Math.min(CELLS - 1, Math.max(0, Math.floor(lx / CELL))), cj = Math.min(CELLS - 1, Math.max(0, Math.floor(lz / CELL))), c = cj * CELLS + ci;
      for (let q = p.cellStart[c]; q < p.cellStart[c + 1]; q++) {
        const e = p.cellIdx[q] * 5, E = p.edges; if (E[e + 4] < y + 0.3) continue;
        const bx = E[e + 2] - E[e], bz = E[e + 3] - E[e + 1], l2 = bx * bx + bz * bz; if (l2 < 1e-6) continue;
        const t = Math.min(1, Math.max(0, ((lx - E[e]) * bx + (lz - E[e + 1]) * bz) / l2)), dx = lx - E[e] - bx * t, dz = lz - E[e + 1] - bz * t, d = Math.hypot(dx, dz);
        if (d < r && d > 1e-5) out.push({ x: x - dx, z: z - dz, nx: dx / d, nz: dz / d, depth: r - d });
      }
    }
    for (let q = 0, E = this.extra; q < E.length; q += 5) {
      if (E[q + 4] < y + 0.3) continue; const bx = E[q + 2] - E[q], bz = E[q + 3] - E[q + 1], t = Math.min(1, Math.max(0, ((x - E[q]) * bx + (z - E[q + 1]) * bz) / (bx * bx + bz * bz))), dx = x - E[q] - bx * t, dz = z - E[q + 1] - bz * t, d = Math.hypot(dx, dz);
      if (d < r && d > 1e-5) out.push({ x: x - dx, z: z - dz, nx: dx / d, nz: dz / d, depth: r - d });
    }
    return out;
  }
  nearestRoad(x: number, z: number, max = 30, ok: (r: Road) => boolean = () => true, width?: (r: Road) => number): RoadHit | null {
    let best: RoadHit | null = null; const cx0 = Math.floor(x / CHUNK), cz0 = Math.floor(z / CHUNK), n = Math.ceil(max / CHUNK);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const lx = x - (cx0 + i) * CHUNK, lz = z - (cz0 + j) * CHUNK; if (lx < -max || lz < -max || lx > CHUNK + max || lz > CHUNK + max) continue;
      const p = this.get(cx0 + i, cz0 + j); if (!p) continue;
      for (const r of p.roads) { if (!ok(r)) continue; const P = r.pts, hw = width ? width(r) : 0;
        for (let k = 0; k + 3 < P.length; k += 2) {
          const ax = P[k], az = P[k + 1], bx = P[k + 2] - ax, bz = P[k + 3] - az, l2 = bx * bx + bz * bz; if (l2 < 1e-6) continue;
          const t = Math.min(1, Math.max(0, ((lx - ax) * bx + (lz - az) * bz) / l2)), dx = lx - ax - bx * t, dz = lz - az - bz * t, d = Math.max(0, Math.hypot(dx, dz) - hw);
          if (d < (best ? best.dist : max)) { const l = Math.sqrt(l2); best = { road: r, cx: cx0 + i, cz: cz0 + j, dist: d, x: x - dx, z: z - dz, tx: bx / l, tz: bz / l, hw }; }
        } }
    }
    return best;
  }
}
