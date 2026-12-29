import { describe, expect, it } from 'vitest';
import { recommend } from '../src/core/config';
import { laneOffset, toLonLat, toWorld } from '../src/core/geo';
import { wanted } from '../src/world/streamer';
describe('projection', () => {
  it('round-trips and is metric at Baku', () => { const [x, z] = toWorld(49.8372, 40.3661), [lo, la] = toLonLat(x, z); expect(lo).toBeCloseTo(49.8372, 9); expect(la).toBeCloseTo(40.3661, 9); const [x2] = toWorld(49.8472, 40.3661); expect(x2 - x).toBeGreaterThan(840); expect(x2 - x).toBeLessThan(855); });
  it('north is -z', () => { expect(toWorld(49.85, 40.5)[1]).toBeLessThan(0); });
  it('keeps right-hand lanes inside the road', () => { for (let c = 0; c < 9; c++) for (const o of [true, false]) for (const k of [0, 1]) expect(Math.abs(laneOffset(c, o, false, k))).toBeLessThan(7); expect(laneOffset(4, false, false)).toBeGreaterThan(0); });
});
describe('hardware recommendation', () => {
  it('defaults integrated Intel to low', () => { expect(recommend('ANGLE (Intel, Intel(R) UHD Graphics 620)', 8, 8).id).toBe('low'); expect(recommend('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)', 8, 4).id).toBe('low'); });
  it('flags software rendering', () => { expect(recommend('Google SwiftShader', 8, 16)).toMatchObject({ id: 'low', software: true }); });
  it('raises dedicated GPUs', () => { expect(recommend('NVIDIA GeForce RTX 3060', 8, 12).id).toBe('high'); });
});
describe('chunk selection', () => {
  it('a fast car gets full streets further ahead, not behind', () => { const full = (v: number) => wanted(250, 50, 0, -v, 1150, 420).filter((c) => c.lod === 0).map((c) => c.cz); expect(Math.min(...full(33))).toBeLessThan(Math.min(...full(5))); expect(Math.max(...full(33))).toBe(Math.max(...full(5))); });
  it('loads nearby chunks only and prefers the driving direction', () => { const w = wanted(250, 250, 0, -20, 800, 260); expect(w.length).toBeLessThan(26); expect(w[0].key).toBe('0,0'); const i = (k: string) => w.findIndex((q) => q.key === k); expect(i('0,-1')).toBeLessThan(i('0,1')); expect(w.every((c) => c.lod === 0 || c.lod === 1)).toBe(true); });
});
