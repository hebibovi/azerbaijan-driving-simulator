import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { JUNCTIONS } from '../src/traffic/signals';
import { CHUNK, roadWidth, toWorld } from '../src/core/geo';
import { NavGraph } from '../src/nav/graph';
import { BREAKS, type ChunkInfra, decodeInfra, K, KINDS, PROP, signalBits, SIGNS, SOLID, tileOf } from '../src/world/infra';
import { INFRA_COUNT, INFRA_TILES } from '../src/world/infraIndex';
import { buildChunk, terrainOf } from '../src/world/mesher';
import { decodePack, Far, packFor, type Manifest, type Pack, type Road } from '../src/world/pack';
import SRC from './fixtures/infra-source.json';

vi.setConfig({ testTimeout: 30000 });   // reads the whole country
const D = 'public/data/', man: Manifest = JSON.parse(readFileSync(D + 'manifest.json', 'utf8')), far = new Far(gunzipSync(readFileSync(D + 'far.bin')), man.far), packs = new Map<string, Pack>();
const load = (cx: number, cz: number) => { const f = packFor(man, cx, cz); if (!f) return null; let p = packs.get(f.name); if (!p) { p = decodePack(gunzipSync(readFileSync(`${D}packs/${f.name}.bin`)), f.region, f.pi, f.pj); packs.set(f.name, p); if (packs.size > 40) packs.delete(packs.keys().next().value!); } return p; };
const ALL = new Map<string, ChunkInfra>(); for (const n of INFRA_TILES) for (const [k, v] of decodeInfra(gunzipSync(readFileSync(`${D}infra/${n}.bin`)), n)) ALL.set(k, v);
const world = [...ALL].flatMap(([k, q]) => { const [x, z] = k.split(',').map((v) => +v * CHUNK); return q.items.map((i) => ({ ...i, x: i.x + x, z: i.z + z })); }), kind = (n: keyof typeof K) => world.filter((q) => q.kind === K[n]);
interface Near { d: number; hw: number; tx: number; tz: number; side: number; r: Road }
/** Roads around a point, from the packs the game draws. d is measured to the edge of the carriageway. */
function roads(x: number, z: number, R = 30): Near[] {
  const o: Near[] = []; for (let j = Math.floor((z - R) / CHUNK); j <= Math.floor((z + R) / CHUNK); j++) for (let i = Math.floor((x - R) / CHUNK); i <= Math.floor((x + R) / CHUNK); i++) for (const r of load(i, j)?.chunks.get(i + ',' + j)?.roads ?? []) {
    const hw = roadWidth(r.cls, r.oneway, r.link) / 2, P = r.pts, lx = x - i * CHUNK, lz = z - j * CHUNK; let b: Near | null = null;
    for (let k = 0; k + 3 < P.length; k += 2) { const bx = P[k + 2] - P[k], bz = P[k + 3] - P[k + 1], L = Math.hypot(bx, bz); if (L < 0.05) continue; const t = Math.min(1, Math.max(0, ((lx - P[k]) * bx + (lz - P[k + 1]) * bz) / L / L)), dx = lx - P[k] - bx * t, dz = lz - P[k + 1] - bz * t, d = Math.hypot(dx, dz) - hw; if (!b || d < b.d) b = { d, hw, tx: bx / L, tz: bz / L, side: (bx * dz - bz * dx) / L, r }; }
    if (b && b.d < R) o.push(b);
  } return o.sort((a, b) => a.d - b.d);
}
const every = <T,>(a: T[], n: number) => a.filter((_, i) => i % Math.max(1, Math.floor(a.length / n)) === 0), inBaku = (q: { x: number; z: number }) => q.x > -32000 && q.x < 48000 && q.z > -32000 && q.z < 16000, share = <T,>(a: T[], f: (q: T) => boolean) => a.filter(f).length / a.length;

describe('roadside data', () => {
  it('has every tile it lists, and the counts it states', () => {
    expect(new Set(readdirSync(D + 'infra').map((f) => f.slice(0, -4)))).toEqual(INFRA_TILES);
    for (const k of ['signal', 'zebra', 'lamp', 'stop', 'pylon', 'arrow', 'island'] as const) { const [real, made] = INFRA_COUNT[k], a = kind(k); expect(Math.abs(a.filter((q) => q.real).length - real) / Math.max(1, real)).toBeLessThan(0.02); expect(Math.abs(a.filter((q) => !q.real).length - made) / Math.max(1, made)).toBeLessThan(0.02); }
    for (const k of ALL.keys()) { const [x, z] = k.split(',').map(Number); if (!INFRA_TILES.has(tileOf(x, z))) throw new Error(k); }
  });
  it('mapped objects are where OpenStreetMap has them', () => {
    // positions taken from the source directly, not through the tool; a post is allowed to step aside to the kerb
    const lim: Record<string, [string, number]> = { crossing: ['zebra', 9], bus_stop: ['stop', 12], street_lamp: ['lamp', 6], power_tower: ['pylon', 1], lift_gate: ['lift', 1], traffic_signals: ['signal', 60] };
    for (const [town, set] of Object.entries(SRC as unknown as Record<string, Record<string, [number, number][]>>)) for (const [c, P] of Object.entries(set)) {
      const L = kind(lim[c][0] as 'zebra'), found = P.filter(([lon, lat]) => { const [x, z] = toWorld(lon, lat); return L.some((q) => Math.hypot(q.x - x, q.z - z) < lim[c][1]); }).length;
      // "other" reaches over the border, where nothing is kept
      if (town !== 'other') expect(found / P.length, `${town} ${c}`).toBeGreaterThan(c === 'crossing' ? 0.72 : c === 'lift_gate' ? 0.6 : 0.85);
    }
  });
});
describe('alignment with the roads', () => {
  it('nothing stands on a carriageway', () => { for (const k of ['sign', 'signal', 'lamp', 'stop', 'bench', 'pylon'] as const) for (const q of every(kind(k), 700)) { const n = roads(q.x, q.z, 12)[0]; if (n) expect(n.d, `${k} ${q.x},${q.z}`).toBeGreaterThan(0.1); } });
  it('signs and lights stand at the right of the lanes they are for and face them', () => {
    for (const k of ['sign', 'signal'] as const) { const Q = every(kind(k).filter((q) => k === 'signal' || (SIGNS[q.p] !== 'chevl' && SIGNS[q.p] !== 'chevr')), 900);
      const good = share(Q, (q) => roads(q.x, q.z, 9).some((n) => { const h = Math.sin(q.yaw) * n.tx - Math.cos(q.yaw) * n.tz; return Math.abs(h) > 0.85 && Math.sign(h) * n.side > 0 && n.d < 6; })); expect(good, k).toBeGreaterThan(0.985); }
  });
  it('on one-way roads they face the traffic, except the no-entry sign, which faces the wrong way', () => {
    for (const [name, want] of [['oneway', 1], ['noentry', -1]] as const) { const Q = every(kind('sign').filter((q) => SIGNS[q.p] === name), 500); expect(Q.length).toBeGreaterThan(200); expect(share(Q, (q) => roads(q.x, q.z, 7).some((n) => n.r.oneway && (Math.sin(q.yaw) * n.tx - Math.cos(q.yaw) * n.tz) * want > 0.85)), name).toBeGreaterThan(0.98); }
  });
  it('crossings and lines lie across a real road, as wide as it is', () => {
    for (const k of ['zebra', 'line', 'yield'] as const) expect(share(every(kind(k), 900), (q) => roads(q.x, q.z, 9).some((n) => Math.abs(Math.sin(q.yaw) * n.tx - Math.cos(q.yaw) * n.tz) > 0.94 && (k !== 'zebra' ? n.d < 0.3 : n.d < -n.hw + 0.4 && Math.abs(q.p / 10 - n.hw) < 0.3))), k).toBeGreaterThan(0.985);
  });
  it('speed signs show the limit of the road they stand at', () => { const Q = every(kind('sign').filter((q) => q.p >= 32), 700); expect(share(Q, (q) => roads(q.x, q.z, 9).some((n) => Math.floor(n.r.speed / 10) === q.p - 32))).toBeGreaterThan(0.97); });
  it('roundabout islands fill mapped one-way loops and stay off their carriageway', () => {
    for (const q of every(kind('island').filter(inBaku), 200)) { const R = q.p / 10, n = roads(q.x, q.z, R + 15).filter((a) => a.r.oneway && a.side < 0); expect(n.length, `${q.x},${q.z}`).toBeGreaterThan(0); expect(roads(q.x, q.z, 60).filter((a) => a.r.oneway).some((a) => a.d > R - 0.6 && a.d < R + 1.5)).toBe(true); }
  });
  it('rails never cross a road', () => { let bad = 0, n = 0; for (const [k, q] of ALL) { if (n > 2500) break; const [cx, cz] = k.split(',').map(Number); if (!inBaku({ x: cx * CHUNK, z: cz * CHUNK })) continue; for (const l of q.lines) if (l.kind === 0) for (let i = 0; i < l.pts.length; i += 2) { n++; const a = roads(l.pts[i] + cx * CHUNK, l.pts[i + 1] + cz * CHUNK, 4)[0]; if (a && a.d < 0.1) bad++; } } expect(n).toBeGreaterThan(300); expect(bad / n).toBeLessThan(0.01); });
  it('distances on direction boards agree with routes over the same graph', () => {
    const g = new NavGraph(); g.add(gunzipSync(readFileSync(D + 'nav-a.bin'))); g.add(gunzipSync(readFileSync(D + 'nav-c.bin'))); const places = JSON.parse(readFileSync(D + 'map.json', 'utf8')).places as [string, number, number, number][];
    const L = [...ALL].flatMap(([k, q]) => { const [cx, cz] = k.split(',').map((v) => +v * CHUNK); return q.boards.filter((b) => b.style < 2).flatMap((b) => b.rows.filter((r) => r.km > 8).map((r) => ({ x: b.x + cx, z: b.z + cz, yaw: b.yaw, r }))); }); expect(L.length).toBeGreaterThan(1000);
    const Q = every(L, 40), ok = share(Q, (q) => places.filter((p) => p[0] === q.r.text).some((p) => { const r = g.route(q.x, q.z, p[1], p[2]); return !!r && Math.abs(r.length / 1000 - q.r.km) < 2.5 + q.r.km * 0.12; })); expect(ok).toBeGreaterThan(0.9);
  });
});
describe('traffic lights', () => {
  const L = kind('signal'), line = kind('line'), J = JUNCTIONS.flatMap((j) => j.stops);
  it('posts and stop lines belong to the stops the traffic uses: same place, heading, phase', () => {
    for (const q of L) { const b = signalBits(q.p), near = JUNCTIONS[b.junction].stops.filter((s) => s.phase === b.phase && Math.cos(s.h - q.yaw) > 0.95 && Math.hypot(s.x - q.x, s.z - q.z) < s.hw + 6); expect(near.length, `${q.x},${q.z}`).toBeGreaterThan(0); }
    const stray = line.filter((q) => !J.some((s) => Math.hypot(s.x - q.x, s.z - q.z) < s.hw + 1 && Math.cos(s.h - q.yaw) > 0.95)), stopSigns = kind('sign').filter((q) => SIGNS[q.p] === 'stop');
    /* the only other lines are those of STOP signs */ expect(stray.filter((q) => !stopSigns.some((s) => Math.hypot(s.x - q.x, s.z - q.z) < 16)).length).toBeLessThan(4); /* a post without a free spot is left out */ expect(stray.length).toBeLessThan(80);
    expect(share(J, (s) => line.some((q) => Math.hypot(s.x - q.x, s.z - q.z) < s.hw + 1))).toBeGreaterThan(0.98); expect(share(J, (s) => L.some((q) => Math.hypot(s.x - q.x, s.z - q.z) < s.hw + 6 && Math.cos(s.h - q.yaw) > 0.95))).toBeGreaterThan(0.95);
  });
  it('nobody waits on a crossing', () => { const Z = kind('zebra'); expect(share(J, (s) => !Z.some((q) => { const dx = q.x - s.x, dz = q.z - s.z, f = dx * Math.sin(s.h) - dz * Math.cos(s.h), l = Math.abs(dx * Math.cos(s.h) + dz * Math.sin(s.h)); return l < 2 && f > -4 && f < 2 && Math.abs(Math.cos(q.yaw - s.h)) > 0.9; }))).toBeGreaterThan(0.97); });
  it('junctions are signalised only where a light is mapped', () => { const real = Object.values(SRC as unknown as Record<string, Record<string, [number, number][]>>).length; expect(real).toBeGreaterThan(2); expect(kind('signal').length).toBeLessThan(1500); expect(share(L, (q) => L.some((o) => o !== q && Math.hypot(o.x - q.x, o.z - q.z) < 90))).toBeGreaterThan(0.85); });
});
describe('roadside meshes', () => {
  const build = (cx: number, cz: number, lod = 0, inf = true) => { const pack = load(cx, cz)!; return buildChunk({ pack, far, infra: inf ? ALL.get(cx + ',' + cz) : null, cx, cz, neighbour: (a, b) => pack.chunks.get(a + ',' + b) }, { lod, trees: 0.5, lamps: true, texN: 256 }); };
  const full = [...ALL].filter(([k]) => { const [x, z] = k.split(',').map((v) => +v * CHUNK); return inBaku({ x, z }); }), busy = [...full.sort((a, b) => b[1].items.length - a[1].items.length).slice(0, 6), ...full.filter(([, q]) => q.lines.filter((l) => l.kind === 0).length > 2).slice(0, 3), ...full.filter(([, q]) => q.parks.length > 3).slice(0, 3)].map(([k]) => k.split(',').map(Number));
  it('leave the road network as it is', () => { for (const [x, z] of busy) expect(build(x, z).phys.roads).toEqual(load(x, z)!.chunks.get(x + ',' + z)!.roads); });
  it('cost little, and less far away', () => { for (const [x, z] of busy) { const a = build(x, z), b = build(x, z, 0, false), c = build(x, z, 1), d = build(x, z, 1, false), t = (m: typeof a) => [m.road, m.conc].reduce((s, g) => s + (g?.idx.length ?? 0) / 3, 0); expect(t(a) - t(b), `${x},${z}`).toBeLessThan(9000); expect(t(c) - t(d)).toBeLessThanOrEqual((t(a) - t(b)) * 0.75 + 50); expect(c.props.length).toBeLessThanOrEqual(a.props.length); } });
  it('markings and barriers face outwards and lie on the ground', () => {
    for (const [cx, cz] of busy) { const m = build(cx, cz), T = terrainOf({ pack: load(cx, cz), far, cx, cz, neighbour: () => undefined }), g = m.road!, c = m.conc!; let up = 0, n = 0;
      for (let i = 0; i < g.idx.length; i += 3) { const [a, b, d] = [g.idx[i], g.idx[i + 1], g.idx[i + 2]]; if (g.a4![a * 4 + 3] < 19.5) continue; const P = g.pos, ax = a * 3, bx = b * 3, dx = d * 3, ny = (P[bx + 2] - P[ax + 2]) * (P[dx] - P[ax]) - (P[bx] - P[ax]) * (P[dx + 2] - P[ax + 2]); n++; if (ny > 0) up++; const h = P[ax + 1] - T.at(P[ax], P[ax + 2]); expect(h).toBeGreaterThan(0.03); expect(h).toBeLessThan(0.2); } expect(up).toBe(n);
      if (c) for (let i = 0; i < c.idx.length; i += 3) { const [a, b, d] = [c.idx[i] * 3, c.idx[i + 1] * 3, c.idx[i + 2] * 3], P = c.pos, u = [0, 1, 2].map((q) => P[b + q] - P[a + q]), v = [0, 1, 2].map((q) => P[d + q] - P[a + q]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], k = c.idx[i] * 4, w = N[0] * c.nor![k] + N[1] * c.nor![k + 1] + N[2] * c.nor![k + 2]; if (Math.hypot(...N) > 1e-4) expect(w).toBeGreaterThan(0); } }
  });
  it('every solid object has its few collision lines, light ones have none', () => {
    for (const k of BREAKS) expect(SOLID[KINDS[k]]).toBeUndefined(); for (const e of Object.values(SOLID)) expect(e!.length).toBeLessThanOrEqual(4);
    const [cx, cz] = busy[0], m = build(cx, cz), P = m.props, E = m.phys.edges; let n = 0; for (let i = 0; i < P.length; i += PROP) { if (P[i] !== K.signal && P[i] !== K.lamp) continue; n++; let hit = false; for (let e = 0; e < E.length; e += 5) if (Math.hypot((E[e] + E[e + 2]) / 2 - P[i + 1], (E[e + 1] + E[e + 3]) / 2 - P[i + 3]) < 0.1 && E[e + 4] > P[i + 2] + 1) { hit = true; break; } expect(hit).toBe(true); } expect(n).toBeGreaterThan(5);
  });
  it('lamps along streets stay off every carriageway', () => { let n = 0, bad = 0; for (const [cx, cz] of busy) { const P = build(cx, cz).props; for (let i = 0; i < P.length; i += PROP) if (P[i] === K.lamp) { n++; const a = roads(P[i + 1] + cx * CHUNK, P[i + 3] + cz * CHUNK, 8)[0]; if (a && a.d < -0.6) bad++; } } expect(n).toBeGreaterThan(60); expect(bad).toBe(0); });
});
