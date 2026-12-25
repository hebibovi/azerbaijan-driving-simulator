/** Drives a highway challenge with the game's own physics, traffic, examiner and attempt, without a browser. Only the chunks around the car are kept, so it can be a long way. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CHUNK, roadWidth } from '../../src/core/geo';
import { Follower } from '../../src/game/autopilot';
import { Attempt } from '../../src/highway/attempt';
import type { Challenge } from '../../src/highway/challenges';
import { RATE } from '../../src/highway/score';
import { NavGraph, type Route } from '../../src/nav/graph';
import { Examiner, type Sign } from '../../src/school/examiner';
import { tour } from '../../src/school/tour';
import { Traffic } from '../../src/traffic/traffic';
import { Car, type Controls } from '../../src/vehicle/physics';
import { Signals } from '../../src/vehicle/signals';
import { Ground } from '../../src/world/ground';
import { K, PROP } from '../../src/world/infra';
import { buildAt, far } from './pupil';
import { type Habits, pilot, rng } from './pilot';

let G: NavGraph | null = null;
/** The whole country. */
export const country = () => { if (!G) { G = new NavGraph(); for (const f of ['nav-a', 'nav-c']) G.add(gunzipSync(readFileSync(`public/data/${f}.bin`))); } return G; };
export const wayOf = async (c: Pick<Challenge, 'start' | 'via'>) => (await tour((a, b) => country().route(a[0], a[1], b[0], b[1], a[2], a[3]), c.start, c.via))! as Route;
type Built = ReturnType<typeof buildAt>; const kept = new Map<string, Built>(), WINDOW = 2;
export class Strip {
  ground = new Ground(far); signs: Sign[] = []; traffic: Traffic; private at = ''; private all = new Map<string, Sign[]>();
  constructor(seed: number) { this.traffic = new Traffic(this.ground, null); this.traffic.restart(rng(seed)); }
  move(x: number, z: number) {
    const a = Math.floor(x / CHUNK), b = Math.floor(z / CHUNK), k = a + ',' + b; if (k === this.at) return; this.at = k; const want = new Set<string>(), g = this.ground.chunks; for (let i = -WINDOW; i <= WINDOW; i++) for (let j = -WINDOW; j <= WINDOW; j++) want.add(a + i + ',' + (b + j));
    for (const q of [...g.keys()]) if (!want.has(q)) { g.delete(q); this.all.delete(q); } for (const q of want) if (!g.has(q)) { const [cx, cz] = q.split(',').map(Number); let m = kept.get(q); if (!m) { kept.set(q, (m = buildAt(cx, cz))); if (kept.size > 60) kept.delete(kept.keys().next().value!); } g.set(q, m.phys); const S: Sign[] = []; for (let i = 0; i < m.props.length; i += PROP) if (m.props[i] === K.sign) S.push({ x: m.props[i + 1] + cx * CHUNK, z: m.props[i + 3] + cz * CHUNK, yaw: m.props[i + 4], p: m.props[i + 5] }); this.all.set(q, S); }
    this.signs = [...this.all.values()].flat(); this.traffic.rebuild();
  }
}
export interface Cruise { att: Attempt; car: Car; log: { t: number; id: string; m: number; x: number; z: number }[]; stuck: boolean; way: Route; worst: number }
/** `hands` changes what the driver does; `look` is called every step. */
export async function cruise(c: Challenge, H: Habits = {}, o: { seed?: number; hands?: (q: Controls, a: Attempt, car: Car) => Controls; stop?: (a: Attempt) => boolean } = {}): Promise<Cruise> {
  const way = await wayOf(c), W = new Strip(o.seed ?? c.seed), T = W.traffic; W.move(c.start[0], c.start[1]); T.max = c.traffic;
  const car = new Car(W.ground, (x, z) => W.ground.nearestRoad(x, z, 9, undefined, (q) => roadWidth(q.cls, q.oneway, q.link) / 2)?.dist ?? 9), sig = new Signals(), att = new Attempt(c), ex = new Examiner(att, c.type === 'safe'), f = new Follower(way.pts), log: Cruise['log'] = []; f.reach = 60;
  att.onRemark = (r) => log.push({ t: +att.seconds.toFixed(1), id: 'fault' in r ? r.fault : `gate${r.gate}${r.ok ? '' : ' late'}`, m: Math.round(att.t.metres), x: Math.round(car.s.x), z: Math.round(car.s.z) }); car.place(...c.start); car.onHit = (v, a) => ex.hit(v, a, car.speed);
  const head = pilot({ pts: way.pts, start: c.start, car, traffic: T, signs: () => W.signs, signals: sig, session: { goals: [], step: -1 } }, { cruise: c.hold ? c.hold / 3.6 : c.limit / 3.6, ...H }); let n = 0, still = 0, stuck = false, worst = 0, q: Controls = { throttle: 0, brake: 0, steer: 0, hand: true };
  while (!att.over && !o.stop?.(att)) {
    const s = car.s; W.move(s.x, s.z); if (n++ % 2 === 0) q = head(2 / RATE); car.update(1 / RATE, o.hands ? o.hands(q, att, car) : q); sig.update(1 / RATE, false, s.yawRate, s.steer); T.update(1 / RATE, car); f.update(car.s.x, car.s.z); worst = Math.max(worst, f.off);
    if (n % 3 === 0) ex.tick(3 / RATE, { x: car.s.x, z: car.s.z, yaw: car.s.yaw, speed: car.speed, yawRate: car.s.yawRate, onRoad: car.s.onRoad, drift: car.s.drift, turn: sig.turn, lit: sig.lit, dark: false }, { graph: T.graph, time: T.time, signs: W.signs, cars: T.agents.filter((a) => a.on) }); att.step(f.s, car.speed, ex.limit);
    still = Math.abs(car.speed) < 0.2 ? still + 1 : 0; if (still > 60 * RATE) { stuck = true; break; }
  }
  return { att, car, log, stuck, way, worst };
}
