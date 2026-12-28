import * as THREE from 'three';
import { BAY, RULES, type Stop as MissionStop } from '../game/missions';
import type { Ground } from './ground';
import { waiting } from './waiting';

type Stop = Pick<MissionStop, 'x' | 'z' | 'yaw'>;
const LIME = 0xa6f23a, AMBER = 0xffc53a;
/** The spot a mission sends the driver to: a ring or a parking bay on the ground, and a column of light that shows it from afar. */
export class TargetView {
  group = new THREE.Group(); private mark: THREE.Mesh | null = null; private beam: THREE.Mesh; private stop: Stop | null = null; /** four short posts, so that the bay can be seen past the car */ private posts: THREE.Mesh[] = []; private seen = ''; private flat = new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  private wait = waiting(); private waitMat = new THREE.MeshLambertMaterial({ vertexColors: true }); private who: THREE.Mesh | null = null;
  /** The goods or the passenger waiting on the verge beside the stop, in world metres. */
  waits(w: { kind: 'goods' | 'person'; x: number; z: number; yaw: number } | null, s: Stop) {
    if (this.who) this.group.remove(this.who); this.who = null; if (!w) return; const m = this.who = new THREE.Mesh(this.wait[w.kind], this.waitMat); m.position.set(w.x - s.x, this.ground.height(w.x, w.z, this.ground.height(s.x, s.z) + 2) - this.ground.height(s.x, s.z), w.z - s.z); m.rotation.y = w.yaw; this.group.add(m);
  }
  constructor(private ground: Ground) {
    const g = new THREE.CylinderGeometry(1, 1, 60, 20, 1, true).translate(0, 30, 0), y = g.getAttribute('position'), c = new Float32Array(y.count * 4); for (let i = 0; i < y.count; i++) c.set([1, 1, 1, y.getY(i) > 1 ? 0 : 0.5], i * 4); g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    this.beam = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: LIME, vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false })); this.beam.renderOrder = 3; this.group.add(this.beam); this.group.visible = false; const p = new THREE.CylinderGeometry(0.035, 0.035, 1.1, 6).translate(0, 0.55, 0); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(p, this.flat); this.posts.push(m); this.group.add(m); }
  }
  /** A flat strip that lies on the ground: pairs of points, inner and outer. */
  private strip(rows: [number, number, number, number][]) {
    const s = this.stop!, y0 = this.ground.height(s.x, s.z), H = (x: number, z: number) => this.ground.height(s.x + x, s.z + z, y0 + 2) - y0 + 0.16, pos: number[] = [], idx: number[] = []; for (const [a, b, c, d] of rows) pos.push(a, H(a, b), b, c, H(c, d), d); for (let i = 0; i + 1 < rows.length; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
  }
  /** Show this stop, or nothing. `ready`: the ground there has arrived; `ok`: the car stands right. */
  update(s: Stop | null, ready: boolean, detail: number | undefined, ok: boolean, ox: number, oz: number, now: number, w: { kind: 'goods' | 'person'; x: number; z: number; yaw: number } | null = null) {
    this.group.visible = !!s && ready; if (!s || !ready) return; const key = `${s.x},${s.z},${detail},${w?.kind}`;
    if (key !== this.seen) {
      this.seen = key; this.stop = s; this.waits(w, s); this.mark?.geometry.dispose(); if (this.mark) this.group.remove(this.mark); const rows: [number, number, number, number][] = [];
      if (s.yaw === undefined) for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), R = RULES.r - 7; rows.push([c * (R - 0.45), d * (R - 0.45), c * R, d * R]); }
      else { const c = Math.cos(s.yaw), n = Math.sin(s.yaw), W = (a: number, b: number): [number, number] => [a * c + b * n, a * n - b * c], w = BAY.w / 2, l = BAY.l / 2, t = 0.16; for (const [a, b] of [[-1, -1], [-1, 1], [1, 1], [1, -1], [-1, -1]]) rows.push([...W(a * (w - t), b * (l - t)), ...W(a * w, b * l)]); }
      this.mark = new THREE.Mesh(this.strip(rows), this.flat); this.mark.renderOrder = 2; this.group.add(this.mark); const y0 = this.ground.height(s.x, s.z); this.posts.forEach((m, i) => { m.visible = s.yaw !== undefined; if (s.yaw === undefined) return; const a = (i % 2 ? 1 : -1) * BAY.w / 2, b = (i > 1 ? 1 : -1) * BAY.l / 2, x = a * Math.cos(s.yaw) + b * Math.sin(s.yaw), z = a * Math.sin(s.yaw) - b * Math.cos(s.yaw); m.position.set(x, this.ground.height(s.x + x, s.z + z, y0 + 2) - y0, z); }); const r = s.yaw === undefined ? 1.6 : 0.35; this.beam.scale.set(r, 1, r); this.beam.position.set(0, 0, 0); if (s.yaw !== undefined) { this.beam.position.x = Math.sin(s.yaw) * (BAY.l / 2 + 0.7); this.beam.position.z = -Math.cos(s.yaw) * (BAY.l / 2 + 0.7); }   // behind the bay, not where the car goes
    }
    this.group.position.set(s.x - ox, this.ground.height(s.x, s.z), s.z - oz); this.flat.color.set(ok ? LIME : AMBER); this.flat.opacity = 0.7 + 0.2 * Math.sin(now / 260);
  }
  dispose() { this.wait.goods.dispose(); this.wait.person.dispose(); this.waitMat.dispose(); this.mark?.geometry.dispose(); this.beam.geometry.dispose(); this.posts[0].geometry.dispose(); (this.beam.material as THREE.Material).dispose(); this.flat.dispose(); }
}
