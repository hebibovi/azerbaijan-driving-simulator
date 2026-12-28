import { kvSet } from '../core/idb';
import { useStore } from '../core/store';
import { finish, HOLD, isThere, type Job, type Jobs, knock, newWork, siteOf, step, type Work } from '../jobs/jobs';
import type { Game } from './Game';

const set = useStore.getState().set, put = (all: Jobs) => { set({ jobs: all }); void kvSet('jobs', all); };
/** The order being worked on: keeps the route on the next stop, counts, and hands over the pay. The player drives; nothing here touches the car. */
export class JobRun {
  private askT = 0; private since = 9; private v: { x: number; z: number } | null = null; private pull = 0;
  constructor(private g: Game, public w: Work) {}
  get stop() { const { act, at } = this.w.job.stops[this.w.stop], s = siteOf(at)!; return { x: s.x, z: s.z, az: s.az, en: s.en, wait: act === 'take' ? 'goods' as const : act === 'board' ? 'person' as const : null, px: s.px, pz: s.pz }; }
  step(dt: number) {
    const s = this.g.car.s, a = this.v ? Math.hypot(s.vx - this.v.x, s.vz - this.v.z) / dt : 0; this.v = { x: s.vx, z: s.vz }; this.since += dt; this.pull += ((a < 25 ? a : 0) - this.pull) * Math.min(1, dt * 5);   // a crash is counted by hit()
    const act = this.w.job.stops[this.w.stop].act, e = step(this.w, { x: s.x, z: s.z, speed: this.g.car.speed, pull: this.pull }, dt); if (e === 'done') this.end(''); else if (e === 'stop') { this.g.jobStop(act === 'board' ? 'jBoarded' : act === 'take' ? 'jLoaded' : act === 'work' ? 'jWorked' : 'jHanded'); }
  }
  tick(now: number) {
    const g = this.g, own = g.dest !== null && g.dest === g.taskDest, s = this.stop, c = g.car.s; if (now - this.askT > (g.dest ? 15000 : 500) && (!g.dest || (own && !g.route))) { this.askT = now; void g.setDestination(s.x, s.z, s[useStore.getState().lang]); g.taskDest = g.dest; }
    const d = Math.hypot(c.x - s.x, c.z - s.z), w = this.w; set({ work: { ...w, left: own && g.follow && d > 40 ? g.remaining().left : d, here: isThere(w, c.x, c.z), doing: w.hold / HOLD[w.job.stops[w.stop].act] } });
  }
  hit(v: number) { if (knock(this.w, v, this.since)) this.end('broken'); if (v >= 1) this.since = 0; }
  store() { put({ ...useStore.getState().jobs, now: { ...this.w } }); }
  end(why: '' | 'broken' | 'gaveUp') { const { all, result } = finish(useStore.getState().jobs, this.w, why, Date.now()); put(all); set({ work: null }); this.g.jobOver(result); }
}
/** Another drive begins: an order that was not finished goes back. */
export function dropJob() { const all = useStore.getState().jobs; if (all.now) put(all.now.stop ? finish(all, all.now, 'gaveUp', Date.now()).all : { ...all, now: null }); }
/** Other orders on the board. */
export function reshuffle() { const all = useStore.getState().jobs; put({ ...all, n: all.n + 1 }); }
export const runFor = (g: Game, job: Job) => new JobRun(g, newWork(job));
