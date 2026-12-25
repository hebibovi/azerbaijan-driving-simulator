/** A lesson in the running game: connects the examiner and the session to the car, the route, the traffic and the screen. */
import { CHUNK, roadWidth } from '../core/geo';
import { useStore } from '../core/store';
import { lampsOn } from '../world/daytime';
import { K, PROP } from '../world/infra';
import { CYCLE, junctionsNear, light } from '../traffic/signals';
import { type Driver, Examiner, type Sign } from '../school/examiner';
import type { Lesson } from '../school/lessons';
import { ParkTask } from '../school/parking';
import type { Body } from '../school/place';
import { loadProgress, record, saveProgress } from '../school/progress';
import { type Note, Session } from '../school/session';
import { type Tour, tour } from '../school/tour';
import { SchoolView } from '../school/view';
import { Follower } from './autopilot';
import type { Game } from './Game';

/** Cars that move around the player in a lesson on the road, also on the lowest graphics setting. */
const TRAFFIC = 6;
export class LessonRun {
  session: Session; tasks: ParkTask[]; ready = false; private ex: Examiner; private view: SchoolView; private signs: Sign[] = []; private signsAt = { x: NaN, z: 0, n: 0 }; private acc = 0; private noteT = 0; private overT = 0; private held: boolean; private dirty = true; private stops: number[] = []; private asking = false; private dead = false; private shown = -1; private cars: Body[] = []; private marked = '';
  constructor(private g: Game, readonly lesson: Lesson) {
    this.session = new Session(lesson); this.session.onNote = (n) => this.note(n); this.ex = new Examiner(this.session, lesson.strict); this.tasks = (lesson.course.bays ?? []).map((b) => new ParkTask(b, this.session)); this.held = !lesson.holdFirst;
    this.view = new SchoolView((x, z) => g.stream.ground.height(x, z)); g.scene.add(this.view.group); g.traffic.max = Math.max(g.P.traffic, this.tasks.length ? 0 : TRAFFIC); g.traffic.park(lesson.course.parked ?? []); useStore.getState().set({ result: null }); this.show(null);
    if (this.tasks.length) this.ready = true; else void this.plan(lesson.course.start, lesson.course.via, true);
  }
  /** Work out the way through the given points and make it the route of the game. */
  private async plan(from: [number, number, number], via: [number, number][], first = false) {
    this.asking = true; const g = this.g; for (let i = 0; i < 300 && !g.nav.stage && !this.dead; i++) await new Promise((r) => setTimeout(r, 100));
    const t: Tour | null = g.nav.stage && !this.dead ? await tour((a, b) => g.nav.route(a, b), from, via) : null; this.asking = false; if (this.dead) return; if (!t) { if (first) this.onFail(); return; }
    const end = via[via.length - 1]; g.route = t; g.follow = new Follower(t.pts); g.follow.reach = 45; g.dest = { x: end[0], z: end[1], name: '' }; this.stops = t.stops; this.via = via; this.ready = true;
  }
  private via: [number, number][] = []; onFail: () => void = () => {};
  /** Off the course: a new way to the points that are still ahead. */
  private replan() { const f = this.g.follow, s = this.g.car.s; if (!f || this.asking) return; void this.plan([s.x, s.z, s.yaw], this.via.filter((_, i) => i === this.via.length - 1 || this.stops[i] > f.s + 5)); }
  /** Car parks count as road in a parking lesson. */
  lot(x: number, z: number) { return this.tasks.some((t) => Math.hypot(t.bay.x - x, t.bay.z - z) < 45); }
  hit(v: number, along: number) { this.ex.hit(v, along, this.g.car.speed); } post() { this.ex.post(); } water() { this.session.fault('water'); }
  /** Back onto the lane: in a car park to the start of the lane, on the road to the place on the course where the car left it. */
  reset() {
    if (this.session.over) return; const g = this.g; if (this.tasks.length) g.car.place(...this.lesson.course.start); else { const f = g.follow, p = f?.at(f.s), s = g.car.s; if (p && f) { const q = f.at(Math.min(f.length, f.s + 4)); s.x = p[0]; s.z = p[1]; s.yaw = Math.atan2(q[0] - p[0], -(q[1] - p[1])); } g.resetCar(); } this.ex.reset();
  }

  /** Once per frame while driving. */
  update(dt: number) {
    const g = this.g, s = g.car.s, S = this.session; this.view.place(g.origin.x, g.origin.z);
    if (S.over) { this.overT += dt; if (this.overT > (S.over.why === 'critical' ? 1.6 : 0.9)) this.finish(); return; }
    S.drive(dt, g.car.speed); const t = this.tasks.find((q) => q.state !== 'done'), i = t ? this.tasks.indexOf(t) : -1; if (i !== this.shown) { this.shown = i; this.view.show(t?.bay ?? null); this.dirty = true; }
    if (t) { const was = t.state; t.tick(dt, { x: s.x, z: s.z, yaw: s.yaw, speed: g.car.speed }); if (t.state !== was) { this.view.colour(t.state === 'inside'); this.dirty = true; } }
    else if (g.follow) { this.banner(); if (g.follow.length - g.follow.s < 12) S.arrive(); else if (g.follow.off > 35) this.replan(); }
    if ((this.acc += dt) > 0.045) { const d = this.acc; this.acc = 0; if (!this.held) this.holdFirst(); if (!this.tasks.length) { this.look(); this.ex.tick(d, this.driver(), { graph: g.traffic.graph, time: g.traffic.time, signs: this.signs, cars: this.cars }); } }
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) this.show(null); else if (this.dirty) this.show();
  }
  private driver(): Driver { const c = this.g.car, s = c.s, q = this.g.signals; return { x: s.x, z: s.z, yaw: s.yaw, speed: c.speed, yawRate: s.yawRate, onRoad: s.onRoad, drift: s.drift, turn: q.turn, lit: q.lit, dark: lampsOn() }; }
  /** The signs and cars around the player, from the objects that are really drawn there. */
  private look() {
    const { stream, car: { s }, traffic } = this.g, n = stream.stats.built; if (!(Math.hypot(s.x - this.signsAt.x, s.z - this.signsAt.z) < 40) || n !== this.signsAt.n) {
      this.signsAt = { x: s.x, z: s.z, n }; const old = new Map(this.signs.map((q) => [q.x + ',' + q.z, q])); this.signs = []; for (const c of stream.slots.values()) { const X = c.cx * CHUNK, Z = c.cz * CHUNK, P = c.props; if (Math.abs(X + 250 - s.x) > 400 || Math.abs(Z + 250 - s.z) > 400) continue; for (let i = 0; i < P.length; i += PROP) if (P[i] === K.sign) { const x = P[i + 1] + X, z = P[i + 3] + Z; this.signs.push(old.get(x + ',' + z) ?? { x, z, yaw: P[i + 4], p: P[i + 5] }); } } }
    this.cars.length = 0; for (const a of traffic.agents) if (a.on) this.cars.push(a);
  }
  /** The first light of the lesson turns red in front of the player: the clock of all lights is moved on while the car is still well away. */
  private holdFirst() {
    const T = this.g.traffic, s = this.g.car.s, hx = Math.sin(s.yaw), hz = -Math.cos(s.yaw); for (const j of junctionsNear(s.x, s.z, 110)) for (const q of j.stops) {
      const dx = q.x - s.x, dz = q.z - s.z, f = dx * hx + dz * hz; if (Math.cos(q.h - s.yaw) < 0.8 || f < 30 || f > 80 || Math.abs(dx * -hz + dz * hx) > q.hw + 1) continue; this.held = true;
      const c = (t: number) => light(q.junction, q.phase, t), now = c(T.time); if (now === 'yellow' || (now === 'red' && c(T.time + 12) === 'red')) return;
      for (let t = 0; t < CYCLE; t += 0.1) if (c(T.time + t) === (now === 'green' ? 'yellow' : 'red') && c(T.time + t - 0.1) === (now === 'green' ? 'green' : 'yellow')) { T.time += t; return; } return;
    }
  }
  private banner() { const f = this.g.follow!, k = f.length + ',' + (this.g.stream.stats.pending === 0); if (k === this.marked || f.length - f.s > 260) return; this.marked = k; const P = f.pts, n = P.length, x = P[n - 2], z = P[n - 1], r = this.g.stream.ground.nearestRoad(x, z, 12); this.view.finish({ x, z, yaw: Math.atan2(x - P[n - 4], -(z - P[n - 3])), hw: r ? roadWidth(r.road.cls, r.road.oneway, r.road.link) / 2 : 5 }); }
  private note(n: Note) { this.noteT = n.good ? 2.6 : 4.5; this.show(n); if (!useStore.getState().mute) this.g.sound.tick(n.good); }
  private show(note?: Note | null) {
    this.dirty = false; const S = this.session, c = useStore.getState(), t = this.tasks.find((q) => q.state !== 'done'); if (note === null) this.noteT = 0;
    c.set({ lesson: { id: this.lesson.id, score: S.score, goals: S.goals.map((g) => ({ ...g })), step: this.lesson.steps ? S.step : -1, park: t ? { state: t.state, reverse: t.bay.reverse } : null, note: note === undefined ? c.lesson?.note ?? null : note } });
  }
  private finish() {
    const r = this.session.over!; if (useStore.getState().result) return; useStore.getState().set({ result: r, phase: 'paused', map: false }); this.g.sound.update(0, 0, 0, false, false);
    void loadProgress().then((p) => { const n = record({ ...useStore.getState().learned, ...p }, r); useStore.getState().set({ learned: n }); return saveProgress(n); });
  }
  /** Goals in metres change all the time: refresh the display now and then. */
  refresh() { if (!this.session.over) this.dirty = true; }
  dispose() { this.dead = true; this.view.dispose(); this.g.traffic.max = this.g.P.traffic; this.g.traffic.park([]); useStore.getState().set({ lesson: null }); }
}
