// Offline: looks for good driving-school courses on the real map. Tries random drives with the learner of the tests and lists those without a mistake.
// npx esbuild tools/find_courses.ts --bundle --platform=node --format=esm --outfile=/tmp/f.mjs && node /tmp/f.mjs <seed> <seconds> <x> <z> <radius> <min m> <max m>
import { drive, nav, rng, scene } from '../tests/fixtures/pupil';
import type { Lesson } from '../src/school/lessons';
import { onLane } from '../src/school/place';
import type { Dir } from '../src/traffic/lanes';

const [seed, sec, X, Z, R, lo, hi] = process.argv.slice(2).map(Number), rnd = rng(seed), N = nav(), t0 = Date.now(), pts: number[] = []; for (let a = -R; a <= R; a += 500) for (let b = -R; b <= R; b += 500) pts.push(X + a, Z + b);
const G = scene(pts, 1, 0).traffic.graph, L = G.links.filter((l) => l.len > 60 && !l.ring && l.road.cls <= 6 && l.road.cls > 0), pick = () => { const l = L[(rnd() * L.length) | 0], dir: Dir = l.road.oneway || rnd() < 0.5 ? 1 : -1; return { p: onLane(l, dir, l.len / 2, 0) }; };
let tried = 0; while (Date.now() - t0 < sec * 1000) {
  const a = pick().p, V = [pick().p, pick().p].slice(rnd() < 0.5 ? 1 : 0), via = V.map((p) => [Math.round(p.x), Math.round(p.z)] as [number, number]); let len = 0, bad = false, from = [a.x, a.z, Math.sin(a.yaw), -Math.cos(a.yaw)];
  for (const p of via) { const r = N.route(from[0], from[1], p[0], p[1], from[2], from[3]); if (!r || r.pts.length < 6 || r.turns.some((t) => t.kind === 'uturn' || t.kind === 'ring') || [...r.path].some((e) => N.cls[e >> 1] > 6)) { bad = true; break; } len += r.length; const n = r.pts.length, dx = r.pts[n - 2] - r.pts[n - 4], dz = r.pts[n - 1] - r.pts[n - 3], q = Math.hypot(dx, dz) || 1; from = [r.pts[n - 2], r.pts[n - 1], dx / q, dz / q]; }
  if (bad || len < lo || len > hi) continue; tried++; const start: [number, number, number] = [+a.x.toFixed(1), +a.z.toFixed(1), +a.yaw.toFixed(3)], goals = (['stop', 'give', 'light', 'waited', 'right', 'left', 'zone', 'clean', 'finish'] as const).map((d) => [d, 99999] as [typeof d, number]);
  const r = await drive({ id: 'safe', course: { start, via }, goals, pass: 70, strict: true } as Lesson, {}, 1, len / 3 + 120), f = r.session.over?.faults.map((q) => q.id + q.n).join(',') ?? 'none'; const c = r.session.goals.map((g) => `${g.deed}${g.have}`).join(' ');
  console.log(JSON.stringify({ score: r.session.score, why: r.stuck ? 'stuck' : r.session.over?.why ?? 'time', len: Math.round(len), over: Math.round(r.session.metres - len), c, f, sec: Math.round(r.session.seconds), start, via, log: r.log.filter((q) => q.id[0] === '-').slice(0, 3) }));
}
console.error('tried', tried);
