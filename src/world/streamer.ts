import * as THREE from 'three';
import { towed } from './towed';
import type { Profile } from '../core/config';
import { CHUNK, chunkKey } from '../core/geo';
import { Ground } from './ground';
import type { BoardAt } from './infra';
import type { Materials } from './materials';
import { AROUND, MIRROR } from './pbr';
import { lampsOn } from './daytime';
import { type ChunkMesh, type Geo, LN } from './mesher';
import type { ToWorker } from './chunk.worker';
import type { Far, Manifest } from './pack';

/** more than ever stand within reach */ const NEAR_TREES = 400;
/** A wall material that fades in. They are used again and never thrown away: with the last one gone the card would build the whole program anew for the next chunk, in the middle of a drive. */
interface Fader { m: THREE.Material; v: { value: number }; busy: boolean }
interface Slot { fader: Fader | null;  cx: number; cz: number; lod: number; group: THREE.Group; tex: THREE.Texture; texBytes: number; geoBytes: number; fade: { value: number } | null; bld: THREE.Mesh | null; own: THREE.Material[]; old: Slot | null; /** broad and narrow trees of a near block, with their full matrices */ trees: { im: THREE.InstancedMesh; kind: number; m: Float32Array; hid: boolean }[]; lit: THREE.Texture; glow: THREE.Points | null; props: Float32Array; boards: BoardAt[]; lots: Float32Array; parked: Float32Array }
export interface StreamStats { chunks: number; pending: number; texMB: number; geoMB: number; built: number; hits: number; misses: number; errors: number; meshMs: number }

/** Order and level of detail of chunks around a point. The faster the car, the further ahead streets are built in full: at 120 km/h about 230 m more, so that nothing appears right in front of it. Pure: unit-tested. */
export function wanted(x: number, z: number, vx: number, vz: number, view: number, near: number): { key: string; cx: number; cz: number; lod: number; p: number; d: number }[] {
  const out = [], c0 = Math.floor(x / CHUNK), z0 = Math.floor(z / CHUNK), n = Math.ceil(view / CHUNK), sp = Math.hypot(vx, vz) || 1;
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const X = (c0 + i) * CHUNK, Z = (z0 + j) * CHUNK, dx = Math.max(X - x, 0, x - X - CHUNK), dz = Math.max(Z - z, 0, z - Z - CHUNK), d = Math.hypot(dx, dz);
    if (d > view) continue;
    const mx = X + CHUNK / 2 - x, mz = Z + CHUNK / 2 - z, fwd = (mx * vx + mz * vz) / (sp * (Math.hypot(mx, mz) || 1));
    out.push({ key: chunkKey(c0 + i, z0 + j), cx: c0 + i, cz: z0 + j, lod: d < near + Math.max(0, fwd) * Math.min(300, Math.max(0, sp - 8) * 9) ? 0 : 1, p: d - fwd * Math.min(250, sp * 12), d });
  }
  return out.sort((a, b) => a.p - b.p);
}
const buf = (g: Geo) => Object.values(g).reduce((s, a) => s + (a ? (a as Float32Array).byteLength : 0), 0);

export class Streamer {
  root = new THREE.Group(); slots = new Map<string, Slot>(); ground: Ground;
  private worker: Worker; private seq = 0; private inflight = new Map<number, { key: string; lod: number; gen: number }>(); private ready: ChunkMesh[] = []; private retry = new Map<string, { at: number; n: number }>(); private gen = 0;
  stats: StreamStats = { chunks: 0, pending: 0, texMB: 0, geoMB: 0, built: 0, hits: 0, misses: 0, errors: 0, meshMs: 0 };
  onChange: () => void = () => {}; onNet: (ok: boolean) => void = () => {};
  private treeGeo: THREE.BufferGeometry[];
  constructor(base: string, man: Manifest, farRaw: Uint8Array, far: Far, private mats: Materials, public profile: Profile) {
    this.ground = new Ground(far);
    this.worker = new Worker(new URL('./chunk.worker.ts', import.meta.url), { type: 'module' });
    this.send({ t: 'init', base, man, far: farRaw, maxPacks: profile.id === 'low' ? 8 : 14 });
    this.worker.onmessage = (e) => this.receive(e.data);
    this.treeGeo = [0, 1, 2, 3, 0, 1].map((k, i) => treeGeometry(k, i > 3));
  }
  private send(m: ToWorker) { this.worker.postMessage(m); }
  private receive(d: { id: number; mesh?: ChunkMesh; error?: string; hits?: number; misses?: number }) {
    const q = this.inflight.get(d.id); if (!q) return; this.inflight.delete(d.id);
    if (d.error) { const r = this.retry.get(q.key), n = (r?.n ?? 0) + 1; this.retry.set(q.key, { n, at: performance.now() + Math.min(15000, 1500 * 2 ** n) }); this.stats.errors++; console.warn('chunk failed, will retry', q.key, d.error); this.onNet(false); return; }
    if (this.retry.delete(q.key) && !this.retry.size) this.onNet(true);
    this.stats.hits = d.hits!; this.stats.misses = d.misses!; this.stats.meshMs = d.mesh!.ms;
    if (q.gen === this.gen) this.ready.push(d.mesh!);
  }
  private night = false;
  /** The street lamps closest to a point (world metres), nearest first. */
  lampsNear(x: number, z: number, r: number, n: number) { const out: { x: number; y: number; z: number; d: number }[] = []; for (const s of this.slots.values()) { const p = s.glow?.geometry.getAttribute('position'), X = s.cx * CHUNK, Z = s.cz * CHUNK; if (!p || x < X - r || z < Z - r || x > X + CHUNK + r || z > Z + CHUNK + r) continue; for (let i = 0; i < p.count; i++) { const a = p.getX(i) + X, b = p.getZ(i) + Z, d = Math.hypot(a - x, b - z); if (d < r) out.push({ x: a, y: p.getY(i), z: b, d }); } } return out.sort((a, b) => a.d - b.d).slice(0, n); }
  private close: THREE.InstancedMesh[] = []; private closeAt = { x: NaN, z: 0 };
  /** Trees near the car get their full crown, all others the light one: the full crowns are drawn from one mesh per kind. */
  private crowns(x: number, z: number) {
    if (Math.hypot(x - this.closeAt.x, z - this.closeAt.z) < 12) return; this.closeAt = { x, z }; const R = this.profile.near / 4.5, X = Math.floor(x / CHUNK) * CHUNK, Z = Math.floor(z / CHUNK) * CHUNK, n = [0, 0], c = new THREE.Color();
    if (!this.close.length) for (const k of [0, 1]) { const im = new THREE.InstancedMesh(this.treeGeo[k], this.mats.tree, NEAR_TREES); im.setColorAt(0, c); im.frustumCulled = false; im.layers.enable(MIRROR); im.castShadow = this.profile.shadows > 0; this.close.push(im); this.root.add(im); }
    for (const s of this.slots.values()) for (const q of s.trees) {
      const A = q.im.instanceMatrix.array as Float32Array, ox = s.cx * CHUNK, oz = s.cz * CHUNK, out = x < ox - R || z < oz - R || x > ox + CHUNK + R || z > oz + CHUNK + R; if (out && !q.hid) continue; q.hid = !out; A.set(q.m); q.im.instanceMatrix.needsUpdate = true; if (out) continue; const to = this.close[q.kind], B = to.instanceMatrix.array as Float32Array, C = to.instanceColor!.array, D = q.im.instanceColor!.array;
      for (let i = 0; i < q.im.count && n[q.kind] < NEAR_TREES; i++) { const o = i * 16; if (Math.hypot(ox + q.m[o + 12] - x, oz + q.m[o + 14] - z) > R) continue; const k = n[q.kind]++, p = k * 16; for (let e = 0; e < 16; e++) B[p + e] = q.m[o + e]; B[p + 12] += ox - X; B[p + 14] += oz - Z; for (let e = 0; e < 3; e++) C[k * 3 + e] = D[i * 3 + e]; for (let e = 0; e < 12; e++) A[o + e] = 0; }
    }
    this.close.forEach((im, k) => { im.count = n[k]; im.visible = n[k] > 0; im.position.set(X, 0, Z); im.updateMatrix(); im.instanceMatrix.needsUpdate = true; im.instanceColor!.needsUpdate = true; });
  }
  /** Show or hide the street-light dots after a change of time. */
  relight() { const on = lampsOn(); if (on === this.night) return; this.night = on; for (const s of this.slots.values()) if (s.glow) s.glow.visible = on; }
  /** Is everything needed to stand at this point loaded? */
  has(x: number, z: number) { return this.slots.has(chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK))); }
  loadedFraction(x: number, z: number, r: number) { const w = wanted(x, z, 0, 0, r, r); return w.filter((c) => this.slots.has(c.key)).length / w.length; }
  update(x: number, z: number, vx: number, vz: number, dt: number) {
    const { view, near } = this.profile, W = wanted(x, z, vx, vz, view, near), keep = new Set<string>(), now = performance.now();
    // finish at most one upload per frame to avoid hitches
    const m = this.ready.shift(); if (m) { this.install(m); this.closeAt.x = NaN; } this.crowns(x, z);
    for (const w of wanted(x, z, 0, 0, view + 220, near)) keep.add(w.key);
    // a failed chunk left behind is no longer needed: without this the network notice would stay for good
    if (this.retry.size) { const need = new Set(W.map((w) => w.key)); for (const k of this.retry.keys()) if (!keep.has(k) && !need.has(k)) this.retry.delete(k); if (!this.retry.size) this.onNet(true); }
    let changed = false;
    for (const [k, s] of this.slots) {
      if (s.fade) { s.fade.value += dt / 0.6; if (s.fade.value >= 1) { s.fade = null; if (s.bld) s.bld.material = this.mats.bld; if (s.fader) { s.fader.busy = false; s.fader = null; } if (s.old) { this.free(s.old); s.old = null; } } }
      if (!keep.has(k)) { this.slots.delete(k); this.ground.chunks.delete(k); if (s.old) this.free(s.old); this.free(s); changed = true; }
    }
    if (changed) this.changed();
    const busy = new Set([...this.inflight.values()].map((q) => q.key + q.lod)); for (const r of this.ready) busy.add(chunkKey(r.cx, r.cz) + r.lod);
    for (const w of W) {
      if (this.inflight.size >= 2) break;
      const s = this.slots.get(w.key); if (s && (s.lod === w.lod || (s.lod === 0 && w.lod === 1 && w.d < near + 340))) continue;   // a street once built in full stays so when the car brakes
      if (busy.has(w.key + w.lod)) continue; const r = this.retry.get(w.key); if (r && r.at > now) continue;
      const id = ++this.seq, p = this.profile; this.inflight.set(id, { key: w.key, lod: w.lod, gen: this.gen });
      this.send({ t: 'chunk', id, cx: w.cx, cz: w.cz, o: { lod: w.lod, trees: p.trees, lamps: p.lamps && w.lod === 0, texN: w.lod ? Math.min(128, p.texN) : p.texN } });
    }
    this.stats.chunks = this.slots.size; this.stats.pending = this.inflight.size + this.ready.length;
  }
  private geom(g: Geo, kind: 't' | 'r' | 'w' | 'c' | 'b') {
    const b = new THREE.BufferGeometry(), A = THREE.BufferAttribute; b.setAttribute('position', new A(g.pos, 3)); b.setIndex(new A(g.pos.length / 3 < 65536 ? new Uint16Array(g.idx) : g.idx, 1));
    if (g.nor) { const ib = new THREE.InterleavedBuffer(g.nor, 4); b.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 0, true)); if (kind === 'b') b.setAttribute('layer', new THREE.InterleavedBufferAttribute(ib, 1, 3, false)); }
    if (g.uv) b.setAttribute('uv', new A(g.uv, 2)); if (g.a4) b.setAttribute('ra', new A(g.a4, 4)); if (g.ends) b.setAttribute('re', new A(g.ends, 4));
    if (g.col) b.setAttribute(kind === 'b' ? 'bcol' : 'color', new A(g.col, 4, true));
    b.computeBoundingSphere(); return b;
  }
  private install(m: ChunkMesh) {
    towed(m, m.phys.edges);
    const key = chunkKey(m.cx, m.cz), prev = this.slots.get(key), g = new THREE.Group(), P = this.profile; g.position.set(m.cx * CHUNK, 0, m.cz * CHUNK);
    const tex = new THREE.DataTexture(m.tex as Uint8Array<ArrayBuffer>, m.texN, m.texN); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = P.aniso; tex.needsUpdate = true;
    const slot: Slot = { fader: null, cx: m.cx, cz: m.cz, lod: m.lod, group: g, tex, texBytes: m.tex.byteLength * 1.33, geoBytes: 0, fade: null, bld: null, own: [], old: null, lit: new THREE.DataTexture(m.lit as Uint8Array<ArrayBuffer>, LN, LN, THREE.RGFormat), glow: null, trees: [], props: m.props, boards: m.boards, lots: m.lots, parked: m.parked };
    slot.lit.minFilter = slot.lit.magFilter = THREE.LinearFilter; slot.lit.needsUpdate = true; slot.texBytes += LN * LN * 2;
    const add = (geo: Geo | null, kind: 't' | 'r' | 'w' | 'c' | 'b', mat: THREE.Material, order: number) => { if (!geo) return null; slot.geoBytes += buf(geo); const q = new THREE.Mesh(this.geom(geo, kind), mat); q.renderOrder = order; if (kind === 'b' || kind === 'c') q.layers.enable(MIRROR); if (kind !== 'w') q.layers.enable(AROUND); q.receiveShadow = P.shadows > 0 && m.lod === 0 && kind !== 'b'; g.add(q); return q; };
    const own = <T extends THREE.Material>(q: T) => { slot.own.push(q); return q; };
    add(m.terrain, 't', own(this.mats.terrain(tex, m.texN, slot.lit)), -4);   // last of the three: what lies under a road is never shaded
    if (m.walk) add(m.walk, 'w', own(this.mats.road(tex, m.texN, true, slot.lit)), -4.5);
    if (m.road) add(m.road, 'r', own(this.mats.road(tex, m.texN, false, slot.lit)), -4.6);
    add(m.conc, 'c', this.mats.conc, -5);
    if (m.bld) { slot.fader = this.faders.find((f) => !f.busy) ?? null; if (!slot.fader) { const v = { value: 0 }; this.faders.push((slot.fader = { m: this.mats.building(v), v, busy: false })); } slot.fader.busy = true; slot.fader.v.value = 0; }
    slot.fade = slot.fader?.v ?? { value: 0 }; slot.bld = add(m.bld, 'b', slot.fader?.m ?? this.mats.bld, -6); // buildings first: what they hide is then never shaded
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    for (let t = 0; t < 4; t++) {
      const L: number[] = []; for (let i = 0; i < m.trees.length; i += 5) if (m.trees[i + 4] === t) L.push(i); if (!L.length) continue;
      const im = new THREE.InstancedMesh(this.treeGeo[t < 2 ? t + 4 : t], this.mats.tree, L.length);
      L.forEach((i, k) => { const s = m.trees[i + 3]; M.compose(new THREE.Vector3(m.trees[i], m.trees[i + 1], m.trees[i + 2]), q.setFromAxisAngle(up, i * 1.7), new THREE.Vector3(s, s * (0.9 + (i % 7) * 0.05), s)); im.setMatrixAt(k, M); const v = 0.78 + ((i * 37) % 45) / 100, h = ((i * 53) % 30) / 100; im.setColorAt(k, col.setRGB(v * (0.92 + h), v, v * 0.92)); });
      im.layers.enable(MIRROR); if (m.lod === 0) im.layers.enable(AROUND); im.computeBoundingSphere(); im.castShadow = P.shadows > 0 && m.lod === 0 && t < 3; g.add(im); if (!m.lod && t < 2) slot.trees.push({ im, kind: t, m: new Float32Array(im.instanceMatrix.array), hid: false });
    }
    if (m.glow.length) { const n = m.glow.length / 3, tint = new Float32Array(n * 4); for (let i = 0; i < n; i++) tint.set([1, 0.66, 0.34, 1.15], i * 4); const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(m.glow, 3)); b.setAttribute('tint', new THREE.BufferAttribute(tint, 4)); b.computeBoundingSphere(); slot.glow = new THREE.Points(b, this.mats.glow); slot.glow.renderOrder = 6; slot.glow.layers.enable(MIRROR); slot.glow.visible = this.night; g.add(slot.glow); }
    if (prev) { // LOD swap: keep only the old buildings until the new ones have faded in
      if (prev.old) { this.free(prev.old); prev.old = null; }
      prev.group.children.filter((c) => c !== prev.bld).forEach((c) => (c.visible = false)); slot.old = prev;
    }
    g.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); }); this.root.add(g); this.slots.set(key, slot); this.ground.chunks.set(key, m.phys); this.stats.built++; this.changed();
  }
  private faders: Fader[] = [];
  /** One unseen piece of ground per surface: as long as it holds the shaders, both those with and without surface detail, no new street has to build them. */
  private keeper: THREE.Group | null = null;
  keep() { if (this.keeper) return; const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; const g = (this.keeper = new THREE.Group()), b = new THREE.BufferGeometry(); g.visible = false; for (const m of [this.mats.terrain(t, 1, t), this.mats.road(t, 1, true, t), this.mats.road(t, 1, false, t), this.mats.building({ value: 0 })]) g.add(new THREE.Mesh(b, m)); this.root.add(g); }
  private unkeep() { if (!this.keeper) return; this.root.remove(this.keeper); for (const m of this.keeper.children) ((m as THREE.Mesh).material as THREE.Material).dispose(); this.keeper = null; }
  private free(s: Slot) { if (s.fader) { s.fader.busy = false; s.fader = null; } this.root.remove(s.group); s.group.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); else if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) (o as THREE.Mesh).geometry.dispose(); }); s.own.forEach((m) => m.dispose()); s.tex.dispose(); s.lit.dispose(); }
  private changed() { let t = 0, g = 0; for (const s of this.slots.values()) { t += s.texBytes; g += s.geoBytes; } this.stats.texMB = t / 1e6; this.stats.geoMB = g / 1e6; this.onChange(); }
  /** Drop everything and rebuild (profile change, context restore). */
  reset(profile = this.profile, mats = this.mats) { this.unkeep(); for (const im of this.close) { this.root.remove(im); im.dispose(); } this.close = []; this.closeAt.x = NaN; this.profile = profile; this.mats = mats; this.gen++; this.ready = []; for (const s of this.slots.values()) { if (s.old) this.free(s.old); this.free(s); } this.slots.clear(); this.ground.chunks.clear(); for (const f of this.faders) f.m.dispose(); this.faders = []; this.changed(); this.send({ t: 'max', maxPacks: profile.id === 'low' ? 8 : 14 }); }
  retryNow() { for (const r of this.retry.values()) r.at = 0; }
  dispose() { this.worker.terminate(); this.reset(); }
}

type RGB = [number, number, number];
/** Vertex-coloured triangle builder. Every vertex carries a foliage-atlas uv; solid parts point at the plain tile. */
class Plant {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = [];
  solid(g: THREE.BufferGeometry, c: RGB, shade?: (y: number) => number) { const q = g.index ? g.toNonIndexed() : g, p = q.getAttribute('position'), n = q.getAttribute('normal'); for (let i = 0; i < p.count; i++) { const f = shade ? shade(p.getY(i)) : 1; this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); this.col.push(c[0] * f, c[1] * f, c[2] * f); this.uv.push(0.75, 0.75); } return this; }
  /** Leaf card: centre, half-axes, atlas tile, lit as if it were part of a rounded crown around `o`. */
  card(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, tile: number, c: RGB, o: THREE.Vector3, shade: (y: number) => number) {
    const T = [[0, 0], [0.5, 0], [0, 0.5]][tile], Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({ v: p.clone().addScaledVector(a, u).addScaledVector(b, v), t: [T[0] + (0.01 + (u + 1) * 0.24), T[1] + 0.49 - (v + 1) * 0.24] }));
    for (const i of [0, 1, 2, 0, 2, 3]) { const { v, t } = Q[i], n = v.clone().sub(o).normalize().add(new THREE.Vector3(0, 0.35, 0)).normalize(), f = shade(v.y); this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.col.push(c[0] * f, c[1] * f, c[2] * f); this.uv.push(t[0], t[1]); }
  }
  geo() { const b = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['uv', this.uv, 2]] as const) b.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); b.computeBoundingSphere(); return b; }
}
function treeGeometry(kind: number, far = false) {
  const P = new Plant(), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), R = (i: number) => { const v = Math.sin(i * 127.1 + kind * 31.7) * 43758.5; return v - Math.floor(v); };
  const crown = (n: number, o: THREE.Vector3, r: THREE.Vector3, size: number, tile: number, c: RGB, y0: number, y1: number, up = 0) => { for (let i = 0; i < n; i++) { const h = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, q = Math.sqrt(1 - h * h), d = V(Math.cos(a) * q, h, Math.sin(a) * q), t = d.clone().add(V(R(i) - 0.5, (R(i + 40) - 0.5) * (1 - up), R(i + 80) - 0.5).multiplyScalar(1.5)).normalize(), A = V(0, 1, 0).cross(t).normalize(), B = t.clone().cross(A), k = size * (0.85 + R(i + 9) * 0.35), w = up ? 0 : (R(i + 60) - 0.5) * 2; const a2 = A.clone().multiplyScalar(Math.cos(w)).addScaledVector(B, Math.sin(w)), b2 = B.clone().multiplyScalar(Math.cos(w)).addScaledVector(A, -Math.sin(w)); P.card(o.clone().add(d.multiply(r)), a2.multiplyScalar(k * (up ? 0.62 : 1)), b2.multiplyScalar(k * (up ? 1.35 : 1)), tile, c, o, (y) => 0.5 + 0.75 * Math.min(1, Math.max(0, (y - y0) / (y1 - y0)))); } };
  if (kind === 1) { P.solid(new THREE.CylinderGeometry(0.1, 0.16, 1, 5, 1, true).translate(0, 0.5, 0), [0.16, 0.11, 0.07]).solid(new THREE.ConeGeometry(0.72, 6.6, 6, 1, true).translate(0, 4, 0), [0.03, 0.062, 0.028]); for (let i = 0, n = far ? 5 : 15; i < n; i++) { const t = i / n, a = i * 2.39996, r = 0.62 * Math.pow(1 - t, 0.7), k = (far ? 1.35 : 1) * (0.62 - 0.3 * t); P.card(V(Math.cos(a) * r, 1.5 + t * 5, Math.sin(a) * r), V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(k), V(-Math.cos(a) * 0.12, 1.25 - 0.35 * t, -Math.sin(a) * 0.12), 1, [0.1, 0.17, 0.075], V(0, 1.5 + t * 4.4, 0), (y) => 0.55 + 0.1 * Math.min(6.5, Math.max(0, y))); } return P.geo(); }
  if (kind === 2) { // date palm
    P.solid(new THREE.CylinderGeometry(0.17, 0.26, 5.2, 6, 1, true).translate(0, 2.6, 0), [0.2, 0.15, 0.1], (y) => 0.7 + y * 0.09); const o = V(0, 4.4, 0);
    for (let i = 0; i < 13; i++) { const a = i * 2.39996, e = 0.95 - (i / 13) * 1.35, d = V(Math.cos(a), 0, Math.sin(a)), s = V(-Math.sin(a), 0, Math.cos(a)); let p = V(0, 5.2, 0), an = e; for (let k = 0; k < 2; k++) { const L = 1.25, f = d.clone().multiplyScalar(Math.cos(an) * L * 0.5).add(V(0, Math.sin(an) * L * 0.5, 0)); const m = p.clone().add(f), n0 = P.uv.length; P.card(m, f, s.clone().multiplyScalar(0.62), 2, [0.15, 0.21, 0.075], o, (y) => 0.6 + 0.6 * Math.min(1, Math.max(0, (y - 3.4) / 2.6))); for (let q = n0; q < P.uv.length; q += 2) P.uv[q] = P.uv[q] * 0.5 + k * 0.25; p = p.add(f.multiplyScalar(2)); an -= 0.75; } } return P.geo(); }
  if (kind === 3) { crown(7, V(0, 0.45, 0), V(0.5, 0.35, 0.5), 0.62, 0, [0.12, 0.185, 0.06], -0.1, 1); return P.geo(); }
  P.solid(new THREE.CylinderGeometry(0.11, 0.2, 2.8, 6, 1, true).translate(0, 1.4, 0), [0.2, 0.145, 0.1]); const o = V(0, 3.9, 0);
  if (far) { P.solid(new THREE.IcosahedronGeometry(1.5, 0).scale(1, 0.78, 1).translate(0, 3.95, 0), [0.075, 0.115, 0.038]); crown(8, o, V(1.25, 0.95, 1.25), 1.35, 0, [0.15, 0.225, 0.07], 2.5, 5.4); return P.geo(); }
  for (const [a, l] of [[0.4, 1], [2.6, 0.9], [4.6, 1.1]]) P.solid(new THREE.CylinderGeometry(0.045, 0.09, 1.5, 4, 1, true).translate(0, 0.75, 0).rotateZ(0.75).rotateY(a).translate(0, 2.1 * l, 0), [0.18, 0.13, 0.09]);
  P.solid(new THREE.IcosahedronGeometry(1.25, 0).scale(1, 0.75, 1).translate(0, 3.95, 0), [0.045, 0.075, 0.026]); crown(26, o, V(1.45, 1.1, 1.45), 1.0, 0, [0.15, 0.225, 0.07], 2.5, 5.4); return P.geo();
}
