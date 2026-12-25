import { describe, expect, it } from 'vitest';
import { Attempt, Steps } from '../src/highway/attempt';
import { type Challenge, CHALLENGES, challengeOf, gateTime, IDS, TYPES } from '../src/highway/challenges';
import { cleanRecords, enter, KEEP, type Records } from '../src/highway/records';
import { coinsFor, costOf, FATAL, medalOf, points, possible, RATE, task, type Totals, zero } from '../src/highway/score';
import { NAME, TYPE } from '../src/highway/text';
import { type Fault, FAULTS } from '../src/school/marks';
import { laneOf, locate } from '../src/school/place';
import { type Link, offsetOf } from '../src/traffic/lanes';
import { Path } from '../src/traffic/path';
import { country, Strip, wayOf } from './fixtures/cruise';

const T = (p: Partial<Totals>): Totals => ({ ...zero(), ...p }), time = challengeOf('airport'), far = challengeOf('quba'), hold = challengeOf('zigh'), safe = challengeOf('ring'), long = challengeOf('masalli');
/** Drives an attempt with a given speed in m/s at every step, without a map. */
function play(c: Challenge, speed: (sec: number) => number, o: { faults?: [number, Fault][]; limit?: number } = {}) { const a = new Attempt(c); let at = 0; const F = [...(o.faults ?? [])]; for (let n = 0; !a.over && n < 5e5; n++) { while (F.length && F[0][0] <= n / RATE) a.fault(F.shift()![1]); const v = speed(n / RATE); at += v / RATE; a.step(at, v, o.limit ?? c.limit); } return a.over!; }

describe('the challenges', () => {
  it('there is at least one of every type, and each has its name, numbers and texts', () => {
    expect(CHALLENGES.map((c) => c.id).sort()).toEqual([...IDS].sort()); for (const k of TYPES) expect(CHALLENGES.some((c) => c.type === k), k).toBe(true);
    for (const c of CHALLENGES) { expect(NAME[c.id].road && NAME[c.id].way[0] && TYPE[c.type].task[0]).toBeTruthy(); expect({ distance: c.target, time: c.par, speed: c.hold, endurance: c.gates, safe: 1 }[c.type], c.id).toBeGreaterThan(0); }
  });
  it('what is asked can be done within the speed limits', () => {
    for (const c of CHALLENGES) { const v = c.limit / 3.6, name = c.id; if (c.par) expect(c.par, name).toBeGreaterThan((c.metres / v) * 1.08); if (c.target) { expect(c.target, name).toBeLessThan(c.sec * v * 0.92); expect(c.metres, name).toBeGreaterThan(c.target * 1.05); } if (c.hold) { expect(c.hold, name).toBeLessThan(c.limit - 15); expect(c.sec, name).toBeGreaterThan((c.metres / c.hold) * 3.6 * 1.2); } if (c.gates) expect(c.sec, name).toBeGreaterThan(gateTime(c, c.gates)); expect(c.sec, name).toBeGreaterThan(c.target ? 0 : (c.metres / v) * 1.4); }
  });
  it('every way is a real highway of the map: length, lane, limit and class', async () => {
    const N = country(), road: Record<string, RegExp> = { airport: /Heydər Əliyev prospekti/, shamakhi: /Bakı - Şamaxı/, zigh: /Zığ - Aeroport/, pirshagi: /Böyükşor-Pirşağı/, ring: /Bakı Dairəvi/, bilgah: /Pirşağı - Bilgəh/, quba: /Bakı-Quba-Rusiya/, ganja: /Bakı-Ələt-Qazax/, masalli: /Bakı-Ələt-Astara/, siyazan: /Quba - Rusiya Sərhədi/ };
    for (const c of CHALLENGES) {
      const w = await wayOf(c); expect(Math.abs(w.length - c.metres), c.id).toBeLessThan(1); expect(w.turns.filter((t) => !['start', 'end', 'keep'].includes(t.kind)), c.id).toEqual([]);
      let main = 0, named = 0, all = 0, top = 0; for (const h of w.path) { const e = h >> 1; all += N.len[e]; if (N.one[e] && !N.link[e] && N.cls[e] < 2) { main += N.len[e]; if (road[c.id].test(N.names[N.name[e]])) named += N.len[e]; top = Math.max(top, N.speed[e]); } } expect(main / all, c.id).toBeGreaterThan(0.95); expect(named / all, c.id).toBeGreaterThan(0.8); expect(top, c.id).toBe(c.limit);
      const S = new Strip(1); S.move(c.start[0], c.start[1]); const on = locate(S.traffic.graph, ...c.start, null)!, l = laneOf(on); expect(on.link.road.oneway && l.k === 0 && Math.abs(l.dev) < 0.3 && on.dir === 1, c.id).toBe(true);
    }
  }, 60000);
});

describe('points', () => {
  it('time: full points up to the given time, none at the limit, and nothing for being faster', () => {
    const at = (s: number) => task(time, T({ steps: s * RATE, metres: time.metres })); expect(at(time.par!)).toBe(1); expect(at(200)).toBe(1); expect(at(time.sec)).toBe(0); expect(at((time.par! + time.sec) / 2)).toBeCloseTo(0.5, 6); expect(points(time, T({ steps: 100 }))).toEqual({ task: 700, safety: 300, off: 0, total: 1000 });
  });
  it('distance: only metres within the limit count, from half of the target on', () => {
    expect(task(far, T({ credit: far.target!, metres: 99999 }))).toBe(1); expect(task(far, T({ credit: far.target! / 2 }))).toBe(0); expect(task(far, T({ credit: far.target! * 0.75 }))).toBeCloseTo(0.5, 6);
    const legal = play(far, () => 24), mad = play(far, () => 40); expect(legal.points.total).toBe(1000); expect(mad.totals.credit).toBeLessThan(mad.totals.metres * 0.65); expect(mad.points.total).toBeLessThan(700); 
  });
  it('steady speed: 4 km/h off is still full, 11 is half, 18 is nothing', () => {
    for (const [off, x] of [[0, 1], [4, 1], [-4, 1], [11, 0.5], [-11, 0.5], [18, 0], [-40, 0]]) expect(play(hold, () => (hold.hold! + off) / 3.6, { limit: 130 }).totals.held ? task(hold, play(hold, () => (hold.hold! + off) / 3.6, { limit: 130 }).totals) : -1, String(off)).toBeCloseTo(x, 2);
  });
  it('steady speed: standing still counts against the player', () => { const v = hold.hold! / 3.6, way = hold.metres / v, o = play(hold, (t) => (t > 60 && t < 160 ? 0 : v)); expect(task(hold, o.totals)).toBeCloseTo(way / (way + 100), 1); });
  it('endurance: a checkpoint counts only in time', () => {
    const good = play(long, () => 27), slow = play(long, (t) => (t < 700 ? 10 : 30)); expect(good.totals.gates).toBe(8); expect(good.points.total).toBe(1000); expect(slow.totals.gates).toBeLessThan(5); expect(slow.points.task).toBe(Math.round((700 * slow.totals.gates) / 8));
  });
  it('mistakes cost what they say, three times as much in the safe-driving challenge', () => {
    const o = play(time, () => 26, { faults: [[10, 'speed'], [20, 'laneSignal'], [30, 'offroad']] }); expect(o.points).toEqual({ task: 700, safety: 300, off: 120, total: 880 }); expect(o.medal).toBe(2); expect(o.faults.reduce((s, f) => s + f.n * costOf(f.id, 'time'), 0)).toBe(120);
    expect(play(safe, () => 23, { faults: [[10, 'close']] }).points).toEqual({ task: 400, safety: 600, off: 60, total: 940 }); expect(play(safe, () => 23).medal).toBe(3);
  });
  it('the possible score starts at 1000, never rises, and ends as the real one', () => {
    for (const c of CHALLENGES) { const a = new Attempt(c); expect(possible(c, a.t), c.id).toBe(1000); let at = 0, last = 1000; for (let n = 0; !a.over; n++) { const v = Math.min(n / 300, 0.86 + 0.1 * Math.sin(n / 900)) * ((c.hold ?? c.limit) / 3.6); if (n === 9000) a.fault('close'); at += v / RATE; a.step(at, v, c.limit); if (n % 30 === 0 && !a.over) { const p = possible(c, a.t); expect(p, c.id).toBeLessThanOrEqual(last + 1); last = p; } } expect(a.over!.points.total, c.id).toBeLessThanOrEqual(last + 1); expect(Math.abs(a.over!.points.total - possible(c, a.t)), c.id).toBeLessThan(12); }
  });
});

describe('no reward for danger', () => {
  it('a collision, a red light, the wrong way, water and wild speeding end the attempt with nothing', () => {
    expect([...FATAL].sort()).toEqual(['bump', 'crash', 'oneway', 'post', 'red', 'speeding', 'water', 'wrongside']);
    for (const f of FATAL) for (const c of CHALLENGES) { const o = play(c, () => c.limit / 3.6 - 1, { faults: [[200, f]] }); expect([o.why, o.by, o.passed, o.medal, o.points.total], c.id + ' ' + f).toEqual(['unsafe', f, false, 0, 0]); const e = enter({}, o, 'e60'); expect([e.coins, e.place, e.records[c.id]!.runs.length, e.records[c.id]!.tries]).toEqual([0, 0, 0, 1]); }
  });
  it('mistakes can use up everything, but points never fall below zero', () => { const all = Object.keys(FAULTS).filter((f) => !FATAL.has(f as Fault)) as Fault[], o = play(safe, () => 23, { faults: all.map((f, i) => [i + 1, f]) }); expect(o.points.total).toBe(0); expect(o.why).toBe('low'); expect(o.passed).toBe(false); });
  it('running out of time is no result either; the distance challenge ends normally', () => { expect(play(safe, () => 5).why).toBe('time'); expect(play(safe, () => 5).points.total).toBe(0); const o = play(far, () => 18); expect(o.why).toBe('done'); expect(o.totals.steps).toBe(far.sec * RATE); });
  it('jumping ahead on the way does not count as driving', () => { const a = new Attempt(time); a.step(5000, 25, 100); expect(a.t.metres).toBeLessThan(1); expect(a.over).toBeNull(); });
});

describe('the same drive gives the same result', () => {
  it('at every frame rate the same number of steps', () => { for (const fps of [24, 30, 47, 60, 75, 144]) { let n = 0; const s = new Steps(() => n++); for (let i = 0; i < fps * 100; i++) s.run(1 / fps); expect(Math.abs(n - 6000), String(fps)).toBeLessThanOrEqual(1); } });
  it('frames of any length: identical measurements, to the last digit', () => {
    const go = (frame: () => number) => { const a = new Attempt(hold); let at = 0, n = 0; const s = new Steps(() => { const v = 24 + 3 * Math.sin(n++ / 400); at += v / RATE; a.step(at, v, 120); }); while (!a.over) s.run(frame()); return a.over; };
    let q = 1; const jitter = () => { q = (q * 48271) % 2147483647; return 0.004 + (q / 2147483647) * 0.09; }, one = go(() => 1 / 60); expect(go(() => 1 / 30)).toEqual(one); expect(go(() => 1 / 144)).toEqual(one); expect(go(jitter)).toEqual(one);
  });
});

describe('records and rewards', () => {
  const run = (c: Challenge, v: number, faults: [number, Fault][] = []) => play(c, () => v, { faults });
  it('coins are paid once for each medal, and only the difference for a better one', () => {
    const bronze = run(time, 26, [[1, 'offroad'], [9, 'offroad'], [19, 'offroad'], [29, 'offroad']]), gold = run(time, 26); expect([bronze.medal, gold.medal]).toEqual([1, 3]);
    let r: Records = {}, e = enter(r, bronze, 'e60'); r = e.records; const first = e.coins; expect(first).toBe(coinsFor(time, 1)); e = enter(r, bronze, 'e60'); expect(e.coins).toBe(0); e = enter(e.records, gold, 'e60'); expect(first + e.coins).toBe(coinsFor(time, 3)); expect(e.best).toBe(true); e = enter(e.records, gold, 'e60'); expect(e.coins).toBe(0); e = enter(e.records, bronze, 'e60'); expect(e.coins).toBe(0); expect(e.records.airport!.medal).toBe(3);
    for (const c of CHALLENGES) expect(coinsFor(c, 0) === 0 && coinsFor(c, 1) < coinsFor(c, 2) && coinsFor(c, 2) < coinsFor(c, 3), c.id).toBe(true);
  });
  it('the best five are kept, equal points in order of time', () => {
    let r: Records = {}; for (const v of [25, 27, 26, 25.5, 24.6, 26.5, 24.5]) r = enter(r, run(time, v), 'e60', '2026-01-01').records; const q = r.airport!; expect(q.tries).toBe(7); expect(q.runs.length).toBe(KEEP); for (let i = 1; i < KEEP; i++) expect(q.runs[i - 1].score > q.runs[i].score || (q.runs[i - 1].score === q.runs[i].score && q.runs[i - 1].totals.steps <= q.runs[i].totals.steps)).toBe(true);
    expect(enter(r, run(time, 24.4), 'e60').place).toBe(0);
  });
  it('saved records survive, damaged and invented ones do not', () => {
    const r = enter({}, run(far, 23.7), 'e60', '2026-01-01T10:00:00Z').records; expect(cleanRecords(JSON.parse(JSON.stringify(r)))).toEqual(r); for (const bad of [null, 5, 'x', [], { quba: 7 }, { nowhere: r.quba }]) expect(cleanRecords(bad)).toEqual({});
    const w = (p: object) => cleanRecords({ quba: { ...r.quba, runs: [{ ...r.quba!.runs[0], ...p }] } }).quba!.runs.length; expect(w({})).toBe(1); expect(w({ score: 1000.5 })).toBe(0); expect(w({ score: 990 })).toBe(r.quba!.runs[0].score === 990 ? 1 : 0); expect(w({ car: 'ufo' })).toBe(0); expect(w({ totals: { steps: NaN } })).toBe(0); expect(w({ totals: { ...r.quba!.runs[0].totals, metres: 1e9 } })).toBe(0);
    const old = cleanRecords({ quba: { ...r.quba, rev: 0 } }).quba!; expect(old.runs).toEqual([]); expect(old.medal).toBe(r.quba!.medal); expect(medalOf(599)).toBe(0);
  });
});

describe('traffic on the highway', () => {
  const strip = () => { const S = new Strip(1), [x, z] = challengeOf('airport').start; S.move(x, z); return S.traffic.graph; }, linksOf = (g: ReturnType<typeof strip>) => (g as unknown as { links: Link[] }).links;
  it('slip roads run along the outer lane while they lie on the highway, not down its middle', () => {
    const g = strip(), slips = linksOf(g).filter((l) => g.beside(l)); expect(slips.length).toBeGreaterThan(0); for (const l of slips) { const b = g.beside(l)!; expect(Math.max(...b.push.map(Math.abs))).toBeLessThan(9); if (Math.abs(b.push[0]) > 0.5) expect(Math.sign(b.push[0])).toBe(b.side); }
  });
  it('a lane change can be called off: the line goes on in the lane where the car is', () => {
    const g = strip(), l = linksOf(g).find((q) => q.lanes >= 3 && q.len > 200 && q.road.oneway)!, p = new Path(g, () => 0.5); let s = p.start({ link: l, dir: 1 }, 0, 10); const o = { x: 0, z: 0, tx: 0, tz: 0 }; p.change(s, 1); expect(p.shifts[0]).toMatchObject({ from: 0, dir: -1 }); s += 5; p.stay(s, 0); expect(p.shifts.some((q) => q.a < s + 60)).toBe(false);
    for (let e = 5; e < 60; e += 5) { p.at(s + e, o); const on = locate(g, o.x, o.z, Math.atan2(o.tx, -o.tz), null)!; expect(Math.abs(on.off - offsetOf(l, 0)), String(e)).toBeLessThan(0.6); }
  });
});
