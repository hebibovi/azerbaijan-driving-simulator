import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CHUNK, toWorld } from '../src/core/geo';
import { SITES } from '../src/world/landmarkData';
import { EXTRA, FOOT, KINDS, model } from '../src/world/landmarks';
import { FRONTS, LAYERS, QUIET, SHOPS } from '../src/world/interiors';
import { LandmarkView } from '../src/world/landmarkView';
import { inOld } from '../src/world/mesher';
import { City } from './city';

const extra = EXTRA.map((e) => { const [x, z] = toWorld(e.lon, e.lat); return { id: e.id, kind: e.kind, x, z, h: e.h, ring: [] as number[] }; }), all = [...SITES, ...extra];
describe('well-known buildings', () => {
  it('has them all, each with a model, and every model is used', () => { expect(SITES.length).toBe(74); expect(new Set(all.map((s) => s.id)).size).toBe(77); expect(new Set(all.map((s) => s.kind))).toEqual(new Set(KINDS)); });
  it('models are sound, light, stand in the ground and keep to the mapped place and height', () => {
    let sum = 0; for (const s of all) { const k = model(s), n = k.n; sum += k.idx.length / 3; expect(k.idx.length / 3, s.id).toBeLessThan(9000); expect([k.pos, k.nor, k.uv, k.col].every((a) => a.every(Number.isFinite)), s.id).toBe(true); expect(k.idx.every((i) => i < n)).toBe(true); expect([k.nor.length, k.uv.length, k.col.length]).toEqual([n * 4, n * 2, n * 4]);
      let lo = 0, hi = 0, far = 0; for (let i = 0; i < k.pos.length; i += 3) { lo = Math.min(lo, k.pos[i + 1]); hi = Math.max(hi, k.pos[i + 1]); if (k.pos[i + 1] < 3) far = Math.max(far, Math.hypot(k.pos[i], k.pos[i + 2])); } expect(lo, s.id).toBeLessThan(-1.9); if (s.h > 60) expect(hi / s.h, s.id).toBeLessThan(s.id === 'heydarm' ? 9 : 1.15);
      if (s.ring.length) { let r = 0; for (let i = 0; i < s.ring.length; i += 2) r = Math.max(r, Math.hypot(s.ring[i], s.ring[i + 1])); expect(far - r, s.id).toBeLessThan(s.id === 'heydarm' ? 12 : 6); } }
    expect(sum).toBeLessThan(160000); // all of them; what one view shows is measured in the browser
  });
  it('the ordinary block is left out where a model stands, but a car still hits the walls', () => {
    const c = new City(); for (const s of SITES.filter((q) => ['hokumet', 'carpet', 'heydar', 'sirk'].includes(q.id))) { c.need(s.x, s.z, 5); const m = c.meshes.get(Math.floor(s.x / CHUNK) + ',' + Math.floor(s.z / CHUNK))!, cx = m.cx * CHUNK, cz = m.cz * CHUNK, P = m.bld!.pos; let on = 0, hit = 0;
      for (let i = 0; i < s.ring.length; i += 2) { const x = s.x + s.ring[i] - cx, z = s.z + s.ring[i + 1] - cz; for (let k = 0; k < P.length; k += 3) if (Math.hypot(P[k] - x, P[k + 2] - z) < 0.3) { on++; break; } for (let k = 0; k < m.phys.edges.length; k += 5) if (Math.hypot(m.phys.edges[k] - x, m.phys.edges[k + 1] - z) < 0.3) hit++; } expect(on, s.id).toBeLessThan(s.ring.length / 6) /* a neighbour may share a corner */; expect(hit, s.id).toBeGreaterThanOrEqual(s.ring.length / 2); }
  });
  it('the flag mast and the wheel stand on land, clear of the roads', () => { const c = new City(); for (const e of extra) { c.need(e.x, e.z, 40); expect(c.ground.terrain(e.x, e.z), e.id).toBeGreaterThan(-27.5); const r = c.ground.nearestRoad(e.x, e.z, 60); if (r) expect(r.dist, e.id).toBeGreaterThan(FOOT[e.kind] + 3); } });
  it('shows towers from afar, small ones only near, and puts models down on the ground when it arrives', () => {
    const c = new City(), v = new LandmarkView(c.ground, new THREE.MeshBasicMaterial(), 700, false), at = (id: string) => v.group.children.find((m) => m.name === id), s = SITES.find((q) => q.id === 'icra')!, w = SITES.find((q) => q.id === 'qala1')!;
    v.update(s.x, s.z, true); expect(at('flame1')!.visible && at('hilal')!.visible && at('icra')!.visible).toBe(true); expect(at('carpet')?.visible ?? false).toBe(false); expect(at('qala1')).toBeUndefined();
    c.need(s.x, s.z, 600); v.update(s.x, s.z, true); expect(at('qala1')!.visible).toBe(true); const y = Math.min(...Array.from({ length: w.ring.length / 2 }, (_, i) => c.ground.terrain(w.x + w.ring[i * 2], w.z + w.ring[i * 2 + 1]))); expect(Math.abs(at('qala1')!.position.y - y)).toBeLessThan(0.05);
    v.update(s.x, s.z - 30000, true); expect(v.group.children.length).toBe(0); v.dispose();
  });
  it('flame towers: round skins, one sharp edge, a point on top and glass of their own', () => {
    const g = new THREE.MeshBasicMaterial(), own = new THREE.MeshBasicMaterial(), v = new LandmarkView(new City().ground, g, 700, false, own), s = SITES.find((q) => q.id === 'flame1')!; v.update(s.x, s.z, true);
    const f = v.group.children.filter((m) => m.name.startsWith('flame')) as THREE.Mesh[]; expect(f.length).toBeGreaterThan(0); for (const m of f) { expect(m.material).toBe(own); const p = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal'); expect(n.array).toBeInstanceOf(Float32Array); let y = 0, r = 0, x = 0; for (let i = 0; i < p.count; i++) { expect(Number.isFinite(n.getX(i))).toBe(true); y = Math.max(y, p.getY(i)); } const top = [...Array(p.count).keys()].filter((i) => p.getY(i) > y - 0.01); for (const i of top) x += p.getX(i) / top.length; for (const i of top) r = Math.max(r, Math.abs(p.getX(i) - x)); expect(r).toBeLessThan(1.5); expect(y).toBeGreaterThan(155); expect(p.count).toBeLessThan(13000); }
    expect((v.group.children.find((m) => !m.name.startsWith('flame')) as THREE.Mesh | undefined)?.material ?? g).toBe(g);
  });
});
describe('the new centre', () => {
  const K = (id: string) => { const s = all.find((q) => q.id === id)!; return { s, k: model(s) }; }, neon = (k: ReturnType<typeof model>) => { let n = 0; for (let i = 3; i < k.nor.length; i += 4) if (k.nor[i] === 27) n++; return n / 4; };
  it('FinTech Plaza stands on the mapped eManat building in Narimanov and carries its name on every side', () => { const { s, k } = K('fintech'), [x, z] = toWorld(49.8626, 40.40742); expect(Math.hypot(s.x - x, s.z - z)).toBeLessThan(10); expect(neon(k)).toBeGreaterThan(4 * 30); });
  it('names can be read from outside: the letters run to the right for someone who looks at the wall', () => {
    const { s, k } = K('fintech'), P: number[][] = []; for (let i = 0; i < k.n; i++) if (k.nor[i * 4 + 3] === 27) P.push([k.pos[i * 3], k.pos[i * 3 + 2], k.nor[i * 4], k.nor[i * 4 + 2]]); const first = P[0], same = P.filter((p) => Math.abs(p[2] - first[2]) + Math.abs(p[3] - first[3]) < 2), last = same[same.length - 1]; // the way to the right of a viewer who looks against the normal (n): (n.z, -n.x)
    expect((last[0] - first[0]) * first[3] - (last[1] - first[1]) * first[2]).toBeGreaterThan(0); expect(s.h).toBeGreaterThan(10);
  });
  it('the TV tower is the tallest thing in the city, Property Tower turns, Port Baku and the Ritz have their published heights', () => { expect(Math.max(...all.map((s) => s.h))).toBe(K('telequlle').s.h); expect(K('telequlle').s.h).toBe(310); expect([K('portbaku1').s.h, K('portbaku2').s.h, K('ritz').s.h]).toEqual([120, 167, 130]); });
});
describe('the Old City', () => {
  const c = new City(); c.need(-1330, 3760, 420); const G = c.ground, walls: number[][] = []; for (const m of c.meshes.values()) for (let k = 0; k < m.phys.edges.length; k += 5) { const e = m.phys.edges; walls.push([e[k] + m.cx * CHUNK, e[k + 1] + m.cz * CHUNK, e[k + 2] + m.cx * CHUNK, e[k + 3] + m.cz * CHUNK, e[k + 4]]); }
  const gap = (x: number, z: number) => { const y = G.terrain(x, z); let d = Infinity; for (const [a, b, p, q, t] of walls) { if (t < y + 0.5) continue; const l = (p - a) ** 2 + (q - b) ** 2, s = l ? Math.max(0, Math.min(1, ((x - a) * (p - a) + (z - b) * (q - b)) / l)) : 0; d = Math.min(d, Math.hypot(a + (p - a) * s - x, b + (q - b) * s - z)); } return d; };
  it('a car can drive through both passages of the double gate', () => { for (const L of [[[-1165.4, 3467.2], [-1166.3, 3474.3], [-1165.7, 3477.5], [-1165.4, 3483.8]], [[-1156.4, 3467.3], [-1156.4, 3483.5]]]) for (let i = 1; i < L.length; i++) for (let t = 0; t <= 1; t += 0.05) { const x = L[i - 1][0] + (L[i][0] - L[i - 1][0]) * t, z = L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t; expect(gap(x, z), `${x} ${z}`).toBeGreaterThan(1.3); } });
  it('the street along the foot of the wall stays free, and the wall stops a car elsewhere', () => {
    let n = 0; for (const m of c.meshes.values()) for (const r of m.phys.roads) if (r.name === 'Kiçik Qala küçəsi') for (let i = 0; i < r.pts.length; i += 2) { const x = r.pts[i] + m.cx * CHUNK, z = r.pts[i + 1] + m.cz * CHUNK; if (x > -1340) continue; n++; expect(gap(x, z), `${x} ${z}`).toBeGreaterThan(1.8); } expect(n).toBeGreaterThan(20);
    for (const [x, z] of [[-1509, 3720], [-1509, 3850], [-1240, 3486]]) { const d = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => Math.min(...Array.from({ length: 30 }, (_, i) => gap(x + a * i, z + b * i)))); expect(Math.min(...d)).toBeLessThan(1); }
  });
  it('is inside its edge, and has no tower blocks', () => {
    for (const [x, z] of [[-1330, 3760], [-1400, 3760], [-1083, 3768], [-1160, 3520]]) expect(inOld(x, z)).toBe(true); for (const [x, z] of [[-1160, 3460], [-1544, 3692], [-1557, 3994], [-900, 3700], [-1260, 4058]]) expect(inOld(x, z)).toBe(false);
    for (const [a, b, , , t] of walls) if (a < -1060 /* houses across the edge keep their height */ && inOld(a, b) && Math.hypot(a + 1083, b - 3768) > 25) expect(t - G.terrain(a, b), `${a} ${b}`).toBeLessThan(24);
  });
});
describe('fronts of ordinary buildings', () => {
  const c = new City(), [X, Z] = toWorld(49.8465, 40.3795); c.need(X, Z, 300, 512); const G = c.ground;
  const quads = [...c.meshes.values()].flatMap((m) => { const b = m.bld!, o: { layer: number; x: number; y0: number; z: number; nx: number; nz: number; v: number[]; h: number }[] = []; for (let i = 0; i + 3 < b.pos.length / 3; i++) { const l = b.nor![i * 4 + 3]; if (l < 31.5 && l !== 10) continue; if (b.nor![i * 4 + 1] === 0) { const p = i * 3; o.push({ layer: l, x: (b.pos[p] + b.pos[p + 3]) / 2 + m.cx * CHUNK, z: (b.pos[p + 2] + b.pos[p + 5]) / 2 + m.cz * CHUNK, y0: b.pos[p + 1], h: b.pos[p + 7] - b.pos[p + 1], nx: b.nor![i * 4] / 127, nz: b.nor![i * 4 + 2] / 127, v: [b.uv![i * 2 + 1], b.uv![i * 2 + 5]] }); i += 3; } } return o; });
  const of = (...l: number[]) => quads.filter((q) => l.includes(q.layer));
  it('come in many kinds, with balconies and entrances', () => { expect(new Set(quads.map((q) => q.layer)).size).toBeGreaterThanOrEqual(8); expect(of(34).length).toBeGreaterThan(100); expect(of(35).length).toBeGreaterThan(50); expect(quads.every((q) => Number.isFinite(q.x + q.z + q.h) && q.layer < 40)).toBe(true); });
  it('shops look on a street', () => { const shops = of(10, 39); expect(shops.length).toBeGreaterThan(30); let far = 0; for (const s of shops) { const r = G.nearestRoad(s.x + s.nx * 6, s.z + s.nz * 6, 40, (q) => q.cls >= 1 && q.cls <= 6); if (!r) far++; } expect(far / shops.length).toBeLessThan(0.05); });
  it('balconies hang clear above the ground and show whole floors', () => { for (const q of of(34)) { if (G.get(Math.floor(q.x / CHUNK), Math.floor(q.z / CHUNK))) expect(q.y0 - G.terrain(q.x, q.z)).toBeGreaterThan(1.9); const f = Math.abs(q.v[0]) * 4; expect(Math.abs(f - Math.round(f))).toBeLessThan(0.12); } });
});
describe('behind the glass', () => {
  const c = new City(), [X, Z] = toWorld(49.8465, 40.3795); c.need(X, Z, 300, 512); const m = [...c.meshes.values()].map((q) => q.bld!);
  it('every bay with a sign has a trade behind it', () => { expect(SHOPS.length).toBe(16); expect(QUIET.length).toBe(16); expect(new Set([...SHOPS, ...QUIET].map((q) => q[1])).size).toBeGreaterThan(18); expect(SHOPS.filter((q) => q[1] === 'shut').length).toBeLessThan(3); expect(LAYERS - FRONTS).toBe(6); });
  it('houses light different windows: the seed in the alpha varies and never means a wall of brick', () => { const seeds = new Set<number>(); for (const b of m) for (let i = 0; i < b.pos.length / 3; i++) if (b.nor![i * 4 + 3] >= 32) { const a = b.col[i * 4 + 3]; expect(a).toBeGreaterThan(8.5); seeds.add(a); } expect(seeds.size).toBeGreaterThan(20); });
  it('awnings hang above the heads of people', () => { let n = 0; for (const q of c.meshes.values()) { const b = q.bld!; for (let i = 0; i < b.pos.length / 3; i++) if (b.nor![i * 4 + 3] === 39 && b.nor![i * 4 + 1] > 50) { n++; const x = b.pos[i * 3] + q.cx * CHUNK, z = b.pos[i * 3 + 2] + q.cz * CHUNK; if (c.ground.get(Math.floor(x / CHUNK), Math.floor(z / CHUNK))) expect(b.pos[i * 3 + 1] - c.ground.terrain(x, z)).toBeGreaterThan(1.95); } } expect(n).toBeGreaterThan(80); });
});
