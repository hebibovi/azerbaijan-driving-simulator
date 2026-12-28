import { describe, expect, it } from 'vitest';
import { PROFILES } from '../src/core/config';
import { Car, type Controls, DT } from '../src/vehicle/physics';
import { Signals } from '../src/vehicle/signals';
import { type Kind, KINDS, SNOW_LINE, snowShare, Weather, type WeatherMode } from '../src/world/weather';
const BAKU = -15, SHEKI = 581, run = (w: Weather, s: number, m: WeatherMode, y = BAKU, each?: () => void) => { for (let i = 0; i < s * 20; i++) { w.update(0.05, m, y); each?.(); } };
const rng = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const at = (k: Kind, y = BAKU) => { const w = new Weather(rng(3)); w.snap(k, y); return w; };
const flat = { height: () => 0, walls: (_x: number, _z: number, _r: number, _y: number, out: unknown[]) => { out.length = 0; return out; } } as never;
const C = (o: Partial<Controls> = {}): Controls => ({ throttle: 0, brake: 0, steer: 0, hand: false, ...o });
const car = (w: Weather, v = 0) => { const c = new Car(flat); c.place(0, 0, 0); c.s.vz = -v; return { c, step: (k: Controls) => { c.mu = w.grip(c.speed); c.step(k); } }; };

describe('weather changes', () => {
  it('clouds gather before the first drop and stay until the last', () => {
    const w = new Weather(rng(1)); let first = 0, t = 0; run(w, 60, 'rain', BAKU, () => { t += 0.05; if (w.fall > 0) { first ||= t; expect(w.cloud).toBeGreaterThan(0.69); } }); expect(first).toBeGreaterThan(5); expect(first).toBeLessThan(10); expect([w.cloud, w.fall, w.now]).toEqual([1, 1, 'rain']); expect(w.wet).toBe(1);
    run(w, 90, 'sunny', BAKU, () => { if (w.fall > 0.2) expect(w.cloud).toBeGreaterThan(0.85); }); expect([w.cloud, w.fall, w.fog, w.now]).toEqual([0, 0, 0, 'sunny']);
  });
  it('no pair of kinds ever jumps', () => {
    const bad = new Set<string>();   // one check at the end: half a million expects took over 5 s on a slow machine
    for (const a of KINDS) for (const b of KINDS) for (const y of [BAKU, SHEKI]) { const w = at(a, y), v = () => [w.cloud, w.fall, w.fog, w.wet, w.cover, w.grip(20), w.haze * 60]; let p = v(); run(w, 60, b, y, () => { const n = v(); for (let i = 0; i < n.length; i++) if (!(Math.abs(n[i] - p[i]) < 0.02)) bad.add(`${a}-${b} ${i} ${Math.abs(n[i] - p[i])}`); p = n; }); } expect([...bad]).toEqual([]);
  });
  it('rain turns into snow and back without stopping', () => { const w = at('rain', SHEKI); run(w, 12, 'snow', SHEKI); expect([w.now, w.share]).toEqual(['snow', 1]); run(w, 12, 'rain', SHEKI); expect([w.now, w.share]).toEqual(['rain', 0]); });
  it('the road gets wet while it rains and dries slowly afterwards', () => { const w = at('sunny'); run(w, 20, 'rain'); expect(w.wet).toBeGreaterThan(0.2); expect(w.wet).toBeLessThan(1); run(w, 40, 'rain'); expect(w.wet).toBe(1); run(w, 30, 'sunny'); expect(w.fall).toBe(0); expect(w.wet).toBeGreaterThan(0.5); run(w, 100, 'sunny'); expect(w.wet).toBe(0); });
  it('snow falls and lies only where it is high enough', () => {
    expect(snowShare(SNOW_LINE[0])).toBe(0); expect(snowShare(SNOW_LINE[1])).toBe(1); const low = at('snow', BAKU), high = at('snow', SHEKI); expect([low.now, low.snow, low.rain]).toEqual(['rain', 0, 1]); expect([high.now, high.snow, high.rain]).toEqual(['snow', 1, 0]); expect(low.grip()).toBeCloseTo(at('rain').grip()); expect(high.grip()).toBeLessThan(0.45);
    run(high, 5, 'snow', BAKU); expect(high.now).toBe('rain'); expect(high.grip()).toBeGreaterThan(0.7);   // down the valley
  });
  it('by itself it visits every kind, holds each for minutes, never snows by the sea and always does in the mountains', () => {
    for (const [y, seen] of [[BAKU, ['wet', 'sunny', 'cloudy', 'rain', 'fog']], [SHEKI, ['wet', 'sunny', 'cloudy', 'snow', 'fog']]] as const) { const w = new Weather(rng(9)), got = new Set<string>(); let k = w.kind, held = 0, least = 1e9; for (let i = 0; i < 6 * 3600 * 4; i++) { w.update(0.25, 'auto', y); got.add(w.kind); held += 0.25; if (w.kind !== k) { k = w.kind; least = Math.min(least, held); held = 0; } } expect([...got].sort()).toEqual([...seen].sort()); expect(least).toBeGreaterThan(149); }
  });
  it('waits while the game is paused', () => { const w = new Weather(rng(2)); for (let i = 0; i < 9999; i++) w.update(1, 'auto', BAKU, true); expect(w.kind).toBe('wet'); });
  it('fog cuts the sight to about 200 m, rain and snow less, clouds hardly', () => { const see = (k: Kind, y = BAKU) => 3 / (0.00058 + at(k, y).haze); expect(see('fog')).toBeGreaterThan(150); expect(see('fog')).toBeLessThan(260); expect(see('snow', SHEKI)).toBeLessThan(700); expect(see('rain')).toBeLessThan(1500); expect(see('cloudy')).toBeGreaterThan(4000); expect(see('sunny')).toBeGreaterThan(see('cloudy')); });
});
describe('driving in the weather', () => {
  const stop = (k: Kind, y = BAKU) => { const { c, step } = car(at(k, y), 25); let n = 0; while (c.speed > 0.05 && n++ < 3000) step(C({ brake: 1 })); return -c.s.z; };
  it('braking takes longer on a wet road and much longer on snow', () => { const dry = stop('sunny'), wet = stop('rain'), snow = stop('snow', SHEKI); console.log('stop from 90 km/h', dry.toFixed(0), wet.toFixed(0), snow.toFixed(0)); expect(wet / dry).toBeGreaterThan(1.2); expect(wet / dry).toBeLessThan(1.5); expect(snow / dry).toBeGreaterThan(1.9); expect(snow / dry).toBeLessThan(2.8); expect(stop('fog')).toBeCloseTo(dry); expect(stop('cloudy')).toBeCloseTo(dry); });
  it('a corner is wider and the start slower, but the car still climbs a hill', () => {
    const turn = (k: Kind, y = BAKU) => { const { c, step } = car(at(k, y), 20); for (let i = 0; i < 90; i++) step(C({ steer: 1, throttle: 0.4 })); return c.s.yaw; }, go = (k: Kind, y = BAKU) => { const { c, step } = car(at(k, y)); for (let i = 0; i < 3 / DT; i++) step(C({ throttle: 1 })); return c.speed; };
    expect(turn('rain')).toBeLessThan(turn('sunny') * 0.9); expect(turn('snow', SHEKI)).toBeLessThan(turn('rain') * 0.75); expect(go('rain')).toBeLessThan(go('sunny')); expect(go('snow', SHEKI)).toBeLessThan(go('rain')); expect(go('snow', SHEKI)).toBeGreaterThan(5);
    const hill = { height: (_x: number, z: number) => -z * 0.15, walls: (flat as { walls: unknown }).walls } as never, c = new Car(hill), w = at('snow', SHEKI); c.place(0, 0, 0); for (let i = 0; i < 6 / DT; i++) { c.mu = w.grip(c.speed); c.step(C({ throttle: 1 })); } expect(c.speed).toBeGreaterThan(4);
  });
  it('heavy rain bites more at speed; the dry road is exactly as before', () => { const w = at('rain'); expect(w.grip(33)).toBeLessThan(w.grip(10) - 0.08); for (const k of ['wet', 'sunny', 'cloudy', 'fog'] as const) expect(at(k).grip(50)).toBe(1); expect(at('wet').damp).toBeGreaterThan(0.95); });
  it('grip never leaves a sensible range', () => { for (let wet = 0; wet <= 1; wet += 0.25) for (let cover = 0; cover <= 1; cover += 0.25) for (const y of [0, 480, 900]) for (const v of [0, 20, 60]) { const w = at('rain', y); w.wet = wet; w.cover = cover; expect(w.grip(v)).toBeGreaterThan(0.38); expect(w.grip(v)).toBeLessThanOrEqual(1); } });
});
describe('wipers and lamps follow the weather', () => {
  it('wipers start with the rain, obey the player, and are automatic again next time', () => {
    const s = new Signals(), up = (r: 0 | 1 | 2) => s.update(DT, false, 0, 0, r); up(0); expect(s.wipers).toBe(0); up(1); expect(s.wipers).toBe(1); up(2); expect(s.wipers).toBe(2); s.wipe(); up(2); expect(s.wipers).toBe(0); up(1); expect(s.wipers).toBe(0); up(0); up(1); expect(s.wipers).toBe(1); up(0); expect(s.wipers).toBe(0); s.wipe(); expect(s.wipers).toBe(1);
  });
  it('speed and headlights suit it', () => { expect(KINDS.map((k) => at(k, k === 'snow' ? SHEKI : BAKU)).map((w) => [w.wipe, w.dim])).toEqual([[0, false], [0, false], [0, false], [2, true], [0, true], [1, true]]); });
});
it('Low has a few hundred drops, the others up to thousands', () => { expect(PROFILES.low.drops).toBeLessThanOrEqual(450); expect(PROFILES.medium.drops).toBeGreaterThan(500); expect(PROFILES.high.drops).toBeGreaterThan(PROFILES.medium.drops); });
