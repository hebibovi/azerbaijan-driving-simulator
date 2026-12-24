import { describe, expect, it } from 'vitest';
import { build } from '../src/vehicle/carModel';
describe('car bodies', () => {
  for (const kind of ['sport', 'sedan', 'hatch', 'suv'] as const) for (const lo of [false, true]) it(`${kind} ${lo ? 'traffic' : 'player'} mesh is sound and within budget`, () => {
    const s = build(kind, lo); let tris = 0;
    for (const g of [s.paint, s.trim, s.tail]) { const p = g.getAttribute('position'), n = g.getAttribute('normal'); tris += p.count / 3; expect(p.count).toBeGreaterThan(0); for (let i = 0; i < p.count; i++) { expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i) + n.getX(i))).toBe(true); expect(Math.abs(p.getX(i))).toBeLessThan(1.1); expect(p.getY(i)).toBeGreaterThan(0.05); expect(p.getY(i)).toBeLessThan(1.85); expect(Math.abs(p.getZ(i))).toBeLessThan(2.65); } }
    expect(tris).toBeLessThan(lo ? 5000 : 14000);
  });
});
