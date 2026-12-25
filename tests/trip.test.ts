import { describe, expect, it } from 'vitest';
import { cleanJournal, newJournal, TRIPS } from '../src/game/journal';
import { CITIES, CITY_IDS } from '../src/trip/cities';
import { cleanTrips, finish, fuelFor, HERE, newTrip, newTrips, pointOf, reward, share, step, stopsFor, type Trip } from '../src/trip/trip';
import { VEHICLES, vehicleOf } from '../src/vehicle/registry';
import { STATIONS } from '../src/world/stations';
import { country } from './fixtures/cruise';
import { far } from './fixtures/pupil';

const e60 = vehicleOf('e60'), height = (x: number, z: number) => far.at(x, z), route = (a: (typeof CITY_IDS)[number], b: (typeof CITY_IDS)[number]) => country().route(...pointOf(a), ...pointOf(b))!;
const PUMPS = STATIONS.filter((s) => s.kind === 'fuel');

describe('the road trip network', () => {
  it('has the ten cities, each on a street of the main network', () => {
    expect(CITIES.map((c) => c.en)).toEqual(['Baku', 'Sumqayit', 'Ganja', 'Gabala', 'Shamakhi', 'Guba', 'Shaki', 'Lankaran', 'Gusar', 'Ismayilli']); const g = country(); for (const c of CITIES) { const s = g.snap(...pointOf(c.id))!; expect(s.dist, c.id).toBeLessThan(10); expect(g.cls[s.edge], c.id).toBeLessThanOrEqual(5); }
    expect(TRIPS.map((q) => q.id).sort()).toEqual(CITY_IDS.filter((q) => q !== 'baku').sort());
  }, 60000);
  it('joins all 90 pairs by real roads only: edge after edge, never against a one-way street, distance and time from those edges', () => {
    const g = country(); for (const a of CITY_IDS) for (const b of CITY_IDS) { if (a === b) continue; const r = route(a, b), k = `${a}-${b}`; expect(r, k).not.toBeNull(); expect(r.gap, k).toBeLessThan(HERE / 2);
      let sum = 0, bad = ''; r.path.forEach((h, i) => { const e = h >> 1; if (h & 1 && g.one[e]) bad = `against one-way ${e}`; if (i) { const p = r.path[i - 1]; if ((p & 1 ? g.a[p >> 1] : g.b[p >> 1]) !== (h & 1 ? g.b[e] : g.a[e])) bad = `jump before ${e}`; if (i < r.path.length - 1) sum += g.len[e]; } }); expect(bad, k).toBe(''); const ends = g.len[r.path[0] >> 1] + g.len[r.path[r.path.length - 1] >> 1];
      expect(r.length, k).toBeGreaterThan(sum * 0.995 - 5); expect(r.length, k).toBeLessThan(sum + ends + 5); const [ax, az] = pointOf(a), [bx, bz] = pointOf(b); expect(r.length, k).toBeGreaterThan(Math.hypot(bx - ax, bz - az)); expect(r.when[r.when.length - 1]).toBeCloseTo(r.time, 0); const v = (r.length / r.time) * 3.6; expect(v, k).toBeGreaterThan(35); expect(v, k).toBeLessThan(110); }
  }, 60000);
  it('every car gets from one filling station to the next on a full tank', () => {
    const worst: Record<string, number> = {}; for (const [a, b] of [['lankaran', 'shamakhi'], ['baku', 'lankaran'], ['baku', 'ganja'], ['quba', 'baku'], ['sheki', 'baku']] as const) { const r = route(a, b), P = r.pts; let d = 0, last = 0, gap = 0; for (let i = 1; i < P.length / 2; i++) { d += Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]); if (d - last > 1000 && PUMPS.some((s) => Math.abs(s.x - P[i * 2]) < 400 && Math.abs(s.z - P[i * 2 + 1]) < 400)) { gap = Math.max(gap, d - last); last = d; } } gap = Math.max(gap, d - last);
      for (const v of VEHICLES) { const range = (v.fuel.capacity / fuelFor(v, r, height)) * r.length; worst[v.id] = Math.min(worst[v.id] ?? 9, range / gap); } }
    for (const id in worst) expect(worst[id], id).toBeGreaterThan(1.5);
  }, 60000);
});
describe('fuel estimate', () => {
  const flat = (km: number, kmh: number) => { const n = km * 10 + 1, pts = new Float32Array(n * 2), when = new Float32Array(n); for (let i = 0; i < n; i++) { pts[i * 2] = i * 100; when[i] = (i * 100 * 3.6) / kmh; } return { pts, when, turns: [] }; };
  it('grows with distance, speed and climbing, and a strong car takes more', () => { const f = (km: number, v: number, up = 0, car = e60) => fuelFor(car, flat(km, v), (x) => x * up); expect(f(20, 80) / f(10, 80)).toBeCloseTo(2, 1); expect(f(10, 130)).toBeGreaterThan(f(10, 80) * 1.08); expect(f(10, 80, 0.03)).toBeGreaterThan(f(10, 80) * 1.15); expect(f(10, 80, -0.03)).toBeLessThan(f(10, 80)); expect(f(10, 80, 0, vehicleOf('rs6'))).toBeGreaterThan(f(10, 80)); });
  it('counts the stops', () => { expect(stopsFor(50, 60, 70)).toBe(0); expect(stopsFor(60, 60, 70)).toBe(1); expect(stopsFor(200, 70, 70)).toBe(3); expect(stopsFor(10, 0, 70)).toBe(1); });
});
describe('the rules of a trip', () => {
  const plan = { pts: new Float32Array([...pointOf('baku'), 0, 0, ...pointOf('sumqayit')]), length: 35000, time: 2000 }, trip = () => newTrip('baku', 'sumqayit', plan, 9), there = pointOf('sumqayit');
  it('the clock waits for the driver, and progress follows what is left', () => { const t = trip(); step(t, 0, 0, 0, 1); expect(t.s).toBe(0); step(t, 0, 0, 20, 1); expect([t.s, t.m]).toEqual([1, 20]); expect(share(t)).toBe(0); t.left = 7000; expect(share(t)).toBeCloseTo(0.8); t.left = 50000; expect(share(t)).toBe(0); });
  it('arrives only at the place and only by driving there', () => { const t = trip(); expect(step(t, there[0], there[1], 20, 1)).toBe(false); t.m = 34000; expect(step(t, there[0] + HERE + 1, there[1], 20, 0.1)).toBe(false); expect(step(t, there[0] + HERE - 1, there[1], 20, 0.1)).toBe(true); });
  it('pays by the length of the road, half for a repeat', () => { expect(reward(213000, false)).toBe(21300); expect(reward(213000, true)).toBe(10650); let all = newTrips(); const a = finish(all, trip(), 1); all = a.all; expect(a.result).toMatchObject({ coins: 3500, first: true }); expect(all.now).toBeNull(); const b = finish(all, trip(), 2); expect(b.result).toMatchObject({ coins: 1750, first: false }); expect(b.all.log.map((r) => r.when)).toEqual([2, 1]); expect(b.all.done).toEqual({ 'baku-sumqayit': 2 }); });
  it('survives storage, whatever it gives back', () => {
    const t: Trip = { ...trip(), m: 1200, s: 90, fuel: 1.5, left: 33800, hits: 1, at: [1, 2, 3] }, all = { ...finish(newTrips(), trip(), 5).all, now: t }; expect(cleanTrips(JSON.parse(JSON.stringify(all)))).toEqual(all); for (const x of [undefined, null, 4, 'x', [], { now: 7, log: 3, done: [] }]) expect(cleanTrips(x)).toEqual(newTrips());
    expect(cleanTrips({ now: { ...t, to: 'atlantis' }, log: [{ from: 'baku', to: 'baku' }], done: { 'baku-atlantis': 3, 'baku-quba': 'x' } })).toEqual(newTrips()); expect(cleanTrips({ now: { ...t, at: [1, NaN, 2] } }).now).toBeNull(); expect(cleanTrips({ now: { ...t, len: 0 } }).now).toBeNull();
    expect(cleanJournal({ ...newJournal(), seen: ['qusar', 'ismayilli', 'sumqayit'] }).seen).toHaveLength(3);
  });
});
