/** One attempt at a challenge: measures, counts mistakes and decides when it is over. Knows nothing about the browser; the game and the tests feed it the same steps. */
import type { Deed, Fault, Judge } from '../school/marks';
import { FAULTS } from '../school/marks';
import { type Challenge, gateTime } from './challenges';
import { END, FATAL, gateOf, keptAt, medalOf, type Medal, type Points, points, RATE, type Totals, zero } from './score';

/** done: the end was reached or the time to drive is up; low: the same, but too few points; unsafe: dangerous driving; time: too slow. */
export type Why = 'done' | 'low' | 'unsafe' | 'time';
export interface Outcome { id: Challenge['id']; why: Why; /** what ended it */ by: Fault | null; passed: boolean; medal: Medal; points: Points; totals: Totals; faults: { id: Fault; n: number }[] }
export type Remark = { fault: Fault } | { gate: number; ok: boolean };
/** Metres after which the speed counts, if the target has not been reached before. */
const RUN_IN = 700;

export class Attempt implements Judge {
  t = zero(); over: Outcome | null = null; faults: Fault[] = []; onRemark: (r: Remark) => void = () => {}; private gate = 0; private on = false;
  constructor(readonly c: Challenge) {}
  get seconds() { return this.t.steps / RATE; }
  /** One step of the simulation: how far along the way, how fast in m/s, and the limit here in km/h (0: unknown). */
  step(at: number, v: number, limit: number) {
    if (this.over) return; const { c, t } = this; t.steps++; const d = Math.min(at - t.metres, (Math.abs(v) * 1.3) / RATE + 0.05), kmh = v * 3.6;   // no more than the car can have driven
    if (d > 0) { t.metres += d; t.credit += Math.min(d, (limit || c.limit) / 3.6 / RATE); }
    if (c.type === 'speed') { this.on ||= t.metres > RUN_IN || Math.abs(kmh - c.hold!) < 3; if (this.on) { t.held++; t.kept += keptAt(kmh, c.hold!); t.dev += Math.abs(kmh - c.hold!); } }
    if (c.type === 'endurance') { const g = gateOf(c, t.metres); while (this.gate < g) { this.gate++; const ok = this.seconds <= gateTime(c, this.gate); if (ok) t.gates++; if (this.gate < c.gates!) this.onRemark({ gate: this.gate, ok }); } }
    if (t.metres >= c.metres - END || (c.type === 'distance' && t.credit >= c.target!)) this.end('done'); else if (this.seconds >= c.sec) this.end(c.type === 'distance' ? 'done' : 'time');
  }
  fault(id: Fault) {
    if (this.over) return; this.faults.push(id); if (FATAL.has(id)) { this.onRemark({ fault: id }); return this.end('unsafe', id); } if (FAULTS[id] === 'minor') this.t.minor++; else this.t.major++; this.onRemark({ fault: id });
  }
  deed(_: Deed, __: number) {}
  private end(why: Why, by: Fault | null = null) {
    const ok = why === 'done', p = ok ? points(this.c, this.t) : { ...points(this.c, this.t), total: 0 }, medal = ok ? medalOf(p.total) : 0, n = new Map<Fault, number>(); for (const f of this.faults) n.set(f, (n.get(f) ?? 0) + 1);
    this.over = { id: this.c.id, why: ok && !medal ? 'low' : why, by, passed: medal > 0, medal, points: p, totals: { ...this.t }, faults: [...n].map(([id, k]) => ({ id, n: k })) };
  }
}
/** Cuts the frames of any length into equal steps. */
export class Steps { private left = 0; constructor(private step: () => void) {} /** returns the share of the next step that has passed, for the picture */ run(dt: number) { this.left += dt; while (this.left >= 1 / RATE - 1e-9) { this.left = Math.max(0, this.left - 1 / RATE); this.step(); } return this.left * RATE; } }
