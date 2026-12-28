import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { PROFILES } from '../src/core/config';
import { CHUNK, toWorld } from '../src/core/geo';
import { along, bend, LaneGraph, offsetOf } from '../src/traffic/lanes';
import { CYCLE, JUNCTIONS, light, TIMES } from '../src/traffic/signals';
import { Traffic } from '../src/traffic/traffic';
import { Follower } from '../src/game/autopilot';
import { type Car, Car as VehiclePhysics } from '../src/vehicle/physics';
import { decodePack, packFor, type Manifest, type Pack, type Road } from '../src/world/pack';

const D = 'public/data/', man: Manifest = JSON.parse(readFileSync(D + 'manifest.json', 'utf8')), packs = new Map<string, Pack>();
type Chunks = Map<string, { roads: Road[] }>;
const ground = (chunks: Chunks) => ({ chunks, get: (i: number, j: number) => chunks.get(i + ',' + j), height: () => 0 }) as unknown as ConstructorParameters<typeof Traffic>[0];
function city(x: number, z: number, n = 2) { const m: Chunks = new Map(), a = Math.floor(x / CHUNK), b = Math.floor(z / CHUNK); for (let j = b - n; j <= b + n; j++) for (let i = a - n; i <= a + n; i++) { const f = packFor(man, i, j); if (!f) continue; let p = packs.get(f.name); if (!p) packs.set(f.name, (p = decodePack(gunzipSync(readFileSync(`${D}packs/${f.name}.bin`)), f.region, f.pi, f.pj))); const c = p.chunks.get(i + ',' + j); if (c) m.set(i + ',' + j, c); } return ground(m); }
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const player = (x: number, z: number, yaw = 0, v = 0, y = 90) => ({ s: { x, z, y, yaw, vx: Math.sin(yaw) * v, vz: -Math.cos(yaw) * v }, obstacles: [] }) as unknown as Car;
const road = (pts: number[], o: Partial<Road> = {}): Road => ({ cls: 4, oneway: false, link: false, unpaved: false, j0: true, j1: true, speed: 50, name: '', pts: new Float32Array(pts), deck: null, bridge: null, ...o });
/** A made-up map in one chunk, away from every real traffic light. */
const FREE = [-200, -200] as const, X0 = FREE[0] * CHUNK, Z0 = FREE[1] * CHUNK, made = (roads: Road[], seed = 1) => { const T = new Traffic(ground(new Map([[FREE.join(), { roads: [...roads, ...Array.from({ length: 61 }, (_, i) => road([i * 8, 2, i * 8 + 6, 2], { cls: 6 }))] }]])), null, rng(seed)); T.rebuild(); T.max = 0; return T; };
type Agent = Traffic['agents'][number];
const put = (T: Traffic, i: number, link: number, dir: 1 | -1, at: number, v: number, k = 0) => { T.place(T.agents[i], T.graph.links[link], dir, at, v, k); T.agents[i].zeal = 1; return T.agents[i]; };
const far = player(X0 + 250, Z0 + 250), run = (T: Traffic, sec: number, each: (t: number) => void = () => {}, p: Car = far) => { T.max = T.agents.filter((a) => a.on).length; const n = T.max; for (let i = 0; i < sec * 30; i++) { T.max = n; (T as unknown as { spawnT: number }).spawnT = 9;   // no newcomers
    T.update(1 / 30, p); each(i / 30); } };
const touch = (a: Agent, b: Agent) => { if (!a.on || !b.on) return false; for (const p of [-1.3, 0, 1.3]) for (const q of [-1.3, 0, 1.3]) if (Math.hypot(a.x + Math.sin(a.yaw) * p - b.x - Math.sin(b.yaw) * q, a.z - Math.cos(a.yaw) * p - b.z + Math.cos(b.yaw) * q) < 1.75) return true; return false; };

describe('traffic lights', () => {
  it('stand at real junctions, and the roads that cross never have green together', () => {
    expect(JUNCTIONS.length).toBeGreaterThan(400); for (const j of JUNCTIONS) { expect(j.stops.length).toBeGreaterThan(0); for (const s of j.stops) { const d = Math.hypot(s.x - j.x, s.z - j.z) - j.r; expect(d).toBeGreaterThan(-1.5); expect(d).toBeLessThan(26); /* a stop moves back when it would lie on a crossing or another road */ } }
    for (const id of [0, 7, 200]) { const seen = new Set<string>(); for (let t = 0; t < CYCLE; t += 0.25) { const a = light(id, 0, t), b = light(id, 1, t); seen.add(a + b); expect(a === 'red' || b === 'red').toBe(true); expect(light(id, 0, t + CYCLE)).toBe(a); } expect([...seen].sort()).toEqual(['greenred', 'redgreen', 'redred', 'redyellow', 'yellowred']); }
  });
  it('are found on the loaded roads, in the right direction', () => {
    const [x, z] = toWorld(49.8437, 40.3706), T = new Traffic(city(x, z), null, rng(1)); T.rebuild(); let n = 0; const o = { x: 0, z: 0, tx: 0, tz: 0 }; for (const l of T.graph.links) l.stops.forEach((S, i) => S.forEach(({ at, stop }) => { n++; const p = along(l, at, i ? -1 : 1, o); expect(Math.hypot(p.x - stop.x, p.z - stop.z)).toBeLessThan(4); expect(p.tx * Math.sin(stop.h) - p.tz * Math.cos(stop.h)).toBeGreaterThan(0.7); })); expect(n).toBeGreaterThan(40);
  });
  it('a car stops at the line on red and drives on at green', () => {
    const [x, z] = toWorld(49.8437, 40.3706), T = new Traffic(city(x, z), null, rng(4)); T.rebuild(); let tried = 0;
    for (const l of T.graph.links) { const s = l.stops[0][0]; if (!s || s.at < 90 || tried > 7) continue; tried++; T.clear(); const J = s.stop.junction; T.time = 0; while (!(light(J, s.stop.phase, T.time) === 'red' && light(J, s.stop.phase, T.time - 0.2) !== 'red')) T.time += 0.1;
      const a = T.agents[0]; T.place(a, l, 1, s.at - 80, 11, 0); const m = a.path.marks.find((q) => q.stop === s.stop)!; let stood = Infinity, crossed = ''; run(T, CYCLE, () => { if (a.v < 0.1 && stood === Infinity) stood = m.s - a.s - 2.35; if (!crossed && a.s + 2.35 > m.s + 0.6) crossed = light(J, s.stop.phase, T.time); }, player(s.stop.x + 90, s.stop.z));
      expect(stood).toBeGreaterThan(-0.6); expect(stood).toBeLessThan(3); expect(crossed).toBe('green'); }
    expect(tried).toBeGreaterThan(4);
  });
});
describe('autopilot', () => {
  it('stops at a red light and drives on at green; the performance test does not', () => {
    const J = JUNCTIONS.find((j) => j.stops.length === 4)!, s = J.stops[0], fx = Math.sin(s.h), fz = -Math.cos(s.h), T = new Traffic(ground(new Map()), null, rng(1)); while (light(J.id, s.phase, T.time) === 'green' || light(J.id, s.phase, T.time - 0.1) !== 'green') T.time += 0.1; T.time += TIMES.yellow;
    for (const obey of [true, false]) { const c = new VehiclePhysics({ height: () => 0, terrain: () => 0, walls: (_x: number, _z: number, _r: number, _y: number, o: unknown[]) => o, nearestRoad: () => ({ dist: 0, hw: 5 }), water: () => false } as never), x0 = s.x - fx * 100 - fz * 2, z0 = s.z - fz * 100 + fx * 2, f = new Follower(new Float32Array([0, 100, 200, 300, 400, 600].flatMap((d) => [x0 + fx * d, z0 + fz * d]))); c.place(x0, z0, s.h, 0); const t0 = T.time; let red = 0, done = 0; for (let i = 0; i < 60 * 60 && !done; i++) { T.time += 1 / 60; f.update(c.s.x, c.s.z); c.update(1 / 60, f.drive(c, 14, obey ? T.red(c.s.x, c.s.z, c.s.yaw) : Infinity)); if (f.s > 101) { done = T.time - t0; red = light(J.id, s.phase, T.time) === 'green' ? 0 : 1; } } expect(done).toBeGreaterThan(0); if (obey) { expect(red).toBe(0); expect(done).toBeGreaterThan(15); } else expect(done).toBeLessThan(15); T.time = t0; }
  });
});
describe('lanes', () => {
  it('cars drive in the middle of a lane on their own side, on real streets', () => {
    const [x, z] = toWorld(49.8703, 40.402), T = new Traffic(city(x, z), null, rng(3)); T.rebuild(); T.max = 6; T.clear(); const o = { x: 0, z: 0, tx: 0, tz: 0 }; let n = 0, good = 0; const p = player(x, z);
    for (let i = 0; i < 90 * 30; i++) { T.update(1 / 30, p); if (i % 15) continue; for (const a of T.agents) { if (!a.on) continue; const L = a.path.leg(a.s), l = L.way.link, at = L.at + (a.s - L.s) * L.way.dir; if (at < 20 || at > l.len - 20) continue; let d = Infinity; for (let k = 0; k < l.lanes; k++) for (let e = -4; e <= 4; e++) { const c = along(l, at + e, L.way.dir, o), f = offsetOf(l, k); d = Math.min(d, Math.hypot(c.x - c.tz * f - a.x, c.z + c.tx * f - a.z)); } n++; if (d < 0.9) good++; } }
    expect(n).toBeGreaterThan(150); expect(good / n).toBeGreaterThan(0.8);   // the rest are moving over for a turn
  });
  it('takes the inner lane for a left turn, the kerb lane for a right turn', () => {
    const wide = { cls: 2, speed: 60 }; for (const [to, lane] of [[[250, 250, 250, 480], 0], [[250, 250, 250, 20], 1]] as const) for (const from of [0, 1]) { const T = made([road([10, 250, 250, 250], wide), road([...to])]); const a = put(T, 0, 0, 1, 170, 10, from), L = a.path.legs[0]; expect(L.k).toBe(lane); expect(a.path.legs[1].way.link).toBe(T.graph.links[1]); expect(a.path.turns[0].dir).toBe(lane ? -1 : 1); }
  });
  it('slows down for a bend and for a lower speed limit', () => {
    const T = made([road([10, 250, 250, 250], { speed: 70 }), road([250, 250, 250, 480], { speed: 30 })]), a = put(T, 0, 0, 1, 20, 15); let top = 0, turn = 99, after = 0; run(T, 40, () => { const L = a.path.leg(a.s); top = Math.max(top, a.v); if (Math.abs(a.x - X0 - 250) < 8 && Math.abs(a.z - Z0 - 250) < 8) turn = Math.min(turn, a.v); if (L.way.link === T.graph.links[1] && a.s > L.s + 60) after = Math.max(after, a.v); }); expect(top).toBeGreaterThan(14); expect(turn).toBeLessThan(6.5); expect(after).toBeGreaterThan(5); expect(after).toBeLessThan(8.4);
  });
  it('goes round a car that stands in the lane where there is a second lane, and waits where there is none', () => {
    for (const cls of [2, 5]) { const T = made([road([10, 250, 490, 250], { cls })]), a = put(T, 0, 0, 1, 40, 12), p = player(X0 + 160, Z0 + 250 + offsetOf(T.graph.links[0], 0), Math.PI / 2, 0, 0); let min = 99; run(T, 30, () => { min = Math.min(min, Math.hypot(a.x - p.s.x, a.z - p.s.z)); }, p); expect(min).toBeGreaterThan(cls === 2 ? 2.4 : 4.8); if (cls === 2) expect(a.x).toBeGreaterThan(X0 + 200); else { expect(a.x).toBeLessThan(X0 + 156); expect(a.x).toBeGreaterThan(X0 + 146); expect(a.v).toBeLessThan(0.1); } }
  });
});
describe('following', () => {
  const long = [road([5, 250, 495, 250])];
  it('keeps a safe gap that grows with speed, and does not touch a car that brakes hard', () => {
    const T = made(long), b = put(T, 0, 0, 1, 90, 10), a = put(T, 1, 0, 1, 60, 12); T.agents[0].zeal = 0.6; let gap = 0; run(T, 14, () => { gap = b.x - a.x - 4.7; expect(gap).toBeGreaterThan(1.5); }); expect(gap).toBeGreaterThan(a.v * 1.2); expect(gap).toBeLessThan(a.v * 3 + 6); expect(Math.abs(a.v - b.v)).toBeLessThan(0.5);
    let min = 99; for (let i = 0; i < 240; i++) { b.stun = 1; T.update(1 / 30, far); min = Math.min(min, b.x - a.x - 4.7); } expect(b.v).toBe(0); expect(a.v).toBeLessThan(0.05); expect(min).toBeGreaterThan(0.8); expect(min).toBeLessThan(4);
  });
  it('a standing queue starts and stops without touching', () => { const T = made(long), q = [200, 192, 184, 176].map((s, i) => put(T, i, 0, 1, s, 0)); let min = 99, min2 = 99; run(T, 20, (t) => { for (let i = 1; i < 4; i++) { const d = q[i - 1].x - q[i].x - 4.7; min = Math.min(min, d); if (t > 8) min2 = Math.min(min2, d); } }); expect(min).toBeGreaterThan(1); expect(min2).toBeGreaterThan(6); });
  it('brakes for the player: one that stops, and one that cuts in', () => {
    const T = made(long), y = Z0 + 250 + offsetOf(T.graph.links[0], 0), a = put(T, 0, 0, 1, 60, 13), p = player(X0 + 90, y, Math.PI / 2, 12, 0); let min = 99; run(T, 12, () => { const v = Math.max(0, p.s.vx - 7 / 30); p.s.vx = v; p.s.x += v / 30; min = Math.min(min, p.s.x - a.x - 4.7); }, p); expect(min).toBeGreaterThan(0.5); expect(a.v).toBeLessThan(0.1);
    const U = made(long), c = put(U, 0, 0, 1, 60, 13), w = player(X0 + 130, y + 14, 0, 4, 0); let near = 99; run(U, 8, () => { w.s.z -= w.s.z > y ? 4 / 30 : 0; if (w.s.z <= y) w.s.vz = 0; near = Math.min(near, Math.hypot(w.s.x - c.x, w.s.z - c.z)); }, w); expect(near).toBeGreaterThan(3.2);
  });
});
describe('junctions', () => {
  const cross = (a: Partial<Road>, b: Partial<Road>) => [road([10, 250, 250, 250], a), road([250, 250, 490, 250], a), road([250, 10, 250, 250], b), road([250, 250, 250, 490], b)];
  it('the smaller road waits for the bigger one', () => {
    let waited = 0; for (let seed = 1; seed <= 12; seed++) { const T = made(cross({ cls: 3 }, { cls: 6 }), seed), a = put(T, 0, 0, 1, 175, 11), b = put(T, 1, 2, 1, 182, 9); let ta = 0, tb = 0; run(T, 25, (t) => { expect(touch(a, b)).toBe(false); if (!ta && Math.hypot(a.x - X0 - 250, a.z - Z0 - 250) < 7) ta = t; if (!tb && Math.hypot(b.x - X0 - 250, b.z - Z0 - 250) < 7) tb = t; }); expect(ta).toBeGreaterThan(0); expect(tb).toBeGreaterThan(0); if (tb > ta) waited++; } expect(waited).toBe(12);
  });
  it('equal roads: four cars at once get across, none touches another', () => { for (let seed = 1; seed <= 12; seed++) { const T = made(cross({}, {}), seed), q = [put(T, 0, 0, 1, 190, 9), put(T, 1, 1, -1, 180 - 120, 9), put(T, 2, 2, 1, 190, 9), put(T, 3, 3, -1, 180 - 120, 9)], through = new Set<Agent>(); run(T, 45, () => { for (const a of q) { if (Math.hypot(a.x - X0 - 250, a.z - Z0 - 250) < 9) through.add(a); for (const b of q) if (a !== b) expect(touch(a, b)).toBe(false); } }); expect(through.size).toBe(4); } });
  it('a left turn waits for oncoming traffic', () => { const R = [road([10, 250, 250, 250]), road([250, 250, 490, 250], { cls: 5 }), road([250, 10, 250, 250])]; for (let seed = 1; seed < 40; seed++) { const T = made(R, seed), a = put(T, 0, 0, 1, 200, 9); if (a.path.legs[1].way.link !== T.graph.links[2]) continue; const b = put(T, 1, 1, -1, 60, 10); let ta = 0, tb = 0; if (b.path.legs[1].way.link !== T.graph.links[0]) continue; T.graph.links[1].rank = 4; run(T, 20, (t) => { expect(touch(a, b)).toBe(false); if (!tb && b.x < X0 + 246) tb = t; if (!ta && a.z < Z0 + 240) ta = t; }); expect(ta).toBeGreaterThan(tb); return; } throw new Error('no such pair'); });
});
describe('roundabouts', () => {
  const C = 250, R = 18, arc = (a: number, b: number) => Array.from({ length: 9 }, (_, i) => { const t = a + ((b - a) * i) / 8; return [C + R * Math.cos(t), C - R * Math.sin(t)]; }).flat(), H = Math.PI / 2, one = { oneway: true, cls: 4, speed: 40 };
  const map = () => [0, 1, 2, 3].map((i) => road(arc(i * H, (i + 1) * H), one)).concat([road([10, C, C - R, C]), road([490, C, C + R, C]), road([C, 10, C, C - R]), road([C, 490, C, C + R])]);
  it('are recognised; a square block of one-way streets is not one', () => { expect(made(map()).graph.links.filter((l) => l.ring).length).toBe(4); const sq = [[200, 300, 300, 300], [300, 300, 300, 200], [300, 200, 200, 200], [200, 200, 200, 300]].map((p) => road(p, one)); expect(made(sq).graph.links.some((l) => l.ring)).toBe(false); const [x, z] = toWorld(49.8703, 40.402), G = new LaneGraph(); G.rebuild(city(x, z).chunks); expect(G.links.filter((l) => l.ring).length).toBeGreaterThan(20); });
  it('cars go round anticlockwise, slowly, and leave again; the ring goes first', () => {
    for (let seed = 1; seed <= 10; seed++) { const T = made(map(), seed), q = [put(T, 0, 4, 1, 170, 9), put(T, 1, 5, 1, 160, 9), put(T, 2, 6, 1, 175, 9), put(T, 3, 0, 1, 8, 5)], state = new Map<Agent, number>(); let wrong = 0, top = 0;
      run(T, 50, () => { for (const a of q) { const ring = a.path.leg(a.s).way.link.ring, dx = a.x - X0 - C, dz = a.z - Z0 - C; if (ring && Math.hypot(dx, dz) < R + 3) { state.set(a, 1); top = Math.max(top, a.v); if (dx * -Math.cos(a.yaw) - dz * Math.sin(a.yaw) > 0) wrong++; } else if (state.get(a) === 1 && Math.hypot(dx, dz) > R + 15) state.set(a, 2); for (const b of q) if (a !== b) expect(touch(a, b)).toBe(false); } }); expect([...state.values()]).toEqual([2, 2, 2, 2]); expect(wrong).toBe(0); expect(top).toBeLessThan(8); }
  });
  it('a car waits at the entry while another one passes in the ring', () => { const T = made(map()), a = put(T, 0, 4, 1, 206, 7), b = put(T, 1, 1, 1, 8, 6); let enter = 0, passed = 0; run(T, 20, (t) => { if (!enter && a.path.leg(a.s).way.link.ring && Math.hypot(a.x - X0 - C, a.z - Z0 - C) < R + 2) enter = t; if (!passed && b.x < X0 + C - R + 5 && b.z > Z0 + C) passed = t; expect(touch(a, b)).toBe(false); }); expect(enter).toBeGreaterThan(0); });
});
describe('pool and detail', () => {
  it('low has at most 7 cars, medium at most 12', () => { expect(PROFILES.low.traffic).toBe(7); expect(PROFILES.medium.traffic).toBe(12); });
  it('a drive through Baku: the limit holds, slots are reused, nobody touches or runs a red light', () => {
    const [x, z] = toWorld(49.8437, 40.3706), g = city(x, z, 3), T = new Traffic(g, null, rng(5)); T.rebuild(); T.max = 6; T.clear(); const slots = [...T.agents], p = player(x - 600, z, H2, 14), buffers = new Set<unknown>(), last = new Map<Agent, { stop: Agent['path']['marks'][number] | undefined; s: number }>(); let born = 0, on = 0, n = 0, nearN = 0, farN = 0; const was = new Set<Agent>();
    for (let i = 0; i < 150 * 30; i++) { p.s.x += 14 / 30; if (p.s.x > x + 700) p.s.x -= 1300; T.update(1 / 30, p); const A = T.agents.filter((a) => a.on); n++; on += A.length; expect(A.length).toBeLessThanOrEqual(6); for (const a of A) { if (!was.has(a)) { born++; was.add(a); last.delete(a); } buffers.add(a.path.x); const l = last.get(a); if (l?.stop && l.s + 2.35 <= l.stop.s + 0.8 && a.s + 2.35 > l.stop.s + 0.8) expect(light(l.stop.stop!.junction, l.stop.stop!.phase, T.time)).not.toBe('red'); last.set(a, { stop: a.path.marks.find((m) => m.stop && m.s > a.s + 2), s: a.s }); for (const b of A) if (a !== b) expect(touch(a, b)).toBe(false); } for (const a of was) if (!a.on) was.delete(a); nearN += T.stats.near; farN += T.stats.far; }
    expect(on / n).toBeGreaterThan(4.5); expect(born).toBeGreaterThan(12); expect(T.agents).toEqual(slots); expect(buffers.size).toBeLessThanOrEqual(8); expect(farN).toBeGreaterThan(0); expect(nearN).toBeGreaterThan(0);
  });
  it('far cars decide a few times a second, near ones on every frame', () => { const T = made([road([5, 250, 495, 250])]); put(T, 0, 0, 1, 40, 8); const count = (p: Car) => { let c = 0; run(T, 2, () => (c += T.stats.thoughts), p); return c; }; const near = count(player(X0 + 60, Z0 + 270)), away = count(player(X0 + 260, Z0 + 250)); expect(near).toBeGreaterThan(50); expect(away).toBeLessThan(20); });
  it('a turn never goes back, against a one-way street, or through a gap', () => { const [x, z] = toWorld(49.8703, 40.402), T = new Traffic(city(x, z), null, rng(9)); T.rebuild(); let n = 0; for (const l of T.graph.links) for (const dir of (l.road.oneway ? [1] : [1, -1]) as (1 | -1)[]) { const w = T.graph.choose({ link: l, dir }, rng(n++)); if (!w) continue; expect(w.link).not.toBe(l); expect(w.link.road.oneway && w.dir < 0).toBe(false); expect(Math.abs(bend({ link: l, dir }, w))).toBeLessThan(2.61); const a = T.graph.end({ link: l, dir })!; expect(a.out.some((q) => q.link === w.link)).toBe(true); } expect(n).toBeGreaterThan(1000); });
});
const H2 = Math.PI / 2;
