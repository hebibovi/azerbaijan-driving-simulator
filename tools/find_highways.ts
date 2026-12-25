// Offline: unbroken stretches of a named highway for the highway challenges, and the route the game's own navigation gives for them.
// npx esbuild tools/find_highways.ts --bundle --platform=node --format=esm --outfile=/tmp/h.mjs && node /tmp/h.mjs <km> <name part>...
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { NavGraph } from '../src/nav/graph';

const N = new NavGraph(); for (const f of ['nav-a', 'nav-c']) N.add(gunzipSync(readFileSync(`public/data/${f}.bin`)));
const [km, ...names] = process.argv.slice(2), want = +km * 1000, out = new Map<number, number[]>(); for (let e = 0; e < N.edges; e++) (out.get(N.a[e]) ?? out.set(N.a[e], []).get(N.a[e])!).push(e);
const P = N.pts, head = (e: number, end: boolean) => { const a = N.start[e], b = N.start[e + 1] - 1, i = end ? b - 1 : a; return Math.atan2(P[i * 2 + 2] - P[i * 2], -(P[i * 2 + 3] - P[i * 2 + 1])); }, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
for (const name of names) {
  const E: number[] = []; for (let e = 0; e < N.edges; e++) if (N.one[e] && !N.link[e] && N.cls[e] < 2 && N.names[N.name[e]].includes(name) && N.len[e] > 150) E.push(e); const found: { s: string; q: number }[] = [];
  for (let k = 0; k < E.length; k += Math.max(1, Math.floor(E.length / 160))) {
    let e = E[k], L = 0; const seen = new Set<number>(), sp = new Map<string, number>(); while (L < want + 200) { if (seen.has(e)) break; seen.add(e); L += N.len[e]; const key = N.names[N.name[e]] + ' ' + N.speed[e]; sp.set(key, (sp.get(key) ?? 0) + N.len[e]); let b = -1, c = 0.6; for (const o of out.get(N.b[e]) ?? []) { if (!N.one[o] || N.link[o] || N.cls[o] > 1) continue; const t = Math.abs(wrap(head(o, false) - head(e, true))); if (t < c) { c = t; b = o; } } if (b < 0) break; e = b; }
    if (L < want) continue; const s = N.start[E[k]], h = head(E[k], false), x = P[s * 2] + Math.sin(h) * 30, z = P[s * 2 + 1] - Math.cos(h) * 30, t = N.start[e], r = N.route(x, z, P[t * 2], P[t * 2 + 1], Math.sin(h), -Math.cos(h)); if (!r) continue;
    const sharp = r.turns.filter((q) => q.kind !== 'start' && q.kind !== 'end' && q.kind !== 'keep').length, links = [...r.path].filter((q) => N.link[q >> 1] || N.cls[q >> 1] > 1).length; if (Math.abs(r.length - L) > L * 0.03 + N.len[e] + 100) continue;
    const main = [...sp].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([a, b]) => `${a}:${(b / 1000).toFixed(1)}`).join(', '); found.push({ q: sharp * 5 + links * 3 + r.turns.length + sp.size, s: JSON.stringify({ start: [+x.toFixed(1), +z.toFixed(1), +h.toFixed(3)], via: [[P[t * 2], P[t * 2 + 1]]], m: Math.round(r.length), turns: r.turns.length - 2, sharp, links, edges: r.path.length }) + ' ' + main });
  }
  console.log('##', name, km); found.sort((a, b) => a.q - b.q).slice(0, 5).forEach((f) => console.log(f.q, f.s));
}
