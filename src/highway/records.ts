/** Best attempts per challenge, kept in IndexedDB under `highway` on this device only. */
import { kvGet, kvSet } from '../core/idb';
import { type VehicleId, VEHICLES } from '../vehicle/registry';
import { type Challenge, type ChallengeId, challengeOf, CHALLENGES } from './challenges';
import type { Outcome } from './attempt';
import { coinsFor, medalOf, type Medal, points, type Totals, zero } from './score';

/** Raise it when the rules or a way change: old records cannot be compared with new ones and are dropped, medals that were paid stay paid. */
export const REV = 1, KEEP = 5;
export interface Run { score: number; car: VehicleId; /** ISO */ when: string; totals: Totals }
export interface Entry { rev: number; tries: number; /** best medal ever; its coins have been paid */ medal: Medal; /** best first */ runs: Run[] }
export type Records = Partial<Record<ChallengeId, Entry>>;
const order = (a: Run, b: Run) => b.score - a.score || a.totals.steps - b.totals.steps || (a.when < b.when ? -1 : 1);
export interface Entered { records: Records; /** place in the list, from 1, or 0 */ place: number; /** coins earned: only what a better medal is worth more than the one before */ coins: number; best: boolean }
export function enter(r: Records, o: Outcome, car: VehicleId, when = new Date().toISOString()): Entered {
  const c = challengeOf(o.id), old = r[o.id] ?? { rev: REV, tries: 0, medal: 0 as Medal, runs: [] }; if (!o.passed) return { records: { ...r, [o.id]: { ...old, tries: old.tries + 1 } }, place: 0, coins: 0, best: false };
  const run: Run = { score: o.points.total, car, when, totals: o.totals }, runs = [...old.runs, run].sort(order).slice(0, KEEP), place = runs.indexOf(run) + 1, medal = Math.max(old.medal, o.medal) as Medal;
  return { records: { ...r, [o.id]: { rev: REV, tries: old.tries + 1, medal, runs } }, place, coins: Math.max(0, coinsFor(c, o.medal) - coinsFor(c, old.medal)), best: place === 1 };
}
const int = (v: unknown, max = 1e7) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0), num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
function cleanRun(c: Challenge, raw: unknown): Run | null {
  if (!raw || typeof raw !== 'object') return null; const q = raw as Partial<Run>, s = (q.totals && typeof q.totals === 'object' ? q.totals : {}) as Partial<Totals>, t = zero(); for (const k of Object.keys(t) as (keyof Totals)[]) t[k] = num(s[k]);
  // the points are worked out again from the measurements: a record that does not add up is not one
  if (!t.steps || t.metres > c.metres + 1 || t.credit > t.metres + 1 || t.kept > t.held || t.held > t.steps) return null; const score = points(c, t).total; if (score !== q.score || !medalOf(score) || !VEHICLES.some((v) => v.id === q.car)) return null;
  return { score, car: q.car!, when: typeof q.when === 'string' ? q.when.slice(0, 30) : '', totals: t };
}
export function cleanRecords(raw: unknown): Records {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Partial<Entry> | undefined>, out: Records = {};
  for (const c of CHALLENGES) { const q = r[c.id]; if (!q || typeof q !== 'object') continue; const runs = q.rev === REV && Array.isArray(q.runs) ? q.runs.map((x) => cleanRun(c, x)).filter((x): x is Run => !!x).sort(order).slice(0, KEEP) : []; out[c.id] = { rev: REV, tries: Math.max(runs.length, int(q.tries)), medal: Math.max(int(q.medal, 3), runs.length ? medalOf(runs[0].score) : 0) as Medal, runs }; }
  return out;
}
export const loadRecords = async () => cleanRecords(await kvGet('highway'));
export const saveRecords = (r: Records) => kvSet('highway', r);
