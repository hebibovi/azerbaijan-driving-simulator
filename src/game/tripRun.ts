import { kvSet } from '../core/idb';
import { useStore } from '../core/store';
import { cityOf } from '../trip/cities';
import { finish, pointOf, step, type Trip } from '../trip/trip';
import type { Game } from './Game';

const set = useStore.getState().set;
/** The road trip being driven: keeps the route on the destination, counts, and notices the arrival. The player drives; nothing here touches the car. */
export class TripRun {
  private askT = 0; private tank: { fuel: number } | null = null; private had = 0;
  constructor(private g: Game, public t: Trip) {}
  get stop() { const [x, z] = pointOf(this.t.to); return { x, z, az: cityOf(this.t.to)!.az, en: cityOf(this.t.to)!.en }; }
  /** `fuel`: the state of the car, which can be another car after a visit to the garage. */
  step(dt: number, fuel: { fuel: number }) {
    const s = this.g.car.s; if (this.tank === fuel) this.t.fuel += Math.max(0, this.had - fuel.fuel); this.tank = fuel; this.had = fuel.fuel; if (step(this.t, s.x, s.z, this.g.car.speed, dt)) this.arrive();
  }
  /** A few times a second. The player may drive to a filling station in between; after that the route leads on. */
  tick(now: number) {
    const g = this.g, own = g.dest !== null && g.dest === g.taskDest; if (now - this.askT > (g.dest ? 15000 : 500) && (!g.dest || (own && !g.route))) { this.askT = now; const p = this.stop; void g.setDestination(p.x, p.z, p[useStore.getState().lang]); g.taskDest = g.dest; }
    if (own && g.follow) { const r = g.remaining(); this.t.left = r.left; this.t.eta = r.eta; } set({ trip: { ...this.t } });
  }
  hit(v: number) { if (v >= 1 && this.t.s > 0) this.t.hits++; }
  store() { const { x, z, yaw } = this.g.car.s; this.t.at = [x, z, yaw]; const all = { ...useStore.getState().trips, now: { ...this.t } }; set({ trips: all }); void kvSet('trips', all); }
  private arrive() { const { all, result } = finish(useStore.getState().trips, this.t, Date.now()), log = useStore.getState().log; set({ trips: all, trip: null, log: { ...log, arrivals: log.arrivals + 1, seen: result.to === 'baku' || log.seen.includes(result.to) ? log.seen : [...log.seen, result.to] } }); void kvSet('trips', all); this.g.tripOver(result); }
}
/** Another drive begins: an unfinished trip waits where the car was left. */
export function shelve(drop = false) { const all = useStore.getState().trips; if (!all.now || (!drop && !all.now.live)) return; const next = { ...all, now: drop ? null : { ...all.now, live: false } }; set({ trips: next }); void kvSet('trips', next); }
