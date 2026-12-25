import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CHUNK } from '../src/core/geo';
import { Car, type Controls, SPEC } from '../src/vehicle/physics';
import type { Ground, Hit } from '../src/world/ground';
import { VEHICLES, vehicleOf } from '../src/vehicle/registry';
import { burn, burnRate, cleanFleet, condition, fresh, type Fleet, hurt, land, PACE, PARTS, type Zones, peakPower, pour, PRICE, quote, repair, rescue, RESCUE, stateOf, worn } from '../src/vehicle/service';
import { STOCK, tuned } from '../src/vehicle/upgrades';
import { buildChunk } from '../src/world/mesher';
import { decodePack, Far, packFor, type Manifest } from '../src/world/pack';
import { fromSite, inService, nearestStation, onPad, STATIONS, stationsNear, toSite } from '../src/world/stations';
const e60 = vehicleOf('e60'), lada = vehicleOf('lada'), eqs = vehicleOf('eqs'), garage = (): Fleet => ({});
/** Throttle that holds a steady speed on a level road, then litres per 100 km without PACE. */
const per100 = (v: typeof e60, kmh: number) => { const s = kmh / 3.6, T = v.handling, need = (SPEC.roll + SPEC.drag * s * s) / (T.engine * (1 - (s / T.top) ** 1.6)); return (burnRate(v, s, need) / kmh) * 100; };

const KEY = (o: Partial<Controls>): Controls => ({ throttle: 0, brake: 0, steer: 0, hand: false, ...o });
/** Level ground, with one endless wall `d` metres from the start point if asked for; n points from the wall to the car. */
const road = (w: { nx: number; nz: number; d: number } | null = null) => ({ height: () => 0, walls: (x: number, z: number, r: number, _y: number, out: Hit[]) => { out.length = 0; if (w) { const gap = x * w.nx + z * w.nz + w.d; if (gap < r) out.push({ nx: w.nx, nz: w.nz, depth: r - gap } as Hit); } return out; } }) as unknown as Ground;

describe('fuel', () => {
  it('every car has its own tank and starts full', () => { for (const v of VEHICLES) expect(fresh(v).fuel).toBe(v.fuel.capacity); expect(new Set(VEHICLES.map((v) => v.fuel.capacity)).size).toBeGreaterThan(8); for (const v of VEHICLES) expect(v.fuel.type === 'electric').toBe(v.fuel.unit === 'kWh'); });
  it('cruising uses a believable amount for the car', () => { expect(peakPower(e60)).toBeGreaterThan(150); expect(peakPower(e60)).toBeLessThan(250); for (const v of VEHICLES) { const l = per100(v, 70); if (v.fuel.unit === 'L') { expect(l, v.id).toBeGreaterThan(4); expect(l, v.id).toBeLessThan(22); } else { expect(l, v.id).toBeGreaterThan(12); expect(l, v.id).toBeLessThan(45); } } });
  it('grows with speed, throttle and engine', () => { expect(per100(e60, 130)).toBeGreaterThan(per100(e60, 70) * 1.25); expect(burnRate(e60, 20, 1)).toBeGreaterThan(burnRate(e60, 20, 0.3)); expect(burnRate(e60, 0, 0)).toBeGreaterThan(0); expect(burnRate(vehicleOf('gt63'), 20, 1)).toBeGreaterThan(burnRate(e60, 20, 1)); expect(burnRate(e60, 20, 1)).toBeGreaterThan(burnRate(lada, 20, 1)); });
  it('burning is the same for any frame rate and stops at empty', () => { const a = fresh(e60), b = fresh(e60); for (let i = 0; i < 600; i++) burn(a, e60, 20, 0.5, 1 / 60); for (let i = 0; i < 100; i++) burn(b, e60, 20, 0.5, 0.1); expect(a.fuel).toBeCloseTo(b.fuel, 6); expect(70 - a.fuel).toBeCloseTo((burnRate(e60, 20, 0.5) * PACE * 10) / 3600, 6); burn(a, e60, 50, 1, 1e6); expect(a.fuel).toBe(0); });
  it('a tuned engine burns more', () => { const hot = { ...e60, handling: tuned(e60, { ...STOCK, engine: 4 }) }; expect(burnRate(hot, 20, 1)).toBeGreaterThan(burnRate(e60, 20, 1) * 1.15); });
  it('filling stops at a full tank or an empty purse', () => {
    const g = garage(), c = stateOf(g, e60); c.fuel = 50; expect(pour(g, e60, 5, 999)).toBe(5); expect(pour(g, e60, 999, 999)).toBeCloseTo(15); expect(c.fuel).toBe(70); expect(pour(g, e60, 5, 999)).toBe(0);
    c.fuel = 10; expect(pour(g, e60, 999, 80)).toBeCloseTo(80 / PRICE.ai95); expect(pour(g, e60, 9, 0)).toBe(0); stateOf(g, eqs).fuel = 0; expect(pour(g, eqs, 10, 40)).toBeCloseTo(40 / PRICE.electric);
  });
  it('a stranded car always gets going', () => { const g = garage(), c = stateOf(g, e60); expect(rescue(g, e60)).toBe(false); c.fuel = 0; expect(rescue(g, e60)).toBe(true); expect(c.fuel).toBeCloseTo(70 * RESCUE.share); });
});
describe('condition and repair', () => {
  it('damage grows with speed and lands on the zone that was hit', () => {
    const c = fresh(e60); expect(hurt(c, 2.9, -1, 0)).toBe(false); expect(land(c, 5)).toBe(false); expect(condition(c)).toBe(1); hurt(c, 14, -1, 0); expect(c.front).toBeCloseTo(0.685, 2); expect([c.rear, c.left, c.right, c.wheels]).toEqual([1, 1, 1, 1]);
    const at = (v: number) => { const q = fresh(e60); hurt(q, v, -1, 0); return 1 - q.front; }; expect(at(5)).toBeLessThan(0.02); expect(at(20)).toBeGreaterThan(at(10) * 4); expect(at(28)).toBe(1); for (let i = 0; i < 99; i++) hurt(c, 40, -1, 0); expect(c.front).toBe(0);
    const w = fresh(e60); land(w, 10); expect(w.wheels).toBeCloseTo(0.9); expect(w.front).toBe(1);
  });
  it('each zone costs its own part of the handling; a sound car is unchanged and a wreck still drives', () => {
    const T = e60.handling, w = (o: object) => worn(T, { ...fresh(e60), ...o }); expect(w({})).toEqual({ ...T }); expect(w({ front: 0 }).engine).toBeCloseTo(T.engine * 0.6); expect(w({ front: 0 }).grip).toBe(T.grip); expect(w({ wheels: 0 }).grip).toBeCloseTo(T.grip * 0.82); expect(w({ wheels: 0 }).maxSteer).toBeLessThan(T.maxSteer); expect(w({ wheels: 0 }).engine).toBe(T.engine);
    expect(w({ left: 0 }).pull).toBeLessThan(0); expect(w({ right: 0 }).pull).toBeGreaterThan(0); expect(w({ rear: 0 }).brake).toBeLessThan(T.brake); for (const v of VEHICLES) { const c = new Car(road()); c.power = worn(v.handling, { front: 0, rear: 0, left: 0, right: 0, wheels: 0 }); c.place(0, 0, 0); for (let k = 0; k < 600; k++) c.step(KEY({ throttle: 1 })); expect(c.speed * 3.6, v.id).toBeGreaterThan(45); }
  });
  it('a damaged side pulls the car that way, and a little counter-steering holds it', () => {
    const run = (o: object, steer = 0) => { const c = new Car(road()); c.power = worn(e60.handling, { ...fresh(e60), ...o }); c.place(0, 0, 0); c.s.vz = -15; for (let k = 0; k < 180; k++) c.step(KEY({ throttle: 0.3, steer })); return c.s.x; };
    expect(run({})).toBeCloseTo(0, 6); expect(run({ left: 0.3 })).toBeLessThan(-0.5); expect(run({ right: 0.3 })).toBeGreaterThan(0.5); expect(Math.abs(run({ left: 0.3 }, 0.07))).toBeLessThan(0.1);
  });
  it('the bill adds up per part, and full repair needs the full sum', () => {
    const g = garage(), c = stateOf(g, e60); expect(quote(e60, c).total).toBe(0); expect(repair(g, e60, 999)).toBe(0); c.front = 0.5; c.wheels = 0.8; const q = quote(e60, c); expect(q).toEqual({ front: 350, rear: 0, left: 0, right: 0, wheels: 80, total: 430 }); expect(quote(vehicleOf('gt63'), c).total).toBeGreaterThan(q.total); expect(quote(lada, c).total).toBeLessThan(q.total);
    expect(repair(g, e60, 429)).toBe(0); expect(c.front).toBe(0.5); expect(repair(g, e60, 430)).toBe(430); expect(condition(c)).toBe(1);
  });
  it('saved data survives a round trip and nonsense is replaced', () => {
    const g = garage(); Object.assign(stateOf(g, e60), { fuel: 12.5, front: 0.4, wheels: 0 }); expect(cleanFleet(structuredClone(g))).toEqual(g); expect(cleanFleet(undefined)).toEqual({}); expect(cleanFleet({ e60: { fuel: 900, front: -4, rear: NaN }, ghost: {}, lada: 3 })).toEqual({ e60: { ...fresh(e60), front: 0 } });
    expect(cleanFleet({ e60: { fuel: 30, body: 0.7, engine: 0.6, chassis: 0.5 } })).toEqual({ e60: { ...fresh(e60), fuel: 30, front: 0.6, wheels: 0.5 } });   // the format before damage had zones
  });
});
describe('collisions, driven through the real car physics', () => {
  /** Runs a car for some seconds and returns what the crash did to it. */
  const crash = (set: (c: Car) => void, wall: Parameters<typeof road>[0] = null, k = KEY({}), t = 2, mid?: (c: Car) => void) => { const c = new Car(road(wall)), z: Zones = fresh(e60); c.onHit = (v, a, s) => void hurt(z, v, a, s); c.onLand = (v) => void land(z, v); c.place(0, 0, 0); set(c); for (let i = 0; i < t * 60; i++) { mid?.(c); c.step(k); } return z; };
  const north = (d: number) => ({ nx: 0, nz: 1, d }), only = (z: Zones, ...hit: (keyof Zones)[]) => { for (const p of PARTS) if (hit.includes(p)) expect(z[p], p).toBeLessThan(1); else expect(z[p], p).toBe(1); };
  it('head-on into a wall: front only, and faster is worse', () => { const a = crash((c) => { c.s.vz = -8; }, north(8)), b = crash((c) => { c.s.vz = -18; }, north(8)); only(a, 'front'); only(b, 'front'); expect(b.front).toBeLessThan(a.front - 0.2); });
  it('reversing into a wall: rear only', () => only(crash((c) => { c.s.vz = 9; }, { nx: 0, nz: -1, d: 8 }), 'rear'));
  it('sliding sideways into a wall: that side and the wheels', () => { only(crash((c) => { c.s.vx = 12; }, { nx: -1, nz: 0, d: 1.2 }), 'right', 'wheels'); only(crash((c) => { c.s.vx = -12; }, { nx: 1, nz: 0, d: 1.2 }), 'left', 'wheels'); });
  it('a corner at an angle is shared by the front and the side', () => { const z = crash((c) => { c.s.yaw = Math.PI / 4; c.s.vx = 13; c.s.vz = -13; }, north(6), KEY({}), 0.6); expect(z.front).toBeLessThan(1); expect(z.left).toBeLessThan(1); expect(z.right).toBe(1); expect(z.rear).toBe(1); });
  it('parking touch and scraping along a wall leave no mark, nor does pushing against it', () => { only(crash((c) => { c.s.vz = -2; }, north(4))); only(crash((c) => { c.s.yaw = 0.05; c.s.vx = 0.05 * 22; c.s.vz = -22; }, { nx: -1, nz: 0, d: 2 })); only(crash(() => {}, north(1.5), KEY({ throttle: 1 }), 5)); });
  it('another car takes part of the blow, and being hit from behind damages the rear', () => {
    const car = (z: number, vz: number) => ({ x: 0, z, y: 0, vx: 0, vz, r: 1.15 }), wall = crash((c) => { c.s.vz = -14; }, north(8)), parked = crash((c) => { c.s.vz = -14; c.obstacles = [car(-9, 0)]; }); only(parked, 'front'); expect(parked.front).toBeGreaterThan(wall.front);
    only(crash((c) => { c.obstacles = [car(9, -14)]; }, null, KEY({}), 1.5, (c) => { c.obstacles[0].z += c.obstacles[0].vz / 60; if (Math.hypot(c.s.vx, c.s.vz) > 1) c.obstacles[0].vz = 0; }), 'rear'); const same = crash((c) => { c.s.vz = -15; c.obstacles = [car(-5, -13)]; }, null, KEY({ throttle: 0.3 }), 1, (c) => { c.obstacles[0].z -= 13 / 60; }); only(same);
  });
  it('a high fall hurts the wheels, a hop does not', () => { only(crash((c) => { c.s.y = 6; c.s.grounded = false; }), 'wheels'); only(crash((c) => { c.s.y = 0.6; c.s.grounded = false; })); });
});
describe('stations', () => {
  const real = STATIONS.filter((s) => s.brand);
  it('only chain-listed filling stations count as real; repair stations are all made for the game', () => { expect(real.length).toBeGreaterThan(100); expect(new Set(real.map((s) => s.brand))).toEqual(new Set(['Azpetrol', 'LUKOIL'])); expect(real.every((s) => s.kind === 'fuel' && s.offset <= 150)).toBe(true); expect(STATIONS.filter((s) => s.kind === 'repair').every((s) => !s.brand)).toBe(true); });
  it('site coordinates turn both ways, and lookup finds the closest', () => { const s = STATIONS[5], [x, z] = fromSite(s, 4, 9), [a, b] = toSite(s, x, z); expect(a).toBeCloseTo(4); expect(b).toBeCloseTo(9); expect(onPad(s, x, z)).toBe(true); expect(inService(s, x, z)).toBe(true); expect(inService(s, ...fromSite(s, 0, -4))).toBe(false); expect(nearestStation('fuel', s.x, s.z)).toBe(s); expect(stationsNear(s.x, s.z, 50)).toContain(s); });
  it('sites do not overlap', () => { for (const s of STATIONS) expect(stationsNear(s.x, s.z, 40).length, String(s.id)).toBe(1); });
  it('stand next to a road, clear of buildings, trees and lamps', () => {
    const D = 'public/data/', man: Manifest = JSON.parse(readFileSync(D + 'manifest.json', 'utf8')), far = new Far(gunzipSync(readFileSync(D + 'far.bin')), man.far);
    for (const s of STATIONS.filter((_, i) => i % 16 === 0)) { const [mx, mz] = fromSite(s, 0, 11), cx = Math.floor(mx / CHUNK), cz = Math.floor(mz / CHUNK), f = packFor(man, cx, cz)!, pack = decodePack(gunzipSync(readFileSync(`${D}packs/${f.name}.bin`)), f.region, f.pi, f.pj), m = buildChunk({ pack, far, cx, cz, neighbour: (a, b) => pack.chunks.get(a + ',' + b) }, { lod: 0, trees: 0.6, lamps: true, texN: 64 }), on = (x: number, z: number) => onPad(s, x + cx * CHUNK, z + cz * CHUNK);
      for (let i = 0; i < m.trees.length; i += 5) expect(on(m.trees[i], m.trees[i + 2]), 'tree ' + s.id).toBe(false); for (let i = 0; i < m.props.length; i += 7) expect(on(m.props[i + 1], m.props[i + 3]), 'lamp ' + s.id).toBe(false); for (let i = 0; i < m.phys.edges.length; i += 5) expect(on((m.phys.edges[i] + m.phys.edges[i + 2]) / 2, (m.phys.edges[i + 1] + m.phys.edges[i + 3]) / 2), 'wall ' + s.id).toBe(false);
      let d = Infinity; for (const r of m.phys.roads) for (let i = 0; i + 3 < r.pts.length; i += 2) for (let k = 0; k <= 1; k += 0.05) d = Math.min(d, Math.hypot(r.pts[i] + (r.pts[i + 2] - r.pts[i]) * k + cx * CHUNK - s.x, r.pts[i + 1] + (r.pts[i + 3] - r.pts[i + 1]) * k + cz * CHUNK - s.z)); if (Math.floor(s.x / CHUNK) === cx && Math.floor(s.z / CHUNK) === cz) expect(d, 'road ' + s.id).toBeLessThan(16); }
  }, 30000);
});
