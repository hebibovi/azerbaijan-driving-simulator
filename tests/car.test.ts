import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { build, parseCar, REAL } from '../src/vehicle/carModel';
describe('car bodies', () => {
  for (const kind of ['sport', 'sedan', 'hatch', 'suv'] as const) for (const lo of [false, true]) it(`${kind} ${lo ? 'traffic' : 'player'} mesh is sound and within budget`, () => {
    const s = build(kind, lo); let tris = 0;
    for (const g of [s.paint, s.trim, s.tail]) { const p = g.getAttribute('position'), n = g.getAttribute('normal'); tris += p.count / 3; expect(p.count).toBeGreaterThan(0); for (let i = 0; i < p.count; i++) { expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i) + n.getX(i))).toBe(true); expect(Math.abs(p.getX(i))).toBeLessThan(1.1); expect(p.getY(i)).toBeGreaterThan(0.05); expect(p.getY(i)).toBeLessThan(1.85); expect(Math.abs(p.getZ(i))).toBeLessThan(2.65); } }
    expect(tris).toBeLessThan(lo ? 5000 : 14000);
  });
});
describe('converted cars', () => {
  for (const k of REAL) it(`${k} file is sound, sits on the ground and is within budget`, () => {
    const b = gunzipSync(readFileSync(`public/data/cars/${k}.bin`)), c = parseCar(new Uint8Array(b).buffer), len = c.z[1] - c.z[0]; let tris = 0;
    for (const g of [c.paint, c.trim, c.tail, c.wheel]) { const p = g.getAttribute('position'), n = g.getAttribute('normal'), I = g.getIndex()!; tris += (I.count / 3) * (g === c.wheel ? 4 : 1); for (let i = 0; i < I.count; i++) expect(I.getX(i)).toBeLessThan(p.count); for (let i = 0; i < p.count; i += 7) { expect(Math.abs(p.getX(i))).toBeLessThan(1.15); expect(p.getY(i)).toBeLessThan(1.8); expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeGreaterThan(0.7); } }
    expect(len).toBeGreaterThan(4); expect(len).toBeLessThan(5); expect(c.wheels[0][2]).toBeLessThan(-1); expect(c.wheels[1][2]).toBeGreaterThan(1); for (const w of c.wheels) expect(Math.abs(w[1] - w[3])).toBeLessThan(0.01);
    expect(tris).toBeLessThan(k === 'e60' ? 40000 : 12000);
  });
});
