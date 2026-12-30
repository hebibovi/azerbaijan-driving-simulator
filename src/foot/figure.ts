import * as THREE from 'three';
import { CAST, type Cast, DRIVERS, loadPerson, type Person, personOf } from './people';
import { type Bone, clip, CLIPS, type ClipName, skeleton } from './rig';

export const HEROES = ['roach', 'human'] as const;
export type Hero = (typeof HEROES)[number];
export const castOf = (h: Hero): Cast => (h === 'human' ? 'h0' : h);
export { type Cast, DRIVERS };

/** Somebody who can move: the player on foot and in the seat, and drivers who get out of their cars. Shape, picture and clips are shared, only the bones are its own. Until its files are here a figure is an empty place that already knows what it is doing. */
export class Figure {
  root = new THREE.Group(); mesh: THREE.SkinnedMesh | null = null; bones: Record<Bone, THREE.Bone> | null = null; now: ClipName | null = null; private mixer: THREE.AnimationMixer | null = null; private acts = new Map<ClipName, THREE.AnimationAction>(); private speed = 1; private gone = false;
  constructor(public who: Cast, private cast: boolean, private made: (root: THREE.Group) => void = () => {}) { this.root.name = 'figure'; const p = personOf(who); if (p) this.make(p); else void loadPerson(import.meta.env.BASE_URL, who).then((q) => { if (!this.gone) this.make(q); }).catch(() => {}); }
  private make(p: Person) {
    const s = skeleton(p.joints), m = (this.mesh = new THREE.SkinnedMesh(p.geo, p.skin)); this.bones = s.all; m.add(s.all.root); m.bind(new THREE.Skeleton(s.list)); m.castShadow = this.cast; m.frustumCulled = false; m.boundingSphere = p.geo.boundingSphere!.clone(); this.root.add(m); this.mixer = new THREE.AnimationMixer(m); this.made(this.root); const c = this.now; if (c) { this.now = null; this.play(c, 0, this.speed); this.mixer.update(0); }
  }
  get triangles() { return (this.mesh?.geometry.index?.count ?? 0) / 3; }
  /** hips above the ground, and from there to the top of the head */ get size() { return CAST[this.who]; }
  /** Go over into another movement. A movement that is already running goes on, unless it only plays once. */
  play(name: ClipName, fade = 0.18, speed = 1) {
    const x = this.mixer; this.speed = speed; if (!x) { this.now = name; return; } const c = CLIPS[name], old = this.now && this.acts.get(this.now); let a = this.acts.get(name); if (!a) { a = x.clipAction(clip(name, this.who)); if (!c.loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } this.acts.set(name, a); }
    a.timeScale = speed; if (this.now === name) { if (!c.loop && !a.isRunning()) a.reset().play(); return; } this.now = name; a.reset().setEffectiveWeight(1).play(); a.timeScale = speed; if (old) { if (fade > 0) a.crossFadeFrom(old, fade, false); else old.stop(); }
  }
  update(dt: number) { this.mixer?.update(dt); }
  dispose() { this.gone = true; this.root.removeFromParent(); this.mixer?.stopAllAction(); if (this.mesh) { this.mixer?.uncacheRoot(this.mesh); this.mesh.skeleton.dispose(); } }
}
