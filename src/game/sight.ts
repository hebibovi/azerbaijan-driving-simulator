/** What the examiner sees: the signs and cars around the player, from the objects that are really drawn there, and the player's own car. */
import { CHUNK, roadWidth } from '../core/geo';
import type { Driver, Sign, World } from '../school/examiner';
import type { Body } from '../school/place';
import { lampsOn } from '../world/daytime';
import { K, PROP } from '../world/infra';
import type { Game } from './Game';

export class Sight {
  private signs: Sign[] = []; private at = { x: NaN, z: 0, n: 0 }; private cars: Body[] = [];
  constructor(private g: Game) {}
  driver(): Driver { const c = this.g.car, s = c.s, q = this.g.signals; return { x: s.x, z: s.z, yaw: s.yaw, speed: c.speed, yawRate: s.yawRate, onRoad: s.onRoad, drift: s.drift, turn: q.turn, lit: q.lit, dark: lampsOn() }; }
  world(): World {
    const { stream, car: { s }, traffic } = this.g, n = stream.stats.built; if (!(Math.hypot(s.x - this.at.x, s.z - this.at.z) < 40) || n !== this.at.n) {
      this.at = { x: s.x, z: s.z, n }; const old = new Map(this.signs.map((q) => [q.x + ',' + q.z, q])); this.signs = []; for (const c of stream.slots.values()) { const X = c.cx * CHUNK, Z = c.cz * CHUNK, P = c.props; if (Math.abs(X + 250 - s.x) > 400 || Math.abs(Z + 250 - s.z) > 400) continue; for (let i = 0; i < P.length; i += PROP) if (P[i] === K.sign) { const x = P[i + 1] + X, z = P[i + 3] + Z; this.signs.push(old.get(x + ',' + z) ?? { x, z, yaw: P[i + 4], p: P[i + 5] }); } } }
    this.cars.length = 0; for (const a of traffic.agents) if (a.on) this.cars.push(a); return { graph: traffic.graph, time: traffic.time, signs: this.signs, cars: this.cars };
  }
  /** Where a banner hangs over the route, `m` metres along it. */
  gate(m: number) { const f = this.g.follow!, [x, z] = f.at(m), [a, b] = f.at(m - 5), r = this.g.stream.ground.nearestRoad(x, z, 12); return { x, z, yaw: Math.atan2(x - a, -(z - b)), hw: r ? roadWidth(r.road.cls, r.road.oneway, r.road.link) / 2 : 5 }; }
}
