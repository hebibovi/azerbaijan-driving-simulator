/** What the player has achieved, kept in IndexedDB under `school`. */
import { kvGet, kvSet } from '../core/idb';
import { LESSONS, type LessonId } from './lessons';
import type { Result } from './session';

export interface Done { /** best score of a passed attempt */ best: number; stars: 0 | 1 | 2 | 3; passed: boolean; tries: number; /** seconds of the best attempt */ seconds: number; /** when it was first passed, ISO */ when: string }
export type Progress = Partial<Record<LessonId, Done>>;
export function record(p: Progress, r: Result, now = new Date().toISOString()): Progress {
  const o = p[r.id] ?? { best: 0, stars: 0, passed: false, tries: 0, seconds: 0, when: '' }, better = r.passed && (!o.passed || r.score > o.best || (r.score === o.best && r.seconds < o.seconds));
  return { ...p, [r.id]: { ...o, tries: o.tries + 1, ...(better ? { best: r.score, stars: r.stars, passed: true, seconds: r.seconds, when: o.when || now } : {}) } };
}
/** Saved data may be old or damaged: only known lessons with sensible numbers are kept. */
export function cleanProgress(raw: unknown): Progress {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Partial<Done> | undefined>, out: Progress = {}, int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0);
  for (const { id } of LESSONS) { const q = r[id]; if (!q || typeof q !== 'object') continue; const passed = q.passed === true; out[id] = { passed, best: passed ? int(q.best, 100) : 0, stars: (passed ? Math.max(1, int(q.stars, 3)) : 0) as Done['stars'], tries: Math.max(passed ? 1 : 0, int(q.tries, 1e6)), seconds: passed ? int(q.seconds, 1e6) : 0, when: passed && typeof q.when === 'string' ? q.when.slice(0, 30) : '' }; }
  return out;
}
/** The lesson to offer next: the first one not passed yet. */
export const nextLesson = (p: Progress): LessonId | null => LESSONS.find((l) => !p[l.id]?.passed)?.id ?? null;
export const loadProgress = async () => cleanProgress(await kvGet('school'));
export const saveProgress = (p: Progress) => kvSet('school', p);
