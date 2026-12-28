import { describe, expect, it } from 'vitest';
import { PROFILES } from '../src/core/config';
import { fullRatio, median, Sharpness } from '../src/game/sharpness';
const HD = 1920 * 1080, lines = (px: number, k: number) => Math.round(Math.sqrt((px * 9) / 16) * k);
/** Drives the judge with a machine: `gpu` ms at full sharpness, `cpu` ms whatever the size, on a screen with `hz`. */
const run = (s: Sharpness, id: 'low' | 'medium' | 'high', gpu: number, cpu = 5, hz = 60, sec = 90) => { const P = PROFILES[id], px = Math.min(HD, P.maxPx), seen: number[] = []; for (let t = 0; t < sec; t += 1.5) { const raw = Math.max(cpu, gpu * s.scale ** 2), ms = Math.ceil(raw / (1000 / hz) - 1e-6) * (1000 / hz); s.judge(ms, px, P, 1.5); seen.push(s.scale); } return { px, seen, lines: lines(px, s.scale) }; };
describe('sharpness', () => {
  it('a Full HD screen is drawn pixel for pixel on medium and high, and with at least 900 lines on low', () => { for (const id of ['medium', 'high'] as const) expect(fullRatio(1920, 1080, 1, PROFILES[id].maxPx)).toBe(1); expect(1080 * fullRatio(1920, 1080, 1, PROFILES.low.maxPx)).toBeCloseTo(900); expect(fullRatio(960, 540, 1, PROFILES.low.maxPx)).toBe(1); });
  it('an upright phone is as sharp as a lying one', () => { expect(fullRatio(390, 844, 3, PROFILES.low.maxPx)).toBeCloseTo(fullRatio(844, 390, 3, PROFILES.low.maxPx)); expect(fullRatio(390, 844, 3, PROFILES.low.maxPx)).toBeGreaterThan(1.9); });
  it('stays sharp on a card that is fast enough, and comes back after a hitch, also on a 60 Hz screen', () => { for (const id of ['low', 'medium', 'high'] as const) { const s = new Sharpness(); expect(Math.min(...run(s, id, 9).seen)).toBe(1); s.scale = 0.7; run(s, id, 9); expect(s.scale, id).toBe(1); } });
  it('a slow card loses some sharpness but never drops below 720 lines while playable', () => { const s = new Sharpness(), q = run(s, 'low', 45); expect(s.scale).toBeLessThan(1); expect(q.lines).toBeGreaterThanOrEqual(720); });
  it('an unplayable picture may get smaller still', () => { const s = new Sharpness(); run(s, 'low', 180, 5, 60, 12); expect(s.scale).toBeLessThan(0.7); });
  it('does not blur when that brings nothing', () => { const s = new Sharpness(), q = run(s, 'low', 10, 45); expect(q.seen.filter((k) => k === 1).length).toBeGreaterThan(q.seen.length * 0.7); });
  it('does not keep jumping between two sizes', () => { const s = new Sharpness(), q = run(s, 'high', 21, 5, 144, 300); let n = 0; for (let i = 20; i < q.seen.length; i++) if (q.seen[i] !== q.seen[i - 1]) n++; expect(n).toBeLessThan(16); });
  it('one long frame does not count', () => { expect(median([16, 16, 900, 17, 16], 5)).toBe(16); expect(median([], 0)).toBe(16); });
});
