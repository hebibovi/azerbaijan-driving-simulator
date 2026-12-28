import { describe, expect, it } from 'vitest';
import { cleanJobs, finish, grade, GRADES, HERE, HOLD, itemOf, type Job, knock, loaded, make, newJobs, newWork, offers, paid, PLACES, punctual, siteOf, stars, step, TRADES, wage, way, type Work } from '../src/jobs/jobs';

const at = (w: Work) => { const s = siteOf(w.job.stops[w.stop].at)!; return { x: s.x, z: s.z, speed: 0, pull: 0 }; };
const first = (t: Job['trade']) => { for (let n = 1; ; n++) { const j = make(n, t, 0, 0); if (j) return j; } };
/** Stand at every stop until the order is done. */
const through = (w: Work) => { for (let i = 0; i < 9; i++) for (let k = 0; k < 400; k++) { const e = step(w, at(w), 0.1); if (e === 'done') return true; if (e === 'stop') break; } return false; };

describe('places', () => {
  it('have two names, their own spot, and a verge beside the road', () => { expect(PLACES.length).toBeGreaterThan(60); expect(new Set(PLACES.map((p) => p.id)).size).toBe(PLACES.length); for (const p of PLACES) { expect(p.az && p.en).toBeTruthy(); const d = Math.hypot(p.px - p.x, p.pz - p.z); expect(d).toBeGreaterThan(2); expect(d).toBeLessThan(13); } });
  it('can all reach each other, and never faster than the straight line', () => { for (const a of PLACES) for (const b of PLACES) { const w = way(a.id, b.id); if (a === b) { expect(w.m).toBe(0); continue; } expect(w.m).toBeGreaterThan(Math.hypot(a.x - b.x, a.z - b.z) - 100); expect(w.s).toBeGreaterThan(0); expect(w.m / w.s).toBeLessThan(40); } });
});
describe('offers', () => {
  it('there is always work, of every trade, in reach, with fair time and pay', () => {
    const seen: Record<string, Set<string>> = {}; for (let n = 1; n <= 300; n++) { const all = offers(n, 0, 0); expect(all.length).toBeGreaterThanOrEqual(5); for (const j of all) { (seen[j.trade] ??= new Set()).add(j.stops.map((s) => s.at).join('>') + j.item);
      expect(j.stops.length).toBe(j.trade === 'round' ? 4 : j.trade === 'repair' ? 3 : 2); let m = 0, s = 0; for (let i = 1; i < j.stops.length; i++) { const w = way(j.stops[i - 1].at, j.stops[i].at); expect(w.m).toBeGreaterThan(0); m += w.m; s += w.s; } expect(j.m).toBe(m); expect(j.time).toBeGreaterThan(s * 1.2); expect(j.pay).toBeGreaterThan(250); expect(j.pay / (m / 1000)).toBeLessThan(400); expect(itemOf(j)).toBeTruthy(); } }
    for (const t of TRADES) expect(seen[t.id]?.size, t.id).toBeGreaterThan(20);
  });
  it('the same number is the same order, and orders begin near the driver', () => { expect(offers(7, 100, 100)).toEqual(offers(7, 100, 100)); const s = siteOf('sumqayit')!, d = offers(3, s.x, s.z).map((j) => { const p = siteOf(j.stops[0].at)!; return Math.hypot(p.x - s.x, p.z - s.z); }); expect(d).toEqual([...d].sort((a, b) => a - b)); });
  it('a repair ends where it began, with work in between', () => { const j = first('repair'); expect(j.stops.map((s) => s.act)).toEqual(['take', 'work', 'back']); expect(j.stops[0].at).toBe(j.stops[2].at); });
});
describe('doing a job', () => {
  it.each(TRADES.map((t) => t.id))('%s: every stop in turn, then paid', (t) => { const w = newWork(first(t)); expect(through(w)).toBe(true); const { all, result } = finish(newJobs(), w, '', 5); expect(result).toMatchObject({ ok: true, stars: 3, up: 0, when: 5 }); expect(result.coins).toBeGreaterThan(w.job.pay); expect(all).toMatchObject({ n: 2, now: null, earned: result.coins, done: { [t]: 1 } }); });
  it('one must stand still, close by, for as long as it takes', () => {
    const w = newWork(first('courier')), p = at(w); for (let i = 0; i < 100; i++) expect(step(w, { ...p, speed: 3 }, 0.1)).toBe('go'); for (let i = 0; i < 100; i++) step(w, { ...p, x: p.x + HERE + 1 }, 0.1); expect(w.stop).toBe(0); expect(w.t).toBe(0);   // the way there is free
    for (let i = 0; i < HOLD.take * 10 - 2; i++) expect(step(w, p, 0.1)).toBe('go'); step(w, { ...p, speed: 2 }, 0.1); expect(w.hold).toBe(0); expect(w.stop).toBe(0);
  });
  it('knocks and rough driving hurt what is on board, the fragile more, and nothing before it is loaded', () => {
    const j = first('cargo'), a = newWork({ ...j, item: 0 }), b = newWork({ ...j, item: 2 }); knock(a, 9, 5); expect(a.state).toBe(1); expect(a.hits).toBe(0); a.stop = b.stop = 1; knock(a, 5, 5); knock(b, 5, 5); expect(b.state).toBeLessThan(a.state); expect(a.hits).toBe(1); knock(a, 5, 0.1); expect(a.hits).toBe(1); knock(a, 0.5, 5); expect(a.hits).toBe(1);
    const s = b.state; for (let i = 0; i < 20; i++) step(b, { x: 0, z: 9e4, speed: 15, pull: 9 }, 0.1); expect(b.state).toBeLessThan(s); for (let i = 0; i < 2000; i++) step(b, { x: 0, z: 9e4, speed: 15, pull: 12 }, 0.1); expect(b.state).toBeGreaterThanOrEqual(0.3); let gone = false; for (let i = 0; i < 9; i++) gone = knock(b, 20, 5); expect(gone).toBe(true);
    const c = newWork({ ...first('repair') }); c.stop = 2; expect(loaded(c)).toBe(false);
  });
  it('late or damaged work pays less but still something', () => { const w = newWork(first('med')); w.stop = 1; const full = wage(w, 0); w.t = w.job.time * 1.5; expect(punctual(w)).toBeCloseTo(0.5); expect(stars(w)).toBe(1); const late = wage(w, 0); expect(late).toBeLessThan(full * 0.65); w.t = 1e5; w.state = 0.3; expect(wage(w, 0)).toBeGreaterThan(0); expect(wage(w, 0)).toBeLessThan(late); });
  it('experience in a trade raises the pay, a job given up does not', () => { expect(GRADES.map(grade)).toEqual([0, 1, 2, 3, 4, 5]); const j = first('taxi'); expect(paid(j, 30)).toBeGreaterThan(paid(j, 0) * 1.2); let all = newJobs(); all = finish(all, newWork(j), 'gaveUp', 1).all; expect(all.done.taxi).toBeUndefined(); expect(all.n).toBe(2); expect(all.log[0].coins).toBe(0); all.done.taxi = 1; const w = newWork(j); through(w); expect(finish(all, w, '', 2).result.up).toBe(1); });
});
describe('storage', () => {
  it('brings an order back as it was, and survives rubbish', () => {
    const w = newWork(first('round')); w.stop = 2; w.t = 100; w.state = 0.8; let all = finish(newJobs(), newWork(first('food')), 'broken', 3).all; all = { ...all, now: w }; expect(cleanJobs(JSON.parse(JSON.stringify(all)))).toEqual(all);
    for (const bad of [null, 5, 'x', [], { n: 'a', log: [1, null, { trade: 'x' }], now: { job: { trade: 'taxi', stops: [{ at: 'nowhere', act: 'take' }, null] } } }]) expect(cleanJobs(bad)).toEqual(newJobs()); expect(cleanJobs({ now: { ...w, job: { ...w.job, pay: 1e9 } } }).now!.job.pay).toBe(w.job.pay); expect(cleanJobs({ now: { ...w, stop: 99, state: -4 } }).now).toMatchObject({ stop: 3, state: 0 });
  });
});
