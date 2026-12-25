import { expect, it } from 'vitest';
import { type ChallengeId, challengeOf } from '../../src/highway/challenges';
import { cruise } from './cruise';
/** A careful driver in real traffic on the real road: the challenge can be done, twice with exactly the same result. */
export const careful = (id: ChallengeId, medal: number, twice = false) => it(`${id}: a careful driver earns a medal`, async () => { const c = challengeOf(id), r = await cruise(c), o = r.att.over!; expect(o.why, JSON.stringify(r.log)).toBe('done'); expect(o.medal).toBeGreaterThanOrEqual(medal); expect(r.worst).toBeLessThan(12); if (twice) expect((await cruise(c)).att.over).toEqual(o); }, 120000);
