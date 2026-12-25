import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { spots } from '../src/vehicle/lamps';
import { ACTIONS, actionOf, allowed, bind, cleanBinds, DEFAULTS, keyName, keysFor } from '../src/game/bindings';
import { Car, type Controls, DT, GEARS } from '../src/vehicle/physics';
import { BLINK, Signals } from '../src/vehicle/signals';
import type { Ground } from '../src/world/ground';

const C = (o: Partial<Controls> = {}): Controls => ({ throttle: 0, brake: 0, steer: 0, hand: false, ...o });
/** endless plane, rising towards the north by `slope` */
const car = (slope = 0) => { const c = new Car({ height: (_x: number, z: number) => -z * slope, walls: (_x: number, _z: number, _r: number, _y: number, o: unknown[]) => { o.length = 0; return o; } } as unknown as Ground); c.place(0, 0, 0); return c; };
const run = (c: Car, s: number, k: Controls, each?: () => void) => { for (let i = 0; i < s / DT; i++) { c.step(k); each?.(); } };

describe('keys', () => {
  it('has the requested layout and no key twice', () => {
    const want = { gas: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', hand: 'Space', lights: 'KeyH', indL: 'KeyL', indR: 'KeyK', hazard: 'KeyJ', horn: 'KeyB', use: 'KeyE', station: 'KeyG', camera: 'KeyC', reset: 'KeyR', map: 'KeyM', time: 'KeyN', autopilot: 'KeyT', perf: 'KeyP' } as const;
    for (const [a, k] of Object.entries(want)) expect(actionOf(DEFAULTS, k), k).toBe(a); expect(actionOf(DEFAULTS, 'ArrowUp')).toBe('gas'); expect(actionOf(DEFAULTS, 'F3')).toBe('perf'); const all = ACTIONS.flatMap((a) => DEFAULTS[a]).filter(Boolean); expect(new Set(all).size).toBe(all.length); for (const k of all) expect(allowed(k), k).toBe(true);
  });
  it('a key taken from another action is swapped, never doubled', () => {
    const b = bind(DEFAULTS, 'horn', 0, 'KeyH'); expect(b.horn).toEqual(['KeyH', '']); expect(b.lights).toEqual(['KeyB', '']); expect(DEFAULTS.horn[0]).toBe('KeyB'); const c = bind(b, 'gas', 1, 'KeyO'); expect(c.gas).toEqual(['KeyW', 'KeyO']); expect(actionOf(c, 'ArrowUp')).toBeUndefined(); expect(bind(c, 'gas', 0, 'KeyO').gas).toEqual(['KeyO', 'KeyW']); for (const bad of ['Escape', 'ControlLeft', 'F5', 'MetaLeft', '']) expect(bind(c, 'gas', 0, bad)).toBe(c);
  });
  it('repairs saved keys', () => {
    for (const bad of [undefined, null, 4, 'x', {}]) expect(cleanBinds(bad)).toEqual(DEFAULTS); const b = bind(DEFAULTS, 'horn', 0, 'KeyU'); expect(cleanBinds(JSON.parse(JSON.stringify(b)))).toEqual(b);
    const c = cleanBinds({ gas: ['KeyO', 5], horn: ['KeyO', 'Escape'], map: ['KeyB', ''], old: ['KeyU', ''] }); expect(c.gas).toEqual(['KeyO', '']); expect(c.map).toEqual(['KeyB', '']); expect(c.horn).toEqual(['', '']); expect(c.brake).toEqual(DEFAULTS.brake);
  });
  it('names keys', () => { expect(['KeyW', 'Digit4', 'ArrowUp', 'Space', 'Numpad8', 'ShiftLeft'].map(keyName)).toEqual(['W', '4', '↑', 'Space', 'Num 8', 'Shift']); expect(keysFor(DEFAULTS, 'gas', 'left')).toBe('W A'); });
});

describe('gearbox', () => {
  it('the automatic goes up through every gear it needs and down again, and reverses on a second press of the brake', () => {
    const c = car(), seen: number[] = [], see = () => { if (seen[seen.length - 1] !== c.gear) seen.push(c.gear); }; run(c, 30, C({ throttle: 1 }), see); expect(seen.slice(0, 5)).toEqual([1, 2, 3, 4, 5]); expect(c.shift(1)).toBe(false);
    run(c, 6, C({ brake: 1 }), see); expect(c.gear).toBe(1); expect(c.braking).toBe(true); expect(Math.abs(c.speed)).toBeLessThan(0.01); run(c, 0.1, C()); run(c, 2, C({ brake: 1 })); expect(c.gear).toBe(-1); expect(c.braking).toBe(false); expect(c.speed).toBeLessThan(-3); run(c, 3, C({ throttle: 1 })); expect(c.gear).toBeGreaterThan(0); expect(c.speed).toBeGreaterThan(3);
  });
  it('the manual only shifts when told: limiter in first, weak in too high a gear, close to the automatic when driven well', () => {
    const time = (gears: (c: Car) => void, v = 27.8) => { const c = car(); c.manual = true; let t = 0; while (c.speed < v && t < 40) { gears(c); c.step(C({ throttle: 1 })); t += DT; } return t; }, a = car(); let auto = 0; while (a.speed < 27.8) { a.step(C({ throttle: 1 })); auto += DT; }
    const c = car(); c.manual = true; run(c, 15, C({ throttle: 1 })); expect(c.gear).toBe(1); expect(c.speed).toBeCloseTo(c.power.top * GEARS[0], 0); const good = time((q) => { if (q.rpm > 0.95) q.shift(1); }); expect(good).toBeGreaterThan(auto); expect(good).toBeLessThan(auto + 0.8); expect(time((q) => { while (q.gear < 5) q.shift(1); })).toBeGreaterThan(auto * 1.3);
  });
  it('the manual brakes to a stop and holds; reverse is a gear, and harmful shifts are refused', () => {
    const c = car(); c.manual = true; run(c, 4, C({ throttle: 1 })); expect(c.shift(-1)).toBe(true); expect(c.gear).toBe(0); expect(c.shift(-1)).toBe(false); c.neutral(); expect(c.gear).toBeGreaterThan(0); run(c, 5, C({ brake: 1 })); run(c, 0.2, C()); run(c, 2, C({ brake: 1 })); expect(c.speed).toBeCloseTo(0, 2); while (c.gear > -1) expect(c.shift(-1)).toBe(true); expect(c.shift(-1)).toBe(false);
    run(c, 2, C({ throttle: 1 })); expect(c.speed).toBeLessThan(-3); expect(c.braking).toBe(false); c.shift(1); expect(c.shift(1)).toBe(false); const d = car(); d.manual = true; d.s.vz = -40; d.gear = 5; while (d.shift(-1)); expect(d.gear).toBe(4);
  });
  it('in neutral the engine revs but does not pull, the car coasts further, rolls on a hill, and the brake holds without reversing', () => {
    for (const manual of [false, true]) {
      const c = car(); c.manual = manual; c.neutral(); expect(c.gear).toBe(0); run(c, 2, C({ throttle: 1 })); expect(c.speed).toBe(0); expect(c.rpm).toBeGreaterThan(0.8); run(c, 2, C({ brake: 1 })); expect(c.speed).toBe(0); c.neutral(); expect(c.gear).toBe(1); run(c, 1, C({ throttle: 1 })); expect(c.speed).toBeGreaterThan(3);
      const roll = (n: boolean) => { const q = car(); q.manual = manual; q.s.vz = -15; if (n) q.neutral(); else q.gear = 2; run(q, 5, C()); return q.speed; }; expect(roll(true)).toBeGreaterThan(roll(false) + 2);
      const h = car(0.06); h.manual = manual; run(h, 2, C()); expect(h.speed).toBeCloseTo(0, 2); h.neutral(); run(h, 2, C()); expect(h.speed).toBeLessThan(-0.5); run(h, 2, C({ hand: true })); expect(h.speed).toBeCloseTo(0, 2);
    }
  });
  it('engine braking is stronger in a low gear, and the autopilot shifts by itself', () => {
    const left = (g: number) => { const c = car(); c.manual = true; c.s.vz = -12; c.gear = g; run(c, 2, C()); return c.speed; }; expect(left(1)).toBeLessThan(left(4) - 0.8); const c = car(); c.manual = true; c.neutral(); run(c, 8, C({ throttle: 1, auto: true })); expect(c.gear).toBeGreaterThan(2);
  });
});

describe('lamps and wipers', () => {
  const S = (dark = false) => { const s = new Signals(); s.update(0, dark, 0, 0); return s; };
  it('headlights follow the daylight until the player decides, and again after dusk or dawn', () => { const s = S(); expect(s.lit).toBe(false); s.lights(); expect(s.lit).toBe(true); s.lights(); expect(s.lit).toBe(false); s.update(0.1, true, 0, 0); expect(s.lit).toBe(true); s.lights(); s.update(5, true, 0, 0); expect(s.lit).toBe(false); });
  it('high beams bring the headlights with them and go out with them', () => { const s = S(); s.beams(); expect([s.lit, s.beam]).toEqual([true, true]); s.beams(); expect([s.lit, s.beam]).toEqual([true, false]); s.beams(); s.lights(); expect([s.lit, s.beam]).toEqual([false, false]); });
  it('indicators blink on one side, swap, and cancel after the corner', () => {
    const s = S(); s.indicate(-1); expect([s.left, s.right]).toEqual([true, false]); let clicks = 0; for (let i = 0; i < 600; i++) if (s.update(DT, false, 0, 0)) clicks++; expect(clicks).toBeGreaterThan(20); expect(clicks).toBeLessThan(32); s.indicate(1); expect([s.left, s.right]).toEqual([false, true]); s.update(BLINK * 0.6, false, 0, 0); expect(s.right).toBe(false); s.update(BLINK * 0.6, false, 0, 0); expect(s.right).toBe(true); s.indicate(1); expect(s.turn).toBe(0);
    s.indicate(1); for (let i = 0; i < 120; i++) s.update(DT, false, 0.6, 0.3); expect(s.turn).toBe(1); s.update(DT, false, 0, 0); expect(s.turn).toBe(0); s.indicate(-1); for (let i = 0; i < 120; i++) s.update(DT, false, 0.6, 0.3); s.update(DT, false, 0, 0); expect(s.turn).toBe(-1);
  });
  it('hazard lights blink both sides and leave the indicator as it was', () => { const s = S(); s.indicate(1); s.toggleHazard(); expect([s.left, s.right]).toEqual([true, true]); s.toggleHazard(); expect(s.turn).toBe(1); expect(s.left).toBe(false); });
  it('wipers have two speeds and finish the sweep when switched off', () => { const s = S(), top = () => { let m = 0; for (let i = 0; i < 120; i++) { s.update(DT, false, 0, 0); m = Math.max(m, s.sweep); } return m; }; expect(top()).toBe(0); s.wipe(); expect(s.wipers).toBe(1); expect(top()).toBeGreaterThan(0.98); s.wipe(); expect(s.wipers).toBe(2); s.update(0.3, false, 0, 0); s.wipe(); expect(s.wipers).toBe(0); top(); expect(s.sweep).toBe(0); s.indicate(1); s.wipe(); s.reset(); expect([s.turn, s.wipers, s.hazard, s.lit]).toEqual([0, 0, false, false]); });
});

describe('lamp places', () => {
  it('ignores side repeaters, uses the outer end for the indicator, and has a fallback', () => {
    const V = (x: number, y: number, z: number) => new Vector3(x, y, z), rear = [...Array.from({ length: 20 }, (_, i) => V(0.5 + i * 0.015, 0.9, 2.2)), ...Array.from({ length: 20 }, () => V(0.96, 0.9, -0.3))], a = spots([], rear, [-2.1, 2.25]); expect(a.turnR.z).toBeGreaterThan(2.1); expect(a.turnR.x).toBeGreaterThan(a.rear.x); expect(a.front.z).toBeLessThan(-1.9); expect(a.turnF.z).toBeLessThan(-1.8);
  });
});
