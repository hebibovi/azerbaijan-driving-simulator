import { describe, expect, it } from 'vitest';
import { challengeOf } from '../src/highway/challenges';
import { cruise } from './fixtures/cruise';
import { careful } from './fixtures/drives';

describe('driving the challenges', () => { careful('airport', 3, true); careful('shamakhi', 3); careful('ring', 3); careful('bilgah', 3); careful('quba', 3); });
describe('driving them badly', () => {
  it('racing far over the limit ends the attempt', async () => { const c = challengeOf('airport'), r = await cruise(c, {}, { hands: (q, a) => (a.seconds > 8 ? { ...q, throttle: 1, brake: 0 } : q) }), o = r.att.over!; expect(o.why).toBe('unsafe'); expect(o.points.total).toBe(0); expect(r.att.seconds).toBeLessThan(60); }, 60000);
  it('driving through the traffic ends in a collision and nothing is earned', async () => { let n = 0; for (const seed of [1, 2, 3, 4]) { const o = (await cruise(challengeOf('ring'), { stay: true }, { seed, hands: (q, a, car) => (a.seconds > 10 ? { ...q, brake: 0, throttle: car.speed < 24 ? 1 : 0 } : q) })).att.over!; if (o.by === 'crash' || o.by === 'bump') { n++; expect(o.points.total + o.medal).toBe(0); } } expect(n).toBeGreaterThan(0); }, 60000);
  it('hanging about leaves no medal in the time challenge', async () => { const o = (await cruise(challengeOf('shamakhi'), { cruise: 13 })).att.over!; expect(o.passed).toBe(false); }, 60000);
});
