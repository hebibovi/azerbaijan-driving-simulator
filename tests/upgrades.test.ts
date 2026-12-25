import { describe, expect, it } from 'vitest';
import { VEHICLES, vehicleOf } from '../src/vehicle/registry';
import { buy, type Career, cleanCareer, type Figures, levelsOf, MAX_LEVEL, measure, newCareer, type Part, PARTS, PER_KM, price, SHOWS, START_COINS, STOCK, tuned } from '../src/vehicle/upgrades';

const full = Object.fromEntries(PARTS.map((p) => [p, MAX_LEVEL])) as typeof STOCK, better = (k: keyof Figures, a: Figures, b: Figures) => (k === 'top' || k === 'grip' ? b[k] - a[k] : a[k] - b[k]);
describe('upgrades', () => {
  it('a stock car drives exactly as before', () => { for (const v of VEHICLES) { const t = tuned(v, STOCK); for (const k of ['engine', 'top', 'brake', 'grip', 'maxSteer', 'offroad'] as const) expect(t[k]).toBe(v.handling[k]); expect([t.response, t.stability]).toEqual([1, 0]); expect(measure(t).top, v.id).toBeCloseTo(measure(v.handling).top, 6); expect(Math.abs(measure(t).top - v.maxSpeed)).toBeLessThan(1); expect(Math.abs(measure(t).sprint - v.zeroTo100)).toBeLessThan(0.1); } });
  it('every level of every part improves what the garage shows for it, on every car, stock or fully upgraded', () => {
    for (const v of VEHICLES) for (const rest of [STOCK, full]) for (const p of PARTS) for (let l = 0; l < MAX_LEVEL; l++) { const a = measure(tuned(v, { ...rest, [p]: l })), b = measure(tuned(v, { ...rest, [p]: l + 1 })); for (const k of SHOWS[p]) expect(better(k, a, b), `${v.id} ${p} ${l + 1} ${k}`).toBeGreaterThan(k === 'settle' ? -1e-9 : 1e-4); }
  });
  it('top levels are worth having and stay within reason', () => {
    for (const v of VEHICLES) { const a = measure(tuned(v, STOCK)), f = (p: Part) => measure(tuned(v, { ...STOCK, [p]: MAX_LEVEL })); expect(f('engine').sprint / a.sprint).toBeLessThan(0.85); expect(f('brakes').stop / a.stop).toBeLessThan(0.85); expect(f('tires').grip / a.grip).toBeGreaterThan(1.12); expect(f('handling').answer / a.answer).toBeLessThan(0.75); expect(f('suspension').lean / a.lean).toBeLessThan(0.5); expect(f('suspension').settle / a.settle).toBeLessThan(0.9);
      const m = measure(tuned(v, full)); expect(m.top / a.top).toBeLessThan(1.12); expect(m.sprint / a.sprint).toBeGreaterThan(0.7); }
    expect(measure(tuned(vehicleOf('lada'), full)).sprint).toBeGreaterThan(measure(tuned(vehicleOf('gt63'), STOCK)).sprint);   // an upgraded LADA is still a LADA
  });
});
describe('economy', () => {
  it('prices rise with the level and with the car, and end at the top', () => { for (const v of VEHICLES) for (const p of PARTS) { for (let l = 1; l < MAX_LEVEL; l++) expect(price(v, p, l)!).toBeGreaterThan(price(v, p, l - 1)! * 1.4); expect(price(v, p, MAX_LEVEL)).toBeNull(); } expect(price(vehicleOf('lfa'), 'engine', 0)!).toBeGreaterThan(price(vehicleOf('lada'), 'engine', 0)!); });
  it('a new player can buy something at once, and a full set takes 100 to 260 km of driving', () => { for (const v of VEHICLES) { for (const p of PARTS) expect(price(v, p, 0)!).toBeLessThan(START_COINS); let s = 0; for (const p of PARTS) for (let l = 0; l < MAX_LEVEL; l++) s += price(v, p, l)!; expect(s / PER_KM).toBeGreaterThan(100); expect(s / PER_KM).toBeLessThan(260); } });
  it('buying takes the price once, for one car only, and never goes below zero', () => {
    const v = vehicleOf('e60'), a = newCareer(), p = price(v, 'engine', 0)!, b = buy(a, v, 'engine')!; expect(b.coins).toBe(START_COINS - p); expect(levelsOf(b, 'e60')).toEqual({ ...STOCK, engine: 1 }); expect(levelsOf(b, 'lada')).toEqual(STOCK); expect(a).toEqual(newCareer()); expect(STOCK.engine).toBe(0);
    expect(buy({ ...a, coins: p - 1 }, v, 'engine')).toBeNull(); expect(buy({ ...a, coins: p }, v, 'engine')!.coins).toBe(0); expect(buy({ coins: 1e6, upgrades: { e60: full } }, v, 'tires')).toBeNull();
  });
  it('saved data survives a round trip, and damaged data is repaired', () => {
    const c: Career = { coins: 77, upgrades: { e60: { ...STOCK, tires: 3 } } }; expect(cleanCareer(JSON.parse(JSON.stringify(c)))).toEqual(c); for (const bad of [undefined, null, 'x', 5]) expect(cleanCareer(bad)).toEqual(newCareer());
    expect(cleanCareer({ coins: -5, upgrades: { gone: { engine: 2 }, lada: { engine: 99, brakes: -1, tires: 1.5, handling: '3' }, eqs: 7 } })).toEqual({ coins: START_COINS, upgrades: { lada: { ...STOCK, engine: MAX_LEVEL } } }); expect(cleanCareer({ coins: NaN }).coins).toBe(START_COINS); expect(cleanCareer({ coins: 0 }).coins).toBe(0);
  });
});
