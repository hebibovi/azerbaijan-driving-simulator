// Offline: takes the outlines of well-known buildings from the map packs and writes src/world/landmarkData.ts.
// Points (lon, lat) lie inside the mapped building; names and points from OpenStreetMap via Overture Maps 2026-12-16.0.
// npx esbuild tools/find_landmarks.ts --bundle --platform=node --format=esm --outfile=/tmp/l.mjs && node /tmp/l.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CHUNK, toWorld } from '../src/core/geo';
import { decodePack, type Pack, packFor } from '../src/world/pack';

/** id, kind of model, longitude, latitude, height of the real building in metres (0: the mapped one) */
const LIST: [string, string, number, number, number][] = [
  ['hokumet', 'palace', 49.85264, 40.37380, 0], ['flame1', 'flame', 49.82685, 40.35916, 0], ['flame2', 'flame', 49.8258, 40.35992, 0], ['flame3', 'flame', 49.82658, 40.36062, 0], ['heydar', 'wave', 49.86759, 40.39606, 0],
  ['hilal', 'crescent', 49.85843, 40.3718, 0], ['crescent', 'tower', 49.85791, 40.37348, 0], ['socar', 'tower', 49.88365, 40.40545, 0], ['baku', 'tower', 49.89796, 40.41314, 0], ['economy', 'tower', 49.89692, 40.41243, 0], ['cba', 'tower', 49.90343, 40.41559, 0], ['azersu', 'tower', 49.88529, 40.40642, 0],
  ['carpet', 'carpet', 49.83515, 40.35988, 0], ['deniz', 'lotus', 49.83741, 40.35824, 0], ['sirk', 'circus', 49.83956, 40.38307, 0], ['filarmoniya', 'philharmonic', 49.83163, 40.36411, 0], ['ismailiyya', 'gothic', 49.8338, 40.36845, 0], ['opera', 'opera', 49.84549, 40.37462, 0], ['icra', 'cityhall', 49.83177, 40.36684, 0], ['kirxa', 'church', 49.8473, 40.38191, 0],
  ['heydarm', 'mosque', 49.82424, 40.42914, 0], ['tezepir', 'mosque', 49.82868, 40.3721, 0], ['bibi', 'mosque', 49.82028, 40.30848, 0], ['sehidler', 'mosque', 49.8279, 40.35863, 0], ['cume', 'mosque', 49.83565, 40.3654, 0], ['ejderbey', 'mosque', 49.83797, 40.38596, 0],
  ['qala1', 'wall', NaN, NaN, 0], ['qala2', 'wall', NaN, NaN, 0],
];
/** the two mapped pieces of the old city wall are thin: found by a corner, in world metres */
const WALLS: Record<string, [number, number]> = { qala1: [-1285, 3507], qala2: [-1180, 3476] };
const D = 'public/data/', man = JSON.parse(readFileSync(D + 'manifest.json', 'utf8')), packs = new Map<string, Pack>();
const pack = (cx: number, cz: number) => { const f = packFor(man, cx, cz); if (!f) return null; let p = packs.get(f.name); if (!p) packs.set(f.name, (p = decodePack(gunzipSync(readFileSync(`${D}packs/${f.name}.bin`)), f.region, f.pi, f.pj))); return p; };
const inside = (P: number[], x: number, z: number) => { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; };
const rows: string[] = [];
for (const [id, kind, lon, lat, real] of LIST) {
  const w = WALLS[id], [x, z] = w ?? toWorld(lon, lat), cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK); let best: { P: number[]; h: number } | null = null, d = Infinity;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = pack(cx + i, cz + j)?.chunks.get(cx + i + ',' + (cz + j)); if (!c) continue; const B = c.bld;
    for (let b = 0; b < B.n; b++) { const P: number[] = []; let mx = 0, mz = 0; const m = B.start[b + 1] - B.start[b]; for (let k = B.start[b]; k < B.start[b + 1]; k++) { const X = B.pts[k * 2] + (cx + i) * CHUNK, Z = B.pts[k * 2 + 1] + (cz + j) * CHUNK; P.push(X, Z); mx += X / m; mz += Z / m; }
      let e = w ? Math.hypot(P[0] - x, P[1] - z) : inside(P, x, z) ? -B.h[b] /* of two outlines on top of each other the tower counts */ : 5 + Math.hypot(mx - x, mz - z); if (w && e > 8) e = Infinity; if (e < d) { d = e; best = { P, h: B.h[b] }; } } }
  if (!best || d > 45) { console.log('NONE', id, d); continue; } let mx = 0, mz = 0; for (let k = 0; k < best.P.length; k += 2) { mx += best.P[k]; mz += best.P[k + 1]; } mx /= best.P.length / 2; mz /= best.P.length / 2; const X = Math.round(mx * 10) / 10, Z = Math.round(mz * 10) / 10;
  console.log(id, kind, 'd', d.toFixed(0), 'h', best.h.toFixed(0), 'n', best.P.length / 2); rows.push(`  { id: '${id}', kind: '${kind}', x: ${X}, z: ${Z}, h: ${real || Math.round(best.h * 10) / 10}, ring: [${best.P.map((v, i) => Math.round((v - (i & 1 ? Z : X)) * 10) / 10).join(', ')}] },`);
}
writeFileSync('src/world/landmarkData.ts', `// Written by tools/find_landmarks.ts from the map packs (OpenStreetMap, Overture Maps). Do not edit.\nexport interface Site { id: string; kind: string; /** middle of the outline's corners, world metres */ x: number; z: number; h: number; /** outline around it */ ring: number[] }\nexport const SITES: Site[] = [\n${rows.join('\n')}\n];\n`);
