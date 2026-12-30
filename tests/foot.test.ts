import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { roadWidth, toWorld } from '../src/core/geo';
import { rng } from '../src/core/rng';
import { Board, fromCar, type Stage, stand, toCar, way } from '../src/foot/board';
import { Figure } from '../src/foot/figure';
import { CAST, type Cast, readPerson, setPerson } from '../src/foot/people';
import { CUES, TUNES } from '../src/foot/meme';
import { cleanMeme } from '../src/foot/memeSet';
import { type Doing, Owners } from '../src/foot/npc';
import { CLIPS, type ClipName, EMOTES, NAMES } from '../src/foot/rig';
import { BODY, HL, HW, RUN, shove, WALK, Walker } from '../src/foot/walker';
import { cleanYard, free, kerb, nearest, without } from '../src/foot/yard';
import { KINDS } from '../src/traffic/fleet';
import { Traffic } from '../src/traffic/traffic';
import { CarModel, loadCars } from '../src/vehicle/carModel';
import { defaultLook } from '../src/vehicle/customization';
import type { DoorSpec, Side } from '../src/vehicle/door';
import { Car } from '../src/vehicle/physics';
import { VEHICLES } from '../src/vehicle/registry';
import { STAND } from '../src/world/infill';
import { People } from '../src/world/people';
import { tow, towed } from '../src/world/towed';
import { City } from './city';

const flat = { height: () => 0, water: (x: number) => x > 40, walls: (x: number, _z: number, r: number, _y: number, o: { nx: number; nz: number; depth: number }[]) => { o.length = 0; if (x - r < -20) o.push({ nx: -1 * -1, nz: 0, depth: -20 - (x - r) }); return o; } } as never;
const T = 1 / 60;
describe('walking', () => {
  it('walks, runs and jumps at a human pace', () => {
    const w = new Walker(flat); w.place(0, 0, 0); for (let i = 0; i < 120; i++) w.update(T, 0, -1, WALK, []); expect(w.speed).toBeCloseTo(WALK, 1); expect(w.z).toBeLessThan(-2.8); expect(Math.abs(w.yaw)).toBeLessThan(0.01); for (let i = 0; i < 60; i++) w.update(T, 1, 0, RUN, []); expect(w.speed).toBeCloseTo(RUN, 0); expect(w.yaw).toBeCloseTo(Math.PI / 2, 1);
    expect(w.jump()).toBe(true); expect(w.jump()).toBe(false); let top = 0, t = 0; while (w.air && t < 3) { w.update(T, 0, 0, WALK, []); top = Math.max(top, w.y); t += T; } expect(top).toBeGreaterThan(0.55); expect(top).toBeLessThan(1.1); expect(w.y).toBe(0); expect(t).toBeLessThan(1);
  });
  it('stops at walls, at the sea and at cars, at any frame rate', () => {
    for (const dt of [1 / 60, 1 / 12, 0.25]) { const w = new Walker(flat); w.place(-18, 0, 0); for (let t = 0; t < 4; t += dt) w.update(dt, -1, 0, RUN, []); expect(w.x).toBeGreaterThan(-20); w.place(38, 0, 0); for (let t = 0; t < 4; t += dt) w.update(dt, 1, 0, RUN, []); expect(w.x).toBeLessThanOrEqual(40);
      const car = { x: 0, y: 0, z: 0, yaw: 0.7 }; for (let a = 0; a < 6.28; a += 0.5) { w.place(Math.sin(a) * 6, Math.cos(a) * 6, 0); for (let t = 0; t < 3; t += dt) { w.update(dt, -Math.sin(a), -Math.cos(a), RUN, [car]); const p = fromCar(car, w.x, w.z); expect(Math.abs(p.x) < HW + BODY - 0.05 && Math.abs(p.z) < HL + BODY - 0.05).toBe(false); } } }
  });
});
describe('getting in and out', () => {
  // the number plate is painted on a canvas, which the test has no need of
  const pen: unknown = new Proxy(function () {}, { get: (_t, k) => (k === 'width' ? 10 : pen), apply: () => pen, set: () => true }); beforeAll(() => { vi.stubGlobal('Path2D', class { addPath() {} }); vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen, width: 1, height: 1 }) }); vi.stubGlobal('fetch', async (u: string) => new Response(new Uint8Array(readFileSync('public/' + u.split('?')[0])))); }); afterAll(() => { vi.unstubAllGlobals(); });
  for (const v of VEHICLES) it(`${v.name}: round the car, through the door, under the roof, and out again`, async () => {
    await loadCars('', [v.model]); const m = new CarModel(v.model, { look: defaultLook(v) }), d = m.door!; expect(d).toBeTruthy(); expect(d.z1 - d.z0).toBeGreaterThan(0.8); expect(d.z1 - d.z0).toBeLessThan(1.6); board(d);
    // the body gives up the piece that the door is, and gets it back
    const cut = () => { let n = 0; m.body.traverse((q) => { if (q instanceof THREE.Mesh && (q.material as THREE.Material).clippingPlanes?.length) n++; }); return n; }; expect(cut()).toBe(0); for (const side of [-1, 1] as Side[]) { m.swing(side, 0.5); expect(cut()).toBeGreaterThan(3); m.swing(side, 0); let seen = 0; m.body.traverseVisible((q) => { if (q instanceof THREE.Mesh && (q.material as THREE.Material).clippingPlanes?.length) seen++; }); expect(seen).toBe(0); } m.dispose();
  });
});
function board(d: DoorSpec) {
  const car = { x: 120, y: 0, z: -80, yaw: 2.1 }, w = new Walker({ ...(flat as object), water: () => false } as never); for (const side of [-1, 1] as Side[]) for (let a = 0; a < 6.28; a += 0.7) {
    const s = toCar(car, Math.sin(a) * 3.4, Math.cos(a) * 3.4); w.place(s.x, s.z, 0); const path = way(d, side, Math.sin(a) * 3.4, Math.cos(a) * 3.4); let t = 0; while (path.length && t < 14) { const to = toCar(car, path[0].x, path[0].z), dx = to.x - w.x, dz = to.z - w.z, l = Math.hypot(dx, dz); if (l < (path.length === 1 ? 0.09 : 0.3)) { path.shift(); continue; } w.update(T, dx / l, dz / l, Math.min(2.7, path.length === 1 ? Math.max(0.5, l * 2.2) : 2.7), [car]); t += T; } expect(path.length, `side ${side}, from ${a.toFixed(1)}`).toBe(0); expect(t).toBeLessThan(9);
  }
  for (const size of Object.values(CAST)) for (const side of [-1, 1] as Side[]) { const { hips, tall } = size, b = new Board(size), seen: Stage[] = [], S = stand(d, side); let last = { x: S.x, y: 0, z: S.z }, worst = 0, shut = true; b.enter(d, side, S); b.go('open'); const follow = () => { const p = b.show(d); worst = Math.max(worst, Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)); last = p; if (b.stage === 'in' || b.stage === 'out') shut &&= b.door === 1; };
    for (let i = 0; i < 400 && b.stage !== 'seated'; i++) { const q = b.update(T); if (q) seen.push(q); follow(); } expect(seen).toEqual(['in', 'shut', 'seated']); expect(b.door).toBe(0); const p = b.show(d); expect(p.x).toBeCloseTo(d.seat[0]); expect(p.x).toBeLessThan(0); expect(p.y + hips * p.scale + tall * p.scale).toBeLessThan(d.roof); expect(p.scale).toBeGreaterThan(0.55);
    b.leave(side); for (let i = 0; i < 400 && b.stage !== 'free'; i++) { const q = b.update(T); if (q) seen.push(q); follow(); } expect(seen.slice(3)).toEqual(['out', 'close', 'free']); expect(Math.hypot(last.x - S.x, last.z - S.z)).toBeLessThan(0.05); expect(last.y).toBeLessThan(0.02); expect(worst).toBeLessThan(0.12); expect(shut).toBe(true); expect(Math.abs(S.x)).toBeGreaterThan(HW + BODY); }
}
describe('figures', () => {
  const file = (c: string) => { const b = readFileSync(`public/data/people/${c}.bin`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; }, all = Object.keys(CAST) as Cast[]; beforeAll(() => { for (const c of all) setPerson(c, readPerson(file(c))); });
  it('are sound meshes of a human build, within a small budget', () => {
    for (const c of all) { const p = readPerson(file(c)), g = p.geo, n = g.getAttribute('position').count, P = g.getAttribute('position'), W = g.getAttribute('skinWeight'), J = g.getAttribute('skinIndex'), U = g.getAttribute('uv'), N = g.getAttribute('normal'); expect(p.triangles).toBeGreaterThan(4000); expect(p.triangles, c).toBeLessThan(c === 'roach' ? 10000 : 9000); expect(readFileSync(`public/data/people/${c}.webp`).length).toBeLessThan(110000); expect(file(c).byteLength).toBeLessThan(200000);
      let far = 0; for (let i = 0; i < n; i++) { far = Math.max(far, Math.abs(P.getX(i)), Math.abs(P.getZ(i))); expect(P.getY(i)).toBeGreaterThan(-0.001); expect(W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i)).toBeCloseTo(1, 1); expect(J.getX(i)).toBeLessThan(NAMES.length); expect(U.getX(i)).toBeLessThanOrEqual(1); expect(Math.hypot(N.getX(i), N.getY(i), N.getZ(i))).toBeGreaterThan(0.8); } expect(far).toBeLessThan(0.6); const I = g.index!; for (let i = 0; i < I.count; i++) expect(I.getX(i)).toBeLessThan(n);
      // the table in the code is what the file holds; arms and legs hang straight, left is left
      expect(p.joints.hips[1]).toBeCloseTo(CAST[c].hips, 2); expect(p.tall - p.joints.hips[1]).toBeCloseTo(CAST[c].tall, 2); expect(p.joints.armL[0]).toBeLessThan(-0.1); for (const s of ['L', 'R'] as const) { expect(p.joints[`arm${s}`][0]).toBeCloseTo(p.joints[`hand${s}`][0], 2); expect(p.joints[`leg${s}`][0]).toBeCloseTo(p.joints[`foot${s}`][0], 2); expect(p.joints[`eye${s}`][2]).toBeLessThan(-0.05); } }
  }, 30000);
  it('are one draw call each, and every change between movements stays sound', () => {
    for (const h of ['roach', 'h0', 'h3'] as const) { const f = new Figure(h, false); let n = 0; f.root.traverse((q) => { if (q instanceof THREE.Mesh) n++; }); expect(n).toBe(1); const names = Object.keys(CLIPS) as ClipName[], v = new THREE.Vector3(); let low = 9, high = -9;
      for (const a of names) for (const b of names) { f.play(a, 0); for (let i = 0; i < 6; i++) f.update(0.05); f.play(b); for (let i = 0; i < 8; i++) { f.update(0.05); f.root.updateMatrixWorld(true); for (const o of Object.values(f.bones!) as THREE.Bone[]) { v.setFromMatrixPosition(o.matrixWorld); expect(Number.isFinite(v.x + v.y + v.z)).toBe(true); low = Math.min(low, v.y); high = Math.max(high, v.y); expect(Math.hypot(v.x, v.z)).toBeLessThan(2); } } expect(f.now).toBe(b); }
      expect(low).toBeGreaterThan(-0.4); expect(high).toBeLessThan(3.4); f.dispose(); }
  }, 30000);
  it('feet stay on the ground while standing, walking and dancing', () => { const v = new THREE.Vector3(); for (const h of all) for (const c of ['idle', 'walk', 'lulu', 'doctor'] as const) { const f = new Figure(h, false), rest = 0.09; f.play(c, 0); let low = 9; for (let i = 0; i < 60; i++) { f.update(CLIPS[c].sec / 60); f.root.updateMatrixWorld(true); const y = Math.min(...(['footL', 'footR'] as const).map((b) => v.setFromMatrixPosition(f.bones![b].matrixWorld).y)); low = Math.min(low, y); expect(y, `${h} ${c}`).toBeGreaterThan(rest - 0.09); expect(y, `${h} ${c}`).toBeLessThan(rest + (c === 'lulu' ? 0.24 : 0.09)); } expect(Math.abs(low - rest), `${h} ${c}`).toBeLessThan(0.07); f.dispose(); } });
  it('two figures share their mesh and picture, not their bones', () => { const a = new Figure('roach', false), b = new Figure('roach', false); expect(a.mesh!.geometry).toBe(b.mesh!.geometry); expect(a.mesh!.material).toBe(b.mesh!.material); expect(a.mesh!.skeleton).not.toBe(b.mesh!.skeleton); a.dispose(); b.dispose(); });
  it('has every movement that was asked for', () => { expect([...EMOTES]).toEqual(['lulu', 'doctor', 'panic', 'celebrate', 'funny', 'jump']); for (const c of ['idle', 'walk', 'run', 'jump', 'getin', 'getout', 'door', 'sit', 'lulu', 'doctor', 'panic', 'celebrate', 'funny']) expect(Object.keys(CLIPS)).toContain(c); });
});
describe('sounds of the movements', () => {
  it('are short tunes of the game, and settings survive nonsense', () => { for (const c of CUES) { const q = TUNES[c]; expect(q.notes.length).toBeGreaterThan(2); for (const n of q.notes) { expect(n.at + n.len).toBeLessThanOrEqual(q.sec + 0.01); expect(n.f0).toBeGreaterThan(60); expect(n.f1).toBeLessThan(2500); } } expect(cleanMeme(undefined)).toEqual({ on: true, vol: 0.6 }); expect(cleanMeme({ on: false, vol: 9 })).toEqual({ on: false, vol: 1 }); expect(cleanMeme({ vol: 'x' }).vol).toBe(0.6); });
});
describe('cars of other people', () => {
  const [X, Z] = toWorld(49.8465, 40.3795), city = new City(); city.need(X, Z, 500); const G = city.ground;
  it('every car on the street is one the player can drive', () => { for (const k of KINDS) expect(VEHICLES.some((v) => v.id === k), k).toBe(true); });
  it('a driver in the traffic gets out, leaves the car and walks on when it is taken', () => {
    const R = rng(4), T1 = new Traffic(G, null, R); T1.rebuild(); T1.max = 8; const car = { s: { x: X + 900, y: 0, z: Z, yaw: 0, vx: 0, vz: 0 }, obstacles: [] } as unknown as Car, me = { x: X, z: Z, yaw: 0, vx: 0, vz: 0 }; for (let i = 0; i < 60; i++) T1.update(1 / 30, car, me); const a = T1.agents.find((q) => q.on)!, O = new Owners(G, T1, false, R); O.max = 0; const at = { x: a.x, z: a.z }, o = O.pull(a); me.x = a.x; me.z = a.z; expect(a.on).toBe(false); expect(o.who).toBe(null); expect(o.pose.off).toBe(true);
    let t = 0; while (!o.who && t < 6) { O.update(1 / 30, me, O.cars, true, 0, 0); t += 1 / 30; } expect(o.who).toBeTruthy(); expect(t).toBeLessThan(3); expect(Math.hypot(o.x - at.x, o.z - at.z)).toBeLessThan(0.01); O.lose(o); expect(O.cars).toEqual([]); expect(O.folk).toEqual([o]); const w = { ...o.who! }; for (let i = 0; i < 30 * 8; i++) O.update(1 / 30, me, [], true, 0, 0); expect(o.who === null || Math.hypot(o.who.x - w.x, o.who.z - w.z) > 3).toBe(true); for (let i = 0; i < 30 * 30; i++) O.update(1 / 30, me, [], true, 0, 0); expect(O.folk).toEqual([]);
  });
  it('a roadside car that was taken is gone with its walls, also after its part of the map is built again', () => {
    const c = [...city.meshes.values()].find((m) => m.parked.length >= STAND * 2 && m.lod === 0)!; expect(c).toBeTruthy(); const copy = { cx: c.cx, cz: c.cz, parked: c.parked.slice() }, edges = c.phys.edges.slice(), n = edges.length / 5, live = (e: Float32Array) => { let k = 0; for (let i = 4; i < e.length; i += 5) if (e[i] > -1000) k++; return k; }, p = { cx: c.cx, cz: c.cz, parked: c.parked.slice() }, e = c.phys.edges.slice(); expect(live(edges)).toBe(n);
    tow(p, 0, e); expect(live(e)).toBe(n - 4); expect(Math.abs(p.parked[0])).toBeGreaterThan(1e6); expect(p.parked[STAND]).toBe(c.parked[STAND]); towed(copy, edges); expect(live(edges)).toBe(n - 4); expect(copy.parked[0]).toBe(p.parked[0]);
  });
});
describe('cars that stand', () => {
  const [X, Z] = toWorld(49.8465, 40.3795), city = new City(); city.need(X, Z, 500); const G = city.ground;
  it('are read back as they were saved, damaged entries aside', () => { const a = { id: 'lada', x: 1, y: 2, z: 3, yaw: 0.5 }, b = { id: 'gt63', x: 9, y: 0, z: 3, yaw: 0 }; expect(cleanYard(JSON.parse(JSON.stringify([a, b])))).toEqual([a, b]); expect(cleanYard([a, a, { id: 'gone', x: 1, z: 1, yaw: 1 }, { id: 'e60', x: null }, null, 4])).toEqual([a]); expect(cleanYard('x')).toEqual([]); expect(cleanYard([{ ...a, hue: 0x7a1518 }, { ...b, hue: -4 }])).toEqual([{ ...a, hue: 0x7a1518 }, b]); expect(without([a, b] as never, 'lada')).toEqual([b]); });
  it('the nearest one within reach is taken, measured from its sides', () => { const a = { x: 0, y: 0, z: 0, yaw: 0 }, b = { x: 5, y: 0, z: 0, yaw: Math.PI / 2 }; expect(nearest([a, b], 1.5, 0, 0, 2.6)).toBe(a); expect(nearest([a, b], 2.4, 0, 0, 2.6)).toBe(b); expect(nearest([a, b], 0, 0, 5.5, 2.6)).toBe(null); expect(nearest([a, b], 0, 6, 0, 2.6)).toBe(null); });
  it('a car that is brought stands beside a street, clear of walls and of other cars', () => {
    let n = 0; const all: { x: number; y: number; z: number; yaw: number }[] = []; for (let i = 0; i < 14; i++) { const x = X + Math.sin(i * 2.3) * 160, z = Z + Math.cos(i * 1.7) * 160, p = kerb(G, x, z, 6, 42, all, rng(i)); if (!p) continue; n++; expect(free(G, p.x, p.z, p.yaw, all)).toBe(true); expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(50); const r = G.nearestRoad(p.x, p.z, 12, undefined, (q) => roadWidth(q.cls, q.oneway, q.link) / 2)!; expect(r).toBeTruthy(); for (const q of all) expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeGreaterThan(2); all.push({ ...p, y: G.height(p.x, p.z, Infinity) }); } expect(n).toBeGreaterThan(9);
  });
  it('people make room for the player, and run from a cockroach', () => {
    const still = { x: X + 300, z: Z, yaw: 0, speed: 0 }; let ran = 0, close = 9; const p = new People(G, 40, false, rng(2)); p.onScare = () => ran++; const me = { x: X, z: Z, scary: true }; for (let i = 0; i < 300; i++) p.update(1 / 30, still, 1, 0, 0, me); expect(p.all.filter((q) => q.on && Math.hypot(q.x - X, q.z - Z) < 130).length).toBeGreaterThan(15);
    for (let k = 0; k < 12; k++) { const q = p.all.filter((a) => a.on)[k]; for (let i = 0; i < 40; i++) { if (i < 5) { me.x = q.x + Math.sin(q.yaw) * 3; me.z = q.z - Math.cos(q.yaw) * 3; } p.update(1 / 30, still, 1, 0, 0, me); if (i > 25) for (const a of p.all) if (a.on) close = Math.min(close, Math.hypot(a.x - me.x, a.z - me.z)); } } expect(ran).toBeGreaterThan(4); expect(close).toBeGreaterThan(0.35); ran = 0; me.scary = false; for (let i = 0; i < 400; i++) p.update(1 / 30, still, 1, 0, 0, me); expect(ran).toBe(0);
  });
  it('drivers pull over, get out, walk away, come back and drive off, without touching anything', () => {
    const R = rng(5), T1 = new Traffic(G, null, R); T1.rebuild(); T1.max = 14; const car = { s: { x: X + 900, y: 0, z: Z, yaw: 0, vx: 0, vz: 0 }, obstacles: [] } as unknown as Car, me = { x: X, z: Z, yaw: 0, vx: 0, vz: 0 }, O = new Owners(G, T1, false, R); O.max = 3; const seen = new Set<Doing>(); let left = 0, bump = 0, wall = 0, frames = 0, jump = 0, seat = 0; const was = new Map<object, { x: number; z: number; does: Doing }>();
    const G0 = T1 as unknown as { solids: unknown }; for (let i = 0; i < 30 * 420; i++) { car.obstacles.length = 0; G0.solids = O.cars; T1.update(1 / 30, car, me); const S = [...O.cars, ...T1.agents.filter((a) => a.on)]; const n0 = T1.agents.filter((a) => a.on).length, before = O.cars.filter((o) => o.does === 'depart').length; O.update(1 / 30, me, S, true, 0, 0); if (O.cars.filter((o) => o.does === 'depart').length < before && T1.agents.filter((a) => a.on).length > n0) left++;
      for (const o of O.cars) { seen.add(o.does); frames++; const w = was.get(o); if (w) jump = Math.max(jump, Math.hypot(o.x - w.x, o.z - w.z)); was.set(o, { x: o.x, z: o.z, does: o.does }); if (Owners.inside(o) && !o.who) seat++; if (i % 6 === 0) { for (const a of T1.agents) if (a.on && Math.hypot(a.x - o.x, a.z - o.z) < 1.7) bump++; if (['away', 'parked', 'coming'].includes(o.does) && G.walls(o.x, o.z, 0.9, o.y, []).length) wall++; if (o.who) for (const c of O.cars) { const q = { ...o.who }; if (shove(q, 0.15, [c])) bump++; } } } }
    expect([...seen].sort()).toEqual(['arrive', 'away', 'boarding', 'coming', 'depart', 'leaving', 'parked', 'wait']); expect(left).toBeGreaterThan(1); expect(bump / frames).toBeLessThan(0.0005); expect(wall).toBe(0); expect(jump).toBeLessThan(0.7); expect(seat).toBeGreaterThan(30); O.update(1 / 30, me, [], false, 0, 0); expect(O.cars.length).toBe(0);
  }, 60000);
});
describe('traffic and somebody on foot', () => {
  const [X, Z] = toWorld(49.8465, 40.3795), city = new City(); city.need(X, Z, 500);
  it('cars stop for the player on the road and for a car that was left there', () => {
    let tried = 0; const car = { s: { x: X + 900, y: 0, z: Z, yaw: 0, vx: 0, vz: 0 }, obstacles: [] } as unknown as Car; for (const what of ['walker', 'car'] as const) { const T1 = new Traffic(city.ground, null, rng(3)); T1.rebuild(); const l = T1.graph.links.find((q) => q.len > 120 && q.lanes === 1 && !q.road.oneway && !q.stops[0].length && !q.ring && Math.hypot(q.ox - X, q.oz - Z) < 900)!; if (!l) continue; tried++; T1.clear(); T1.max = 0; const a = T1.agents[0]; T1.place(a, l, 1, 12, 9, 0); const E = { x: 0, z: 0, tx: 0, tz: 0, yaw: 0 }; a.path.at(a.s + 50, E as never); const y = city.ground.height(E.x, E.z, Infinity), body = { x: E.x, y, z: E.z, yaw: Math.atan2(E.tx, -E.tz), vx: 0, vz: 0 }; if (what === 'walker') T1.walker = body; else T1.solids = [body]; let near = 99; for (let i = 0; i < 300; i++) { T1.max = 1; car.obstacles.length = 0; T1.update(1 / 30, car, { ...body, x: body.x + 20 }); if (a.on) near = Math.min(near, Math.hypot(a.x - body.x, a.z - body.z)); } expect(near, what).toBeGreaterThan(2.2); expect(near).toBeLessThan(12); if (what === 'car') expect(car.obstacles.length).toBeGreaterThanOrEqual(2); } expect(tried).toBe(2);
  });
});
