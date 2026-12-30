import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHUNK, roadWidth } from '../core/geo';
import type { Ground } from './ground';
import type { Road } from './pack';

/** A stretch of pavement: road points in world metres, and how far from the middle of the road people walk. */
interface Way { p: Float32Array; cum: Float32Array; len: number; off: number }
interface Walker { on: boolean; way: Way; s: number; dir: 1 | -1; side: 1 | -1; v: number; x: number; y: number; z: number; yaw: number; phase: number; px: number; pz: number; look: number; size: number; /** seconds it still runs away */ fear: number }
export interface Mover { x: number; z: number; yaw: number; speed: number }
const REACH = 120, END = 9;
/** Half width and half length of the space a car keeps free of people. */
const HALF = { w: 1.35, l: 2.75 };

/** Where people walk around a point: pavements of town streets. */
export function pavements(ground: Pick<Ground, 'chunks'>, x: number, z: number): Way[] {
  const out: Way[] = [];
  for (let j = Math.floor((z - REACH) / CHUNK); j <= Math.floor((z + REACH) / CHUNK); j++) for (let i = Math.floor((x - REACH) / CHUNK); i <= Math.floor((x + REACH) / CHUNK); i++) {
    const c = ground.chunks.get(i + ',' + j); if (!c?.cover || !c.cm) continue;
    for (const r of c.roads) { if (!walkable(r)) continue; const n = r.pts.length / 2, p = new Float32Array(n * 2), cum = new Float32Array(n); let near = false;
      const m = (n >> 1) * 2, cv = c.cover[Math.min(c.cm, Math.max(0, Math.round((r.pts[m + 1] / CHUNK) * c.cm))) * (c.cm + 1) + Math.min(c.cm, Math.max(0, Math.round((r.pts[m] / CHUNK) * c.cm)))]; if (cv !== 1 && cv !== 8 && cv !== 2) continue;
      for (let k = 0; k < n; k++) { p[k * 2] = r.pts[k * 2] + i * CHUNK; p[k * 2 + 1] = r.pts[k * 2 + 1] + j * CHUNK; if (k) cum[k] = cum[k - 1] + Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]); if (Math.hypot(p[k * 2] - x, p[k * 2 + 1] - z) < REACH) near = true; }
      if (near && cum[n - 1] > END * 2 + 14) out.push({ p, cum, len: cum[n - 1], off: roadWidth(r.cls, r.oneway, r.link) / 2 + (r.cls <= 4 ? 1.45 : 0.85) }); }
  }
  return out;
}
const walkable = (r: Road) => r.cls >= 1 && r.cls <= 6 && !r.link && !r.unpaved && !r.bridge?.some((b) => b) && !r.deck?.some((d) => d > 0.05);

/** People on the pavements: they walk up and down their street and always get out of the way of the player's car. */
export class People {
  all: Walker[] = []; mesh: THREE.Mesh | null = null; private ways: Way[] = []; private at = { x: NaN, z: 0 }; private tick = 0; private geo: THREE.InstancedBufferGeometry | null = null; private pose!: THREE.InstancedBufferAttribute; private gait!: THREE.InstancedBufferAttribute; private top!: THREE.InstancedBufferAttribute; private leg!: THREE.InstancedBufferAttribute;
  constructor(private ground: Pick<Ground, 'chunks' | 'height' | 'walls' | 'nearestRoad'>, private max: number, view = true, private rnd: () => number = Math.random) {
    for (let i = 0; i < max; i++) this.all.push({ on: false, way: null as unknown as Way, s: 0, dir: 1, side: 1, v: 1.3, x: 0, y: 0, z: 0, yaw: 0, phase: 0, px: 0, pz: 0, look: 0, size: 1, fear: 0 }); if (!view) return;
    const b = figure(), g = (this.geo = new THREE.InstancedBufferGeometry()); for (const k of ['position', 'normal', 'color', 'part']) g.setAttribute(k, b.getAttribute(k)); const A = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPose', (this.pose = A(4))); g.setAttribute('iGait', (this.gait = A(2))); g.setAttribute('iTop', (this.top = A(3))); g.setAttribute('iLeg', (this.leg = A(3))); g.instanceCount = 0;
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (s) => { // part: 0 body, 1 and 2 legs, 3 and 4 arms; white stands for the coat, black for the trousers
      s.vertexShader = 'attribute float part;attribute vec4 iPose;attribute vec2 iGait;attribute vec3 iTop,iLeg;\n' + s.vertexShader
        .replace('#include <color_vertex>', 'vColor.rgb=color.r>.99?iTop:color.r<.001?iLeg:color.rgb;')
        .replace('#include <beginnormal_vertex>', 'float cy=cos(iPose.w),sy=sin(iPose.w);vec3 objectNormal=vec3(normal.x*cy-normal.z*sy,normal.y,normal.x*sy+normal.z*cy);')
        .replace('#include <begin_vertex>', `vec3 q=position;if(part>.5){float hy=part>2.5?1.4:.9,a=sin(iGait.x)*(part>2.5?.34:.4)*((part<1.5||part>3.5)?1.:-1.),ca=cos(a),sa=sin(a);q.y-=hy;q.yz=vec2(q.y*ca-q.z*sa,q.y*sa+q.z*ca);q.y+=hy;}
          q.y+=abs(cos(iGait.x))*.025;q*=iGait.y;vec3 transformed=vec3(q.x*cy-q.z*sy,q.y,q.x*sy+q.z*cy)+iPose.xyz;`);
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  private spot(w: Walker) { // the place on the pavement, without any side step
    const { p, cum, off } = w.way; let k = 0; while (k < cum.length - 2 && cum[k + 1] < w.s) k++; const L = cum[k + 1] - cum[k] || 1, t = (w.s - cum[k]) / L, dx = (p[k * 2 + 2] - p[k * 2]) / L, dz = (p[k * 2 + 3] - p[k * 2 + 1]) / L;
    w.x = p[k * 2] + dx * L * t - dz * off * w.side; w.z = p[k * 2 + 1] + dz * L * t + dx * off * w.side; w.yaw = Math.atan2(dx * w.dir, -dz * w.dir);
  }
  /** a wall, or the carriageway of another road */
  private blocked(w: Walker) { return this.ground.walls(w.x, w.z, 0.45, w.y + 0.5, []).length > 0 || !!this.ground.nearestRoad(w.x, w.z, 0.35, undefined, (r) => roadWidth(r.cls, r.oneway, r.link) / 2); }
  /** somebody has just got a fright */ onScare: ((w: Walker) => void) | null = null;
  private spawn(w: Walker, me: { x: number; z: number }, from: number) {
    const way = this.ways[(this.rnd() * this.ways.length) | 0]; if (!way) return; w.way = way; w.s = END + this.rnd() * (way.len - END * 2); w.side = this.rnd() < 0.5 ? 1 : -1; w.dir = this.rnd() < 0.5 ? 1 : -1; w.px = w.pz = 0; this.spot(w);
    const d = Math.hypot(w.x - me.x, w.z - me.z); if (d < from || d > REACH) return; w.y = this.ground.height(w.x, w.z, Infinity); if (this.blocked(w)) return; w.v = 1.05 + this.rnd() * 0.55; w.phase = this.rnd() * 6; w.look = (this.rnd() * 997) | 0; w.fear = 0; w.size = 0.92 + this.rnd() * 0.13; w.on = true;
  }
  /** `share` 0..1: how busy the streets are at this hour and in this weather. */
  update(dt: number, me: Mover, share: number, ox: number, oz: number, walker: { x: number; z: number; /** people run from it */ scary: boolean } | null = null) {
    const mid = walker ?? me;
    const fresh = !(Math.hypot(mid.x - this.at.x, mid.z - this.at.z) < 200), want = Math.round(this.max * share); this.tick++;
    if (fresh) this.all.forEach((w) => (w.on = false)); if (fresh || !this.ways.length || Math.hypot(mid.x - this.at.x, mid.z - this.at.z) > 35) { if (fresh || this.tick % 20 === 0) { this.ways = pavements(this.ground, mid.x, mid.z); this.at = { x: mid.x, z: mid.z }; if (fresh && !this.ways.length) this.at.x = NaN; } }
    const fx = Math.sin(me.yaw), fz = -Math.cos(me.yaw), stop = 1 + Math.min(4, Math.abs(me.speed) * 0.16); let n = 0;
    this.all.forEach((w, i) => {
      if (i >= want) { if (w.on && Math.hypot(w.x - mid.x, w.z - mid.z) > 60) w.on = false; if (!w.on) return; }
      if (!w.on) { if (fresh || (this.tick + i) % 15 === 0) for (let k = 0; k < (fresh ? 6 : 1) && !w.on; k++) this.spawn(w, mid, fresh ? 7 : 65); if (!w.on) return; }
      const near = walker ? Math.hypot(w.x - walker.x, w.z - walker.z) : 99; if (walker && walker.scary && near < 4.2 && w.fear <= 0 && w.look % 5) { w.fear = 2.4; w.s += 0.4 * w.dir; const s1 = w.s, x0 = w.x, z0 = w.z; this.spot(w); if (Math.hypot(w.x - walker.x, w.z - walker.z) < near) w.dir = -w.dir as 1 | -1; w.s = s1; w.x = x0; w.z = z0; this.onScare?.(w); } w.fear = Math.max(0, w.fear - dt); const pace = w.fear > 0 ? 3.4 : w.v;
      w.s += pace * dt * w.dir; w.phase += dt * pace * (w.fear > 0 ? 3.4 : 4.4); if (w.s < END || w.s > w.way.len - END) { w.s = Math.min(w.way.len - END, Math.max(END, w.s)); w.dir = -w.dir as 1 | -1; }
      this.spot(w); if ((this.tick + i) % 24 === 0) { if (Math.hypot(w.x - mid.x, w.z - mid.z) > REACH + 25) { w.on = false; return; } w.y = this.ground.height(w.x, w.z, w.y + 3); }
      if ((this.tick + i) % 12 === 0) { const s0 = w.s, now = Math.hypot(w.x - me.x, w.z - me.z); w.s = Math.min(w.way.len - END, Math.max(END, s0 + w.dir * (0.6 + w.v * 0.5))); this.spot(w); const ax = w.x - me.x, az = w.z - me.z, no = this.blocked(w) || (Math.abs(me.speed) < 1 && Math.abs(ax * fx + az * fz) < HALF.l + 1.2 && Math.abs(az * fx - ax * fz) < HALF.w + 1.4 && Math.hypot(ax, az) < now); w.s = s0; if (no) w.dir = -w.dir as 1 | -1; this.spot(w); }   // looks ahead, and turns round before a wall, a road or a standing car
      // a step aside from the car, early when it is fast; it eases back once the car has gone
      const e = Math.exp(-dt * 0.9); w.px *= e; w.pz *= e; const dx = w.x + w.px - me.x, dz = w.z + w.pz - me.z, l = dx * fx + dz * fz, s = -dx * fz + dz * fx, k = Math.sign(s) || 1, free = HALF.l + (l * me.speed > 0 ? stop * 1.6 : 0.4);
      if (Math.abs(l) < free && Math.abs(s) < HALF.w + 1.1) { const near = Math.abs(l) < HALF.l && Math.abs(s) < HALF.w, to = HALF.w + (near ? 0 : 1.1), m = near ? to - Math.abs(s) : Math.min(to - Math.abs(s), dt * (3 + Math.abs(me.speed))); w.px -= fz * k * m; w.pz += fx * k * m; }
      if (walker && near < 1.2) { const ax = w.x + w.px - walker.x, az = w.z + w.pz - walker.z, d = Math.hypot(ax, az) || 1; if (d < 0.75) { const m = Math.max(0.5 - d, Math.min(0.75 - d, dt * 3)); w.px += (ax / d) * m; w.pz += (az / d) * m; } }
      w.x += w.px; w.z += w.pz; w.y += (this.ground.height(w.x, w.z, w.y + 1.2) - w.y) * (Math.abs(w.px) + Math.abs(w.pz) > 0.1 || (this.tick + i) % 4 === 0 ? 1 : 0);
      if (this.geo) { this.pose.setXYZW(n, w.x - ox, w.y + 0.07 + (w.fear > 2 ? Math.sin(((2.4 - w.fear) / 0.4) * Math.PI) * 0.28 : 0), w.z - oz, w.yaw); this.gait.setXY(n, w.phase, w.size); const a = TOP[w.look % TOP.length], b = LEG[w.look % LEG.length]; this.top.setXYZ(n, a.r, a.g, a.b); this.leg.setXYZ(n, b.r, b.g, b.b); } n++;
    });
    if (this.geo) { this.geo.instanceCount = n; this.mesh!.visible = n > 0; for (const a of [this.pose, this.gait, this.top, this.leg]) a.needsUpdate = true; } return n;
  }
  /** Nobody on the streets, for example during a race. */
  clear() { this.at.x = NaN; this.all.forEach((w) => (w.on = false)); if (this.mesh) this.mesh.visible = false; }
  dispose() { this.geo?.dispose(); (this.mesh?.material as THREE.Material | undefined)?.dispose(); }
}
const TOP = [0x2f5673, 0x8c2f2b, 0xd8d2c4, 0x3a4250, 0x5d6b4a, 0xb98b3e, 0x6c4a6e, 0x9fb4c4, 0x3b3f4a].map((h) => new THREE.Color(h)), LEG = [0x23262f, 0x2f3d57, 0x5a4c42, 0x2b2d33, 0x7b7464].map((h) => new THREE.Color(h));
/** One walking person of under 500 triangles, looking towards -z. */
function figure() {
  const out: THREE.BufferGeometry[] = [], put = (g: THREE.BufferGeometry, hex: number, part = 0) => { const q = g.index ? g.toNonIndexed() : g, n = q.getAttribute('position').count, c = hex === 0xffffff ? new THREE.Color(1, 1, 1) : hex === 0 ? new THREE.Color(0, 0, 0) : new THREE.Color(hex), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1)); q.deleteAttribute('uv'); out.push(q); };
  const cyl = (r0: number, r1: number, h: number, x: number, y: number, seg = 6, flat = 1, z = 0) => new THREE.CylinderGeometry(r1, r0, h, seg, 1).scale(1, 1, flat).translate(x, y + h / 2, z), COAT = 0xffffff, LEGS = 0, SKIN = 0xc79a78;
  put(cyl(0.158, 0.155, 0.2, 0, 0.8, 8, 0.6), LEGS); put(cyl(0.18, 0.19, 0.5, 0, 0.94, 8, 0.62), COAT); put(new THREE.SphereGeometry(0.19, 8, 3, 0, 6.2832, 0, 1.5708).scale(1, 0.42, 0.62).translate(0, 1.44, 0), COAT); put(cyl(0.048, 0.048, 0.1, 0, 1.5, 5), SKIN); put(new THREE.SphereGeometry(0.108, 8, 6).scale(0.92, 1.18, 1).translate(0, 1.65, 0), SKIN); put(new THREE.SphereGeometry(0.117, 9, 4, 0, 6.2832, 0, 1.6).scale(0.95, 1.12, 1.03).translate(0, 1.665, 0.016), 0x2a211b);
  [-1, 1].forEach((s, i) => { put(cyl(0.058, 0.09, 0.84, s * 0.09, 0.05), LEGS, 1 + i); put(new THREE.BoxGeometry(0.1, 0.07, 0.26).translate(s * 0.09, 0.035, -0.04), 0x15161a, 1 + i); put(cyl(0.042, 0.062, 0.56, s * 0.215, 0.88, 6), COAT, 3 + i); put(new THREE.SphereGeometry(0.066, 6, 4).translate(s * 0.21, 1.43, 0), COAT, 3 + i); put(new THREE.OctahedronGeometry(0.05).translate(s * 0.215, 0.85, 0), SKIN, 3 + i); });
  return mergeGeometries(out)!;
}
