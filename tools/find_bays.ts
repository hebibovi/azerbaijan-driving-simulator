// Offline: parking bays as the game paints them, in rows along one lane, for the parking lessons. Usage: node find_bays.mjs <x> <z>   (a car park; build like find_courses.ts)
import { bays, scene } from '../tests/fixtures/pupil';
const [X, Z] = process.argv.slice(2).map(Number), W = scene([X, Z], 1, 1), all = bays(X, Z), r = (v: number, n = 1) => +v.toFixed(n);
for (const b of all.filter((q) => Math.hypot(q.x - X, q.z - Z) < 45)) {
  // the lane lies 5.5 m in front of the bay; both have to be flat and free
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw), lx = b.x - s * 5.5, lz = b.z + c * 5.5; let ok = true, lo = Infinity, hi = -Infinity;
  for (let e = -16; e <= 16; e += 2) for (const f of [-2, 0, 2, 5.5]) { const x = lx + c * e + s * f, z = lz + s * e - c * f, h = W.ground.height(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); if (W.ground.walls(x, z, 1.2, h, []).length) ok = false; }
  if (ok && hi - lo < 0.9) console.log(JSON.stringify([r(b.x, 2), r(b.z, 2), r(b.yaw, 3), r(hi - lo)]));
}
