import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { toWorld } from '../src/core/geo';
import { AWARDS, cleanJournal, GOALS, need, newJournal, points, progress, rank } from '../src/game/journal';
import { NavGraph } from '../src/nav/graph';
import { celsius } from '../src/world/weather';

describe('journal', () => {
  it('starts at level 1 and climbs without gaps', () => { expect(rank(newJournal())).toMatchObject({ level: 1, p: 0, left: 100, share: 0 }); for (let km = 0; km < 900; km += 7) { const r = rank({ ...newJournal(), m: km * 1000 }); expect(r.p).toBeGreaterThanOrEqual(need(r.level)); expect(r.p).toBeLessThan(need(r.level + 1)); expect(r.share).toBeGreaterThanOrEqual(0); expect(r.share).toBeLessThan(1); } });
  it('counts kilometres, arrivals and places', () => expect(points({ ...newJournal(), m: 12340, arrivals: 2, seen: ['sheki'] })).toBe(123 + 100 + 100));
  it('survives broken saves', () => { expect(cleanJournal(undefined)).toEqual(newJournal()); expect(cleanJournal({ name: ' '.repeat(3) + 'x'.repeat(40), m: NaN, s: -4, drives: '7', seen: ['sheki', 'sheki', 'atlantis'], last: { x: 'a' } })).toEqual({ ...newJournal(), name: 'x'.repeat(16), seen: ['sheki'] }); const j = { ...newJournal(), m: 5, last: { x: 1, z: -2, m: 3, s: 4 } }; expect(cleanJournal(j)).toEqual(j); });
  it('completes every award in the end and none at the start', () => { const all = { ...newJournal(), m: 5e5, arrivals: 10, seen: GOALS.map((g) => g.id) }; for (const a of AWARDS) { const [n, of] = progress(all, a); expect(n).toBe(of); expect(progress(newJournal(), a)[0]).toBe(0); } });
});
it('every goal is reached by road over the distance the menu promises', () => {
  const g = new NavGraph(); for (const f of ['nav-a', 'nav-c']) g.add(gunzipSync(readFileSync(`public/data/${f}.bin`))); const [x, z] = toWorld(49.8437, 40.3706);
  for (const q of GOALS) { const r = g.route(x, z, ...toWorld(q.lon, q.lat))!; expect(r, q.id).not.toBeNull(); expect(r.gap, q.id).toBeLessThan(q.r - 18); expect(Math.abs(r.length / 1000 - q.km), q.id).toBeLessThan(1); expect(Math.abs(r.time / 60 - q.min), q.id).toBeLessThan(2); }
}, 60000);
it('is warmer in July than in January, and never above zero in snow', () => { for (let h = 0; h < 24; h++) { expect(celsius(6, h, 'sunny')).toBeGreaterThan(celsius(0, h, 'sunny') + 15); for (let m = 0; m < 12; m++) expect(celsius(m, h, 'snow')).toBeLessThan(0); } });
