import * as THREE from 'three';
import { AROUND, MIRROR, SURF } from '../world/pbr';
import type { Tier } from './tiers';

/** The wet road's mirror: the street once more, small, seen from below the road. It lies in the plane of the road at the car, also on a slope. */
export class RoadMirror {
  rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); cam = new THREE.PerspectiveCamera(); private n = new THREE.Vector3(0, 1, 0); private p = new THREE.Vector3(); private k = 0;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private look = new THREE.Vector3(); private plane = new THREE.Plane(); private clip = new THREE.Vector4(); private q = new THREE.Vector4(); private M = new THREE.Matrix4(); private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1); private t = 0;
  constructor() { this.cam.layers.set(MIRROR); this.rt.texture.wrapS = this.rt.texture.wrapT = THREE.MirroredRepeatWrapping; }
  /** `at` a point on the road at the car, `up` across it; both in scene space. */
  render(R: THREE.WebGLRenderer, scene: THREE.Scene, main: THREE.PerspectiveCamera, at: THREE.Vector3, up: THREE.Vector3, wet: number, T: Tier) {
    if (!T.mirror || wet < 0.03) { SURF.uMirK.value = 0; this.k = 0; return; }
    this.n.lerp(up, this.k ? 0.12 : 1).normalize(); this.p.copy(at); const n = this.n, c = this.cam; this.b.copy(main.position).sub(this.p); if (this.b.dot(n) < 0.15) { SURF.uMirK.value = 0; return; } this.k = 1;
    if (this.t++ % T.mirrorEvery) return; const sz = R.getDrawingBufferSize(new THREE.Vector2()), w = Math.ceil(sz.x * T.mirror), h = Math.ceil(sz.y * T.mirror); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    // the camera and what it looks at, both mirrored
    this.a.copy(main.position).addScaledVector(n, -2 * this.b.dot(n)); main.getWorldDirection(this.look).add(main.position); this.look.addScaledVector(n, -2 * this.b.copy(this.look).sub(this.p).dot(n)); c.position.copy(this.a); c.up.set(0, 1, 0).applyQuaternion(main.quaternion).reflect(n); c.lookAt(this.look);
    c.near = main.near; c.far = Math.min(main.far, 700); c.projectionMatrix.copy(main.projectionMatrix); c.updateMatrixWorld();
    SURF.uMirM.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); SURF.uMirP.value.set(n.x, n.y, n.z, -n.dot(this.p));
    // nothing below the road may show: the near plane is tilted into the road (Lengyel)
    this.plane.setFromNormalAndCoplanarPoint(n, this.p).applyMatrix4(c.matrixWorldInverse); const P = c.projectionMatrix, e = P.elements; this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant); this.q.set((Math.sign(this.clip.x) + e[8]) / e[0], (Math.sign(this.clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); this.clip.multiplyScalar(2 / this.clip.dot(this.q)); e[2] = this.clip.x; e[6] = this.clip.y; e[10] = this.clip.z + 1 - 0.003; e[14] = this.clip.w; c.projectionMatrixInverse.copy(this.M.copy(P).invert());
    const s = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.setRenderTarget(this.rt); R.clear(); R.render(scene, c); R.shadowMap.autoUpdate = s; SURF.uMir.value = this.rt.texture; SURF.uMirK.value = 1;
  }
  dispose() { SURF.uMirK.value = 0; SURF.uMir.value = null; this.rt.dispose(); }
}

/** What stands around the car, in HDR: paint, chrome and glass take their reflections from it. One side is drawn at a time into a second cube, and the two change places when it is complete. */
export class Surround {
  private rt: THREE.WebGLCubeRenderTarget[]; private cube: THREE.CubeCamera; private side = 0; private t = 0; private size = 0; private at = new THREE.Vector3();
  constructor() { this.rt = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })); this.cube = new THREE.CubeCamera(1.2, 900, this.rt[0]); this.cube.coordinateSystem = THREE.WebGLCoordinateSystem; this.cube.updateCoordinateSystem(); for (const c of this.cube.children) c.layers.set(AROUND); }
  render(R: THREE.WebGLRenderer, scene: THREE.Scene, x: number, y: number, z: number, T: Tier) {
    if (!T.cube) { SURF.uEnvK.value = 0; return; } const first = !SURF.uEnvK.value; if (this.size !== T.cube) { this.size = T.cube; this.side = 0; } if (!first && this.t++ % T.cubeEvery) return; const s = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false;
    do {
      if (this.side === 0) { this.at.set(x, y + 1.3, z); if (this.rt[1].width !== this.size) this.rt[1].setSize(this.size, this.size); } this.cube.position.copy(this.at); this.cube.updateMatrixWorld(true); const b = this.rt[1]; b.texture.generateMipmaps = this.side === 5; R.setRenderTarget(b, this.side); R.clear(); R.render(scene, this.cube.children[this.side] as THREE.PerspectiveCamera);
      if (++this.side === 6) { this.side = 0; this.rt.reverse(); SURF.uEnvC.value = this.rt[0].texture; SURF.uEnvK.value = 1; }
    } while (first && this.side); R.shadowMap.autoUpdate = s;
  }
  dispose() { SURF.uEnvK.value = 0; SURF.uEnvC.value = null; for (const t of this.rt) t.dispose(); }
}
