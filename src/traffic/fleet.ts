import * as THREE from 'three';
import { carParts, glossMaterial, type RealKind, shadowBlob } from '../vehicle/carModel';
import { ENV, lampsOn } from '../world/daytime';
import { MIRROR } from '../world/pbr';

/** What the renderer needs to know about one car. Positions are scene space. */
export interface Pose { kind: number; x: number; y: number; z: number; yaw: number; pitch: number; spin: number; steer: number; color: THREE.Color; brake: boolean; taxi: boolean; /** indicator burning now, right positive */ blink: -1 | 0 | 1; /** parked: no lamps, and the full model only from close by */ off?: boolean; /** a roadside car: where it is listed */ lot?: { cx: number; cz: number; parked: Float32Array }; at?: number }
export const KINDS: RealKind[] = ['lada', 'camry', 'lc200', 'q3', 'veloster', 'macan'];
export const FAR_KINDS = KINDS.map((k) => (k + '-far') as RealKind);
const CAP = 60, NEAR = 38, NEAR_OFF = 16, /** parked cars beyond this are a few boxes */ SHAPE = 85, SHAPES = 500;
/** A car as seen from a hundred metres: body in its own colour, dark glass and wheels. 36 triangles. */
function shape() {
  const P: number[] = [], N: number[] = [], C: number[] = [], box = (w: number, y0: number, y1: number, z0: number, z1: number, c: number, in0 = 0, top = c) => { const X = w / 2, x = X - in0, a = z0 + in0 * 2.2, b = z1 - in0 * 1.6; const f = (q: number[][], n: number[], k: number) => { for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...q[i]); N.push(...n); C.push(k, k, k, 1); } };
    f([[-X, y0, z0], [-x, y1, a], [x, y1, a], [X, y0, z0]], [0, 0.3, -0.95], c); f([[X, y0, z1], [x, y1, b], [-x, y1, b], [-X, y0, z1]], [0, 0.3, 0.95], c); f([[X, y0, z0], [x, y1, a], [x, y1, b], [X, y0, z1]], [0.97, 0.2, 0], c); f([[-X, y0, z1], [-x, y1, b], [-x, y1, a], [-X, y0, z0]], [-0.97, 0.2, 0], c); f([[-x, y1, a], [-x, y1, b], [x, y1, b], [x, y1, a]], [0, 1, 0], top); };
  box(1.7, 0.02, 0.4, -1.75, 1.75, 0.03); box(1.82, 0.3, 0.92, -2.25, 2.25, 1); box(1.66, 0.92, 1.44, -1.05, 1.75, 0.05, 0.2, 1);
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); return b;
}

/** All meshes in one buffer, so a parked wheel or a tail lamp is not its own draw call. */
function merge(list: { g: THREE.BufferGeometry; m?: THREE.Matrix4; tint?: number[] }[]) {
  let nv = 0, ni = 0; for (const { g } of list) { nv += g.getAttribute('position').count; ni += g.index?.count ?? g.getAttribute('position').count; } const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 4), I = new Uint32Array(ni), v = new THREE.Vector3(); let o = 0, q = 0;
  for (const { g, m, tint } of list) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color'), flip = m ? m.determinant() < 0 : false, R = m && new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); v.toArray(P, (o + i) * 3); v.fromBufferAttribute(n, i); if (R) v.applyMatrix3(R); v.normalize().toArray(N, (o + i) * 3); for (let k = 0; k < 4; k++) C[(o + i) * 4 + k] = c.getComponent(i, k) * (tint ? tint[k] : 1); }
    const x = g.index, cnt = x?.count ?? p.count, at = (i: number) => o + (x ? x.getX(i) : i); for (let i = 0; i < cnt; i += 3) { I[q + i] = at(i); I[q + i + 1] = at(i + (flip ? 2 : 1)); I[q + i + 2] = at(i + (flip ? 1 : 2)); } o += p.count; q += cnt;
  }
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(P, 3)); b.setAttribute('normal', new THREE.BufferAttribute(N, 3)); b.setAttribute('color', new THREE.BufferAttribute(C, 4)); b.setIndex(new THREE.BufferAttribute(I, 1)); return b;
}
interface Set3 { paint: THREE.InstancedMesh; rest: THREE.InstancedMesh; wheel: THREE.InstancedMesh | null; wheels: THREE.Matrix4[]; at: THREE.Vector3[]; len: number; n: number }

/** Draws every traffic car with a handful of instanced meshes: two or three calls per kind, however many cars there are. */
export class Fleet {
  group = new THREE.Group(); private near: (Set3 | null)[] = KINDS.map(() => null); private far: (Set3 | null)[] = KINDS.map(() => null); private paint = glossMaterial(0xffffff, 0.09, 150); private trim = glossMaterial(0xffffff, 0.1, 110);
  private shapes: THREE.InstancedMesh; private blob: THREE.InstancedMesh; private pool: THREE.InstancedMesh; private sign: THREE.InstancedMesh; private dots: THREE.Points; private dotMat: THREE.ShaderMaterial; private M = new THREE.Matrix4(); private M2 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private v = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1); private sph = new THREE.Sphere(new THREE.Vector3(), 3.4); private fr = new THREE.Frustum();
  constructor(private cast: boolean, glow: THREE.ShaderMaterial) {
    const flat = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => { const i = new THREE.InstancedMesh(g, m, CAP); i.frustumCulled = false; i.layers.enable(MIRROR); i.renderOrder = order; i.count = 0; this.group.add(i); return i; };
    this.shapes = new THREE.InstancedMesh(shape(), this.paint, SHAPES); this.shapes.frustumCulled = false; this.shapes.layers.enable(MIRROR); this.shapes.count = 0; this.shapes.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(this.shapes);
    this.blob = flat(new THREE.PlaneGeometry(2.75, 5.5).rotateX(-Math.PI / 2).translate(0, 0.03, 0), new THREE.MeshBasicMaterial({ map: shadowBlob(), transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 }), -1);
    this.blob.layers.set(0); const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!, d = g.createImageData(64, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const f = 1 - y / 127, w = 0.16 + f * 0.62, s = (x / 31.5 - 1) / w, a = Math.exp(-s * s * 2.2) * Math.min(1, f * 7) * (1 - f) ** 1.3 * Math.max(0, 1 - (x / 31.5 - 1) ** 4), i = (y * 64 + x) * 4; d.data[i] = 255 * a; d.data[i + 1] = 232 * a; d.data[i + 2] = 190 * a; d.data[i + 3] = 255; } g.putImageData(d, 0, 0);
    this.pool = flat(new THREE.PlaneGeometry(9, 24).rotateX(-Math.PI / 2).translate(0, 0.1, -14), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, opacity: 0.3, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -14 }), 4);
    this.pool.layers.set(0); this.sign = flat(new THREE.CapsuleGeometry(0.06, 0.34, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 1.4).translate(0, 1.62, 0.3), new THREE.MeshBasicMaterial({ color: 0xffc928 }), 0);
    const n = 27 * 4, b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); b.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); this.dotMat = glow.clone(); this.dotMat.uniforms.uNight = { value: 1 }; this.dotMat.uniforms.uH = glow.uniforms.uH; this.dotMat.uniforms.uFog = glow.uniforms.uFog; this.dotMat.uniforms.uHaze = glow.uniforms.uHaze; this.dotMat.uniforms.uHalo = glow.uniforms.uHalo; this.dots = new THREE.Points(b, this.dotMat); this.dots.frustumCulled = false; this.dots.layers.enable(MIRROR); this.dots.renderOrder = 7; this.group.add(this.dots);
  }
  /** Lamps drawn last, in scene space: position and colour. */
  eachLamp(f: (x: number, y: number, z: number, r: number, g: number, b: number) => void) { const { position: p, tint: t } = this.dots.geometry.attributes, n = this.dots.visible ? this.dots.geometry.drawRange.count : 0; for (let i = 0; i < n; i++) f(p.getX(i), p.getY(i), p.getZ(i), t.getX(i), t.getY(i), t.getZ(i)); }
  /** Kinds whose meshes have arrived. */
  ready(k: number) { return !!(this.near[k] ??= this.make(KINDS[k], false)) && !!(this.far[k] ??= this.make(FAR_KINDS[k], true)); }
  private make(name: RealKind, far: boolean): Set3 | null {
    const p = carParts(name); if (!p) return null; const at = p.wheels.flatMap(([x, y, z]) => [[-x, y, z], [x, y, z]]).map(([x, y, z]) => new THREE.Vector3(x, y, z)), wheels = at.map((a) => new THREE.Matrix4().makeScale(Math.sign(a.x) * p.wheelScale, p.wheelScale, p.wheelScale).setPosition(a));
    const list: Parameters<typeof merge>[0] = [{ g: p.trim }]; if (p.tail) list.push({ g: p.tail, tint: [0.34, 0.012, 0.01, 1] }); if (far) for (const m of wheels) list.push({ g: p.wheel, m }); else for (const m of p.plates) list.push({ g: p.plate, m });
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const i = new THREE.InstancedMesh(g, m, n); i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.frustumCulled = false; i.layers.enable(MIRROR); i.count = 0; this.group.add(i); return i; };
    // mirrored wheels need their own winding, so one merged pair per axle side is made: left and right wheels share a mesh turned by 180 degrees
    const s: Set3 = { paint: inst(p.paint, this.paint, CAP), rest: inst(merge(list), this.trim, CAP), wheel: far ? null : inst(p.wheel, this.trim, CAP * 4), wheels, at, len: p.len, n: 0 }; s.paint.castShadow = this.cast && !far; return s;
  }
  draw(cars: Pose[], cam: THREE.Camera) {
    this.fr.setFromProjectionMatrix(this.M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const s of [...this.near, ...this.far]) if (s) s.n = 0; let nf = 0, nb = 0, np = 0, ns = 0, nd = 0; const dark = ENV.uNight.value, night = lampsOn() ? 0.45 + 0.55 * dark : 0, dp = this.dots.geometry.getAttribute('position') as THREE.BufferAttribute, dt = this.dots.geometry.getAttribute('tint') as THREE.BufferAttribute;
    const lamps = (p: Pose, z0: number, z1: number, front: boolean) => { const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw), cx = cam.position.x - p.x, cz = cam.position.z - p.z, l = Math.hypot(cx, cz) || 1, face = (cx * fx + cz * fz) / l, ahead = face > 0; const k = Math.min(1, Math.abs(face) * 1.6), zz = ahead ? z0 - 0.06 : z1 + 0.06, y = p.y + (ahead ? 0.68 : 0.82) + zz * -Math.sin(p.pitch);
      if (p.blink) { const s = p.blink * 0.8; dp.setXYZ(nd, p.x - fx * zz - fz * s, y, p.z - fz * zz + fx * s); dt.setXYZW(nd++, 1.5 * k, 0.55 * k, 0.03, 0.7); }
      if ((ahead && (!front || !night)) || (!ahead && !night && !p.brake)) return; for (const s of [-0.66, 0.66]) { dp.setXYZ(nd, p.x - fx * zz - fz * s, y, p.z - fz * zz + fx * s); if (ahead) dt.setXYZW(nd, 1.1 * k * night, 1.05 * k * night, 0.92 * k * night, 1.25); else { const r = (p.brake ? 1.25 : 0.55 * night) * k; dt.setXYZW(nd, r, r * 0.06, r * 0.035, p.brake ? 0.85 : 0.6); } nd++; } };
    for (const c of cars) {
      this.sph.center.set(c.x, c.y + 0.7, c.z); const seen = this.fr.intersectsSphere(this.sph), d = Math.hypot(c.x - cam.position.x, c.z - cam.position.z); this.M.compose(this.v.set(c.x, c.y, c.z), this.q.setFromEuler(this.e.set(c.pitch, -c.yaw, 0)), this.one);
      if (!c.off && night && d < 170 && np < CAP) this.pool.setMatrixAt(np++, this.M); if (!seen) continue; if (c.off && d > SHAPE) { if (nf < SHAPES) { this.shapes.setMatrixAt(nf, this.M); this.shapes.setColorAt(nf++, c.color); } continue; } const L = (d < (c.off ? NEAR_OFF : NEAR) ? this.near : this.far)[c.kind]; if (!L || L.n >= CAP) continue; const i = L.n++; L.paint.setMatrixAt(i, this.M); L.paint.setColorAt(i, c.color); L.rest.setMatrixAt(i, this.M);
      if (L.wheel) for (let w = 0; w < 4; w++) { const a = L.at[w], k = Math.abs(L.wheels[w].elements[0]), right = a.x > 0; this.M2.compose(a, this.q.setFromEuler(this.e.set(right ? -c.spin : c.spin, (w < 2 ? -c.steer : 0) + (right ? 0 : Math.PI), 0)), this.v.set(k, k, k)); L.wheel.setMatrixAt(i * 4 + w, this.M2.premultiply(this.M)); }
      if (d < 200 && nb < CAP) this.blob.setMatrixAt(nb++, this.M); if (c.taxi && d < 160) this.sign.setMatrixAt(ns++, this.M); if (!c.off) lamps(c, -L.len / 2, L.len / 2, true);
    }
    const put = (m: THREE.InstancedMesh, n: number) => { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }; for (const s of [...this.near, ...this.far]) if (s) { put(s.paint, s.n); if (s.n && s.paint.instanceColor) s.paint.instanceColor.needsUpdate = true; put(s.rest, s.n); if (s.wheel) put(s.wheel, s.n * 4); }
    put(this.shapes, nf); if (nf) this.shapes.instanceColor!.needsUpdate = true; put(this.blob, nb); put(this.pool, np); (this.pool.material as THREE.MeshBasicMaterial).opacity = 0.34 * dark; put(this.sign, ns); this.dots.geometry.setDrawRange(0, nd); this.dots.visible = nd > 0; dp.needsUpdate = dt.needsUpdate = true;
  }
  dispose() { this.group.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); }); for (const s of [...this.near, ...this.far]) s?.rest.geometry.dispose(); this.shapes.geometry.dispose(); for (const m of [this.blob, this.pool, this.sign]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } (this.dots.geometry).dispose(); this.dotMat.dispose(); this.paint.dispose(); this.trim.dispose(); }
}
