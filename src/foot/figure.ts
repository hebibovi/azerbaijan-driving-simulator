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
  /** a thin tube through points */
  wire(b: Bone, hex: number, r: number, pts: THREE.Vector3[], seg = 6) { return this.add(b, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 4), hex); }
  done() { const g = mergeGeometries(this.all)!; for (const q of this.all) q.dispose(); g.boundingSphere = new THREE.Sphere(V(0, 1, 0), 1.6); return g; }
}
/** Eyes that move and close: white ball on the head, pupil and lid on bones of their own. */
function eyes(k: Kit, r: number, lid: number, iris: number) { for (const s of ['L', 'R'] as const) { const e = `eye${s}` as const, l = `lid${s}` as const, x = 0; k.ball(e, 0xf7f5ea, r, x, 0, 0, 1, 1, 1, 11); k.ball(e, iris, r * 0.52, 0, 0, -r * 0.62, 1, 1, 0.75, 8).ball(e, 0x0c0a08, r * 0.3, 0, 0, -r * 0.93, 1, 1, 0.55, 7).ball(e, 0xffffff, r * 0.1, r * 0.17, r * 0.2, -r * 1.06, 1, 1, 1, 5); k.add(l, new THREE.SphereGeometry(r * 1.08, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), lid); } }
/** The stethoscope of the doctor pose; the bone keeps it at size zero the rest of the time. */
function steth(k: Kit, front: number) { k.wire('steth', 0x23262b, 0.012, [V(-0.09, 0.17, -0.02), V(-0.1, 0.05, front), V(0, -0.08, front - 0.02), V(0.1, 0.05, front), V(0.09, 0.17, -0.02)], 14).wire('steth', 0x23262b, 0.011, [V(0, -0.08, front - 0.02), V(0.03, -0.17, front - 0.03), V(0.1, -0.2, front - 0.05)], 6).add('steth', new THREE.CylinderGeometry(0.034, 0.034, 0.016, 12).rotateX(Math.PI / 2), 0xc9d1d8, 0.11, -0.2, front - 0.06); }

/** An original cartoon cockroach that walks upright: chestnut shell, cream belly, big eyes, long feelers, a moustache of palps, four arms and a blue vest. */
function roach() {
  const k = new Kit(), SHELL = 0x7a3b16, DARK = 0x4a200c, LIMB = 0x8f4b1e, BELLY = 0xe2b777, VEST = 0x1d5fc4, TRIM = 0x123f8a, GOLD = 0xf0c23c;
  k.ball('hips', SHELL, 0.2, 0, 0.0, 0.02, 1.02, 0.95, 0.85, 11); k.ball('spine', SHELL, 0.215, 0, 0.03, 0.02, 1.02, 0.95, 0.84, 11); k.ball('chest', SHELL, 0.205, 0, 0.05, 0.02, 1.08, 0.95, 0.82, 11);
  for (const [b, y, r] of [['hips', -0.08, 0.13], ['hips', 0.02, 0.155], ['spine', -0.03, 0.165], ['spine', 0.08, 0.165], ['chest', 0.0, 0.155]] as const) k.ball(b, BELLY, r, 0, y, -0.075, 0.86, 0.42, 0.86, 10);   // the belly in rings
  // vest: open in front, with a collar and two buttons
  const shell = (y0: number, y1: number, r0: number, r1: number) => new THREE.CylinderGeometry(r1, r0, y1 - y0, 14, 1, true, Math.PI + 0.62, Math.PI * 2 - 1.24).scale(1.06, 1, 0.9).translate(0, (y0 + y1) / 2, 0.015);
  k.add('spine', shell(-0.12, 0.13, 0.222, 0.232), VEST).add('chest', shell(-0.09, 0.15, 0.232, 0.225), VEST).add('chest', shell(0.13, 0.235, 0.226, 0.13), VEST).add('spine', shell(-0.145, -0.115, 0.224, 0.226), TRIM);
  for (const s of [-1, 1]) { k.wire('chest', TRIM, 0.016, [V(s * 0.1, 0.235, -0.09), V(s * 0.135, 0.12, -0.178), V(s * 0.137, -0.09, -0.185)], 6).wire('spine', TRIM, 0.014, [V(s * 0.137, 0.12, -0.185), V(s * 0.132, -0.13, -0.178)], 3); k.ball('chest', TRIM, 0.066, s * 0.225, 0.17, 0, 0.9, 1, 1, 9); }
  for (const y of [0.01, 0.09]) k.ball('spine', GOLD, 0.017, 0.142, y, -0.195, 1, 1, 0.6, 7); k.ball('chest', GOLD, 0.017, 0.142, -0.03, -0.198, 1, 1, 0.6, 7);
  // wing cases on the back, shining, a little apart
  for (const s of [-1, 1]) { k.add('spine', new THREE.SphereGeometry(0.21, 9, 7, 0, Math.PI * 2, 0, Math.PI).scale(0.56, 1.75, 0.34).rotateZ(s * 0.09).rotateX(-0.09), DARK, s * 0.1, -0.05, 0.18); k.add('spine', new THREE.SphereGeometry(0.21, 6, 5).scale(0.12, 1.45, 0.1).rotateZ(s * 0.09).rotateX(-0.09), 0xa65a26, s * 0.13, -0.02, 0.245); }
  k.add('chest', new THREE.SphereGeometry(0.2, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.1, 0.55, 0.92), DARK, 0, 0.16, 0.05);   // the neck shield
  k.ball('head', 0x8a4519, 0.165, 0, 0.13, -0.01, 1.08, 1.02, 0.95, 14).ball('head', BELLY, 0.11, 0, 0.055, -0.085, 1.05, 0.78, 0.8, 11); eyes(k, 0.083, 0xb06a2c, 0x5a9b2f);
  for (const s of ['L', 'R'] as const) { const q = s === 'L' ? -1 : 1; k.wire(`ant${s}`, DARK, 0.011, [V(0, 0, 0), V(q * 0.02, 0.13, 0.01), V(0, 0.26, 0)], 5).ball(`ant${s}`, SHELL, 0.022, 0, 0, 0, 1, 1, 1, 6).wire(`tip${s}`, DARK, 0.008, [V(0, 0, 0), V(q * 0.03, 0.12, 0.02), V(q * 0.09, 0.25, 0.05)], 5).ball(`tip${s}`, GOLD, 0.015, q * 0.09, 0.255, 0.05, 1, 1, 1, 6);
    k.wire('head', 0x2a1208, 0.014, [V(q * 0.012, 0.098, -0.176), V(q * 0.055, 0.088, -0.182), V(q * 0.105, 0.102, -0.15), V(q * 0.135, 0.135, -0.12)], 6);   // palps, combed like a moustache
    k.limb(`arm${s}`, LIMB, 0.28, 0.04, 0.031).limb(`fore${s}`, LIMB, 0.25, 0.034, 0.024).ball(`hand${s}`, SHELL, 0.044, 0, -0.03, 0, 1, 1.1, 0.8, 8); for (const [a, b] of [[-0.022, -0.35], [0.022, 0.35]]) k.add(`hand${s}`, new THREE.ConeGeometry(0.016, 0.085, 5).rotateX(Math.PI).rotateZ(b), SHELL, a * 1.3, -0.085, 0); k.add(`hand${s}`, new THREE.ConeGeometry(0.015, 0.06, 5).rotateX(-1.9), SHELL, 0, -0.045, -0.045);
    k.limb(`mid${s}`, LIMB, 0.2, 0.03, 0.022, 6).limb(`claw${s}`, LIMB, 0.17, 0.023, 0.012, 6).ball(`claw${s}`, SHELL, 0.024, 0, -0.18, 0, 1, 1, 1, 6);
    k.limb(`leg${s}`, LIMB, 0.4, 0.06, 0.042).limb(`shin${s}`, LIMB, 0.37, 0.043, 0.027); for (const [y, z] of [[-0.1, 0.035], [-0.2, 0.03], [-0.29, 0.026]]) k.add(`shin${s}`, new THREE.ConeGeometry(0.009, 0.06, 4).rotateX(1.9), DARK, q * 0.01, y, z + 0.022);
    k.ball(`foot${s}`, SHELL, 0.055, 0, -0.018, -0.05, 0.85, 0.6, 1.5, 9).add(`foot${s}`, new THREE.CapsuleGeometry(0.056, 0.13, 3, 9).rotateX(Math.PI / 2).scale(1, 0.32, 1), 0xf2b51d, 0, -0.042, -0.045).add(`foot${s}`, new THREE.TorusGeometry(0.052, 0.013, 5, 9, Math.PI).rotateX(-0.25), 0xd4243c, 0, -0.03, -0.075); }   // slippers
  k.ball('mouth', 0x3a0d0b, 0.05, 0, -0.005, 0, 1.15, 0.62, 0.35, 10).ball('mouth', 0xd2605a, 0.028, 0, -0.018, -0.011, 1.1, 0.5, 0.35, 7); steth(k, -0.2); return k.done();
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
  /** hips to the top of the head */ get tall() { return (this.hero === 'roach' ? 1.83 : 1.79) - HIPS; }
  /** Go over into another movement. A movement that is already running goes on, unless it only plays once. */
  play(name: ClipName, fade = 0.18, speed = 1) {
    const c = CLIPS[name], old = this.now && this.acts.get(this.now); let a = this.acts.get(name); if (!a) { a = this.mixer.clipAction(clip(name)); if (!c.loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } this.acts.set(name, a); }
    a.timeScale = speed; if (this.now === name) { if (!c.loop && !a.isRunning()) a.reset().play(); return; } this.now = name; a.reset().setEffectiveWeight(1).play(); a.timeScale = speed; if (old) { if (fade > 0) a.crossFadeFrom(old, fade, false); else old.stop(); }
  }
  update(dt: number) { this.mixer.update(dt); }
  dispose() { this.root.removeFromParent(); this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mesh); this.mesh.skeleton.dispose(); }
}
