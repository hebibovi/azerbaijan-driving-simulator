import { cleanLook, cleanLooks, defaultLook, sameLook } from '../src/vehicle/customization';
import { DEFAULT_PLATE, LETTERS, plateError } from '../src/vehicle/plate';
import { REGIONS } from '../src/vehicle/regions';
import { VEHICLES, vehicleOf } from '../src/vehicle/registry';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { build, canLoad, hasCar, keepCars, loadCars, loadedCars, parseCar, REAL, splitGlass, unfold } from '../src/vehicle/carModel';
describe('car bodies', () => {
  for (const kind of ['sport', 'sedan', 'hatch', 'suv', 'offroad'] as const) for (const lo of [false, true]) it(`${kind} ${lo ? 'traffic' : 'player'} mesh is sound and within budget`, () => {
    const s = build(kind, lo); let tris = 0;
    for (const g of [s.paint, s.trim, s.tail]) { const p = g.getAttribute('position'), n = g.getAttribute('normal'); tris += p.count / 3; expect(p.count).toBeGreaterThan(0); for (let i = 0; i < p.count; i++) { expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i) + n.getX(i))).toBe(true); expect(Math.abs(p.getX(i))).toBeLessThan(1.1); expect(p.getY(i)).toBeGreaterThan(0.05); expect(p.getY(i)).toBeLessThan(1.85); expect(Math.abs(p.getZ(i))).toBeLessThan(2.65); } }
    expect(tris).toBeLessThan(lo ? 5000 : 14000);
  });
});
describe('converted cars', () => {
  for (const k of REAL) it(`${k} file is sound, sits on the ground and is within budget`, () => {
    const b = gunzipSync(readFileSync(`public/data/cars/${k}.bin`)), c = parseCar(new Uint8Array(b).buffer), len = c.z[1] - c.z[0]; let tris = 0;
    for (const g of [c.paint, c.trim, c.tail, c.wheel]) { const p = g.getAttribute('position'), n = g.getAttribute('normal'), I = g.getIndex()!; tris += (I.count / 3) * (g === c.wheel ? 4 : 1); let stray = 0, wide = 0, high = 0, flat = 0; for (let i = 0; i < I.count; i++) if (!(I.getX(i) < p.count)) stray++; for (let i = 0; i < p.count; i++) { if (!(Math.abs(p.getX(i)) < 1.15)) wide++; if (!(p.getY(i) < 1.95)) high++; if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.7)) flat++; } expect({ stray, wide, high, flat }).toEqual({ stray: 0, wide: 0, high: 0, flat: 0 }); }
    expect(len).toBeGreaterThan(4); expect(len).toBeLessThan(5.3); expect(c.wheels[0][2]).toBeLessThan(-1); expect(c.wheels[1][2]).toBeGreaterThan(1); for (const w of c.wheels) expect(Math.abs(w[1] - w[3])).toBeLessThan(0.01);
    expect(tris).toBeLessThan(k.endsWith('-far') ? 6500 : ['lada', 'veloster', 'q3', 'camry', 'lc200', 'macan'].includes(k) ? 15500 : 40000);
  });
});
describe('smooth paint', () => {
  it('brings folded normals back within a tenth of a degree', () => {
    for (const v of [[0, 1, 0], [0, 0, -1], [0.3, -0.5, 0.81], [-0.6, 0.2, -0.77], [0.01, 0.02, -0.99]]) { const l = Math.hypot(...v), n = v.map((q) => q / l), m = n.reduce((a, q) => a + Math.abs(q), 0); let [x, y] = [n[0] / m, n[1] / m]; if (n[2] < 0) [x, y] = [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)]; const o = unfold(Int16Array.from([Math.round(x * 32767), Math.round(y * 32767)])); expect((o[0] * n[0] + o[1] * n[1] + o[2] * n[2]) / 32767).toBeGreaterThan(0.999998); }
  });
  // crumpled panels are what made the cars look like clay: neighbouring corners of one flat-ish triangle must agree with the panel
  for (const k of REAL) it(`${k}: shading follows the panels`, () => {
    const c = parseCar(new Uint8Array(gunzipSync(readFileSync(`public/data/cars/${k}.bin`))).buffer).paint, p = c.getAttribute('position'), n = c.getAttribute('normal'), I = c.getIndex()!.array; let bad = 0, all = 0; expect(n.array).toBeInstanceOf(Int16Array);
    for (let i = 0; i < I.length; i += 3) { const [a, b, d] = [I[i], I[i + 1], I[i + 2]], u = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)], w = [p.getX(d) - p.getX(a), p.getY(d) - p.getY(a), p.getZ(d) - p.getZ(a)], f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...f); all += l; for (const q of [a, b, d]) if ((n.getX(q) * f[0] + n.getY(q) * f[1] + n.getZ(q) * f[2]) / (l || 1) < 0.8) { bad += l; break; } }
    expect(bad / all).toBeLessThan(0.04);
  });
});
describe('customization', () => {
  it('fills gaps in saved looks and refuses damaged values', () => {
    const v = vehicleOf('gt63'), d = defaultLook(v); expect(cleanLook(v, undefined)).toEqual(d); expect(cleanLook(v, { paint: 0x123456, tint: 0.2 })).toEqual({ ...d, paint: 0x123456, tint: 0.2 });
    expect(cleanLook(v, { paint: -1, wheels: 'gone', rim: 7, tint: 3, interior: null, lights: 'x' })).toEqual(d); expect(cleanLooks({ gt63: { rim: 'red' }, gone: {} })).toEqual({ gt63: { ...d, rim: 'red' } }); expect(cleanLooks('x')).toEqual({}); expect(sameLook(d, { ...d })).toBe(true); expect(sameLook(d, { ...d, tint: 0 })).toBe(false);
  });
  for (const v of VEHICLES.filter((q) => q.model !== 'offroad')) it(`${v.name}: windows, rims and lamps are found, without copying the mesh`, () => {
    const c = parseCar(new Uint8Array(gunzipSync(readFileSync(`public/data/cars/${v.model}.bin`))).buffer), s = splitGlass(c), n = (g: { getIndex(): { count: number } | null }) => g.getIndex()!.count / 3, has = (g: typeof c.trim, k: number) => (g.getAttribute('kind').array as Uint8Array).includes(k);
    expect(n(s.glass)).toBeGreaterThan(60); expect(n(s.glass) + n(s.rest)).toBeLessThanOrEqual(n(c.trim)); expect(n(s.rest)).toBeGreaterThan(n(c.trim) * 0.5); expect(s.glass.getAttribute('position')).toBe(c.trim.getAttribute('position')); expect(s.lining.getAttribute('position')).toBe(c.paint.getAttribute('position')); expect(splitGlass(c)).toBe(s);
    expect(has(c.wheel, 1)).toBe(true); expect(has(c.trim, 2)).toBe(true); expect(n(s.lining) + s.cabin.getAttribute('position').count / 3).toBeLessThan(11000);
    s.cabin.computeBoundingBox(); const b = s.cabin.boundingBox!; expect(b.max.y).toBeLessThan(c.top - 0.05); expect(b.max.x).toBeLessThan(0.9); expect(b.min.z).toBeGreaterThan(c.z[0] + 0.6); expect(b.max.z).toBeLessThan(c.z[1] - 0.2);
  });
});
describe('registration plates', () => {
  it('uses the official codes only', () => { const c = REGIONS.map((r) => r.code); expect(c.length).toBe(73); expect(new Set(c).size).toBe(73); expect(c.every((q) => /^\d\d$/.test(q))).toBe(true); expect(REGIONS.filter((r) => r.name === 'Bakı').map((r) => r.code)).toEqual(['10', '90']); expect(c).not.toContain('13'); expect(REGIONS.find((r) => r.code === '20')!.name).toBe('Gəncə'); });
  it('accepts the state format and names what is wrong', () => {
    expect(LETTERS).toBe('ABCDEFGHJKLMNOPRSTUVXYZ'); for (const p of [DEFAULT_PLATE, '90-ZX-999', '01-AA-001', '85-OO-010']) expect(plateError(p), p).toBe(null);
    for (const p of ['13-AA-001', '00-AA-001', '1-AA-001', '', 7, null, undefined]) expect(plateError(p), String(p)).toBe('plateRegion'); for (const p of ['10-A-001', '10-QA-001', '10-IW-001', '10-aa-001', '10-ƏA-001', '10-ABC-001']) expect(plateError(p), p).toBe('plateLetters'); for (const p of ['10-AA-000', '10-AA-12', '10-AA-1234', '10-AA-1x3', '10-AA-123-4', '10-AA']) expect(plateError(p), p).toBe('plateDigits');
  });
  it('a look saved before plates existed, or with a bad plate, gets the default one', () => { const v = vehicleOf('e60'), { plate, ...old } = defaultLook(v); expect(plate).toBe(DEFAULT_PLATE); expect(cleanLook(v, { ...old, rim: 'red' })).toMatchObject({ rim: 'red', plate }); expect(cleanLook(v, { ...old, plate: '99-QQ-000' }).plate).toBe(plate); expect(cleanLook(v, { ...old, plate: '20-GK-583' }).plate).toBe('20-GK-583'); });
});
describe('car memory', () => {
  const file = (u: string) => new Response(new Uint8Array(readFileSync('public/' + u.split('?')[0])));
  afterEach(() => vi.unstubAllGlobals());
  it('downloads a mesh once, frees what is not kept, and knows what it holds', async () => {
    const get = vi.fn(async (u: string) => file(u)); vi.stubGlobal('fetch', get);
    await Promise.all([loadCars('', ['e60', 'lada']), loadCars('', ['e60'])]); expect(get).toHaveBeenCalledTimes(2); expect(loadedCars().sort()).toEqual(['e60', 'lada']);
    keepCars(['lada', 'offroad']); expect(loadedCars()).toEqual(['lada']); expect(hasCar('e60')).toBe(false); expect(hasCar('offroad')).toBe(true);
  });
  it('reports a missing file, or a page served in its place, as not loadable', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 })); expect(await canLoad('', 'eqs')).toBe(false); expect(await canLoad('', 'offroad')).toBe(true);
    vi.stubGlobal('fetch', async () => new Response('', { headers: { 'content-type': 'text/html' } })); expect(await canLoad('', 'eqs')).toBe(false);
    vi.stubGlobal('fetch', async () => new Response('')); expect(await canLoad('', 'eqs')).toBe(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.stubGlobal('fetch', async () => new Response('', { status: 404 })); await loadCars('', ['eqs']); expect(hasCar('eqs')).toBe(false);
  });
});
