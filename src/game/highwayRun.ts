/** A highway challenge in the running game. The car, the traffic and the clock move in equal steps whatever the frame rate, everybody meets the same hour, weather, car tune and traffic,
 *  and the measuring is left to `Attempt`. */
import { rng } from '../core/rng';
import { useStore } from '../core/store';
import { Attempt, type Remark, Steps } from '../highway/attempt';
import { type Challenge, gateTime } from '../highway/challenges';
import { enter, loadRecords, saveRecords } from '../highway/records';
import { END, possible, RATE } from '../highway/score';
import { Examiner } from '../school/examiner';
import { tour } from '../school/tour';
import { SchoolView } from '../school/view';
import type { Controls } from '../vehicle/physics';
import { Follower } from './autopilot';
import type { Game } from './Game';
import { Sight } from './sight';

const DT = 1 / RATE, COUNT = 3 * RATE, HOLD: Controls = { throttle: 0, brake: 0, steer: 0, hand: true };
export class HighwayRun {
  att: Attempt; ready = false; readonly hour: number; onFail: () => void = () => {}; private ex: Examiner; private sight: Sight; private view: SchoolView; private wait = COUNT; private steps: Steps; private ctl: Controls = HOLD; private n = 0; private overT = 0; private noteT = 0; private showT = 0; private lost = 0; private dead = false; private marked = '';
  constructor(private g: Game, readonly c: Challenge) {
    this.att = new Attempt(c); this.att.onRemark = (r) => this.note(r); this.ex = new Examiner(this.att, c.type === 'safe'); this.sight = new Sight(g); this.hour = c.hour; this.steps = new Steps(() => this.step());
    this.view = new SchoolView((x, z) => g.stream.ground.height(x, z)); g.scene.add(this.view.group); g.traffic.max = c.traffic; useStore.getState().set({ raceResult: null }); this.show(null); void this.plan();
  }
  private async plan() {
    const g = this.g, c = this.c, find = () => tour((a, b) => g.nav.route(a, b), c.start, c.via), same = (m: number) => Math.abs(m - c.metres) < 2; let t = null;
    // outside Baku the roads of the whole country are needed: they are asked for at the start and take a moment
    for (let i = 0; i < 600 && !this.dead; i++) { if (g.nav.stage && (!t || !same(t.length))) t = await find(); if (t && same(t.length)) break; if (g.nav.stage > 1 || i === 20) { if (g.nav.stage > 1) break; g.nav.more(); } await new Promise((r) => setTimeout(r, 100)); }
    if (this.dead) return; if (!t || !same(t.length)) { console.warn('challenge', c.id, 'way', t?.length); this.onFail(); return; }
    const end = c.via[c.via.length - 1]; g.route = t; g.follow = new Follower(t.pts); g.follow.reach = 60; g.dest = { x: end[0], z: end[1], name: '' }; this.ready = true;
  }
  /** The map around the start has arrived: everything back to the same beginning. */
  begin() { const g = this.g; g.car.place(...this.c.start); g.traffic.restart(rng(this.c.seed)); this.wait = COUNT; }
  lot() { return false; }
  hit(v: number, along: number) { if (!this.wait) this.ex.hit(v, along, this.g.car.speed); } post() { this.ex.post(); } water() { this.att.fault('water'); }
  /** Back onto the way where the car left it. It costs points, and the clock runs on. */
  reset() {
    if (this.att.over || this.wait) return; const g = this.g, f = g.follow, s = g.car.s; if (f) { const p = f.at(f.s), q = f.at(Math.min(f.length, f.s + 4)); s.x = p[0]; s.z = p[1]; s.yaw = Math.atan2(q[0] - p[0], -(q[1] - p[1])); } g.resetCar(); this.ex.reset(); this.lost = 0;
  }
  /** Instead of the car's own update: as many steps as fit into this frame. */
  drive(dt: number, ctl: Controls) { this.ctl = this.wait ? HOLD : ctl; return this.steps.run(dt); }
  private step() {
    const g = this.g, car = g.car; if (this.att.over) { car.update(DT, this.ctl); g.traffic.update(DT, car); return; }
    car.update(DT, this.ctl); g.traffic.update(DT, car); if (this.wait) { if (!--this.wait) this.showT = 9; return; }
    const f = g.follow!; f.update(car.s.x, car.s.z); this.lost = f.off > 30 ? this.lost + DT : 0; if (++this.n % 3 === 0) this.ex.tick(3 * DT, this.sight.driver(), this.sight.world()); if (!this.att.over) this.att.step(f.s, car.speed, this.ex.limit);
  }
  /** Once per frame while driving. */
  update(dt: number) {
    const g = this.g; this.view.place(g.origin.x, g.origin.z); if (this.att.over) { this.overT += dt; if (this.overT > (this.att.over.why === 'unsafe' ? 1.6 : 0.9)) this.finish(); return; }
    this.banner(); if (this.noteT > 0 && (this.noteT -= dt) <= 0) this.show(null); else if ((this.showT += dt) > 0.1) this.show();
  }
  /** The next checkpoint, or the finish. */
  private banner() {
    const { c } = this, f = this.g.follow; if (!f || c.type === 'distance') return; const L = c.metres / (c.gates ?? 1), k = Math.min(c.gates ?? 1, Math.floor(this.att.t.metres / L) + 1), at = k === (c.gates ?? 1) ? c.metres - END : k * L, key = k + ',' + (this.g.stream.stats.pending === 0);
    if (key === this.marked || at - f.s > 260) return; this.marked = key; this.view.finish(this.sight.gate(at));
  }
  private note(r: Remark) { this.noteT = 'gate' in r ? 3 : 4.5; this.show(r); if (!useStore.getState().mute) this.g.sound.tick('gate' in r && r.ok); }
  private show(note?: Remark | null) {
    this.showT = 0; if (note === null) this.noteT = 0; const { c, att: { t } } = this, st = useStore.getState(), k = c.gates ? Math.min(c.gates, Math.floor(t.metres / (c.metres / c.gates)) + 1) : 0;
    st.set({ race: { id: c.id, count: Math.ceil(this.wait / RATE), seconds: t.steps / RATE, metres: t.metres, credit: t.credit, score: possible(c, t), kept: t.held ? t.kept / t.held : 1, gate: k, gates: t.gates, gateIn: k ? gateTime(c, k) - t.steps / RATE : 0, mistakes: t.minor + t.major, lost: this.lost > 3, note: note === undefined ? st.race?.note ?? null : note } });
  }
  private done = false;
  private finish() {
    if (this.done) return; this.done = true; const o = this.att.over!, car = useStore.getState().car; useStore.getState().set({ phase: 'paused', map: false }); this.g.sound.update(0, 0, 0, false, false);
    void loadRecords().then((r) => { const e = enter({ ...useStore.getState().records, ...r }, o, car); useStore.getState().set({ records: e.records, raceResult: { ...o, place: e.place, best: e.best, coins: e.coins } }); void saveRecords(e.records); this.g.reward(e.coins); });
  }
  refresh() {}
  dispose() { this.dead = true; this.view.dispose(); this.g.traffic.max = this.g.P.traffic; this.g.traffic.restart(); useStore.getState().set({ race: null }); }
}
