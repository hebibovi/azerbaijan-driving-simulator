import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CHUNK } from '../src/core/geo';
import { SPEC } from '../src/vehicle/physics';
import { VEHICLES, vehicleOf } from '../src/vehicle/registry';
import { burn, burnRate, cleanGarage, condition, fresh, type Garage, hurt, PACE, peakPower, pour, PRICE, quote, repair, rescue, RESCUE, START_MONEY, stateOf, worn } from '../src/vehicle/service';
import { buildChunk } from '../src/world/mesher';
import { decodePack, Far, packFor, type Manifest } from '../src/world/pack';
import { fromSite, inService, nearestStation, onPad, STATIONS, stationsNear, toSite } from '../src/world/stations';
const e60 = vehicleOf('e60'), lada = vehicleOf('lada'), eqs = vehicleOf('eqs'), garage = (money = 200): Garage => ({ money, cars: {} });
/** Throttle that holds a steady speed on a level road, then litres per 100 km without PACE. */
const per100 = (v: typeof e60, kmh: number) => { const s = kmh / 3.6, T = v.handling, need = (SPEC.roll + SPEC.drag * s * s) / (T.engine * (1 - (s / T.top) ** 1.6)); return (burnRate(v, s, need) / kmh) * 100; };

describe('fuel', () => {
  it('every car has its own tank and starts full', () => { for (const v of VEHICLES) expect(fresh(v).fuel).toBe(v.fuel.capacity); expect(new Set(VEHICLES.map((v) => v.fuel.capacity)).size).toBeGreaterThan(8); for (const v of VEHICLES) expect(v.fuel.type === 'electric').toBe(v.fuel.unit === 'kWh'); });
  it('cruising uses a believable amount for the car', () => { expect(peakPower(e60)).toBeGreaterThan(150); expect(peakPower(e60)).toBeLessThan(250); for (const v of VEHICLES) { const l = per100(v, 70); if (v.fuel.unit === 'L') { expect(l, v.id).toBeGreaterThan(4); expect(l, v.id).toBeLessThan(22); } else { expect(l, v.id).toBeGreaterThan(12); expect(l, v.id).toBeLessThan(45); } } });
  it('grows with speed, throttle and engine', () => { expect(per100(e60, 130)).toBeGreaterThan(per100(e60, 70) * 1.25); expect(burnRate(e60, 20, 1)).toBeGreaterThan(burnRate(e60, 20, 0.3)); expect(burnRate(e60, 0, 0)).toBeGreaterThan(0); expect(burnRate(vehicleOf('gt63'), 20, 1)).toBeGreaterThan(burnRate(e60, 20, 1)); expect(burnRate(e60, 20, 1)).toBeGreaterThan(burnRate(lada, 20, 1)); });
  it('burning is the same for any frame rate and stops at empty', () => { const a = fresh(e60), b = fresh(e60); for (let i = 0; i < 600; i++) burn(a, e60, 20, 0.5, 1 / 60); for (let i = 0; i < 100; i++) burn(b, e60, 20, 0.5, 0.1); expect(a.fuel).toBeCloseTo(b.fuel, 6); expect(70 - a.fuel).toBeCloseTo((burnRate(e60, 20, 0.5) * PACE * 10) / 3600, 6); burn(a, e60, 50, 1, 1e6); expect(a.fuel).toBe(0); });
  it('filling stops at a full tank or an empty purse, and costs the price of that fuel', () => {
    const g = garage(), c = stateOf(g, e60); c.fuel = 50; expect(pour(g, e60, 5)).toBe(5); expect(g.money).toBeCloseTo(200 - 5 * PRICE.ai95); expect(pour(g, e60, 999)).toBeCloseTo(15); expect(c.fuel).toBe(70); expect(pour(g, e60, 5)).toBe(0);
    const p = garage(8); stateOf(p, e60).fuel = 10; expect(pour(p, e60, 999)).toBeCloseTo(5); expect(p.money).toBeCloseTo(0); expect(pour(p, e60, 9)).toBeCloseTo(0); const q = garage(); stateOf(q, eqs).fuel = 0; pour(q, eqs, 10); expect(q.money).toBeCloseTo(200 - 10 * PRICE.electric);
  });
  it('a stranded car always gets going, even without money', () => { const g = garage(3), c = stateOf(g, e60); expect(rescue(g, e60)).toBe(false); c.fuel = 0; expect(rescue(g, e60)).toBe(true); expect(c.fuel).toBeCloseTo(70 * RESCUE.share); expect(g.money).toBe(0); c.fuel = 0; expect(rescue(g, e60)).toBe(true); });
});
describe('condition and repair', () => {
  it('small knocks leave no mark, hard ones hurt the part they hit', () => {
    const c = fresh(e60); expect(hurt(c, 2.9, 'front')).toBe(false); expect(hurt(c, 5, 'down')).toBe(false); expect(condition(c)).toBe(1); hurt(c, 14, 'front'); expect(c.body).toBeCloseTo(0.746, 2); expect(c.engine).toBeLessThan(1); expect(c.chassis).toBe(1);
    const s = fresh(e60); hurt(s, 14, 'side'); expect(s.engine).toBe(1); expect(s.chassis).toBeLessThan(1); const r = fresh(e60); hurt(r, 14, 'rear'); expect([r.engine, r.chassis]).toEqual([1, 1]); for (let i = 0; i < 99; i++) hurt(c, 40, 'front'); expect(c.body).toBe(0);
  });
  it('wear costs speed and grip but the car still drives; a sound car is unchanged', () => { expect(worn(e60.handling, fresh(e60))).toEqual({ ...e60.handling }); const w = worn(e60.handling, { fuel: 1, body: 0, engine: 0, chassis: 0 }); expect(w.engine).toBeCloseTo(SPEC.engine * 0.55); expect(w.top).toBeLessThan(SPEC.top); expect(w.grip).toBeLessThan(SPEC.grip); expect(w.engine).toBeGreaterThan(3); });
  it('the bill adds up per part, and full repair needs the full sum', () => {
    const g = garage(), c = stateOf(g, e60); expect(quote(e60, c).total).toBe(0); expect(repair(g, e60)).toBe(false); c.body = 0.5; c.engine = 0.8; const q = quote(e60, c); expect(q.body).toBe(30); expect(q.engine).toBe(18); expect(q.chassis).toBe(0); expect(q.total).toBe(48); expect(quote(vehicleOf('gt63'), c).total).toBeGreaterThan(q.total); expect(quote(lada, c).total).toBeLessThan(q.total);
    g.money = 47; expect(repair(g, e60)).toBe(false); expect(c.body).toBe(0.5); g.money = 50; expect(repair(g, e60)).toBe(true); expect(g.money).toBe(2); expect(condition(c)).toBe(1);
  });
  it('saved data survives a round trip and nonsense is replaced', () => {
    const g = garage(77.5); Object.assign(stateOf(g, e60), { fuel: 12.5, body: 0.4 }); expect(cleanGarage(structuredClone(g))).toEqual(g); expect(cleanGarage(undefined)).toEqual({ money: START_MONEY, cars: {} }); expect(cleanGarage({ money: 'x', cars: { e60: { fuel: 900, body: -4, engine: NaN }, ghost: {}, lada: 3 } })).toEqual({ money: START_MONEY, cars: { e60: { fuel: 70, body: 0, engine: 1, chassis: 1 } } });
  });
});
describe('stations', () => {
  const real = STATIONS.filter((s) => s.brand);
  it('only chain-listed filling stations count as real; repair stations are all made for the game', () => { expect(real.length).toBeGreaterThan(100); expect(new Set(real.map((s) => s.brand))).toEqual(new Set(['Azpetrol', 'LUKOIL'])); expect(real.every((s) => s.kind === 'fuel' && s.offset <= 150)).toBe(true); expect(STATIONS.filter((s) => s.kind === 'repair').every((s) => !s.brand)).toBe(true); });
  it('site coordinates turn both ways, and lookup finds the closest', () => { const s = STATIONS[5], [x, z] = fromSite(s, 4, 9), [a, b] = toSite(s, x, z); expect(a).toBeCloseTo(4); expect(b).toBeCloseTo(9); expect(onPad(s, x, z)).toBe(true); expect(inService(s, x, z)).toBe(true); expect(inService(s, ...fromSite(s, 0, -4))).toBe(false); expect(nearestStation('fuel', s.x, s.z)).toBe(s); expect(stationsNear(s.x, s.z, 50)).toContain(s); });
  it('sites do not overlap', () => { for (const s of STATIONS) expect(stationsNear(s.x, s.z, 40).length, String(s.id)).toBe(1); });
  it('stand next to a road, clear of buildings, trees and lamps', () => {
    const D = 'public/data/', man: Manifest = JSON.parse(readFileSync(D + 'manifest.json', 'utf8')), far = new Far(gunzipSync(readFileSync(D + 'far.bin')), man.far);
    for (const s of STATIONS.filter((_, i) => i % 16 === 0)) { const [mx, mz] = fromSite(s, 0, 11), cx = Math.floor(mx / CHUNK), cz = Math.floor(mz / CHUNK), f = packFor(man, cx, cz)!, pack = decodePack(gunzipSync(readFileSync(`${D}packs/${f.name}.bin`)), f.region, f.pi, f.pj), m = buildChunk({ pack, far, cx, cz, neighbour: (a, b) => pack.chunks.get(a + ',' + b) }, { lod: 0, trees: 0.6, lamps: true, texN: 64 }), on = (x: number, z: number) => onPad(s, x + cx * CHUNK, z + cz * CHUNK);
      for (let i = 0; i < m.trees.length; i += 5) expect(on(m.trees[i], m.trees[i + 2]), 'tree ' + s.id).toBe(false); for (let i = 0; i < m.lamps.length; i += 4) expect(on(m.lamps[i], m.lamps[i + 2]), 'lamp ' + s.id).toBe(false); for (let i = 0; i < m.phys.edges.length; i += 5) expect(on((m.phys.edges[i] + m.phys.edges[i + 2]) / 2, (m.phys.edges[i + 1] + m.phys.edges[i + 3]) / 2), 'wall ' + s.id).toBe(false);
      let d = Infinity; for (const r of m.phys.roads) for (let i = 0; i + 3 < r.pts.length; i += 2) for (let k = 0; k <= 1; k += 0.05) d = Math.min(d, Math.hypot(r.pts[i] + (r.pts[i + 2] - r.pts[i]) * k + cx * CHUNK - s.x, r.pts[i + 1] + (r.pts[i + 3] - r.pts[i + 1]) * k + cz * CHUNK - s.z)); if (Math.floor(s.x / CHUNK) === cx && Math.floor(s.z / CHUNK) === cz) expect(d, 'road ' + s.id).toBeLessThan(16); }
  }, 30000);
});
