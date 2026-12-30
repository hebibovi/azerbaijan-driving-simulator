import * as THREE from 'three';
import { CHUNK, toWorld } from '../core/geo';
import type { Ground } from './ground';
import { SITES, type Site } from './landmarkData';
import { EXTRA, model, outline } from './landmarks';
import { AROUND, MIRROR } from './pbr';

interface Item { s: Site; tall: boolean; reach: number; mesh: THREE.Mesh | null; /** end of what is drawn from afar */ far: number; /** stands on real ground, not on the coarse map of the far terrain */ firm: boolean }
/** Well-known buildings: one mesh each, made when first needed and shown from much further away than ordinary buildings. */
export class LandmarkView {
  group = new THREE.Group(); private items: Item[]; private at = { x: NaN, z: 0 };
  constructor(private ground: Pick<Ground, 'terrain' | 'get'>, private mat: THREE.Material, view: number, private cast: boolean, private flame: THREE.Material = mat) {
    const all: Site[] = [...SITES, ...EXTRA.map((e) => { const [x, z] = toWorld(e.lon, e.lat); return { id: e.id, kind: e.kind, x, z, h: e.h, ring: [] }; })];
    this.items = all.map((s) => { const tall = s.h >= 60 || s.id === 'heydarm'; return { s, tall, reach: s.kind === 'tv' ? 12000 : tall ? (s.h < 100 && s.kind === 'tower' ? 3200 : 5200) : s.kind === 'wall' ? 420 : s.kind === 'wave' ? 1500 : view * 0.95, mesh: null, firm: false, far: 0 }; });
  }
  /** After a move of some metres, or when the ground under a building has arrived. */
  update(x: number, z: number, force = false) {
    if (!force && Math.hypot(x - this.at.x, z - this.at.z) < 25) return; this.at = { x, z }; let made = 0;
    for (const it of this.items) {
      const { s } = it, d = Math.hypot(s.x - x, s.z - z), show = d < it.reach; if (!show) { if (it.mesh) { it.mesh.visible = false; if (d > it.reach + 1500) this.drop(it); } continue; }
      const firm = !!this.ground.get(Math.floor(s.x / CHUNK), Math.floor(s.z / CHUNK)); if (s.kind === 'wall' && !firm) { if (it.mesh) it.mesh.visible = false; continue; }
      if (!it.mesh || firm !== it.firm) { if (!it.mesh && made++ > 1 && !force) { this.at.x = NaN; continue; } this.place(it, firm); }
      it.mesh!.visible = true; it.mesh!.geometry.setDrawRange(0, d > 800 ? it.far : Infinity); it.mesh!.castShadow = this.cast && d < 260;
    }
  }
  private place(it: Item, firm: boolean) {
    const { s } = it, G = this.ground, R = s.ring.length ? outline(s) : [[0, 0]]; let y = Infinity; for (const p of R) y = Math.min(y, G.terrain(s.x + p[0], s.z + p[1])); it.firm = firm;
    if (it.mesh && s.kind === 'wall') this.drop(it);
    if (!it.mesh) { const k = model(s, (a, b) => G.terrain(s.x + a, s.z + b) - y); it.far = k.far; const b = new THREE.BufferGeometry(), A = THREE.BufferAttribute, nor = new Int8Array(k.nor), ib = new THREE.InterleavedBuffer(nor, 4); b.setAttribute('position', new A(new Float32Array(k.pos), 3)); b.setAttribute('normal', s.kind === 'flame' ? new A(Float32Array.from({ length: k.n * 3 }, (_, i) => k.nor[((i / 3) | 0) * 4 + (i % 3)] / 127), 3) : new THREE.InterleavedBufferAttribute(ib, 3, 0, true)); b.setAttribute('layer', new THREE.InterleavedBufferAttribute(ib, 1, 3, false)); b.setAttribute('uv', new A(new Float32Array(k.uv), 2)); b.setAttribute('bcol', new A(new Uint8Array(k.col), 4, true)); b.setIndex(new A(k.n < 65536 ? new Uint16Array(k.idx) : new Uint32Array(k.idx), 1)); b.computeBoundingSphere(); it.mesh = new THREE.Mesh(b, s.kind === 'flame' ? this.flame : this.mat); it.mesh.renderOrder = -6; it.mesh.layers.enable(MIRROR); it.mesh.layers.enable(AROUND); it.mesh.name = s.id; it.mesh.matrixAutoUpdate = false; this.group.add(it.mesh); }
    it.mesh.position.set(s.x, y, s.z); it.mesh.updateMatrix();
  }
  private drop(it: Item) { if (it.mesh) { this.group.remove(it.mesh); it.mesh.geometry.dispose(); it.mesh = null; } }
  setOrigin(x: number, z: number) { this.group.position.set(-x, 0, -z); }
  dispose() { this.items.forEach((i) => this.drop(i)); }
}
