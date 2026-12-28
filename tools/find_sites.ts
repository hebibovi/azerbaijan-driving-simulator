// Offline: finds the spot by the road for every place that gives or takes work, and writes src/jobs/siteData.ts.
// tools/job_sites.json: id, kind, name (az, en), lon, lat. The points are inside the mapped area of the place (Overture land_use, from OpenStreetMap).
// npx esbuild tools/find_sites.ts --bundle --platform=node --format=esm --outfile=/tmp/p.mjs && node /tmp/p.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { roadWidth, toWorld } from '../src/core/geo';
import { NavGraph } from '../src/nav/graph';

const g = new NavGraph(); g.add(gunzipSync(readFileSync('public/data/nav-a.bin')));
const list = JSON.parse(readFileSync('tools/job_sites.json', 'utf8')) as [string, string, string, string, number, number][], rows: unknown[] = [];
let main = 0; g.size.forEach((n, i) => { if (n > g.size[main]) main = i; });
const spots: { x: number; z: number }[] = [];
for (const [id, kind, az, en, lon, lat] of list) {
  let best: { x: number; z: number; d: number; e: number; t: number } | null = null, cost = Infinity;
  // a street where one can stop: no motorway, no slip road, away from the junctions at both ends, reachable from everywhere
  const look = (x: number, z: number, max: number, ok: (e: number) => boolean) => { for (let R = 0; R <= max; R += 20) for (let a = 0; a < 6.28; a += R ? 20 / R : 7) { const s = g.snap(x + R * Math.cos(a), z + R * Math.sin(a), 40, 0, 0, (e) => g.part(e) === main && !g.ring(e) && g.len[e] > 50 && ok(e)); if (!s) continue; const L = g.len[s.edge]; if (Math.min(s.t * L, (1 - s.t) * L) < 20) continue; const d = Math.hypot(s.x - x, s.z - z), c = d + (g.cls[s.edge] <= 3 ? 40 : 0) + (g.cls[s.edge] === 7 ? 25 : 0); if (c < cost) { cost = c; best = { x: s.x, z: s.z, d, e: s.edge, t: s.t }; } } };
  if (id === 'airport') look(17171, -6255, 60, () => true); /* the spot of the mission "Catch the flight" */ else { const [x, z] = toWorld(lon, lat); look(x, z, 400, (e) => !g.link[e] && g.cls[e] >= 2 && g.cls[e] <= 7 && g.speed[e] <= 70); }
  if (!best) { console.log('NONE', id); continue; } const b = best as { x: number; z: number; d: number; e: number; t: number }, a = g.start[b.e], q = g.start[b.e + 1];
  // the verge on the right, where the goods or the passenger wait
  let tx = 1, tz = 0, near = Infinity; for (let i = a; i + 1 < q; i++) { const x0 = g.pts[i * 2], z0 = g.pts[i * 2 + 1], dx = g.pts[i * 2 + 2] - x0, dz = g.pts[i * 2 + 3] - z0, l = Math.hypot(dx, dz); if (l < 0.1) continue; const k = Math.max(0, Math.min(1, ((b.x - x0) * dx + (b.z - z0) * dz) / l / l)), d = Math.hypot(b.x - x0 - k * dx, b.z - z0 - k * dz); if (d < near) { near = d; tx = dx / l; tz = dz / l; } }
  const o = roadWidth(g.cls[b.e], !!g.one[b.e], !!g.link[b.e]) / 2 + 1.3, r = (v: number) => Math.round(v * 10) / 10;
  spots.push(b); rows.push([id, kind, az, en, r(b.x), r(b.z), r(b.x - tz * o), r(b.z + tx * o)]); console.log(id.padEnd(10), Math.round(b.d), 'm, class', g.cls[b.e], g.one[b.e] ? 'one-way' : '', g.names[g.name[b.e]] || '-');
}
// the way between any two of them by the game's own navigation: hundreds of metres and tens of seconds, two characters of base 36 each
let km = '', sec = '', worst = 0; const two = (v: number) => Math.min(1295, Math.round(v)).toString(36).padStart(2, '0');
for (const p of spots) for (const q of spots) { const r = p === q ? null : g.route(p.x, p.z, q.x, q.z); if (p !== q && !r) throw new Error('no way'); if (r) worst = Math.max(worst, r.gap); km += two((r?.length ?? 0) / 100); sec += two((r?.time ?? 0) / 10); }
console.log(rows.length, 'places, largest gap', worst.toFixed(1), 'm');
writeFileSync('src/jobs/siteData.ts', '/** Written by tools/find_sites.ts: id, kind, name in both languages, the spot on the road beside it, the verge on the right. */\nexport default [\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + `\n] as [string, string, string, string, number, number, number, number][];\nexport const KM =\n  '${km}';\nexport const SEC =\n  '${sec}';\n`);
