import { describe, expect, it } from 'vitest';
import { roadWidth, SEA } from '../src/core/geo';
import { felt } from '../src/game/sharpness';
import { TIERS, Ladder } from '../src/game/tiers';
import { MISSIONS } from '../src/game/missions';
import { corners, LOT, STAND, TYPES } from '../src/world/infill';
import { onPad, stationsNear } from '../src/world/stations';
import { City } from './city';

const inside = (P: ArrayLike<number>, x: number, z: number) => { let q = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) q = !q; return q; };
const SPOTS = [[-1166, 3131], [-220, 2305], [-15402, -21134], [1846, 1905]];

describe('made-up houses', () => {
  const city = new City(); for (const [x, z] of SPOTS) city.need(x, z, 10, 64); const all = [...city.meshes.values()];
  it('fill every town street with many kinds, thousands of windows and parked cars', () => {
    const kinds = new Set<number>(), sizes = new Set<string>(); let n = 0, cars = 0; for (const m of all) { n += m.lots.length / LOT; cars += m.parked.length / STAND; for (let i = 0; i < m.lots.length; i += LOT) { kinds.add(m.lots[i + 7]); sizes.add(m.lots[i + 4].toFixed(1) + 'x' + m.lots[i + 5].toFixed(1)); } }
    expect(n / all.length).toBeGreaterThan(40); expect(cars / all.length).toBeGreaterThan(50); expect(kinds.size).toBeGreaterThanOrEqual(6); expect(TYPES.length).toBe(8); expect(sizes.size).toBeGreaterThan(n * 0.6);
  });
  it('stand on dry land, off every road, station and task, and never in one another', () => {
    for (const m of all) { const Q: number[][] = []; for (let i = 0; i < m.lots.length; i += LOT) Q.push(corners(m.lots, i));
      Q.forEach((q, k) => { expect(m.lots[k * LOT + 1]).toBeGreaterThan(SEA + 1); const x = (q[0] + q[4]) / 2, z = (q[1] + q[5]) / 2, X = x + m.cx * 500, Z = z + m.cz * 500; expect(Q.some((o, j) => j !== k && inside(o, x, z))).toBe(false); expect(stationsNear(X, Z, 60).some((s) => onPad(s, X, Z, 2))).toBe(false); for (const o of MISSIONS) for (const s of o.stops) expect(Math.hypot(s.x - X, s.z - Z)).toBeGreaterThan(14);
        for (let c = 0; c < 8; c += 2) { const hit = city.ground.nearestRoad(q[c] + m.cx * 500, q[c + 1] + m.cz * 500, 12, (r) => !r.deck?.some((d) => d > 2)); if (hit) expect(hit.dist).toBeGreaterThan(roadWidth(hit.road.cls, hit.road.oneway, hit.road.link) / 2); } }); }
  });
  it('parked cars leave the pavement free and can be hit', () => {
    for (const m of all) for (let i = 0; i < m.parked.length; i += STAND) { const x = m.parked[i] + m.cx * 500, z = m.parked[i + 2] + m.cz * 500, hit = city.ground.nearestRoad(x, z, 12); if (hit) expect(hit.dist - roadWidth(hit.road.cls, hit.road.oneway, hit.road.link) / 2).toBeGreaterThan(1.8); expect(city.ground.walls(x, z, 1.4, m.parked[i + 1], []).length).toBeGreaterThan(0); }
  });
  it('are the same every time', () => { const b = new City(); b.need(...(SPOTS[0] as [number, number]), 10, 64); const k = [...b.meshes.keys()][0]; expect([...b.meshes.get(k)!.lots]).toEqual([...city.meshes.get(k)!.lots]); });
});

describe('effects ladder', () => {
  const run = (l: Ladder, ms: number, s: number) => { for (let t = 0; t < s; t += 1.5) l.judge(ms, 56, 1.5); return l.at; };
  it('gives up effects while the graphics card is too slow, two steps at once when it is far too slow', () => { const l = new Ladder(3); l.judge(22, 56, 1.5); expect(l.at).toBe(2); const m = new Ladder(3); m.judge(60, 56, 1.5); expect(m.at).toBe(1); expect(run(m, 60, 10)).toBe(0); expect(m.judge(60, 56, 1.5)).toBe(false); });
  it('climbs back after calm seconds, not above the profile, and not again and again', () => { const l = new Ladder(2); run(l, 30, 6); expect(l.at).toBe(0); expect(run(l, 16.7, 60)).toBe(2); let n = 0; for (let t = 0; t < 600; t += 1.5) { const before = l.at; l.judge(l.at === 2 ? 25 : 16.7, 56, 1.5); if (l.at !== before) n++; } expect(n).toBeLessThan(16); });
  it('the step above the plain one is tried once, not again and again', () => { const l = new Ladder(2); l.at = 0; run(l, 16.7, 9); expect(l.at).toBe(1); l.judge(40, 56, 1.5); expect(l.at).toBe(0); run(l, 16.7, 3000); expect(l.at).toBe(0); l.reset(); expect(l.at).toBe(2); });
  it('late frames that come back regularly count, a single one does not', () => { const f = (every: number) => Array.from({ length: 60 }, (_, i) => (i % every ? 16.7 : 34)); expect(felt(f(6), 60, 56)).toBe(34); expect(felt(f(30), 60, 56)).toBe(16.7); expect(felt([], 0, 56)).toBe(16); });
  it('every step costs less than the one above', () => { for (let i = 1; i < TIERS.length; i++) { expect(TIERS[i].mirror).toBeGreaterThan(TIERS[i - 1].mirror - 1e-9); expect(TIERS[i].detail).toBeGreaterThan(TIERS[i - 1].detail); expect(TIERS[i].cubeEvery).toBeLessThan(TIERS[i - 1].cubeEvery); } });
});
