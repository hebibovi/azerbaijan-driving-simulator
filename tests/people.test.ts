import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { roadWidth, toWorld } from '../src/core/geo';
import { rng } from '../src/core/rng';
import { readPerson, WALKERS } from '../src/foot/people';
import { NAMES } from '../src/foot/rig';
import { frameOf, KINDS, ROWS, tape } from '../src/world/crowd';
import { crowd } from '../src/world/daytime';
import { People, pavements } from '../src/world/people';
import { City } from './city';

const [X, Z] = toWorld(49.8465, 40.3795), city = new City(); city.need(X, Z, 500); const G = city.ground;
const still = { x: X, z: Z, yaw: 0, speed: 0 };
describe('people on the pavements', () => {
  it('fills a town street, within the limit, more by day than at night', () => {
    expect(pavements(G, X, Z).length).toBeGreaterThan(5); const p = new People(G, 40, null, rng(1)); for (let i = 0; i < 600; i++) p.update(1 / 30, still, 1);
    expect(p.all.filter((w) => w.on).length).toBeGreaterThan(20); expect(p.all.length).toBe(40); expect(crowd(14)).toBe(1); expect(crowd(2)).toBeLessThan(0.2); p.clear(); expect(p.all.some((w) => w.on)).toBe(false);
  });
  it('nobody stands on a carriageway or in a wall, and nobody jumps', () => {
    const p = new People(G, 40, null, rng(2)); let road = 0, wall = 0, n = 0, jump = 0; const last = new Map<object, [number, number]>();
    for (let i = 0; i < 1500; i++) { p.update(1 / 30, still, 1); for (const w of p.all) { if (!w.on) { last.delete(w); continue; } const q = last.get(w); if (q) jump = Math.max(jump, Math.hypot(w.x - q[0], w.z - q[1])); last.set(w, [w.x, w.z]); if (i % 10) continue; n++; const r = G.nearestRoad(w.x, w.z, 6, undefined, (r) => roadWidth(r.cls, r.oneway, r.link) / 2); if (r && r.dist < 0.05) road++; if (G.walls(w.x, w.z, 0.1, w.y + 0.5, []).length) wall++; } }
    expect(n).toBeGreaterThan(3000); expect(road / n).toBeLessThan(0.01); expect(wall / n).toBeLessThan(0.02); expect(jump).toBeLessThan(2.5);
  });
  const drive = (v: number, each: (p: People, me: typeof still, fx: number, fz: number) => void) => { const p = new People(G, 40, null, rng(3)), me = { ...still, speed: v }; let hits = 0; p.onHit = () => hits++; for (let i = 0; i < 300; i++) p.update(1 / 30, still, 1);
    for (let t = 0; t < 40; t++) { const w = p.all.filter((q) => q.on && q.does === 'walk')[t % 9]; if (!w) continue; const yaw = w.h; me.yaw = yaw; me.x = w.x - Math.sin(yaw) * v * 1.2; me.z = w.z + Math.cos(yaw) * v * 1.2; for (let i = 0; i < 60; i++) { me.x += (Math.sin(yaw) * v) / 30; me.z -= (Math.cos(yaw) * v) / 30; p.update(1 / 30, me, 1); each(p, me, Math.sin(yaw), -Math.cos(yaw)); } } return hits; };
  it('at walking pace the car pushes nobody over', () => { let near = 0; expect(drive(2, (p, me, fx, fz) => { for (const q of p.all) if (q.on) { const dx = q.x - me.x, dz = q.z - me.z, l = dx * fx + dz * fz, s = -dx * fz + dz * fx; if (Math.abs(l) < 6) near++; expect(Math.abs(l) < 2.2 && Math.abs(s) < 0.9).toBe(false); } })).toBe(0); expect(near).toBeGreaterThan(20); });
  it('faster, it hits those who do not get away; they fly the way the car goes and come down on the ground', () => {
    let far = 0, top = 0; const from = new Map<object, [number, number]>(), n = drive(14, (p) => { for (const q of p.all) { if (!q.on || q.does !== 'down') { from.delete(q); continue; } const o = from.get(q) ?? from.set(q, [q.x, q.z]).get(q)!; far = Math.max(far, Math.hypot(q.x - o[0], q.z - o[1])); top = Math.max(top, q.up); expect(G.walls(q.x, q.z, 0.05, q.y + 0.5, []).length).toBe(0); } }); expect(n).toBeGreaterThan(8); expect(n).toBeLessThan(40); expect(far).toBeGreaterThan(4); expect(far).toBeLessThan(40); expect(top).toBeGreaterThan(0.2); expect(top).toBeLessThan(3);
  });
  it('somebody knocked over lightly gets up, walks back to the pavement and goes on; the others run', () => {
    const p = new People(G, 40, null, rng(4)); for (let i = 0; i < 200; i++) p.update(1 / 30, still, 1); const w = p.all.filter((q) => q.on && q.does === 'walk').sort((a, b) => Math.hypot(a.x - X, a.z - Z) - Math.hypot(b.x - X, b.z - Z))[0], me = { x: w.x - Math.sin(w.h) * 2.1, z: w.z + Math.cos(w.h) * 2.1, yaw: w.h, speed: 6 }, seen = new Set<string>(); let hit = 0; p.onHit = (_, v) => (hit = v); p.update(1 / 30, me, 1); expect(hit).toBe(6); expect(w.does).toBe('down'); const ran = p.all.filter((q) => q.on && q !== w && q.fear > 0), close = p.all.filter((q) => q.on && q !== w && Math.hypot(q.x - w.x, q.z - w.z) < 20); for (const q of close) expect(ran).toContain(q);
    let jump = 0, x = w.x, z = w.z; for (let i = 0; i < 30 * 25; i++) { p.update(1 / 30, { ...me, speed: 0, x: me.x - 30 }, 1); seen.add(w.does); jump = Math.max(jump, Math.hypot(w.x - x, w.z - z)); x = w.x; z = w.z; } expect([...seen].sort()).toEqual(['back', 'down', 'up', 'walk']); expect(jump).toBeLessThan(0.6); expect(w.fade).toBe(0);
  });
});
describe('the look of the people', () => {
  const file = (c: string) => { const b = readFileSync(`public/data/people/${c}.bin`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  it('eight figures, light enough for a whole street, lighter still from afar, and the table of their sizes is right', () => {
    expect(KINDS.length).toBe(8); for (const c of KINDS) { const p = readPerson(file(c)); expect(p.triangles).toBeGreaterThan(2400); expect(p.triangles).toBeLessThan(3200); expect(p.far!.length / 3).toBeLessThan(1300); expect(Math.max(...p.far!)).toBeLessThan(p.geo.getAttribute('position').count); expect(p.joints.hips[1]).toBeCloseTo(WALKERS[c].hips, 2); expect(p.tall - p.joints.hips[1]).toBeCloseTo(WALKERS[c].tall, 2); expect(readFileSync(`public/data/people/${c}.webp`).length).toBeLessThan(60000); }
  });
  it('the tape holds every movement: upright when walking, flat on the ground after a fall, never below it', () => {
    for (const c of KINDS) { const p = readPerson(file(c)), T = tape(c, p), P = p.geo.getAttribute('position'), J = p.geo.getAttribute('skinIndex'), W = p.geo.getAttribute('skinWeight'), box = (row: number) => { let lo = 9, hi = -9; for (let i = 0; i < P.count; i += 3) { let y = 0; for (let k = 0; k < 4; k++) { const b = (row * NAMES.length * 3 + J.getComponent(i, k) * 3 + 1) * 4; y += W.getComponent(i, k) * (T[b] * P.getX(i) + T[b + 1] * P.getY(i) + T[b + 2] * P.getZ(i) + T[b + 3]); } lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };
      expect(T.length).toBe(ROWS * NAMES.length * 12); for (const t of [0, 0.3, 0.7]) { const [lo, hi] = box(Math.floor(frameOf('walk', t))); expect(Math.abs(lo)).toBeLessThan(0.07); expect(hi).toBeGreaterThan(1.5); } for (const f of ['fallB', 'fallF'] as const) { const [lo, hi] = box(Math.floor(frameOf(f, 1)) + 1); expect(hi, c + f).toBeLessThan(0.62); expect(lo, c + f).toBeGreaterThan(-0.09); expect(lo, c + f).toBeLessThan(0.08); } for (const f of ['riseB', 'riseF'] as const) for (const t of [0.15, 0.35, 0.5, 0.65, 0.8]) { const [lo] = box(Math.floor(frameOf(f, t))); expect(lo, c + f + t).toBeGreaterThan(-0.16); expect(lo, c + f + t).toBeLessThan(0.16); } }
  });
});
