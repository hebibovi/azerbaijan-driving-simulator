import { describe, expect, it } from 'vitest';
import { roadWidth, toWorld } from '../src/core/geo';
import { rng } from '../src/core/rng';
import { crowd } from '../src/world/daytime';
import { People, pavements } from '../src/world/people';
import { City } from './city';

const [X, Z] = toWorld(49.8465, 40.3795), city = new City(); city.need(X, Z, 500); const G = city.ground;
const still = { x: X, z: Z, yaw: 0, speed: 0 };
describe('people on the pavements', () => {
  it('fills a town street, within the limit, more by day than at night', () => {
    expect(pavements(G, X, Z).length).toBeGreaterThan(5); const p = new People(G, 40, false, rng(1)); for (let i = 0; i < 600; i++) p.update(1 / 30, still, 1, 0, 0);
    expect(p.all.filter((w) => w.on).length).toBeGreaterThan(20); expect(p.all.length).toBe(40); expect(crowd(14)).toBe(1); expect(crowd(2)).toBeLessThan(0.2); p.clear(); expect(p.all.some((w) => w.on)).toBe(false);
  });
  it('nobody stands on a carriageway or in a wall, and nobody jumps', () => {
    const p = new People(G, 40, false, rng(2)); let road = 0, wall = 0, n = 0, jump = 0; const last = new Map<object, [number, number]>();
    for (let i = 0; i < 1500; i++) { p.update(1 / 30, still, 1, 0, 0); for (const w of p.all) { if (!w.on) { last.delete(w); continue; } const q = last.get(w); if (q) jump = Math.max(jump, Math.hypot(w.x - q[0], w.z - q[1])); last.set(w, [w.x, w.z]); if (i % 10) continue; n++; const r = G.nearestRoad(w.x, w.z, 6, undefined, (r) => roadWidth(r.cls, r.oneway, r.link) / 2); if (r && r.dist < 0.05) road++; if (G.walls(w.x, w.z, 0.1, w.y + 0.5, []).length) wall++; } }
    expect(n).toBeGreaterThan(3000); expect(road / n).toBeLessThan(0.01); expect(wall / n).toBeLessThan(0.02); expect(jump).toBeLessThan(2.5);
  });
  it('the car never touches anyone, even when it is driven along the pavement at 130 km/h', () => {
    for (const v of [3, 14, 36]) { const p = new People(G, 40, false, rng(3)), me = { ...still, speed: v }; for (let i = 0; i < 300; i++) p.update(1 / 30, still, 1, 0, 0); let near = 0;
      for (let t = 0; t < 40; t++) { const w = p.all.filter((q) => q.on)[t % 9]; if (!w) continue; const yaw = w.yaw; me.yaw = yaw; me.x = w.x - Math.sin(yaw) * v * 1.2; me.z = w.z + Math.cos(yaw) * v * 1.2;
        for (let i = 0; i < 60; i++) { me.x += (Math.sin(yaw) * v) / 30; me.z -= (Math.cos(yaw) * v) / 30; p.update(1 / 30, me, 1, 0, 0); for (const q of p.all) if (q.on) { const dx = q.x - me.x, dz = q.z - me.z, l = dx * Math.sin(yaw) - dz * Math.cos(yaw), s = dx * Math.cos(yaw) + dz * Math.sin(yaw); if (Math.abs(l) < 6) near++; expect(Math.abs(l) < 2.4 && Math.abs(s) < 0.95).toBe(false); } } }
      expect(near).toBeGreaterThan(20); }
  });
});
