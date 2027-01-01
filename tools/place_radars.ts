// Offline: puts speed cameras beside straight pieces of real main roads, away from junctions: src/police/radarData.ts. The roads and their limits are real, which of them have a camera is made up.
// npx esbuild tools/place_radars.ts --bundle --platform=node --format=esm --outfile=/tmp/r.mjs && node /tmp/r.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { roadWidth } from '../src/core/geo';
import { NavGraph } from '../src/nav/graph';
import { junctionsNear } from '../src/traffic/signals';

const g = new NavGraph(); for (const f of ['nav-a', 'nav-c']) g.add(gunzipSync(readFileSync(`public/data/${f}.bin`))); const P = g.pts;
interface Spot { x: number; z: number; h: number; hw: number; one: number; limit: number; score: number; gap: number }
const all: Spot[] = []; for (let e = 0; e < g.edges; e++) {
  const town = Math.hypot(P[g.start[e] * 2] - 0, P[g.start[e] * 2 + 1]) < 16000, near = Math.hypot(P[g.start[e] * 2], P[g.start[e] * 2 + 1]) < 42000; if (g.link[e] || g.cls[e] > (town ? 3 : near ? 2 : 1) || g.speed[e] < 50 || g.len[e] < (town ? 130 : 400)) continue;
  let s = 0; const mid = g.len[e] * 0.55; for (let k = g.start[e]; k < g.start[e + 1] - 1; k++) { const ax = P[k * 2], az = P[k * 2 + 1], dx = P[k * 2 + 2] - ax, dz = P[k * 2 + 3] - az, L = Math.hypot(dx, dz); if (s + L < mid) { s += L; continue; } if (L < 25) break; const t = (mid - s) / L, x = ax + dx * t, z = az + dz * t; if (junctionsNear(x, z, 75).length) break;
    all.push({ x, z, h: Math.atan2(dx, -dz), hw: roadWidth(g.cls[e], !!g.one[e], false) / 2, one: g.one[e], limit: g.speed[e], score: g.cls[e] * 100 - Math.min(300, g.len[e]) / 4 - g.speed[e] / 2, gap: town ? 1500 : near ? 3500 : 16000 }); break; }
}
all.sort((a, b) => a.score - b.score || a.x - b.x || a.z - b.z); const got: Spot[] = [];
for (const s of all) if (!got.some((q) => { const d = Math.hypot(q.x - s.x, q.z - s.z); return d < s.gap && !(s.one && q.one && Math.cos(q.h - s.h) < -0.7 && d > s.gap * 0.45); })) got.push(s);   // the other direction of a dual carriageway may have its own
got.sort((a, b) => a.x - b.x || a.z - b.z); const r = (v: number, k: number) => Math.round(v * k) / k;
writeFileSync('src/police/radarData.ts', `/** Written by tools/place_radars.ts: x, z, heading of the road, half its width (negative: one-way), speed limit. Roads and limits come from OpenStreetMap (ODbL); which spots have a camera is made up. */\nexport default [\n${got.map((s) => JSON.stringify([r(s.x, 10), r(s.z, 10), r(s.h, 1000), r(s.hw * (s.one ? -1 : 1), 100), s.limit])).join(',\n')},\n] as [number, number, number, number, number][];\n`);
console.log(all.length, got.length, got.filter((s) => Math.hypot(s.x, s.z) < 16000).length, 'in the city');
