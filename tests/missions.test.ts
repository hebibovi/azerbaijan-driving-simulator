import { bays } from './fixtures/pupil';
import { describe, expect, it } from 'vitest';
import { roadWidth, toWorld } from '../src/core/geo';
import { cleanMissions, finish, inBay, knock, type Mission, missionOf, MISSIONS, newMissions, newRun, parked, reward, type Run, RULES, type Sample, stars, step } from '../src/game/missions';
import { PLACES } from '../src/game/places';
import { City, nav } from './city';

const at = (m: Mission, i = 0, o: Partial<Sample> = {}): Sample => ({ x: m.stops[i].x, z: m.stops[i].z, yaw: m.stops[i].yaw ?? 0, speed: 0, limit: 0, ...o }), away: Sample = { x: 0, z: 9e4, yaw: 0, speed: 10, limit: 0 };
/** Run the rules for some seconds with the same sample; returns the first thing that happens. */
const go = (r: Run, m: Mission, q: Sample, sec: number) => { for (let t = 0; t < sec; t += 0.1) { const e = step(r, m, q, 0.1); if (e !== 'go') return e; } return 'go'; };
const M = (id: string) => missionOf(id)!;

describe('the missions and the map', () => {
  const g = nav();
  it('there are at least five, every type is there, and ids are unique', () => { expect(MISSIONS.length).toBeGreaterThanOrEqual(5); expect(new Set(MISSIONS.map((m) => m.type)).size).toBe(6); expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length); });
  it.each(MISSIONS)('$id: every stop lies on a real road close to the real place, and the way there is as long as the menu says', (m) => {
    const p = PLACES.find((q) => q.id === m.from)!; let a = toWorld(p.lon, p.lat) as [number, number], metres = 0, sec = 0;
    for (const s of m.stops) {
      const [x, z] = toWorld(s.place.lon, s.place.lat); expect(Math.hypot(s.x - x, s.z - z)).toBeLessThan(m.id === 'flight' ? 1500 : 200);   // the airport is measured from its middle, the runways
      const r = g.route(a[0], a[1], s.x, s.z)!; expect(r).toBeTruthy(); expect(r.gap).toBeLessThan(s.yaw === undefined ? 1 : 12); metres += r.length; sec += r.time; a = [s.x, s.z];
    }
    expect(metres / 1000).toBeGreaterThan(m.id === 'park' ? 1 : m.km * 0.8); expect(metres / 1000).toBeLessThan(m.km * 1.2 + 0.3); if (m.time) expect(m.time).toBeGreaterThan(sec * 1.02);
  });
  it.each(MISSIONS)('$id: no wall or building stands in the target', (m) => {
    const c = new City(); for (const s of m.stops) { c.need(s.x, s.z, 30); const y = c.ground.height(s.x, s.z); if (s.yaw === undefined) { const r = c.ground.nearestRoad(s.x, s.z, 9, undefined, (q) => roadWidth(q.cls, q.oneway, q.link) / 2)!; expect(r.dist).toBeLessThan(1); expect(c.ground.walls(s.x, s.z, 1.2, y, [])).toHaveLength(0); }
      else { const f = [Math.sin(s.yaw), -Math.cos(s.yaw)]; for (const d of [-9, -6, -3, 0, 2]) expect(c.ground.walls(s.x + f[0] * d, s.z + f[1] * d, 2, y, [])).toHaveLength(0); expect(Math.abs(c.ground.height(s.x + f[0] * 2.4, s.z + f[1] * 2.4) - c.ground.height(s.x - f[0] * 2.4, s.z - f[1] * 2.4))).toBeLessThan(0.3); } }
  }, 20000);
});
describe('rules', () => {
  it('the clock waits until the car moves', () => { const r = newRun('match'); go(r, M('match'), { ...away, speed: 0 }, 5); expect(r.t).toBe(0); go(r, M('match'), away, 5); expect(r.t).toBeCloseTo(5, 0); expect(r.m).toBeGreaterThan(45); });
  it('reach: done on arrival, even while rolling; a knock costs a star', () => { const m = M('flame'), r = newRun('flame'); expect(go(r, m, away, 3)).toBe('go'); expect(knock(r, m, 4, 9)).toBe(''); expect(go(r, m, at(m, 0, { speed: 8 }), 1)).toBe('done'); expect(stars(r, m)).toBe(2); });
  it('delivery: stop at both places, the second only counts after the first, and knocks break the parcel', () => {
    const m = M('parcel'), r = newRun('parcel'); go(r, m, away, 1); expect(go(r, m, at(m, 1), 3)).toBe('go'); expect(go(r, m, at(m, 0, { speed: 5 }), 3)).toBe('go'); knock(r, m, 9, 9); expect(r.parcel).toBe(1); expect(go(r, m, at(m, 0), 3)).toBe('stop'); expect(r.stop).toBe(1);
    knock(r, m, 5, 9); expect(r.parcel).toBeCloseTo(0.85); expect(stars(r, m)).toBe(2); expect(go({ ...r }, m, at(m, 1), 3)).toBe('done'); knock(r, m, 20, 9); expect(knock(r, m, 20, 9)).toBe('broken');
  });
  it('parking: the bay is one that is painted on the ground', () => { const b = M('park').stops[0]; expect(bays(b.x, b.z).some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 0.1 && Math.abs(q.yaw - b.yaw!) < 0.01)).toBe(true); });
  it('parking: only straight, inside the lines and standing; both ways round are fine', () => {
    const m = M('park'), s = m.stops[0], f = [Math.sin(s.yaw!), -Math.cos(s.yaw!)], q = (along: number, across: number, turn = 0) => ({ x: s.x + f[0] * along - f[1] * across, z: s.z + f[1] * along + f[0] * across, yaw: s.yaw! + turn });
    const p = parked(s, q(0.5, -0.3, 0.1)); expect(p.along).toBeCloseTo(0.5); expect(p.across).toBeCloseTo(0.3); expect(p.skew).toBeCloseTo(5.73, 1); expect(inBay(parked(s, q(0, 0, Math.PI)))).toBe(true); expect(inBay(parked(s, q(0, 0, Math.PI / 2)))).toBe(false); expect(inBay(parked(s, q(1.2, 0)))).toBe(false); expect(inBay(parked(s, q(0, 0.9)))).toBe(false);
    const r = newRun('park'); go(r, m, away, 1); expect(go(r, m, at(m, 0, { speed: 2 }), 3)).toBe('go'); expect(go(r, m, at(m), 1.8)).toBe('go'); expect(go(r, m, at(m), 1)).toBe('done'); expect(stars(r, m, 0.2, 2)).toBe(3); expect(stars(r, m, 0.5, 5)).toBe(2); expect(stars(r, m, 0.9, 11)).toBe(1);
  });
  it('collision-free: the first real knock ends it, a touch at walking pace does not', () => { const m = M('clean'), r = newRun('clean'); expect(knock(r, m, RULES.knock - 0.1, 9)).toBe(''); expect(r.hits).toBe(0); expect(knock(r, m, 2, 9)).toBe('crash'); });
  it('speed limit: a short slip and an unknown limit are let go, the third warning ends it', () => {
    const m = M('calm'), r = newRun('calm'), fast = { ...away, speed: 20, limit: 50 }; expect(go(r, m, { ...fast, limit: 0 }, 30)).toBe('go'); expect(go(r, m, { ...fast, limit: 68 }, 30)).toBe('go'); expect(go(r, m, fast, 3)).toBe('go'); go(r, m, { ...fast, speed: 10 }, 0.2); expect(go(r, m, fast, 3)).toBe('go'); expect(r.warn).toBe(0);
    expect(go(r, m, fast, 2)).toBe('warn'); expect(stars(r, m)).toBe(2); expect(go(r, m, fast, 5)).toBe('go'); expect(go(r, m, fast, 2)).toBe('warn'); expect(stars(r, m)).toBe(1); expect(go(r, m, fast, 7)).toBe('speeding');
  });
  it('timed: too late is failed, early gives more stars', () => { const m = M('match'), r = newRun('match'); expect(go(r, m, away, m.time + 1)).toBe('late'); expect(stars({ ...r, t: m.time * 0.5 }, m)).toBe(3); expect(stars({ ...r, t: m.time * 0.9 }, m)).toBe(2); expect(stars({ ...r, t: m.time * 0.99 }, m)).toBe(1); });
});
describe('reward and history', () => {
  it('pays by stars, half on a repeat, nothing for a failure', () => { const m = M('flame'); expect([1, 2, 3].map((n) => reward(m, n, false))).toEqual([360, 480, 600]); expect(reward(m, 3, true)).toBe(300); expect(reward(m, 0, false)).toBe(0); });
  it('keeps the best run, counts repeats, and the newest result comes first', () => {
    const m = M('flame'), r = (t: number, hits = 0) => ({ ...newRun('flame'), t, hits }); let { all } = finish(newMissions(), r(200, 1), m, '', 1); expect(all.best.flame).toEqual({ stars: 2, t: 200, n: 1 }); all = finish(all, r(300), m, '', 2).all; expect(all.best.flame).toEqual({ stars: 3, t: 300, n: 2 }); all = finish(all, r(250, 2), m, '', 3).all; expect(all.best.flame).toEqual({ stars: 3, t: 300, n: 3 });
    const q = finish(all, r(9), m, 'gaveUp', 4); expect(q.result).toMatchObject({ ok: false, coins: 0, stars: 0, why: 'gaveUp' }); expect(q.all.best).toBe(all.best); expect(q.all.log.map((l) => l.when)).toEqual([4, 3, 2, 1]); for (let i = 0; i < 60; i++) all = finish(all, r(9), m, 'late', i).all; expect(all.log).toHaveLength(40);
  });
  it('what was stored comes back the same, and rubbish is dropped', () => {
    let { all } = finish(newMissions(), { ...newRun('park'), t: 90, m: 1200 }, M('park'), '', 5, 0.2, 3); all = { ...finish(all, { ...newRun('clean'), t: 9 }, M('clean'), 'crash', 6).all, now: { ...newRun('parcel'), t: 33, stop: 1, parcel: 0.7 } }; expect(cleanMissions(JSON.parse(JSON.stringify(all)))).toEqual(all);
    for (const x of [undefined, null, 5, 'a', [], { log: 3, best: 4, now: 5 }]) expect(cleanMissions(x)).toEqual(newMissions()); expect(cleanMissions({ log: [{ id: 'nope', ok: true }, { id: 'flame' }, null], best: { nope: { stars: 3 }, flame: { stars: 99, t: -1 } }, now: { id: 'match', stop: 9, t: NaN, warn: 8 } })).toEqual({ log: [], best: { flame: { stars: 3, t: 0, n: 1 } }, now: { ...newRun('match'), warn: 2 } });
  });
});
