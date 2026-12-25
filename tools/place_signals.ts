// Offline: groups the traffic lights of OpenStreetMap by junction and writes where each approach has to stop: src/traffic/signalData.ts.
// npx esbuild tools/place_signals.ts --bundle --platform=node --format=esm --outfile=/tmp/p.mjs && node /tmp/p.mjs signals.json      ([[lon, lat], ...] of highway=traffic_signals, from Overture `infrastructure`)
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { roadWidth, toWorld } from '../src/core/geo';
import { NavGraph } from '../src/nav/graph';

const g = new NavGraph(); for (const f of ['nav-a', 'nav-c']) g.add(gunzipSync(readFileSync(`public/data/${f}.bin`)));
const drive = (e: number) => g.cls[e] <= 6, P = g.pts, at: number[][] = Array.from({ length: g.n }, () => []); for (let e = 0; e < g.edges; e++) if (drive(e)) { at[g.a[e]].push(e); at[g.b[e]].push(e); }
/** A lamp belongs to the road it stands on. */
interface Lamp { x: number; z: number; e: number }
const lamps: Lamp[] = []; let off = 0; for (const [lon, lat] of JSON.parse(readFileSync(process.argv[2], 'utf8')) as [number, number][]) { const [x, z] = toWorld(lon, lat), s = g.snap(x, z, 12, 0, 0, drive); if (s) lamps.push({ x: s.x, z: s.z, e: s.edge }); else off++; }
// junction nodes next to a lamp on an approach belong to the same junction
const near = (x: number, z: number, e: number) => [g.a[e], g.b[e]].filter((n) => at[n].length > 2 && Math.hypot(g.nx[n] - x, g.nz[n] - z) < 26);
interface Group { p: { x: number; z: number }[]; lamps: Lamp[]; nodes: Set<number> }
const groups: Group[] = lamps.map((l) => { const n = near(l.x, l.z, l.e); return { lamps: [l], nodes: new Set(n), p: [{ x: l.x, z: l.z }, ...n.map((k) => ({ x: g.nx[k], z: g.nz[k] }))] }; });
const ring = (q: Group['p']) => { const x0 = Math.min(...q.map((p) => p.x)), x1 = Math.max(...q.map((p) => p.x)), z0 = Math.min(...q.map((p) => p.z)), z1 = Math.max(...q.map((p) => p.z)), x = (x0 + x1) / 2, z = (z0 + z1) / 2; return { x, z, r: Math.max(...q.map((p) => Math.hypot(p.x - x, p.z - z))) }; };
for (let again = true; again; ) { again = false; let best = 32, bi = -1, bj = -1;
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) { const a = groups[i].p[0], b = groups[j].p[0]; if (Math.abs(a.x - b.x) > 110 || Math.abs(a.z - b.z) > 110) continue; let d = Infinity; for (const p of groups[i].p) for (const q of groups[j].p) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z)); if (d < best && ring([...groups[i].p, ...groups[j].p]).r < 36) { best = d; bi = i; bj = j; } }
  if (bi >= 0) { const [b] = groups.splice(bj, 1), a = groups[bi]; a.p.push(...b.p); a.lamps.push(...b.lamps); for (const n of b.nodes) a.nodes.add(n); again = true; } }
const out: (number | number[])[][] = []; let stops = 0, lone = 0;
for (const q of groups) {
  const c = ring(q.p), R = q.nodes.size ? c.r + 11 : Math.max(4, c.r + 3), seen = new Set<number>(), todo = q.lamps.map((l) => l.e); if (!q.nodes.size) lone++; const S: { x: number; z: number; h: number; w: number; cls: number; one: number }[] = [];
  const has = (n: number) => Math.hypot(g.nx[n] - c.x, g.nz[n] - c.z) < R;
  while (todo.length) {   // every road that reaches the junction, followed outwards to where it crosses the circle
    const e = todo.pop()!; if (seen.has(e)) continue; seen.add(e); for (const n of [g.a[e], g.b[e]]) if (has(n)) todo.push(...at[n]); const w = roadWidth(g.cls[e], !!g.one[e], !!g.link[e]) / 2;
    for (let k = g.start[e]; k < g.start[e + 1] - 1; k++) { const ax = P[k * 2] - c.x, az = P[k * 2 + 1] - c.z, dx = P[k * 2 + 2] - c.x - ax, dz = P[k * 2 + 3] - c.z - az, A = dx * dx + dz * dz, B = ax * dx + az * dz, D = B * B - A * (ax * ax + az * az - R * R); if (!A || D <= 0) continue;
      for (const s of [-1, 1]) { const t = (-B + s * Math.sqrt(D)) / A; if (t < 0 || t >= 1 || (s > 0 && g.one[e])) continue; const L = Math.sqrt(A) * -s; S.push({ x: c.x + ax + dx * t, z: c.z + az + dz * t, h: Math.atan2(dx / L, -dz / L), w, cls: g.cls[e] + (g.link[e] ? 2 : 0), one: g.one[e] }); } }
  }
  if (!S.length) continue; const main = S.reduce((a, b) => (b.cls < a.cls ? b : a)).h; stops += S.length;
  out.push([Math.round(c.x * 10) / 10, Math.round(c.z * 10) / 10, Math.round(R), ...S.map((s) => [Math.round(s.x * 10) / 10, Math.round(s.z * 10) / 10, Math.round(s.h * 100) / 100, Math.round(s.w * (s.one ? -100 : 100)) / 100, Math.abs(Math.sin(s.h - main)) < Math.SQRT1_2 ? 0 : 1])]);
}
out.sort((a, b) => (a[0] as number) - (b[0] as number) || (a[1] as number) - (b[1] as number));
writeFileSync('src/traffic/signalData.ts', `/** Written by tools/place_signals.ts from the traffic lights of OpenStreetMap (ODbL): middle x, z and radius of a junction, then for every approach x, z, heading, half road width (negative: one-way), phase. */\nexport default [\n${out.map((o) => JSON.stringify(o)).join(',\n')},\n] as [number, number, number, ...[number, number, number, number, number][]][];\n`);
console.log({ lamps: lamps.length, off, groups: out.length, stops, lone, arms: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => out.filter((o) => o.length - 3 === n).length) });
