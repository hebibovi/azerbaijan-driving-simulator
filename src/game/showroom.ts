import * as THREE from 'three';
import { CarModel, type ModelRef } from '../vehicle/carModel';
import type { Look } from '../vehicle/customization';
import type { Zones } from '../vehicle/service';
import type { Input } from './input';

export interface Stage { x: number; y: number; w: number; h: number }
/** Dark studio with one car on a turntable. It borrows the game's renderer, so the garage needs no second WebGL context. */
export class Showroom {
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(26, 1, 0.5, 80); model: CarModel | null = null; ref: ModelRef | null = null;
  private mirror: THREE.Object3D | null = null; private table = new THREE.Group(); private floor: THREE.Mesh; private ring: THREE.Mesh; private lit = 0; private spin = 0.62; private dist = 0; private still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  constructor() {
    this.scene.background = new THREE.Color(0x07090b);
    const key = new THREE.DirectionalLight(0xffffff, 3.2), rim = new THREE.DirectionalLight(0xbfd4ea, 2.4); key.position.set(3, 7, -5); rim.position.set(-5, 4, 6); this.scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x2a2d31, 1.5), key, rim, this.table);
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, l = g.createRadialGradient(128, 128, 0, 128, 128, 128); l.addColorStop(0, 'rgba(58,65,73,.80)'); l.addColorStop(0.3, 'rgba(34,39,45,.86)'); l.addColorStop(0.7, 'rgba(12,14,17,.97)'); l.addColorStop(1, 'rgba(7,9,11,1)'); g.fillStyle = l; g.fillRect(0, 0, 256, 256);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(16, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false })); this.floor.renderOrder = -3;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(3.12, 3.15, 96).rotateX(-Math.PI / 2).translate(0, 0.004, 0), new THREE.MeshBasicMaterial({ color: 0x8794a1, transparent: true, opacity: 0.55 })); this.ring.renderOrder = -2; this.scene.add(this.floor, this.ring);
  }
  /** Puts a loaded car on the turntable; the previous one leaves memory with `keepCars`. */
  show(ref: ModelRef, look: Look, damage: Zones) {
    this.clear(); const m = (this.model = new CarModel(ref, { studio: true, look })); this.ref = ref; m.damage(damage); m.pose(0, 0, 0, 0, 0.32, 0, false); this.table.add(m.root);
    this.reflect(); this.lit = this.still ? 1 : 0;
  }
  apply(look: Look) { if (this.model) { this.model.apply(look); this.reflect(); } }
  /** The floor reflection: the same shapes and materials, upside down, drawn before the half-clear floor. */
  private reflect() { const m = this.model!; this.mirror?.removeFromParent(); const q = (this.mirror = m.root.clone(true)); q.remove(q.children[m.root.children.indexOf(m.shadow)]); q.scale.y = -1; q.traverse((o) => { o.renderOrder -= 10; }); this.table.add(q); }
  /** Turns the back of the car, with its plate, to the viewer. */
  showRear(input: Input) { this.spin = 3.55; input.drag.x = 0; input.drag.last = performance.now() + 6000; }
  private clear() { this.mirror?.removeFromParent(); this.mirror = null; this.model?.dispose(); this.model = null; this.ref = null; }
  /** The car is centred in `stage`, or in the whole screen without one. */
  render(R: THREE.WebGLRenderer, W: number, H: number, dt: number, now: number, input: Input, stage: Stage | null) {
    const d = input.drag, c = this.cam, s = stage && stage.w > 40 && stage.h > 40 ? stage : { x: 0, y: 0, w: W, h: H };
    if (!this.still && !d.active && now - d.last > 2500) this.spin += dt * 0.22; if (this.model) this.lit = Math.min(1, this.lit + dt / 0.7);
    // far enough that a turning car (5.3 m long, 1.9 m high) stays inside the free part of the screen
    const t = 2 * Math.tan((c.fov * Math.PI) / 360), want = Math.max((5.9 * H) / (t * s.w), (2.7 * H) / (t * s.h)) * Math.min(1.35, Math.max(0.75, input.zoom)); this.dist = this.dist && !this.still ? this.dist + (want - this.dist) * (1 - Math.exp(-dt * 9)) : want;
    const a = this.spin + d.x, el = Math.min(1.1, Math.max(0.03, 0.16 + d.y)), k = 1 - (1 - this.lit) ** 3; this.table.rotation.y = (1 - k) * -0.5;
    c.aspect = W / H; c.setViewOffset(W, H, W / 2 - (s.x + s.w / 2), H / 2 - (s.y + s.h / 2), W, H); c.position.set(Math.sin(a) * Math.cos(el) * this.dist, 0.7 + Math.sin(el) * this.dist, -Math.cos(a) * Math.cos(el) * this.dist); c.lookAt(0, 0.7, 0);
    const e = R.toneMappingExposure; R.toneMappingExposure = e * (0.04 + 0.96 * k); R.render(this.scene, c); R.toneMappingExposure = e;
  }
  /** The car alone on a clear background. Drawn once on black and once on white: the difference tells how see-through each pixel is. */
  portrait(R: THREE.WebGLRenderer, to: HTMLCanvasElement) {
    const src = R.domElement, w = Math.min(to.width, src.width), h = Math.round((w * to.height) / to.width), c = this.cam, bg = this.scene.background, k = R.getPixelRatio(), old = R.getViewport(new THREE.Vector4()); if (!this.model || h > src.height) return;
    this.mirror?.removeFromParent(); this.floor.visible = this.ring.visible = false; this.table.rotation.y = 0; c.clearViewOffset(); c.aspect = w / h; c.updateProjectionMatrix(); const d = 6.6, a = 0.72; c.position.set(Math.sin(a) * d, 1.75, -Math.cos(a) * d); c.lookAt(0, 0.62, 0); R.setViewport(0, 0, w / k, h / k);
    const g = to.getContext('2d', { willReadFrequently: true })!, shot = (v: number) => { this.scene.background = new THREE.Color(v); R.render(this.scene, c); g.clearRect(0, 0, to.width, to.height); g.drawImage(src, 0, src.height - h, w, h, 0, 0, to.width, to.height); return g.getImageData(0, 0, to.width, to.height); }, black = shot(0), white = shot(0xffffff), p = black.data, q = white.data;
    for (let i = 0; i < p.length; i += 4) { const al = 255 - Math.min(255, Math.max(0, q[i + 1] - p[i + 1])); p[i + 3] = al; if (al) for (let e = 0; e < 3; e++) p[i + e] = Math.min(255, (p[i + e] * 255) / al); }
    g.putImageData(black, 0, 0); this.scene.background = bg; R.setViewport(old);
  }
  dispose() { this.clear(); for (const m of [this.floor, this.ring]) { m.geometry.dispose(); const q = m.material as THREE.MeshBasicMaterial; q.map?.dispose(); q.dispose(); } }
}
