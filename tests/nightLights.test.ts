import { describe, expect, it } from 'vitest';
import { ENV } from '../src/world/daytime';
import { Bloom, MIRRORED, REACH, Shine } from '../src/world/nightLights';

const fill = (s: Shine, L: number[][]) => { s.begin(); for (const [x, z] of L) s.add(0, 0, 0, -1, x, 8, z, 1.5, 0.9, 0.4); s.end(); return s; };
describe('lamps mirrored in a wet road', () => {
  it('keeps the nearest lamps in view, never more than the profile allows', () => {
    const s = fill(new Shine(MIRRORED.low), Array.from({ length: 40 }, (_, i) => [0, -(120 - i * 3)])); expect(s.n.value).toBe(MIRRORED.low); expect(s.pos.value[2]).toBe(-3); for (let i = 1; i < s.n.value; i++) expect(-s.pos.value[i * 4 + 2]).toBeGreaterThan(-s.pos.value[i * 4 - 2]);
  });
  it('leaves out lamps behind the eye, out of reach or not lit', () => { const s = new Shine(4); s.begin(); s.add(0, 0, 0, -1, 0, 8, 10, 1, 1, 1); s.add(0, 0, 0, -1, 0, 8, -REACH - 1, 1, 1, 1); s.add(0, 0, 0, -1, 0, 1, -10, 0, 0, 0); s.end(); expect(s.n.value).toBe(0); });
  it('a lamp about to drop out has already faded', () => { const s = fill(new Shine(3), [[0, -10], [0, -20], [0, -39.9], [0, -40], [0, -60]]); expect(s.col.value[0]).toBeCloseTo(1.5); expect(s.col.value[6]).toBeLessThan(0.02); const far = fill(new Shine(3), [[0, -REACH + 0.5]]); expect(far.col.value[0]).toBeLessThan(0.03); });
  it('forgets the lamps of the last frame', () => { const s = fill(new Shine(4), [[0, -10], [0, -20]]); fill(s, []); expect(s.n.value).toBe(0); });
});
describe('glow around lamps', () => {
  it('is off by day, on at night, stronger in haze', () => { const k = [ENV.uLamp.value, ENV.uNight.value, ENV.uHaze.value]; ENV.uLamp.value = ENV.uNight.value = ENV.uHaze.value = 0; expect(Bloom.strength()).toBe(0); ENV.uLamp.value = ENV.uNight.value = 1; const a = Bloom.strength(); ENV.uHaze.value = 1; expect(a).toBeGreaterThan(0.5); expect(Bloom.strength()).toBeGreaterThan(a); [ENV.uLamp.value, ENV.uNight.value, ENV.uHaze.value] = k; });
});
