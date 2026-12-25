// Offline: finds a free, level spot by the road for every station and writes src/world/stationData.ts.
// npx esbuild tools/place_stations.ts --bundle --platform=node --format=esm --outfile=/tmp/p.mjs && node /tmp/p.mjs fuel.json
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CHUNK, roadWidth, SEA, toWorld } from '../src/core/geo';
import { PLACES } from '../src/game/places';
import { terrainOf } from '../src/world/mesher';
import { decodePack, Far, packFor, type Manifest, type Pack, type Road } from '../src/world/pack';

const D = 'public/data/', man: Manifest = JSON.parse(readFileSync(D + 'manifest.json', 'utf8')), far = new Far(gunzipSync(readFileSync(D + 'far.bin')), man.far), packs = new Map<string, Pack>();
const pack = (cx: number, cz: number) => { const f = packFor(man, cx, cz); if (!f) return null; let p = packs.get(f.name); if (!p) { p = decodePack(gunzipSync(readFileSync(`${D}packs/${f.name}.bin`)), f.region, f.pi, f.pj); packs.set(f.name, p); if (packs.size > 60) packs.delete(packs.keys().next().value!); } return p; };
interface Local { roads: { r: Road; p: number[]; hw: number }[]; poly: number[][]; at: (x: number, z: number) => number }
const cache = new Map<string, Local>();
function chunk(cx: number, cz: number): Local {
  const k = cx + ',' + cz; let c = cache.get(k); if (c) return c; const P = pack(cx, cz), s = P?.chunks.get(k), X = cx * CHUNK, Z = cz * CHUNK, T = terrainOf({ pack: P, far, cx, cz, neighbour: () => undefined }), poly: number[][] = [];
  if (s) for (let i = 0; i < s.bld.n; i++) { const q: number[] = []; for (let v = s.bld.start[i]; v < s.bld.start[i + 1]; v++) q.push(s.bld.pts[v * 2] + X, s.bld.pts[v * 2 + 1] + Z); poly.push(q); }
  c = { roads: (s?.roads ?? []).map((r) => ({ r, p: Array.from(r.pts, (v, i) => v + (i % 2 ? Z : X)), hw: roadWidth(r.cls, r.oneway, r.link) / 2 })), poly, at: (x, z) => T.at(x - X, z - Z) };
  cache.set(k, c); if (cache.size > 600) cache.delete(cache.keys().next().value!); return c;
}
const around = (x: number, z: number, r: number) => { const o: Local[] = []; for (let j = Math.floor((z - r) / CHUNK); j <= Math.floor((z + r) / CHUNK); j++) for (let i = Math.floor((x - r) / CHUNK); i <= Math.floor((x + r) / CHUNK); i++) o.push(chunk(i, j)); return o; };
const height = (x: number, z: number) => chunk(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).at(x, z);
/** Site rectangle: 32 m along the road, 24 m deep. */
const HW = 16, DEEP = 24;
export interface Site { x: number; z: number; yaw: number; d: number }
const taken: { x: number; z: number }[] = [];
function fits(x: number, z: number, yaw: number, own: Road): boolean {
  const c = Math.cos(yaw), s = Math.sin(yaw), W = (a: number, b: number) => [x + a * c + b * s, z - a * s + b * c], L = (X: number, Z: number) => [(X - x) * c - (Z - z) * s, (X - x) * s + (Z - z) * c];
  const mid = W(0, DEEP / 2); if (taken.some((t) => Math.hypot(t.x - mid[0], t.z - mid[1]) < 70)) return false;
  // level enough: slope of the best plane and distance from it
  const g: number[][] = []; for (let a = -HW; a <= HW; a += 4) for (let b = 0; b <= DEEP; b += 4) { const [X, Z] = W(a, b), y = height(X, Z); if (y < SEA + 1.5) return false; const P = pack(Math.floor(X / CHUNK), Math.floor(Z / CHUNK)); if (P) { const st = P.region.cstep, v = P.cover[Math.round((Z - P.z0) / st) * P.cn + Math.round((X - P.x0) / st)]; if (v === 7 || v === 10) return false; } g.push([a, b - DEEP / 2, y]); }
  const n = g.length, my = g.reduce((q, v) => q + v[2], 0) / n, sa = g.reduce((q, v) => q + v[0] * v[2], 0) / g.reduce((q, v) => q + v[0] ** 2, 0), sb = g.reduce((q, v) => q + v[1] * v[2], 0) / g.reduce((q, v) => q + v[1] ** 2, 0);
  if (Math.hypot(sa, sb) > 0.055 || g.some((v) => Math.abs(v[2] - my - sa * v[0] - sb * v[1]) > 0.16)) return false;
  const inside = (X: number, Z: number, m: number, front: number) => { const [a, b] = L(X, Z); return Math.abs(a) < HW + m && b > front && b < DEEP + m; };
  for (const q of around(mid[0], mid[1], 45)) {
    for (const { r, p, hw } of q.roads) for (let i = 0; i + 3 < p.length; i += 2) { const len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), m = Math.max(1, Math.ceil(len / 1.5)); for (let k = 0; k <= m; k++) { const X = p[i] + ((p[i + 2] - p[i]) * k) / m, Z = p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / m; if (inside(X, Z, hw + 0.5, (r.cls === own.cls && r.name === own.name ? 1 : 0.5) - hw)) return false; } if (r.deck && inside(p[i], p[i + 1], 25, -25) && (r.deck[i / 2] > 0.3 || r.deck[i / 2 + 1] > 0.3)) return false; }
    for (const b of q.poly) { const m = b.length / 2; for (let i = 0; i < m; i++) { const j = (i + 1) % m, len = Math.hypot(b[j * 2] - b[i * 2], b[j * 2 + 1] - b[i * 2 + 1]), e = Math.max(1, Math.ceil(len / 2)); for (let k = 0; k < e; k++) if (inside(b[i * 2] + ((b[j * 2] - b[i * 2]) * k) / e, b[i * 2 + 1] + ((b[j * 2 + 1] - b[i * 2 + 1]) * k) / e, 1, 0)) return false; }
      let odd = false; for (let i = 0, j = m - 1; i < m; j = i++) if (b[i * 2 + 1] > mid[1] !== b[j * 2 + 1] > mid[1] && mid[0] < ((b[j * 2] - b[i * 2]) * (mid[1] - b[i * 2 + 1])) / (b[j * 2 + 1] - b[i * 2 + 1]) + b[i * 2]) odd = !odd; if (odd) return false; }
  }
  return true;
}
function find(x: number, z: number, max: number, cls: (c: number) => boolean, step = 5): Site | null {
  const C: (Site & { r: Road; cost: number })[] = [];
  for (const q of around(x, z, max)) for (const { r, p, hw } of q.roads) { if (!cls(r.cls) || r.unpaved || r.link) continue;
    for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], len = Math.hypot(dx, dz); if (len < 0.5) continue; const tx = dx / len, tz = dz / len;
      for (let k = step / 2; k < len + step / 2; k += step) { const t = Math.min(k, len), X = p[i] + tx * t, Z = p[i + 1] + tz * t; for (const sd of r.oneway ? [1] : [1, -1]) { const nx = -tz * sd, nz = tx * sd, ex = X + nx * hw, ez = Z + nz * hw, d = Math.hypot(ex + nx * 12 - x, ez + nz * 12 - z); if (d < max) C.push({ x: ex, z: ez, yaw: Math.atan2(nx, nz), d, r, cost: d }); } } } }
  C.sort((a, b) => a.cost - b.cost); for (const c of C) if (fits(c.x, c.z, c.yaw, c.r)) return c; return null;
}
type Row = [kind: number, x: number, z: number, yaw: number, brand: string, offset: number];
const rows: Row[] = [], miss: string[] = [], put = (kind: number, s: Site, brand = '') => { taken.push({ x: s.x + Math.sin(s.yaw) * 12, z: s.z + Math.cos(s.yaw) * 12 }); rows.push([kind, +s.x.toFixed(1), +s.z.toFixed(1), +s.yaw.toFixed(4), brand, brand ? Math.round(s.d) : 0]); };
const real = JSON.parse(readFileSync(process.argv[2], 'utf8')) as [string, number, number, string][];
const seen: [string, number, number][] = [];   // the lists name some stations twice
for (const [brand, lon, lat, addr] of real) { const [x, z] = toWorld(lon, lat); if (seen.some((q) => q[0] === brand && Math.hypot(q[1] - x, q[2] - z) < 120)) continue; seen.push([brand, x, z]); const s = find(x, z, 150, (c) => c <= 6); if (s) put(0, s, brand === 'Lukoil' ? 'LUKOIL' : brand); else miss.push(`${brand} ${lat},${lon} ${addr}`); }
const nReal = rows.length, near = (kind: number, x: number, z: number, r: number) => rows.some((q) => q[0] === kind && Math.hypot(q[1] - x, q[2] - z) < r);
const towns = (JSON.parse(readFileSync(D + 'map.json', 'utf8')).places as [string, number, number, number, unknown][]).filter((p) => p[3] >= 8000).sort((a, b) => b[3] - a[3]);
const spots: [string, number, number, number, number][] = [...PLACES.map((p): [string, number, number, number, number] => [p.en, ...toWorld(p.lon, p.lat), 2000, 2000]), ...towns.map((t): [string, number, number, number, number] => [t[0], t[1], t[2], 9000, 5000])];
for (const kind of [0, 1]) for (const [name, x, z, gap, reach] of spots) { if (near(kind, x, z, gap)) continue; const s = find(x, z, reach, (c) => c >= 2 && c <= 5, 12); if (s) put(kind, s); else console.log('no spot', kind ? 'repair' : 'fuel', name); }
writeFileSync('src/world/stationData.ts', "/** Written by tools/place_stations.ts: kind (0 fuel, 1 repair), x, z, yaw, chain name of a real station or '', metres it was moved. */\nexport default [\n" + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n] as [number, number, number, number, string, number][];\n');
const off = rows.slice(0, nReal).map((r) => r[5]).sort((a, b) => a - b); console.log({ real: nReal, of: seen.length, medianOffset: off[off.length >> 1], maxOffset: off[off.length - 1], gameFuel: rows.filter((r, i) => !r[0] && i >= nReal).length, repair: rows.filter((r) => r[0]).length }); console.log(miss.join('\n'));
