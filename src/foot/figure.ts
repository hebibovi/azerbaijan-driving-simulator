import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Bone, clip, CLIPS, type ClipName, HIPS, NAMES, restOf, skeleton } from './rig';

export const HEROES = ['roach', 'human'] as const;
export type Hero = (typeof HEROES)[number];
/** Clothes of the people who get out of their cars. */
export interface Dress { top: number; legs: number; hair: number; skin: number }
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Collects simple shapes, each fixed to one bone, into one mesh: one draw call per figure. Shapes are given in the space of their bone. */
class Kit {
  private all: THREE.BufferGeometry[] = [];
  add(b: Bone, g: THREE.BufferGeometry, hex: number, x = 0, y = 0, z = 0) {
    const q = g.index ? g.toNonIndexed() : g, n = q.getAttribute('position').count, c = new THREE.Color(hex), col = new Float32Array(n * 3), w = new Float32Array(n * 4), j = new Uint16Array(n * 4), at = restOf(b), id = NAMES.indexOf(b); for (let i = 0; i < n; i++) { c.toArray(col, i * 3); w[i * 4] = 1; j[i * 4] = id; }
    q.deleteAttribute('uv'); q.translate(x + at[0], y + at[1], z + at[2]); q.setAttribute('color', new THREE.BufferAttribute(col, 3)); q.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4)); q.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); this.all.push(q); return this;
  }
  ball(b: Bone, hex: number, r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 7) { return this.add(b, new THREE.SphereGeometry(r, seg, Math.max(4, seg * 0.62 | 0)).scale(sx, sy, sz), hex, x, y, z); }
  /** a limb from the joint of its bone downwards */
  limb(b: Bone, hex: number, len: number, r0: number, r1: number, seg = 6) { this.add(b, new THREE.CylinderGeometry(r0, r1, len, seg, 1, true), hex, 0, -len / 2, 0); return this.ball(b, hex, r0, 0, 0, 0, 1, 1, 1, 6); }
  /** A piece of the trunk, given where it stands: it bends softly between hips, spine and chest. */
  trunk(g: THREE.BufferGeometry, hex: number) {
    const q = g.index ? g.toNonIndexed() : g, P = q.getAttribute('position'), n = P.count, c = new THREE.Color(hex), col = new Float32Array(n * 3), w = new Float32Array(n * 4), j = new Uint16Array(n * 4), B = (['hips', 'spine', 'chest'] as const).map((b) => [NAMES.indexOf(b), restOf(b)[1] + 0.06] as const);
    for (let i = 0; i < n; i++) { c.toArray(col, i * 3); const y = P.getY(i), k = y < B[1][1] ? 0 : 1, t = Math.min(1, Math.max(0, (y - B[k][1]) / (B[k + 1][1] - B[k][1]))); j[i * 4] = B[k][0]; j[i * 4 + 1] = B[k + 1][0]; w[i * 4] = 1 - t; w[i * 4 + 1] = t; }
    q.deleteAttribute('uv'); q.setAttribute('color', new THREE.BufferAttribute(col, 3)); q.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4)); q.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); this.all.push(q); return this;
  }
  /** a thin tube through points */
  wire(b: Bone, hex: number, r: number, pts: THREE.Vector3[], seg = 6) { return this.add(b, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 4), hex); }
  done() { const g = mergeGeometries(this.all)!; for (const q of this.all) q.dispose(); g.boundingSphere = new THREE.Sphere(V(0, 1, 0), 1.6); return g; }
}
/** Eyes that move and close: white ball on the head, pupil and lid on bones of their own. */
function eyes(k: Kit, r: number, lid: number, iris: number, size = 0.52) { for (const s of ['L', 'R'] as const) { const e = `eye${s}` as const, l = `lid${s}` as const, x = 0; k.ball(e, 0xf7f5ea, r, x, 0, 0, 1, 1, 1, 11); k.ball(e, iris, r * size, 0, 0, -r * (0.99 - size * 0.71), 1, 1, 0.75, 8).ball(e, 0x0c0a08, r * size * 0.58, 0, 0, -r * 0.93, 1, 1, 0.55, 7).ball(e, 0xffffff, r * 0.1, r * size * 0.33, r * size * 0.38, -r * 1.06, 1, 1, 1, 5); k.add(l, new THREE.SphereGeometry(r * 1.08, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), lid); } }
/** The stethoscope of the doctor pose; the bone keeps it at size zero the rest of the time. */
function steth(k: Kit, front: number) { k.wire('steth', 0x23262b, 0.012, [V(-0.09, 0.17, -0.02), V(-0.1, 0.05, front), V(0, -0.08, front - 0.02), V(0.1, 0.05, front), V(0.09, 0.17, -0.02)], 14).wire('steth', 0x23262b, 0.011, [V(0, -0.08, front - 0.02), V(0.03, -0.17, front - 0.03), V(0.1, -0.2, front - 0.05)], 6).add('steth', new THREE.CylinderGeometry(0.034, 0.034, 0.016, 12).rotateX(Math.PI / 2), 0xc9d1d8, 0.11, -0.2, front - 0.06); }

/** A cartoon cockroach that walks upright, modelled here from simple shapes: an egg of a body with a ringed cream belly, wing cases, big white eyes, long feelers, four arms and red trainers. */
const EGG: readonly (readonly [r: number, y: number])[] = [[0.001, 0.63], [0.11, 0.655], [0.185, 0.74], [0.238, 0.87], [0.258, 1.02], [0.253, 1.17], [0.22, 1.31], [0.18, 1.43], [0.1, 1.5], [0.001, 1.515]], FLAT = 0.84;
const eggAt = (y: number) => { let i = 1; while (i < EGG.length - 1 && EGG[i][1] < y) i++; const [a, b] = [EGG[i - 1], EGG[i]]; return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]); };
function roach() {
  const k = new Kit(), SHELL = 0x5e2410, WING = 0x7d2f12, HEAD = 0xa04f26, LIMB = 0x74300f, JOINT = 0x5a220b, BELLY = 0xdcab68, LINE = 0x6a3213, RED = 0xc3151f, WHITE = 0xf3f1ec;
  const lathe = (grow: number, from: number, len: number, seg: number) => new THREE.LatheGeometry(EGG.map(([r, y]) => new THREE.Vector2(r * grow, 1.07 + (y - 1.07) * (grow > 1 ? 1.004 : 1))), seg, from, len).scale(1, 1, FLAT), on = (y: number, a: number, g = 1.045) => V(Math.sin(a) * eggAt(y) * g, y, -Math.cos(a) * eggAt(y) * g * FLAT);
  k.trunk(lathe(1, 0, Math.PI * 2, 16), SHELL).trunk(lathe(1.035, Math.PI - 1.12, 2.24, 10), BELLY);
  const wire = (r: number, pts: THREE.Vector3[], seg: number) => k.trunk(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 3), LINE); for (const y of [0.76, 0.88, 1.0, 1.12, 1.24, 1.35]) wire(0.0065, [-1.12, -0.75, -0.38, 0, 0.38, 0.75, 1.12].map((a) => on(y - 0.022 * Math.cos(a), a)), 10); wire(0.0045, [0.72, 0.9, 1.08, 1.26].map((y) => on(y, 0)), 7);
  // wing cases: long, a little apart, to be seen past the belly from the front
  for (const s of [-1, 1]) { k.trunk(new THREE.SphereGeometry(0.2, 10, 8).scale(0.78, 2.3, 0.4).rotateZ(s * 0.13).rotateX(-0.06).translate(s * 0.135, 1.0, 0.165), WING); k.trunk(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.1, 1.36, 0.222), V(s * 0.15, 1.05, 0.252), V(s * 0.19, 0.7, 0.215)]), 5, 0.007, 4), JOINT); }
  k.ball('head', HEAD, 0.225, 0, 0.155, 0.015, 1.06, 0.97, 0.95, 16).ball('head', HEAD, 0.15, 0, 0.055, -0.045, 1.15, 0.72, 0.95, 10); eyes(k, 0.112, HEAD, 0x4a2412, 0.34);
  for (const s of ['L', 'R'] as const) { const q = s === 'L' ? -1 : 1; k.wire(`ant${s}`, JOINT, 0.014, [V(0, -0.02, 0), V(q * 0.012, 0.13, 0.01), V(0, 0.26, 0)], 5).ball(`tip${s}`, JOINT, 0.02, 0, 0, 0, 1, 1, 1, 6).wire(`tip${s}`, JOINT, 0.009, [V(0, 0, 0), V(q * 0.04, 0.13, 0.02), V(q * 0.12, 0.26, 0.05)], 5);
    const spikes = (b: Bone, ys: number[], r: number) => { for (const y of ys) k.add(b, new THREE.ConeGeometry(0.008, 0.05, 3, 1, true).rotateZ(-q * 1.9), JOINT, q * (r + 0.016), y, 0.01); }, fingers = (b: Bone, y: number, f: number) => { for (const a of [-0.5, 0, 0.5]) k.add(b, new THREE.CylinderGeometry(0.014 * f, 0.011 * f, 0.075 * f, 5).rotateZ(a), LIMB, Math.sin(a) * 0.058 * f, y - Math.cos(a) * 0.055 * f, 0); k.add(b, new THREE.CylinderGeometry(0.013 * f, 0.011 * f, 0.055 * f, 5).rotateX(-1.1), LIMB, 0, y - 0.012 * f, -0.04 * f); };
    k.limb(`arm${s}`, LIMB, 0.28, 0.036, 0.031).ball(`fore${s}`, JOINT, 0.04, 0, 0, 0, 1, 1, 1, 7).limb(`fore${s}`, LIMB, 0.25, 0.033, 0.024).ball(`hand${s}`, LIMB, 0.038, 0, -0.025, 0, 1, 1.1, 0.75, 8); fingers(`hand${s}`, -0.035, 1); spikes(`fore${s}`, [-0.07, -0.13, -0.19], 0.028);
    k.limb(`mid${s}`, LIMB, 0.2, 0.029, 0.023, 6).ball(`claw${s}`, JOINT, 0.029, 0, 0, 0, 1, 1, 1, 6).limb(`claw${s}`, LIMB, 0.17, 0.023, 0.015, 6).ball(`claw${s}`, LIMB, 0.025, 0, -0.18, 0, 1, 1, 0.8, 6); fingers(`claw${s}`, -0.185, 0.68); spikes(`claw${s}`, [-0.06, -0.12], 0.018);
    k.limb(`leg${s}`, LIMB, 0.4, 0.068, 0.045, 7).ball(`shin${s}`, JOINT, 0.05, 0, 0, 0, 1, 1, 1, 7).limb(`shin${s}`, LIMB, 0.33, 0.042, 0.028); spikes(`shin${s}`, [-0.1, -0.17, -0.24], 0.034);
    // trainers: sock, red upper, white sole, toe cap and laces
    k.add(`foot${s}`, new THREE.CylinderGeometry(0.04, 0.036, 0.075, 8), WHITE, 0, 0.035, 0).ball(`foot${s}`, RED, 0.068, 0, -0.018, 0.0, 0.92, 0.86, 1.05, 9).add(`foot${s}`, new THREE.CapsuleGeometry(0.062, 0.11, 2, 8).rotateX(Math.PI / 2).scale(1, 0.8, 1), RED, 0, -0.032, -0.055).add(`foot${s}`, new THREE.CapsuleGeometry(0.071, 0.125, 1, 9).rotateX(Math.PI / 2).scale(1, 0.3, 1), WHITE, 0, -0.063, -0.05).ball(`foot${s}`, WHITE, 0.055, 0, -0.04, -0.128, 1.02, 0.62, 0.85, 8); for (const z of [-0.05, -0.078]) k.add(`foot${s}`, new THREE.BoxGeometry(0.012, 0.062, 0.012).rotateZ(Math.PI / 2), WHITE, 0, 0.018 + (z + 0.05) * 0.12, z); }
  k.ball('mouth', 0x3a0d0b, 0.062, 0, -0.012, -0.012, 1.2, 0.62, 0.35, 11).ball('mouth', 0xd2605a, 0.036, 0, -0.028, -0.025, 1.1, 0.42, 0.35, 7); steth(k, -0.25); return k.done();
}
function human({ top, legs, hair, skin }: Dress) {
  const k = new Kit(), SHOE = 0x1b1c20; k.ball('hips', legs, 0.155, 0, -0.01, 0, 1.05, 0.85, 0.75, 12).add('spine', new THREE.CylinderGeometry(0.168, 0.158, 0.26, 14, 1).scale(1, 1, 0.68), top, 0, 0.0, 0).add('chest', new THREE.CylinderGeometry(0.185, 0.17, 0.26, 14, 1).scale(1.05, 1, 0.68), top, 0, 0.05, 0).add('chest', new THREE.SphereGeometry(0.194, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 0.68), top, 0, 0.18, 0).add('chest', new THREE.CylinderGeometry(0.052, 0.058, 0.12, 9), skin, 0, 0.29, 0);
  k.add('spine', new THREE.CylinderGeometry(0.162, 0.162, 0.035, 14).scale(1, 1, 0.7), SHOE, 0, -0.14, 0).add('chest', new THREE.BoxGeometry(0.012, 0.25, 0.012), 0xd8d8d2, 0, 0.05, -0.126);
  k.ball('head', skin, 0.115, 0, 0.13, -0.005, 0.92, 1.16, 1, 14).ball('head', skin, 0.06, 0, 0.055, -0.045, 1.05, 0.8, 0.95, 9).add('head', new THREE.SphereGeometry(0.124, 14, 7, 0, Math.PI * 2, 0, 1.55).scale(0.95, 1.1, 1.04).rotateX(-0.28), hair, 0, 0.145, 0.012).add('head', new THREE.ConeGeometry(0.017, 0.05, 5).rotateX(-0.35), skin, 0, 0.115, -0.122);
  for (const s of ['L', 'R'] as const) { const q = s === 'L' ? -1 : 1, bx = q * 0.085, dx = q * 0.04 - bx, dy = 0.15 - 0.215, dz = -0.1 + 0.13; k.ball(`eye${s}`, 0xf6f4ee, 0.017, dx, dy, dz, 1.15, 0.8, 0.6, 8).ball(`eye${s}`, 0x1d1510, 0.009, dx, dy, dz - 0.008, 1, 1, 0.6, 6).add('head', new THREE.BoxGeometry(0.036, 0.008, 0.012).rotateZ(q * -0.08), hair, q * 0.041, 0.177, -0.112).ball('head', skin, 0.026, q * 0.108, 0.13, 0.005, 0.45, 1.1, 0.8, 7);
    k.limb(`arm${s}`, top, 0.28, 0.062, 0.049).limb(`fore${s}`, top, 0.23, 0.05, 0.039).ball(`hand${s}`, skin, 0.042, 0, -0.035, -0.004, 0.72, 1.35, 1, 8).limb(`leg${s}`, legs, 0.4, 0.085, 0.063, 8).limb(`shin${s}`, legs, 0.37, 0.063, 0.049, 8).add(`foot${s}`, new THREE.CapsuleGeometry(0.047, 0.15, 3, 9).rotateX(Math.PI / 2).scale(0.95, 0.85, 1), SHOE, 0, -0.022, -0.05); }
  k.ball('mouth', 0x7c2f2a, 0.022, 0, 0.02, 0.05, 1.2, 0.5, 0.4, 8); steth(k, -0.15); return k.done();
}
export const HERO_DRESS: Dress = { top: 0x27506f, legs: 0x2b3140, hair: 0x241a14, skin: 0xc99b78 };
export const DRESSES: readonly Dress[] = [{ top: 0x7d2e2a, legs: 0x23262f, hair: 0x1d1613, skin: 0xc08f6c }, { top: 0xdad4c6, legs: 0x2f3d57, hair: 0x4a3524, skin: 0xd0a585 }, { top: 0x45573f, legs: 0x5a4c42, hair: 0x6d6a66, skin: 0xbd8c69 }, { top: 0x2f3a52, legs: 0x7b7464, hair: 0x15110f, skin: 0xc99b78 }];
const geos = new Map<string, THREE.BufferGeometry>(); let skin: THREE.MeshPhongMaterial | null = null;
const geoOf = (hero: Hero, d: Dress) => { const k = hero === 'roach' ? hero : Object.values(d).join(); let g = geos.get(k); if (!g) geos.set(k, (g = hero === 'roach' ? roach() : human(d))); return g; };

/** Somebody who can move: the player on foot and in the seat, and drivers who get out of their cars. Shapes, clips and the material are shared, only the bones are its own. */
export class Figure {
  root = new THREE.Group(); mesh: THREE.SkinnedMesh; bones: Record<Bone, THREE.Bone>; now: ClipName | null = null; private mixer: THREE.AnimationMixer; private acts = new Map<ClipName, THREE.AnimationAction>();
  constructor(public hero: Hero, cast: boolean, dress = HERO_DRESS) {
    skin ??= new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x3a3026, shininess: 38 }); const s = skeleton(); this.bones = s.all; this.mesh = new THREE.SkinnedMesh(geoOf(hero, dress), skin); this.mesh.add(s.all.root); this.mesh.bind(new THREE.Skeleton(s.list)); this.mesh.castShadow = cast; this.mesh.frustumCulled = false; this.root.add(this.mesh); this.root.name = 'figure'; this.mixer = new THREE.AnimationMixer(this.mesh);
  }
  get triangles() { return this.mesh.geometry.getAttribute('position').count / 3; }
  /** hips to the top of the head */ get tall() { return (this.hero === 'roach' ? 1.89 : 1.79) - HIPS; }
  /** Go over into another movement. A movement that is already running goes on, unless it only plays once. */
  play(name: ClipName, fade = 0.18, speed = 1) {
    const c = CLIPS[name], old = this.now && this.acts.get(this.now); let a = this.acts.get(name); if (!a) { a = this.mixer.clipAction(clip(name)); if (!c.loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } this.acts.set(name, a); }
    a.timeScale = speed; if (this.now === name) { if (!c.loop && !a.isRunning()) a.reset().play(); return; } this.now = name; a.reset().setEffectiveWeight(1).play(); a.timeScale = speed; if (old) { if (fade > 0) a.crossFadeFrom(old, fade, false); else old.stop(); }
  }
  update(dt: number) { this.mixer.update(dt); }
  dispose() { this.root.removeFromParent(); this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mesh); this.mesh.skeleton.dispose(); }
}
