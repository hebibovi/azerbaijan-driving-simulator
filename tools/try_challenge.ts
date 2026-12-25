// Offline: drives stretches of highway with the driver of the tests and prints what happened: lane-accurate start, length, time, mistakes, points.
// npx esbuild tools/try_challenge.ts --bundle --platform=node --format=esm --outfile=/tmp/t.mjs && node /tmp/t.mjs <challenge id | JSON of a challenge> [seed]...
import { cruise, Strip, wayOf } from '../tests/fixtures/cruise';
import { type Challenge, challengeOf } from '../src/highway/challenges';
import { onLane } from '../src/school/place';
import { laneOf, locate } from '../src/school/place';

const [a, ...seeds] = process.argv.slice(2), c = (a[0] === '{' ? { traffic: 6, seed: 1, hour: 11, sec: 9999, par: 9998, ...JSON.parse(a) } : challengeOf(a as Challenge['id'])) as Challenge;
{ const W = new Strip(1), [x, z, yaw] = c.start; W.move(x, z); const on = locate(W.traffic.graph, x, z, yaw, null); if (!on) throw new Error('no road at the start'); const p = onLane(on.link, on.dir, on.s, 0), w = await wayOf(c); console.log(a[0] === '{' ? c.id : a, 'lane start', JSON.stringify([+p.x.toFixed(1), +p.z.toFixed(1), +p.yaw.toFixed(3)]), 'off', Math.hypot(p.x - x, p.z - z).toFixed(1), 'lane', laneOf(on).k, 'of', on.link.lanes, on.link.road.name, on.link.road.speed, 'way', w.length.toFixed(1)); if (a[0] === '{') { c.start = [+p.x.toFixed(1), +p.z.toFixed(1), +p.yaw.toFixed(3)]; c.metres ??= w.length; } }
for (const s of seeds.length ? seeds.map(Number) : [c.seed]) { const t0 = Date.now(), r = await cruise(c, {}, { seed: s }), o = r.att.over; console.log('seed', s, o?.why ?? (r.stuck ? 'stuck' : '?'), o?.by ?? '', 'points', JSON.stringify(o?.points), 'medal', o?.medal, 'sec', r.att.seconds.toFixed(1), 'm', Math.round(r.att.t.metres), 'worst off', r.worst.toFixed(1), JSON.stringify(r.log.slice(0, 8)), Date.now() - t0 + 'ms'); }
