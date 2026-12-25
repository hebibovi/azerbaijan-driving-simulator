/** A learner without a browser: drives a course on the real map with the real physics, lights and traffic, so that every lesson is proven to be possible. */
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CHUNK, roadWidth } from '../../src/core/geo';
import { NavGraph, type Route } from '../../src/nav/graph';
import { Examiner, type Sign } from '../../src/school/examiner';
import type { Lesson } from '../../src/school/lessons';
import { type Habits, pilot, rng } from './pilot';
import { Follower } from '../../src/game/autopilot';
import { ParkTask } from '../../src/school/parking';
import { Session } from '../../src/school/session';
import { tour } from '../../src/school/tour';
import { Traffic } from '../../src/traffic/traffic';
import { Car, DT } from '../../src/vehicle/physics';
import { Signals } from '../../src/vehicle/signals';
import { Ground } from '../../src/world/ground';
import { type ChunkInfra, decodeInfra, K, PROP, tileOf } from '../../src/world/infra';
import { INFRA_TILES } from '../../src/world/infraIndex';
import { buildChunk, type ChunkMesh } from '../../src/world/mesher';
import { decodePack, Far, type Manifest, type Pack, packFor } from '../../src/world/pack';

const D = 'public/data/', man: Manifest = JSON.parse(readFileSync(D + 'manifest.json', 'utf8')), far = new Far(gunzipSync(readFileSync(D + 'far.bin')), man.far), packs = new Map<string, Pack>(), infra = new Map<string, Map<string, ChunkInfra>>(), meshes = new Map<string, ChunkMesh>();
const packAt = (x: number, z: number) => { const f = packFor(man, x, z); if (!f) return null; let p = packs.get(f.name); if (!p) packs.set(f.name, (p = decodePack(gunzipSync(readFileSync(`${D}packs/${f.name}.bin`)), f.region, f.pi, f.pj))); return p; };
const infraAt = (x: number, z: number) => { const t = tileOf(x, z); if (!INFRA_TILES.has(t) || !existsSync(`${D}infra/${t}.bin`)) return null; let m = infra.get(t); if (!m) infra.set(t, (m = decodeInfra(gunzipSync(readFileSync(`${D}infra/${t}.bin`)), t))); return m.get(x + ',' + z) ?? null; };
export const buildAt = (cx: number, cz: number) => buildChunk({ pack: packAt(cx, cz), far, infra: infraAt(cx, cz), cx, cz, neighbour: (x, z) => packAt(x, z)?.chunks.get(x + ',' + z) }, { lod: 0, trees: 0.6, lamps: true, texN: 256 } as Parameters<typeof buildChunk>[1]);
export const meshAt = (cx: number, cz: number) => { const k = cx + ',' + cz; let m = meshes.get(k); if (!m) meshes.set(k, (m = buildAt(cx, cz))); return m; };
export { far };
let g: NavGraph | null = null; export const nav = () => { if (!g) { g = new NavGraph(); g.add(gunzipSync(readFileSync(D + 'nav-a.bin'))); } return g; };
export { rng };

export interface Scene { ground: Ground; traffic: Traffic; signs: Sign[] }
/** The map around some points, ready to drive on. */
export function scene(pts: ArrayLike<number>, seed = 1, around = 1): Scene {
  const keys = new Set<string>(); for (let i = 0; i < pts.length; i += 2) { const a = Math.floor(pts[i] / CHUNK), b = Math.floor(pts[i + 1] / CHUNK); for (let j = -around; j <= around; j++) for (let k = -around; k <= around; k++) keys.add(a + k + ',' + (b + j)); }
  const ground = new Ground(far), signs: Sign[] = []; for (const k of keys) { const [cx, cz] = k.split(',').map(Number), m = meshAt(cx, cz); ground.chunks.set(k, m.phys); for (let i = 0; i < m.props.length; i += PROP) if (m.props[i] === K.sign) signs.push({ x: m.props[i + 1] + cx * CHUNK, z: m.props[i + 3] + cz * CHUNK, yaw: m.props[i + 4], p: m.props[i + 5] }); }
  const traffic = new Traffic(ground, null, rng(seed)); traffic.rebuild(); return { ground, traffic, signs };
}
/** Habits that a careful driver does not have. */
export type { Habits };
export interface Drive { session: Session; car: Car; log: { t: number; id: string; x: number; z: number }[]; stuck: boolean; route: Route }
const O: Spot = { x: 0, z: 0, tx: 0, tz: 0 }, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export async function drive(lesson: Lesson, H: Habits = {}, seed = 1, limit = 900): Promise<Drive> {
  const N = nav(), c = lesson.course, route = (await tour((a, b) => N.route(a[0], a[1], b[0], b[1], a[2], a[3]), c.start, c.via))!; if (!route) throw new Error('no route for ' + lesson.id);
  const W = scene(route.pts, seed), T = W.traffic, G = T.graph; T.max = H.trafficMax ?? 6; const f = new Follower(route.pts); f.reach = 45;
  const car = new Car(W.ground, (x, z) => W.ground.nearestRoad(x, z, 9, undefined, (q) => roadWidth(q.cls, q.oneway, q.link) / 2)?.dist ?? 9), sig = new Signals(), session = new Session(lesson), log: Drive['log'] = [], ex = new Examiner(session, lesson.strict); let t = 0, acc = 0, still = 0, stuck = false;
  session.onNote = (n) => log.push({ t: +t.toFixed(1), id: (n.good ? '+' : '-') + n.id, x: Math.round(car.s.x), z: Math.round(car.s.z) }); car.place(...c.start); car.onHit = (v, a) => ex.hit(v, a, car.speed); T.clear();
  const head = pilot({ pts: route.pts, start: c.start, car, traffic: T, signs: () => W.signs, signals: sig, session }, H), cars = () => T.agents.filter((a) => a.on).map((a) => ({ x: a.x, z: a.z, yaw: a.yaw, v: a.v }));
  while (!session.over && t < limit) {
    const s = car.s, v = car.speed; t += DT * 2; car.update(DT * 2, head(DT * 2)); sig.update(DT * 2, false, car.s.yawRate, car.s.steer); T.update(DT * 2, car);
    session.drive(DT * 2, car.speed); acc += DT * 2; if (acc > 0.048) { ex.tick(acc, { x: s.x, z: s.z, yaw: s.yaw, speed: car.speed, yawRate: s.yawRate, onRoad: s.onRoad, drift: s.drift, turn: sig.turn, lit: sig.lit, dark: false }, { graph: G, time: T.time, signs: W.signs, cars: cars() }); acc = 0; }
    f.update(car.s.x, car.s.z); if (f.length - f.s < 12) session.arrive(); still = Math.abs(v) < 0.2 ? still + DT * 2 : 0; if (still > 75) { stuck = true; break; }
  }
  return { session, car, log, stuck, route };
}

/** Parking bays around a point exactly as the game paints them; yaw points from the lane into the bay. */
export function bays(X: number, Z: number): { x: number; z: number; yaw: number }[] {
  const out: { x: number; z: number; yaw: number }[] = [], a = Math.floor(X / CHUNK), b = Math.floor(Z / CHUNK);
  for (let cz = b - 1; cz <= b + 1; cz++) for (let cx = a - 1; cx <= a + 1; cx++) {
    const r = meshAt(cx, cz).road as unknown as { pos: Float32Array; a4: Float32Array; ends: Float32Array } | null; if (!r) continue;
    for (let i = 0; i * 4 < r.a4.length; i++) { if (Math.round(r.a4[i * 4 + 3]) !== 24 || r.a4[i * 4] > 0 || r.a4[i * 4 + 1] > 0) continue;   // first corner of a patch with two bays: left, near
      const P = (k: number) => [r.pos[(i + k) * 3] + cx * CHUNK, r.pos[(i + k) * 3 + 2] + cz * CHUNK], [x0, z0] = P(0), [x1, z1] = P(1), [x2, z2] = P(2), ux = (x1 - x0) / 5, uz = (z1 - z0) / 5, vx = (x2 - x0) / 5, vz = (z2 - z0) / 5, k = r.ends[i * 4] > 0.5 ? 1 : -1;
      for (const e of [1.25, 3.75]) out.push({ x: x0 + ux * e + vx * 2.5, z: z0 + uz * e + vz * 2.5, yaw: Math.atan2(vx * k, -vz * k) }); }
  } return out;
}

/** Parks in every bay of a lesson: along the lane, one arc at nearly full lock, straight in. `aim` moves the end point off the middle, `turned` parks the wrong way round. */
export function park(lesson: Lesson, o: { aim?: number; turned?: boolean } = {}): { session: Session; car: Car; tasks: ParkTask[] } {
  const c = lesson.course, W = scene([c.start[0], c.start[1]]), car = new Car(W.ground, () => 0), session = new Session(lesson), ex = new Examiner(session), tasks = c.bays!.map((b) => new ParkTask(b, session)), R = 4.6, solid = (c.parked ?? []).flatMap(([x, z, y]) => [-1.2, 1.2].map((e) => ({ x: x + Math.sin(y) * e, y: 0, z: z - Math.cos(y) * e, vx: 0, vz: 0, r: 1.0 })));
  car.onHit = (v, a) => ex.hit(v, a, car.speed); car.place(...c.start); for (const q of solid) q.y = W.ground.height(q.x, q.z);
  for (const [i, t] of tasks.entries()) {
    const b = c.bays![i], rev = b.reverse !== !!o.turned, s = Math.sin(b.yaw), k = Math.cos(b.yaw), h = c.start[2], tx = Math.sin(h), tz = -Math.cos(h), far = 5.5 + 1.1, aim = o.aim ?? 0;
    // the line of the middle of the car (that is what follows the heading in the physics) in bay coordinates: u along the lane as driven, w into the bay
    const wx = (u: number, w: number) => b.x + tx * (u + aim) + s * w, wz = (u: number, w: number) => b.z + tz * (u + aim) - k * w, P: [number, number][] = [], d = rev ? 1 : -1; P.push([d * (R + 3), -far], [d * R, -far]); for (let a = 0.1; a < Math.PI / 2; a += 0.1) P.push([d * R * (1 - Math.sin(a)), -far + R * (1 - Math.cos(a))]); P.push([0, -far + R], [0, 3]);
    const line: number[][] = []; for (let q = 0; q + 1 < P.length; q++) { const n = Math.max(1, Math.ceil(Math.hypot(P[q + 1][0] - P[q][0], P[q + 1][1] - P[q][1]) / 0.1)); for (let e = 0; e < n; e++) { const u = P[q][0] + ((P[q + 1][0] - P[q][0]) * e) / n, w = P[q][1] + ((P[q + 1][1] - P[q][1]) * e) / n; line.push([wx(u, w), wz(u, w)]); } }
    const step = (thr: number, brk: number, steer: number, hand = false) => { car.obstacles = solid; car.update(DT, { throttle: thr, brake: brk, steer, hand, auto: true, again: true }); session.drive(DT, car.speed); t.tick(DT, { ...car.s, speed: car.speed }); };
        /** Follow a line with the middle of the car; dir -1 drives backwards. */
    const follow = (L: number[][], dir: 1 | -1, done: () => boolean) => { let j = 0; for (let n = 0; n < 60 * 60 && !done() && !session.over; n++) { const { x, z } = car.s; for (let q = j; q < Math.min(L.length, j + 25); q++) if (Math.hypot(L[q][0] - x, L[q][1] - z) < Math.hypot(L[j][0] - x, L[j][1] - z)) j = q; const [gx, gz] = L[Math.min(L.length - 1, j + 12)], yaw = car.s.yaw + (dir < 0 ? Math.PI : 0), e = wrap(Math.atan2(gx - x, -(gz - z)) - yaw), D = Math.max(0.6, Math.hypot(gx - x, gz - z)), delta = Math.atan2(2 * 2.7 * Math.sin(e), D) * dir, v = car.speed * dir; step(dir > 0 ? (v < 1 ? 0.25 : 0) : v > 1.3 ? 0.05 : 0, dir < 0 ? (v < 1 ? 0.3 : 0) : v > 1.4 ? 0.1 : 0, Math.max(-1, Math.min(1, delta / 0.6))); } };
    const depth = () => (car.s.x - b.x) * s - (car.s.z - b.z) * k;
    const straight = (u0: number, u1: number) => { const L: number[][] = [], n = Math.ceil(Math.abs(u1 - u0) / 0.1); for (let e = 0; e <= n; e++) { const u = u0 + ((u1 - u0) * e) / n; L.push([wx(u, -far), wz(u, -far)]); } return L; }, along = () => (car.s.x - b.x) * tx + (car.s.z - b.z) * tz - aim;
    if (rev) { follow(straight(along() + 1, R + 3.4), 1, () => along() > R + 2.6); for (let n = 0; n < 90; n++) step(0, 0, 0, true); follow(line, -1, () => depth() > -0.06); } else follow([...straight(along() + 1, -R - 3), ...line], 1, () => depth() > -0.06);
    for (let n = 0; n < 150 && t.state !== 'done'; n++) step(0, 0, 0, true); if (session.over) break;
    // back out to the lane, straight first
    const out = line.slice().reverse(); follow(out.slice(35), rev ? 1 : -1, () => (rev ? along() > R + 1.5 : along() < -R - 1.5)); for (let n = 0; n < 60; n++) step(0, 0, 0, true);
  }
  return { session, car, tasks };
}
