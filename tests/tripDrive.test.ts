import { describe, expect, it } from 'vitest';
import { roadWidth } from '../src/core/geo';
import { Follower } from '../src/game/autopilot';
import { CITY_IDS } from '../src/trip/cities';
import { fuelFor, newTrip, pointOf, share, step } from '../src/trip/trip';
import { Car, DT } from '../src/vehicle/physics';
import { vehicleOf } from '../src/vehicle/registry';
import { burn, fresh, TRIP_PACE } from '../src/vehicle/service';
import { country, Strip } from './fixtures/cruise';
import { far } from './fixtures/pupil';

const e60 = vehicleOf('e60'), height = (x: number, z: number) => far.at(x, z), route = (a: (typeof CITY_IDS)[number], b: (typeof CITY_IDS)[number]) => country().route(...pointOf(a), ...pointOf(b))!;
/** Speed the arrival time counts with at this point of the route. */
const pace = (f: Follower, when: Float32Array) => { const i = f.i, t = when[i + 1] - when[i]; return t > 0 ? (f.cum[i + 1] - f.cum[i]) / t : 12; };
describe('whole trips on the real map, with the real car', () => {
  for (const [a, b] of [['sumqayit', 'baku'], ['quba', 'qusar'], ['qusar', 'quba']] as const) it(`${a} to ${b}`, () => {
    const r = route(a, b), need = fuelFor(e60, r, height), W = new Strip(1), t = newTrip(a, b, r, need), f = new Follower(r.pts), tank = fresh(e60), car = new Car(W.ground, (x, z) => W.ground.nearestRoad(x, z, 9, undefined, (q) => roadWidth(q.cls, q.oneway, q.link) / 2)?.dist ?? 9); f.reach = 60; W.move(t.at[0], t.at[1]); car.power = e60.handling; car.place(...t.at); let n = 0, off = 0, c = f.drive(car, 0), over = false;
    while (!over && ++n < 60 * r.time * 3) { W.move(car.s.x, car.s.z); f.update(car.s.x, car.s.z); off = Math.max(off, f.off); if (n % 2) c = f.drive(car, pace(f, r.when)); car.update(DT, c); burn(tank, e60, car.speed, c.throttle, DT, TRIP_PACE); t.left = f.length - f.s; over = step(t, car.s.x, car.s.z, car.speed, DT); }
    const used = 70 - tank.fuel; console.log(a, b, 'km', (t.m / 1000).toFixed(1), 'of', (r.length / 1000).toFixed(1), 'min', (t.s / 60).toFixed(1), 'of', (r.time / 60).toFixed(1), 'fuel', used.toFixed(2), 'of', need.toFixed(2), 'off', off.toFixed(1)); expect(over).toBe(true); expect(off).toBeLessThan(15); expect(Math.abs(t.m / r.length - 1)).toBeLessThan(0.02); expect(share(t)).toBeGreaterThan(0.98); expect(t.s / r.time).toBeGreaterThan(0.85); expect(t.s / r.time).toBeLessThan(1.35); expect(used / need).toBeGreaterThan(0.75); expect(used / need).toBeLessThan(1.3);
  }, 240000);
});
