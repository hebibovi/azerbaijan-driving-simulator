import * as THREE from 'three';
import { CHUNK, chunkKey } from '../core/geo';
import { ENV } from './daytime';
import type { Ground } from './ground';
import { fromSite, PAD, PUMP_Z, PUMPS, solids, type Station, stationsNear } from './stations';

/** Coloured boxes in one geometry. The alpha of a colour is how much it shines at night; uv points at the white part of the sign picture unless a face carries text. */
class Boxes {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = [];
  box(x: number, y: number, z: number, w: number, h: number, d: number, hex: number, glow = 0) { const g = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z).toNonIndexed(), c = new THREE.Color(hex); this.pos.push(...g.getAttribute('position').array); this.nor.push(...g.getAttribute('normal').array); for (let i = 0; i < 36; i++) { this.col.push(c.r, c.g, c.b, glow); this.uv.push(0.5, 0.04); } return this; }
  /** text facing the road (-z) or, with `back`, away from it */
  sign(x: number, y: number, z: number, w: number, h: number, row: number, back = false) { const s = back ? -1 : 1, P = [[s, 0, 0, 0], [-s, 0, 1, 0], [-s, 1, 1, 1], [s, 0, 0, 0], [-s, 1, 1, 1], [s, 1, 0, 1]]; for (const [a, b, u, v] of P) { this.pos.push(x + (a * w) / 2, y + b * h, z); this.nor.push(0, 0, -s); this.col.push(1, 1, 1, 0.8); this.uv.push(u, 1 - (row + 1 - v) * 0.4); } return this; }
  geo() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 4], ['uv', this.uv, 2]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.computeBoundingSphere(); return g; }
}
function fuelGeometry() {
  const B = new Boxes(), top = 4.7, blue = 0x0c3f86;
  B.box(0, top, PUMP_Z, 17, 0.7, 10.4, 0xeceff1).box(0, top + 0.12, PUMP_Z - 5.23, 17.06, 0.46, 0.06, blue, 0.35).box(0, top + 0.12, PUMP_Z + 5.23, 17.06, 0.46, 0.06, blue, 0.35).box(-8.53, top + 0.12, PUMP_Z, 0.06, 0.46, 10.4, blue, 0.35).box(8.53, top + 0.12, PUMP_Z, 0.06, 0.46, 10.4, blue, 0.35).sign(0, top + 0.03, PUMP_Z - 5.28, 4.4, 0.66, 0);
  for (const x of PUMPS) { B.box(x, 0, PUMP_Z, 3, 0.16, 0.9, 0xb9bcbc).box(x, 0.16, PUMP_Z, 0.34, top - 0.1, 0.34, 0xd9dcde); for (const d of [-1, 1]) B.box(x + d * 0.95, 0.16, PUMP_Z, 0.62, 1.5, 0.46, 0xf2f3f3).box(x + d * 0.95, 1.05, PUMP_Z, 0.5, 0.42, 0.5, 0x16232f, 0).box(x + d * 0.95, 0.3, PUMP_Z, 0.5, 0.5, 0.48, d > 0 ? 0x2f8f4e : 0xd4243c).box(x + d * 1.3, 0.5, PUMP_Z, 0.06, 0.8, 0.12, 0x22262a); for (const z of [-2.7, 2.7]) B.box(x, top - 0.04, PUMP_Z + z, 2.4, 0.05, 0.7, 0xfff6e2, 1.5); }
  B.box(0, 0, 20.4, 10, 3, 3, 0xdfe2e3).box(0, 3, 20.4, 10.4, 0.25, 3.4, blue).box(-1.2, 0.7, 18.88, 6.6, 1.7, 0.06, 0x2b3c49, 0).box(-1.2, 0.75, 18.85, 6.4, 1.55, 0.04, 0x6f8795, 0.9).box(3.6, 0.05, 18.88, 1.3, 2.3, 0.06, 0x39505f, 0.5);
  return totem(B, 0).geo();
}
function repairGeometry() {
  const B = new Boxes(), wall = 0xc9ccca, orange = 0xc8641b;
  B.box(0, 0, 21.05, 15.2, 4.2, 0.2, wall).box(-7.5, 0, 16.5, 0.2, 4.2, 9, wall).box(7.5, 0, 16.5, 0.2, 4.2, 9, wall).box(0, 0, 16.6, 0.2, 4.2, 8.8, 0xb2b6b5).box(0, 4.2, 16.4, 15.6, 0.22, 9.7, 0x5d656b).box(0, 3.5, 11.9, 15.6, 0.95, 0.25, orange, 0.12).sign(0, 3.56, 11.75, 5, 0.8, 1);
  for (const x of [-3.75, 3.75]) { for (const d of [-1.75, 1.75]) B.box(x + d, 0, 17.6, 0.22, 2.9, 0.3, 0xe0a712); B.box(x, 3.95, 16, 0.3, 0.1, 5, 0xffffff, 1.6).box(x, 0, 20.6, 2.6, 0.95, 0.6, 0x9d2430).box(x, 0.95, 20.6, 2.7, 0.06, 0.7, 0x3c4146); B.box(x, 1.7, 20.92, 2.4, 1.1, 0.05, 0x40515d); }
  for (const [x, y] of [[-6.6, 0], [-6.6, 0.24], [-6.6, 0.48], [6.7, 0], [6.7, 0.24]]) B.box(x, y, 12.8, 0.62, 0.22, 0.62, 0x1b1d1f);
  return totem(B, 1).geo();
}
const totem = (B: Boxes, row: number) => B.box(-13, 0, 5.2, 0.24, 3.6, 0.16, 0x8d949a).box(-13, 3.2, 5.2, 3, 1.5, 0.22, 0xf2f3f3).sign(-13, 3.68, 5.08, 2.8, 0.56, row).sign(-13, 3.68, 5.32, 2.8, 0.56, row, true);
function picture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 256); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 82px "Overpass Variable", Arial, sans-serif';
  ['YANACAQ', 'TƏMİR'].forEach((t, i) => { g.fillStyle = ['#0c3f86', '#c8641b'][i]; g.fillRect(0, i * 102.4, 512, 101); g.fillStyle = '#fff'; g.fillText(t, 256, i * 102.4 + 56, 480); }); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const MAX = 8;
/** Draws the stations around the car: two instanced meshes, and a paved ground that follows the terrain for the close ones. */
export class StationView {
  group = new THREE.Group(); near: Station[] = []; private at = { x: 0, z: 0 }; private map = picture(); private mat: THREE.MeshLambertMaterial; private paving: THREE.MeshLambertMaterial; private inst: Record<Station['kind'], THREE.InstancedMesh>; private pads = new Map<number, THREE.Mesh>(); private key = '';
  constructor(private ground: Ground, shadows: boolean) {
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.map }); this.mat.onBeforeCompile = (s) => { s.uniforms.uNight = ENV.uLamp; s.fragmentShader = 'uniform float uNight;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*vColor.a*uNight;\n#include <opaque_fragment>\ngl_FragColor.a+=vColor.a*uNight*.4;').replace('#include <color_fragment>', 'diffuseColor.rgb*=vColor.rgb;'); };
    this.paving = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }); this.paving.onBeforeCompile = (s) => { s.uniforms.uNight = ENV.uLamp; s.fragmentShader = 'uniform float uNight;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*vColor.a*uNight;\n#include <opaque_fragment>\ngl_FragColor.a+=vColor.a*uNight*.4;').replace('#include <color_fragment>', 'diffuseColor.rgb*=vColor.rgb;'); };
    const make = (g: THREE.BufferGeometry) => { const m = new THREE.InstancedMesh(g, this.mat, MAX); m.count = 0; m.visible = false; m.castShadow = shadows; m.receiveShadow = shadows; m.frustumCulled = true; this.group.add(m); return m; }; this.inst = { fuel: make(fuelGeometry()), repair: make(repairGeometry()) }; this.shadows = shadows;
  }
  private shadows: boolean;
  /** After the loaded map changed: which stations stand on loaded ground, and how high. */
  refresh(x: number, z: number, lodOf: (key: string) => number | undefined) {
    const lod = (s: Station) => { const [a, b] = fromSite(s, 0, PAD.d / 2); return Math.max(...[[s.x, s.z], [a, b]].map(([p, q]) => lodOf(chunkKey(Math.floor(p / CHUNK), Math.floor(q / CHUNK))) ?? 9)); };
    const all = stationsNear(x, z, 1000).map((s) => ({ s, lod: lod(s), d: Math.hypot(s.x - x, s.z - z) })).filter((q) => q.lod < 9).sort((a, b) => a.d - b.d), key = all.map((q) => q.s.id + ':' + q.lod).join(); if (key === this.key) return; this.key = key;
    this.near = all.map((q) => q.s); this.at = { x: Math.round(x), z: Math.round(z) }; const { at, ground: G } = this, M = new THREE.Matrix4(), H = (s: Station, a: number, b: number) => { const [p, q] = fromSite(s, a, b); return G.terrain(p, q); };
    for (const kind of ['fuel', 'repair'] as const) { const m = this.inst[kind], L = all.filter((q) => q.s.kind === kind).slice(0, MAX); L.forEach(({ s }, i) => {
      // the building leans with the ground, which is nearly level at every site
      const w = PAD.w - 2, l = H(s, -w, 12), r = H(s, w, 12), f = H(s, 0, 3), b = H(s, 0, 21), X = new THREE.Vector3(2 * w, r - l, 0).normalize(), Z = new THREE.Vector3(0, b - f, 18).normalize(), Y = Z.clone().cross(X).normalize(); M.makeBasis(X, Y, X.clone().cross(Y)); M.setPosition(0, (l + r + f + b) / 4 - (12 * (b - f)) / 18 + 0.05, 0);
      m.setMatrixAt(i, new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.x - at.x, 0, s.z - at.z).multiply(M)); }); m.count = L.length; m.visible = L.length > 0; m.instanceMatrix.needsUpdate = true; if (L.length) m.computeBoundingSphere(); }
    for (const p of this.pads.values()) { p.removeFromParent(); p.geometry.dispose(); } this.pads.clear();
    for (const { s, lod: l } of all) if (l === 0) { const m = new THREE.Mesh(this.pave(s), this.paving); m.position.set(s.x - at.x, 0, s.z - at.z); m.renderOrder = -1; m.receiveShadow = this.shadows; this.group.add(m); this.pads.set(s.id, m); }
    G.extra = all.filter((q) => q.lod === 0).flatMap(({ s }) => solids(s, G.terrain(...fromSite(s, 0, 12))));
  }
  place(ox: number, oz: number) { this.group.position.set(this.at.x - ox, 0, this.at.z - oz); }
  private pave(s: Station) {
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const patch = (x0: number, x1: number, z0: number, z1: number) => { const n = Math.ceil((x1 - x0) / 2), m = Math.ceil((z1 - z0) / 2), o = pos.length / 3; for (let j = -1; j <= m + 1; j++) for (let i = -1; i <= n + 1; i++) { const edge = i < 0 || j < 0 || i > n || j > m, a = x0 + ((x1 - x0) * Math.min(n, Math.max(0, i))) / n, b = z0 + ((z1 - z0) * Math.min(m, Math.max(0, j))) / m, [p, q] = fromSite(s, a, b), lit = Math.max(0, 1 - Math.hypot(a / 13, (b - (s.kind === 'fuel' ? PUMP_Z : 13)) / 10)), v = 0.19 + 0.025 * Math.sin(a * 1.7 + b * 2.3); pos.push(p - s.x, this.ground.terrain(p, q) + (edge ? -0.4 : 0.075), q - s.z); col.push(v, v, v * 1.02, lit * 1.6); }
      const w = n + 3; for (let j = 0; j < m + 2; j++) for (let i = 0; i < w - 1; i++) { const a = o + j * w + i; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } };
    patch(-PAD.w, PAD.w, 4, PAD.d); patch(6.5, 14, -0.6, 4.05); patch(-11, -4.5, -0.6, 4.05);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
  dispose() { for (const p of this.pads.values()) p.geometry.dispose(); for (const m of Object.values(this.inst)) { m.geometry.dispose(); m.dispose(); } this.mat.dispose(); this.paving.dispose(); this.map.dispose(); }
}
