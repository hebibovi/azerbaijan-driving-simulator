import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Ring = [number, number][];
/** Loft closed half-rings (x>=0, bottom to top) mirrored, along z stations. */
function loft(st: { z: number; r: Ring }[], crease = 0.95) {
  const pos: number[] = [], full = st.map(({ z, r }) => [...r.map(([x, y]) => [x, y, z]), ...[...r].reverse().map(([x, y]) => [-x, y, z])]), m = full[0].length;
  const tri = (a: number[], b: number[], c: number[]) => pos.push(...a, ...b, ...c);
  for (let i = 0; i < full.length - 1; i++) for (let k = 0; k < m; k++) { const a = full[i][k], b = full[i][(k + 1) % m], c = full[i + 1][k], d = full[i + 1][(k + 1) % m]; tri(a, b, c); tri(b, d, c); }
  for (const [f, s] of [[full[0], 1], [full[full.length - 1], -1]] as const) for (let k = 1; k < m - 1; k++) s > 0 ? tri(f[0], f[k + 1], f[k]) : tri(f[0], f[k], f[k + 1]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return toCreasedNormals(g, crease);
}
const paintG = (g: THREE.BufferGeometry, c: number, w = 1) => { const q = g.index ? g.toNonIndexed() : g, n = q.getAttribute('position').count, C = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([C.r * w, C.g * w, C.b * w], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** One generic sedan; front is -z. All static trim is merged so a car costs 2 draws + wheels. */
function shapes() {
  const S = (z: number, w: number, yb: number, ys: number, yt: number, tw = 0.8) => ({ z, r: [[w * 0.86, yb], [w * 0.98, yb + 0.1], [w, (yb + ys) / 2 + 0.05], [w * 0.97, ys], [w * tw, yt], [w * 0.3, yt + 0.025]] as Ring });
  const body = loft([S(-2.27, 0.7, 0.3, 0.52, 0.6), S(-2.18, 0.83, 0.22, 0.6, 0.68), S(-1.8, 0.9, 0.2, 0.68, 0.79), S(-1, 0.92, 0.2, 0.78, 0.9), S(-0.7, 0.92, 0.2, 0.82, 0.94), S(0.4, 0.92, 0.2, 0.86, 0.95), S(1.4, 0.92, 0.2, 0.88, 0.97), S(1.75, 0.91, 0.22, 0.88, 1.0), S(2.12, 0.86, 0.28, 0.82, 0.98), S(2.24, 0.78, 0.36, 0.72, 0.9)]);
  const C = (z: number, w0: number, y0: number, w1: number, y1: number) => ({ z, r: [[w0, y0], [(w0 + w1) / 2 + 0.03, (y0 + y1) / 2], [w1, y1 - 0.04], [w1 * 0.85, y1], [w1 * 0.3, y1 + 0.015]] as Ring });
  const glass = loft([C(-0.98, 0.72, 0.88, 0.7, 0.92), C(-0.2, 0.8, 0.9, 0.62, 1.37), C(0.35, 0.8, 0.9, 0.62, 1.42), C(0.95, 0.8, 0.92, 0.6, 1.38), C(1.72, 0.7, 0.95, 0.64, 1.01)], 0.7);
  const roof = loft([{ z: -0.22, r: [[0.6, 1.36], [0.56, 1.4], [0.25, 1.405]] as Ring }, { z: 0.35, r: [[0.63, 1.4], [0.56, 1.45], [0.25, 1.46]] as Ring }, { z: 0.98, r: [[0.6, 1.36], [0.54, 1.405], [0.25, 1.41]] as Ring }]);
  const pillars: THREE.BufferGeometry[] = [];
  const bar = (a: number[], b: number[], t: number) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.BoxGeometry(t, 0.045, d.length()); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return g; };
  for (const s of [-1, 1]) pillars.push(bar([0.75 * s, 0.9, -0.98], [0.62 * s, 1.38, -0.18], 0.06), bar([0.82 * s, 0.9, 0.38], [0.645 * s, 1.41, 0.4], 0.08), bar([0.61 * s, 1.37, 0.95], [0.72 * s, 0.98, 1.72], 0.13), box(0.2, 0.12, 0.1, 0.98 * s, 0.98, -0.62));
  const trim: THREE.BufferGeometry[] = [paintG(glass, 0x141b22)];
  for (const s of [-1, 1]) for (const z of [-1.38, 1.36]) trim.push(paintG(new THREE.CylinderGeometry(0.385, 0.385, 0.05, 16).rotateZ(Math.PI / 2).translate(0.885 * s, 0.34, z), 0x08090a));
  trim.push(paintG(box(1.5, 0.12, 0.06, 0, 0.36, -2.25), 0x15171a), paintG(box(0.9, 0.1, 0.05, 0, 0.54, -2.26), 0x101214), paintG(box(1.62, 0.1, 3.9, 0, 0.2, 0), 0x0c0d0f), paintG(box(0.52, 0.12, 0.03, 0, 0.66, 2.25), 0xe8e8e8), paintG(box(0.52, 0.11, 0.03, 0, 0.42, -2.285), 0xe8e8e8), paintG(box(1.5, 0.12, 0.05, 0, 0.42, 2.2), 0x15171a));
  for (const s of [-1, 1]) trim.push(paintG(box(0.38, 0.12, 0.2, 0.55 * s, 0.58, -2.2), 0xf6f8ff, 1.6));
  const lights = mergeGeometries([paintG(box(0.4, 0.13, 0.12, 0.56, 0.74, 2.2), 0xffffff), paintG(box(0.4, 0.13, 0.12, -0.56, 0.74, 2.2), 0xffffff)])!;
  const w: THREE.BufferGeometry[] = [paintG(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 18).rotateZ(Math.PI / 2), 0x1c1d1f), paintG(new THREE.CylinderGeometry(0.21, 0.21, 0.24, 14).rotateZ(Math.PI / 2), 0x8f959b)];
  for (let i = 0; i < 5; i++) w.push(paintG(box(0.255, 0.05, 0.19, 0, 0, 0.1).rotateX((i * Math.PI * 2) / 5), 0xc4c9ce));
  return { paint: mergeGeometries([body, roof, ...pillars].map((g) => paintG(g, 0xffffff)))!, trim: mergeGeometries(trim)!, lights, wheel: mergeGeometries(w)! };
}
let S: ReturnType<typeof shapes> | null = null, env: THREE.CubeTexture | null = null, shadowTex: THREE.Texture | null = null;
function envMap() {
  if (env) return env; const f = (kind: number) => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!; if (kind === 2) g.fillStyle = '#6f9bd0'; else if (kind === 3) g.fillStyle = '#4c4a46'; else { const l = g.createLinearGradient(0, 0, 0, 32); l.addColorStop(0, '#7ea6d6'); l.addColorStop(0.47, '#dfe8ee'); l.addColorStop(0.5, '#6d685f'); l.addColorStop(1, '#4c4a46'); g.fillStyle = l; } g.fillRect(0, 0, 32, 32); return c; };
  env = new THREE.CubeTexture([0, 1, 2, 3, 4, 5].map(f)); env.colorSpace = THREE.SRGBColorSpace; env.needsUpdate = true; return env;
}
function blob() { if (shadowTex) return shadowTex; const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!; g.filter = 'blur(7px)'; g.fillStyle = '#000'; g.fillRect(12, 12, 40, 104); shadowTex = new THREE.CanvasTexture(c); return shadowTex; }

export class CarModel {
  root = new THREE.Group(); body = new THREE.Group(); private wheels: THREE.Mesh[] = []; private tail: THREE.MeshBasicMaterial; paint: THREE.MeshPhongMaterial; shadow: THREE.Mesh;
  constructor(color: number, cast: boolean) {
    S ??= shapes(); this.paint = new THREE.MeshPhongMaterial({ color, envMap: envMap(), reflectivity: 0.32, specular: 0x777777, shininess: 90 }); this.tail = new THREE.MeshBasicMaterial({ color: 0x8c0f0c });
    const a = new THREE.Mesh(S.paint, this.paint), b = new THREE.Mesh(S.trim, new THREE.MeshPhongMaterial({ vertexColors: true, envMap: envMap(), reflectivity: 0.35, shininess: 60 })), c = new THREE.Mesh(S.lights, this.tail); a.castShadow = cast; this.body.add(a, b, c); this.root.add(this.body);
    const wm = new THREE.MeshLambertMaterial({ vertexColors: true }); for (const [x, z] of [[-0.83, -1.38], [0.83, -1.38], [-0.83, 1.36], [0.83, 1.36]]) { const w = new THREE.Mesh(S.wheel, wm); w.position.set(x, 0.33, z); w.rotation.order = 'YXZ'; w.castShadow = cast; this.wheels.push(w); this.root.add(w); }
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 5.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 })); this.shadow.position.y = 0.03; this.shadow.renderOrder = -1; this.root.add(this.shadow); this.root.rotation.order = 'YXZ';
  }
  pose(yaw: number, pitch: number, roll: number, bounce: number, steer: number, spin: number, braking: boolean) {
    this.root.rotation.set(pitch, -yaw, -roll); this.body.position.y = bounce; this.wheels.forEach((w, i) => w.rotation.set(-spin, i < 2 ? -steer : 0, 0)); this.tail.color.setHex(braking ? 0xff2a1a : 0x8c0f0c);
  }
}
