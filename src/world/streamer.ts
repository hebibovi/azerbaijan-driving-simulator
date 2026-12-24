import * as THREE from 'three';
import type { Profile } from '../core/config';
import { CHUNK, chunkKey } from '../core/geo';
import { Ground } from './ground';
import type { Materials } from './materials';
import type { ChunkMesh, Geo } from './mesher';
import type { ToWorker } from './chunk.worker';
import type { Far, Manifest } from './pack';

interface Slot { cx: number; cz: number; lod: number; group: THREE.Group; tex: THREE.Texture; texBytes: number; geoBytes: number; fade: { value: number } | null; bld: THREE.Mesh | null; own: THREE.Material[]; old: Slot | null }
export interface StreamStats { chunks: number; pending: number; texMB: number; geoMB: number; built: number; hits: number; misses: number; errors: number; meshMs: number }

/** Order and level of detail of chunks around a point. Pure: unit-tested. */
export function wanted(x: number, z: number, vx: number, vz: number, view: number, near: number): { key: string; cx: number; cz: number; lod: number; p: number }[] {
  const out = [], c0 = Math.floor(x / CHUNK), z0 = Math.floor(z / CHUNK), n = Math.ceil(view / CHUNK), sp = Math.hypot(vx, vz) || 1;
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const X = (c0 + i) * CHUNK, Z = (z0 + j) * CHUNK, dx = Math.max(X - x, 0, x - X - CHUNK), dz = Math.max(Z - z, 0, z - Z - CHUNK), d = Math.hypot(dx, dz);
    if (d > view) continue;
    const mx = X + CHUNK / 2 - x, mz = Z + CHUNK / 2 - z, fwd = (mx * vx + mz * vz) / (sp * (Math.hypot(mx, mz) || 1));
    out.push({ key: chunkKey(c0 + i, z0 + j), cx: c0 + i, cz: z0 + j, lod: d < near ? 0 : 1, p: d - fwd * Math.min(250, sp * 12) });
  }
  return out.sort((a, b) => a.p - b.p);
}
const buf = (g: Geo) => Object.values(g).reduce((s, a) => s + (a ? (a as Float32Array).byteLength : 0), 0);

export class Streamer {
  root = new THREE.Group(); slots = new Map<string, Slot>(); ground: Ground;
  private worker: Worker; private seq = 0; private inflight = new Map<number, { key: string; lod: number; gen: number }>(); private ready: ChunkMesh[] = []; private retry = new Map<string, { at: number; n: number }>(); private gen = 0;
  stats: StreamStats = { chunks: 0, pending: 0, texMB: 0, geoMB: 0, built: 0, hits: 0, misses: 0, errors: 0, meshMs: 0 };
  onChange: () => void = () => {}; onNet: (ok: boolean) => void = () => {};
  private treeGeo: THREE.BufferGeometry[]; private lampGeo: THREE.BufferGeometry;
  constructor(base: string, man: Manifest, farRaw: Uint8Array, far: Far, private mats: Materials, public profile: Profile) {
    this.ground = new Ground(far);
    this.worker = new Worker(new URL('./chunk.worker.ts', import.meta.url), { type: 'module' });
    this.send({ t: 'init', base, man, far: farRaw, maxPacks: profile.id === 'low' ? 8 : 14 });
    this.worker.onmessage = (e) => this.receive(e.data);
    this.treeGeo = [treeGeometry(0), treeGeometry(1)]; this.lampGeo = lampGeometry();
  }
  private send(m: ToWorker) { this.worker.postMessage(m); }
  private receive(d: { id: number; mesh?: ChunkMesh; error?: string; hits?: number; misses?: number }) {
    const q = this.inflight.get(d.id); if (!q) return; this.inflight.delete(d.id);
    if (d.error) { const r = this.retry.get(q.key), n = (r?.n ?? 0) + 1; this.retry.set(q.key, { n, at: performance.now() + Math.min(15000, 1500 * 2 ** n) }); this.stats.errors++; console.warn('chunk failed, will retry', q.key, d.error); this.onNet(false); return; }
    if (this.retry.delete(q.key) && !this.retry.size) this.onNet(true);
    this.stats.hits = d.hits!; this.stats.misses = d.misses!; this.stats.meshMs = d.mesh!.ms;
    if (q.gen === this.gen) this.ready.push(d.mesh!);
  }
  /** Is everything needed to stand at this point loaded? */
  has(x: number, z: number) { return this.slots.has(chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK))); }
  loadedFraction(x: number, z: number, r: number) { const w = wanted(x, z, 0, 0, r, r); return w.filter((c) => this.slots.has(c.key)).length / w.length; }
  update(x: number, z: number, vx: number, vz: number, dt: number) {
    const { view, near } = this.profile, W = wanted(x, z, vx, vz, view, near), keep = new Set<string>(), now = performance.now();
    // finish at most one upload per frame to avoid hitches
    const m = this.ready.shift(); if (m) this.install(m);
    for (const w of wanted(x, z, 0, 0, view + 220, near)) keep.add(w.key);
    let changed = false;
    for (const [k, s] of this.slots) {
      if (s.fade) { s.fade.value += dt / 0.6; if (s.fade.value >= 1) { s.fade = null; if (s.bld) { s.own = s.own.filter((q) => q !== s.bld!.material); (s.bld.material as THREE.Material).dispose(); s.bld.material = this.mats.bld; } if (s.old) { this.free(s.old); s.old = null; } } }
      if (!keep.has(k)) { this.slots.delete(k); this.ground.chunks.delete(k); if (s.old) this.free(s.old); this.free(s); changed = true; }
    }
    if (changed) this.changed();
    const busy = new Set([...this.inflight.values()].map((q) => q.key + q.lod)); for (const r of this.ready) busy.add(chunkKey(r.cx, r.cz) + r.lod);
    for (const w of W) {
      if (this.inflight.size >= 2) break;
      const s = this.slots.get(w.key); if (s && (s.lod === w.lod || (s.lod === 0 && w.lod === 1 && w.p < near + 120))) continue;
      if (busy.has(w.key + w.lod)) continue; const r = this.retry.get(w.key); if (r && r.at > now) continue;
      const id = ++this.seq, p = this.profile; this.inflight.set(id, { key: w.key, lod: w.lod, gen: this.gen });
      this.send({ t: 'chunk', id, cx: w.cx, cz: w.cz, o: { lod: w.lod, trees: p.trees, lamps: p.lamps && w.lod === 0, texN: w.lod ? Math.min(128, p.texN) : p.texN } });
    }
    this.stats.chunks = this.slots.size; this.stats.pending = this.inflight.size + this.ready.length;
  }
  private geom(g: Geo, kind: 't' | 'r' | 'w' | 'c' | 'b') {
    const b = new THREE.BufferGeometry(), A = THREE.BufferAttribute; b.setAttribute('position', new A(g.pos, 3)); b.setIndex(new A(g.pos.length / 3 < 65536 ? new Uint16Array(g.idx) : g.idx, 1));
    if (g.nor) { const ib = new THREE.InterleavedBuffer(g.nor, 4); b.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 0, true)); if (kind === 'b') b.setAttribute('layer', new THREE.InterleavedBufferAttribute(ib, 1, 3, false)); }
    if (g.uv) b.setAttribute('uv', new A(g.uv, 2)); if (g.a4) b.setAttribute('ra', new A(g.a4, 4)); if (g.ends) b.setAttribute('re', new A(g.ends, 3));
    if (g.col) b.setAttribute(kind === 'b' ? 'bcol' : 'color', new A(g.col, 4, true));
    b.computeBoundingSphere(); return b;
  }
  private install(m: ChunkMesh) {
    const key = chunkKey(m.cx, m.cz), prev = this.slots.get(key), g = new THREE.Group(), P = this.profile; g.position.set(m.cx * CHUNK, 0, m.cz * CHUNK);
    const tex = new THREE.DataTexture(m.tex as Uint8Array<ArrayBuffer>, m.texN, m.texN); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = P.aniso; tex.needsUpdate = true;
    const slot: Slot = { cx: m.cx, cz: m.cz, lod: m.lod, group: g, tex, texBytes: m.tex.byteLength * 1.33, geoBytes: 0, fade: null, bld: null, own: [], old: null };
    const add = (geo: Geo | null, kind: 't' | 'r' | 'w' | 'c' | 'b', mat: THREE.Material, order: number) => { if (!geo) return null; slot.geoBytes += buf(geo); const q = new THREE.Mesh(this.geom(geo, kind), mat); q.renderOrder = order; q.receiveShadow = P.shadows > 0 && m.lod === 0 && kind !== 'b'; g.add(q); return q; };
    const own = <T extends THREE.Material>(q: T) => { slot.own.push(q); return q; };
    add(m.terrain, 't', own(this.mats.terrain(tex, m.texN)), -4);
    if (m.walk) add(m.walk, 'w', own(this.mats.road(tex, m.texN, true)), -3);
    if (m.road) add(m.road, 'r', own(this.mats.road(tex, m.texN, false)), -2);
    add(m.conc, 'c', this.mats.conc, 0);
    slot.fade = { value: 0 }; slot.bld = add(m.bld, 'b', m.bld ? own(this.mats.building(slot.fade)) : this.mats.bld, 0);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    for (let t = 0; t < 2; t++) {
      const L: number[] = []; for (let i = 0; i < m.trees.length; i += 5) if (m.trees[i + 4] === t) L.push(i); if (!L.length) continue;
      const im = new THREE.InstancedMesh(this.treeGeo[t], this.mats.tree, L.length);
      L.forEach((i, k) => { const s = m.trees[i + 3]; M.compose(new THREE.Vector3(m.trees[i], m.trees[i + 1], m.trees[i + 2]), q.setFromAxisAngle(up, i * 1.7), new THREE.Vector3(s, s * (0.9 + (i % 7) * 0.05), s)); im.setMatrixAt(k, M); const v = 0.8 + ((i * 37) % 40) / 100; im.setColorAt(k, col.setRGB(v, v, v * 0.95)); });
      im.computeBoundingSphere(); im.castShadow = P.shadows > 0 && m.lod === 0; g.add(im);
    }
    if (m.lamps.length) { const im = new THREE.InstancedMesh(this.lampGeo, this.mats.lamp, m.lamps.length / 4); for (let i = 0; i < m.lamps.length; i += 4) { M.compose(new THREE.Vector3(m.lamps[i], m.lamps[i + 1], m.lamps[i + 2]), q.setFromAxisAngle(up, m.lamps[i + 3]), new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i / 4, M); } im.computeBoundingSphere(); g.add(im); }
    if (prev) { // LOD swap: keep only the old buildings until the new ones have faded in
      if (prev.old) { this.free(prev.old); prev.old = null; }
      prev.group.children.filter((c) => c !== prev.bld).forEach((c) => (c.visible = false)); slot.old = prev;
    }
    g.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); }); this.root.add(g); this.slots.set(key, slot); this.ground.chunks.set(key, m.phys); this.stats.built++; this.changed();
  }
  private free(s: Slot) { this.root.remove(s.group); s.group.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); else if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); }); s.own.forEach((m) => m.dispose()); s.tex.dispose(); }
  private changed() { let t = 0, g = 0; for (const s of this.slots.values()) { t += s.texBytes; g += s.geoBytes; } this.stats.texMB = t / 1e6; this.stats.geoMB = g / 1e6; this.onChange(); }
  /** Drop everything and rebuild (profile change, context restore). */
  reset(profile = this.profile, mats = this.mats) { this.profile = profile; this.mats = mats; this.gen++; this.ready = []; for (const s of this.slots.values()) { if (s.old) this.free(s.old); this.free(s); } this.slots.clear(); this.ground.chunks.clear(); this.changed(); this.send({ t: 'max', maxPacks: profile.id === 'low' ? 8 : 14 }); }
  retryNow() { for (const r of this.retry.values()) r.at = 0; }
  dispose() { this.worker.terminate(); this.reset(); }
}

function merge(parts: { g: THREE.BufferGeometry; c?: [number, number, number] }[]) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (const { g, c } of parts) { const q = g.index ? g.toNonIndexed() : g; pos.push(...q.getAttribute('position').array); nor.push(...q.getAttribute('normal').array); const y = q.getAttribute('position'); if (c) for (let i = 0; i < y.count; i++) { const f = 0.7 + 0.45 * Math.min(1, Math.max(0, (y.getY(i) - 1.5) / 5)); col.push(c[0] * f, c[1] * f, c[2] * f); } }
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); if (col.length) b.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); b.computeBoundingSphere(); return b;
}
function treeGeometry(kind: number) {
  const trunk = new THREE.CylinderGeometry(0.12, 0.2, 2.4, 5, 1, true).translate(0, 1.2, 0);
  if (kind) return merge([{ g: trunk, c: [0.2, 0.14, 0.09] }, { g: new THREE.ConeGeometry(1.1, 6.5, 7, 1, true).translate(0, 4.6, 0), c: [0.055, 0.115, 0.05] }]);
  const blob = (r: number, x: number, y: number, z: number) => { const g = new THREE.IcosahedronGeometry(r, 1), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const k = 0.86 + 0.28 * Math.abs(Math.sin(p.getX(i) * 7 + p.getY(i) * 5 + p.getZ(i) * 9)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.82, p.getZ(i) * k); } g.computeVertexNormals(); return g.translate(x, y, z); };
  return merge([{ g: trunk, c: [0.22, 0.15, 0.1] }, { g: blob(1.9, 0, 3.8, 0), c: [0.11, 0.17, 0.06] }]);
}
function lampGeometry() { return merge([{ g: new THREE.CylinderGeometry(0.06, 0.11, 8, 5, 1, true).translate(0, 4, 0) }, { g: new THREE.BoxGeometry(0.08, 0.08, 2.2).translate(0, 8, 1) }, { g: new THREE.BoxGeometry(0.28, 0.1, 0.7).translate(0, 7.95, 2.1) }]); }
