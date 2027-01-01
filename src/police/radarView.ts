import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ground } from '../world/ground';
import { MIRROR } from '../world/pbr';
import { radarsNear } from './law';

const CAP = 16;
/** A grey post with a white box, two lenses and a yellow band; it looks towards +z, at the cars that come. */
function shape() {
  const c = (g: THREE.BufferGeometry, hex: number) => { const q = g.index ? g.toNonIndexed() : g, k = new THREE.Color(hex), n = q.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; }, box = (x: number, y: number, z: number, w: number, h: number, d: number, hex: number) => c(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex), lens = (x: number, y: number, r: number, hex: number) => c(new THREE.CylinderGeometry(r, r, 0.05, 14).rotateX(Math.PI / 2).translate(x, y, 0.3), hex);
  return mergeGeometries([c(new THREE.CylinderGeometry(0.07, 0.09, 3, 8).translate(0, 1.5, 0), 0x8d949a), box(0, 0.12, 0, 0.42, 0.24, 0.42, 0x9a9c98), box(0, 3.3, 0, 0.62, 0.78, 0.5, 0xe9ebe8), box(0, 3.72, 0.06, 0.72, 0.05, 0.72, 0x50565b), box(0, 3.02, 0.01, 0.64, 0.12, 0.5, 0xffc53a), box(0, 3.37, 0.255, 0.5, 0.46, 0.02, 0x23282c), lens(-0.11, 3.42, 0.11, 0x0c1420), lens(0.14, 3.42, 0.07, 0x5a0f12), lens(0.14, 3.24, 0.05, 0xdfe8ee)])!;
}
/** The speed cameras around the player. */
export class RadarView {
  mesh = new THREE.InstancedMesh(shape(), new THREE.MeshLambertMaterial({ vertexColors: true }), CAP); private t = 0; private M = new THREE.Matrix4(); private q = new THREE.Quaternion(); private one = new THREE.Vector3(1, 1, 1); private up = new THREE.Vector3(0, 1, 0);
  constructor(private ground: Pick<Ground, 'height' | 'get'>, cast: boolean) { this.mesh.castShadow = cast; this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false; this.mesh.layers.enable(MIRROR); }
  update(dt: number, x: number, z: number, ox: number, oz: number) {
    this.mesh.position.set(-ox, 0, -oz); this.t -= dt; if (this.t > 0) return; this.t = 0.5; let n = 0;
    for (const r of radarsNear(x, z, 420)) { if (n >= CAP) break; const rx = Math.sin(r.h), rz = -Math.cos(r.h), e = r.hw + 0.9, X = r.x - rz * e, Z = r.z + rx * e; if (!this.ground.get(Math.floor(X / 500), Math.floor(Z / 500))) continue; this.mesh.setMatrixAt(n++, this.M.compose(new THREE.Vector3(X, this.ground.height(X, Z, Infinity), Z), this.q.setFromAxisAngle(this.up, -r.h), this.one)); }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
