import { describe, expect, it } from 'vitest';
import { Car, type Controls, DT, steerLimit } from '../src/vehicle/physics';
import { CATEGORIES, HANDLING, rating, VEHICLES, vehicleOf } from '../src/vehicle/registry';
import { Ground } from '../src/world/ground';
import { CELL, CELLS, type Phys } from '../src/world/mesher';
const C = (o: Partial<Controls> = {}): Controls => ({ throttle: 0, brake: 0, steer: 0, hand: false, ...o });
/** flat (or sloped) chunk with optional walls and decks */
function world(o: { slope?: number; walls?: number[]; decks?: number[] } = {}) {
  const g = new Ground({ at: () => 0 } as never), n = 8, h = new Float32Array(81); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) h[j * 9 + i] = (500 - j * 62.5) * (o.slope ?? 0);
  const edges = new Float32Array(o.walls ?? []), E = edges.length / 5, cells: number[][] = Array.from({ length: CELLS * CELLS }, () => []); for (let e = 0; e < E; e++) for (let c = 0; c < cells.length; c++) { const x = (c % CELLS) * CELL, z = Math.floor(c / CELLS) * CELL; if (Math.min(edges[e * 5], edges[e * 5 + 2]) - 3 < x + CELL && Math.max(edges[e * 5], edges[e * 5 + 2]) + 3 > x && Math.min(edges[e * 5 + 1], edges[e * 5 + 3]) - 3 < z + CELL && Math.max(edges[e * 5 + 1], edges[e * 5 + 3]) + 3 > z) cells[c].push(e); }
  const cellStart = new Uint32Array(cells.length + 1); cells.forEach((c, i) => (cellStart[i + 1] = cellStart[i] + c.length)); g.chunks.set('0,0', { n, h, decks: new Float32Array(o.decks ?? []), edges, cellStart, cellIdx: new Uint32Array(cells.flat()), roads: [] } as Phys); return g;
}
const run = (c: Car, s: number, k: Controls) => { for (let i = 0; i < s / DT; i++) c.step(k); };
describe('car', () => {
  it('accelerates like an ordinary sedan and tops out', () => { const c = new Car(world({})); c.place(250, 450, 0); let t = 0; while (c.speed < 27.8 && t < 30) { c.step(C({ throttle: 1 })); t += DT; if (c.s.z < 50) c.s.z = 450; } expect(t).toBeGreaterThan(4); expect(t).toBeLessThan(13); for (let i = 0; i < 4000; i++) { c.step(C({ throttle: 1 })); if (c.s.z < 50) c.s.z = 450; } expect(c.speed * 3.6).toBeGreaterThan(140); expect(c.speed * 3.6).toBeLessThan(200); });
  it('brakes to a stop, then reverses', () => { const c = new Car(world({})); c.place(250, 400, 0); run(c, 4, C({ throttle: 1 })); const v = c.speed, z = c.s.z; let t = 0; while (c.speed > 0.4 && t < 10) { c.step(C({ brake: 1 })); t += DT; } expect(z - c.s.z).toBeLessThan((v * v) / (2 * 8)); run(c, 2, C({ brake: 1 })); expect(c.speed).toBeLessThan(-2); });
  it('steers right with positive input and less at speed', () => { const c = new Car(world({})); c.place(250, 400, 0); run(c, 1.5, C({ throttle: 1 })); run(c, 1, C({ steer: 1 })); expect(c.s.yaw).toBeGreaterThan(0.2); expect(c.s.x).toBeGreaterThan(250); expect(steerLimit(30)).toBeLessThan(steerLimit(5) / 4); });
  it('gives the same result at 20 and 144 FPS (fixed step)', () => { const f = (fps: number) => { const c = new Car(world({})); c.place(250, 400, 0); for (let i = 0; i < fps * 3; i++) c.update(1 / fps, C({ throttle: 1, steer: 0.2 })); return c.s; }; const a = f(20), b = f(144); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.5); });
  it('does not pass through a wall at 180 km/h', () => { const c = new Car(world({ walls: [100, 200, 400, 200, 20] })); c.place(250, 300, 0); c.s.vz = -50; run(c, 4, C({ throttle: 1 })); expect(c.s.z).toBeGreaterThan(201.5); expect(Math.abs(c.speed)).toBeLessThan(12); });
  it('slides along a wall instead of sticking', () => { const c = new Car(world({ walls: [100, 200, 480, 200, 20] })); c.place(150, 210, 1.2); c.s.vx = 15; run(c, 2, C({ throttle: 1 })); expect(c.s.x).toBeGreaterThan(165); expect(c.s.z).toBeGreaterThan(200.5); });
  it('climbs slopes, pitches up and holds still when idle', () => { const c = new Car(world({ slope: 0.12 })); c.place(250, 400, 0); const y = c.s.y; run(c, 4, C({ throttle: 1 })); expect(c.s.y).toBeGreaterThan(y + 3); expect(c.s.pitch).toBeGreaterThan(0.05); const d = new Car(world({ slope: 0.12 })); d.place(250, 400, 0); run(d, 3, C()); expect(Math.abs(d.s.z - 400)).toBeLessThan(0.5); });
  it('wheels follow the road and only the body leans in a bend', () => {
    const c = new Car(world({ slope: 0.12 })); c.place(250, 300, Math.PI / 2); run(c, 1, C()); expect(c.s.roll).toBeCloseTo(-Math.atan(0.12), 2); /* facing east on ground that rises to the north: left side up */
    const d = new Car(world({})); d.place(250, 450, 0); d.s.vz = -20; run(d, 0.8, C({ steer: 1, throttle: 1 })); expect(Math.abs(d.s.roll)).toBeLessThan(1e-6); expect(Math.abs(d.s.pitch)).toBeLessThan(1e-6); expect(d.s.lean).toBeGreaterThan(0.01); expect(d.s.lean).toBeLessThan(0.06);
  });
  it('drives over a bridge deck but also under it', () => { const deck = [250, 260, 0, 250, 200, 6, 5, 250, 200, 6, 250, 100, 6, 5], top = new Car(world({ decks: deck })); top.place(250, 270, 0, 1); run(top, 8, C({ throttle: 0.45 })); expect(top.s.z).toBeLessThan(200); if (top.s.z > 105) expect(top.s.y).toBeCloseTo(6, 0); const u = new Car(world({ decks: deck })); u.place(230, 150, Math.PI / 2, 1); run(u, 3, C({ throttle: 1 })); expect(u.s.x).toBeGreaterThan(245); expect(u.s.y).toBeLessThan(0.5); });
  it('falls off a deck and lands', () => { const c = new Car(world({ decks: [250, 260, 6, 250, 200, 6, 5] })); c.place(250, 230, Math.PI / 2); expect(c.s.y).toBeCloseTo(6); c.s.vx = 14; run(c, 0.5, C()); expect(c.s.grounded).toBe(false); run(c, 2.5, C()); expect(c.s.grounded).toBe(true); expect(c.s.y).toBeCloseTo(0, 1); });
  it('collides with other cars', () => { const c = new Car(world({})); c.place(250, 300, 0); c.s.vz = -15; let hit = 0; c.obstacles = [{ x: 250, z: 280, y: 0, vx: 0, vz: 0, r: 1.15, hit: () => hit++ }]; run(c, 3, C()); expect(hit).toBeGreaterThan(0); expect(c.s.z).toBeGreaterThan(282); });
});

describe('vehicle registry', () => {
  it('has unique ids and models, every category, and a safe fallback', () => {
    expect(new Set(VEHICLES.map((v) => v.id)).size).toBe(VEHICLES.length); expect(new Set(VEHICLES.map((v) => v.model)).size).toBe(VEHICLES.length); for (const c of CATEGORIES) expect(VEHICLES.some((v) => v.category === c), c).toBe(true);
    for (const v of VEHICLES) { expect(v.mass).toBeGreaterThan(800); expect(v.fuel.capacity).toBeGreaterThan(20); for (const k of Object.keys(HANDLING) as (keyof typeof HANDLING)[]) expect(rating(v, k)).toBeGreaterThan(0); } expect(vehicleOf('gone').id).toBe('e60'); expect(vehicleOf(undefined).id).toBe('e60'); expect(vehicleOf('lada').name).toBe('LADA 2107');
  });
  for (const v of VEHICLES) it(`${v.name}: the garage figures are what the car does`, () => {
    const c = new Car(world({})); c.power = v.handling; c.place(250, 450, 0); let t = 0, h = 0; for (let i = 0; i < 9000; i++) { c.step(C({ throttle: 1 })); t += DT; if (!h && c.speed * 3.6 >= 100) h = t; if (c.s.z < 50) c.s.z = 450; }
    expect(Math.abs(h - v.zeroTo100)).toBeLessThan(0.1); expect(Math.abs(c.speed * 3.6 - v.maxSpeed)).toBeLessThan(1);
  });
  it('handling changes the drive: brakes, cornering, rough ground', () => {
    const stop = (id: string) => { const c = new Car(world({})); c.power = vehicleOf(id).handling; c.place(250, 450, 0); c.s.vz = -25; const z = c.s.z; for (let i = 0; i < 600 && c.speed > 0.3; i++) c.step(C({ brake: 1 })); return z - c.s.z; }; expect(stop('gt63')).toBeLessThan(stop('lada') * 0.8);
    const turn = (id: string) => { const c = new Car(world({})); c.power = vehicleOf(id).handling; c.place(250, 400, 0); c.s.vz = -20; run(c, 1.2, C({ steer: 1, throttle: 0.4 })); return c.s.yaw; }; expect(turn('gt63')).toBeGreaterThan(turn('lada') * 1.05);
    /** share of its top speed a car keeps off the road */ const rough = (id: string) => { const c = new Car(world({}), () => 9); c.power = vehicleOf(id).handling; c.place(250, 480, 0); for (let i = 0; i < 2400; i++) { c.step(C({ throttle: 1 })); if (c.s.z < 50) c.s.z = 450; } return (c.speed * 3.6) / vehicleOf(id).maxSpeed; }; expect(rough('shahdag')).toBeGreaterThan(rough('gt63') * 1.15);
  });
});
