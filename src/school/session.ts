/** One attempt at a lesson: goals, score, mistakes, and when it is over. */
import type { Lesson, LessonId } from './lessons';
import { COST, type Deed, type Fault, FAULTS, type Judge } from './marks';

export interface Goal { deed: Deed; need: number; have: number }
export type Why = 'done' | 'critical' | 'score' | 'missed' | 'low';
export interface Result { id: LessonId; passed: boolean; why: Why; score: number; stars: 0 | 1 | 2 | 3; seconds: number; metres: number; goals: Goal[]; faults: { id: Fault; n: number; points: number }[] }
export type Note = { good: true; id: Deed } | { good: false; id: Fault };
export const starsOf = (score: number, pass: number): 0 | 1 | 2 | 3 => (score < pass ? 0 : score >= 95 ? 3 : score >= 85 ? 2 : 1);

export class Session implements Judge {
  goals: Goal[]; score = 100; seconds = 0; metres = 0; over: Result | null = null; /** every mistake in order, for the feedback */ faults: Fault[] = []; onNote: (n: Note) => void = () => {};
  constructor(readonly lesson: Lesson) { this.goals = lesson.goals.map(([deed, need]) => ({ deed, need, have: 0 })); }
  /** In lessons with fixed steps only this one counts. */
  get step() { return this.goals.findIndex((g) => g.have < g.need); }
  drive(dt: number, v: number) { if (this.over) return; this.seconds += dt; this.metres += Math.abs(v) * dt; }
  fault(id: Fault) {
    if (this.over) return; const w = FAULTS[id]; this.faults.push(id); this.score = Math.max(0, this.score - COST[w]); this.onNote({ good: false, id });
    if (w === 'critical') this.end('critical'); else if (!this.score) this.end('score');
  }
  deed(id: Deed, n = 1) {
    if (this.over) return; const i = this.goals.findIndex((g, k) => g.deed === id && g.have < g.need && (!this.lesson.steps || k === this.step)); if (i < 0) return;
    const g = this.goals[i]; g.have = Math.min(g.need, g.have + n); if (g.need < 50 || g.have >= g.need) this.onNote({ good: true, id }); if (this.step < 0) this.end('done');
  }
  /** The end of the route. Goals that are still open can no longer be reached. */
  arrive() { if (this.over) return; const f = this.goals.find((g) => g.deed === 'finish'); if (this.goals.some((g) => g !== f && g.have < g.need)) this.end('missed'); else if (f) { f.have = 1; this.end('done'); } }
  private end(why: Why) {
    if (why === 'done' && this.score < this.lesson.pass) why = 'low'; const n = new Map<Fault, number>(); for (const f of this.faults) n.set(f, (n.get(f) ?? 0) + 1); const passed = why === 'done';
    this.over = { id: this.lesson.id, passed, why, score: this.score, stars: passed ? starsOf(this.score, this.lesson.pass) : 0, seconds: Math.round(this.seconds), metres: Math.round(this.metres), goals: this.goals.map((g) => ({ ...g })), faults: [...n].map(([id, k]) => ({ id, n: k, points: k * COST[FAULTS[id]] })).sort((a, b) => b.points - a.points) };
  }
}
