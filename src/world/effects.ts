import * as THREE from 'three';
import { ENV, FOG } from './daytime';

const PUFFS = 90, MARKS = 700;
/** Tyre smoke and skid marks, one draw call each. Positions are kept relative to `base`, which moves with the scene origin. */
export class Effects {
  group = new THREE.Group(); private smoke: THREE.Points; private mat: THREE.ShaderMaterial; private life = new Float32Array(PUFFS); private vel = new Float32Array(PUFFS * 3); private pi = 0; private emit = 0; private alive = 0;
  private marks: THREE.Mesh; private mi = 0; private used = 0; private last: (number[] | null)[] = [null, null]; private base = { x: 0, z: 0 };
  constructor() {
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PUFFS * 3), 3).setUsage(THREE.DynamicDrawUsage)); b.setAttribute('age', new THREE.BufferAttribute(new Float32Array(PUFFS).fill(1), 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 720 }, uNight: ENV.uNight, uFog: { value: FOG } },
      vertexShader: 'attribute float age;uniform float uH;varying float vA;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vA=age;gl_Position=projectionMatrix*p;gl_PointSize=age>=1.?0.:clamp((.5+age*2.6)*uH/max(-p.z,1.),1.,240.);}',
      fragmentShader: 'uniform float uNight;uniform vec3 uFog;varying float vA;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.1,d)*(1.-vA)*(1.-vA)*.3*min(1.,vA*12.);if(a<.004)discard;gl_FragColor=vec4(mix(vec3(.8,.81,.83),uFog*1.6+.03,uNight),a);\n#include <colorspace_fragment>\n}' });
    this.smoke = new THREE.Points(b, this.mat); this.smoke.frustumCulled = false; this.smoke.renderOrder = 8; this.smoke.visible = false;
    const m = new THREE.BufferGeometry(), idx = new Uint16Array(MARKS * 6); for (let i = 0; i < MARKS; i++) idx.set([0, 2, 1, 1, 2, 3].map((k) => i * 4 + k), i * 6); m.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MARKS * 12), 3).setUsage(THREE.DynamicDrawUsage)); m.setIndex(new THREE.BufferAttribute(idx, 1)); m.setDrawRange(0, 0);
    this.marks = new THREE.Mesh(m, new THREE.MeshBasicMaterial({ color: 0x08090a, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -10 })); this.marks.frustumCulled = false; this.marks.renderOrder = -1.2; this.group.add(this.marks, this.smoke);
  }
  setSize(h: number) { this.mat.uniforms.uH.value = h; }
  origin(x: number, z: number) { this.group.position.set(this.base.x - x, 0, this.base.z - z); }
  /** Forget everything, for example after the car was moved. */
  clear(x: number, z: number) { this.base = { x: Math.round(x), z: Math.round(z) }; this.life.fill(0); this.used = this.mi = 0; this.last = [null, null]; this.marks.geometry.setDrawRange(0, 0); this.smoke.geometry.getAttribute('age').array.fill(1); this.smoke.geometry.getAttribute('age').needsUpdate = true; this.alive = 0; }
  /** `wheels` are world positions of the two rear tyre contacts; `amount` 0..1 is how hard they slide. */
  update(dt: number, wheels: [number, number, number][], amount: number, road: boolean, yaw: number) {
    const P = this.smoke.geometry.getAttribute('position') as THREE.BufferAttribute, A = this.smoke.geometry.getAttribute('age') as THREE.BufferAttribute, on = amount > 0.05;
    if (on) { this.emit += dt * (14 + 40 * amount); while (this.emit > 1) { this.emit--; const [x, y, z] = wheels[this.pi & 1], i = this.pi++ % PUFFS; P.setXYZ(i, x - this.base.x, y + 0.2, z - this.base.z); this.life[i] = 1; this.vel.set([(Math.random() - 0.5) * 1.6, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 1.6], i * 3); } this.alive = 1.5; }
    if (this.alive > 0) { this.alive -= dt; for (let i = 0; i < PUFFS; i++) if (this.life[i] > 0) { this.life[i] = Math.max(0, this.life[i] - dt / 1.4); P.setXYZ(i, P.getX(i) + this.vel[i * 3] * dt, P.getY(i) + this.vel[i * 3 + 1] * dt, P.getZ(i) + this.vel[i * 3 + 2] * dt); } for (let i = 0; i < PUFFS; i++) A.setX(i, 1 - this.life[i]); P.needsUpdate = A.needsUpdate = true; } this.smoke.visible = this.alive > 0;
    if (!on || !road) { this.last = [null, null]; return; } const M = this.marks.geometry.getAttribute('position') as THREE.BufferAttribute, cx = Math.cos(yaw) * 0.1, cz = Math.sin(yaw) * 0.1;
    wheels.forEach(([wx, wy, wz], k) => { const x = wx - this.base.x, y = wy + 0.03, z = wz - this.base.z, l = this.last[k]; if (!l) { this.last[k] = [x, y, z, x - cx, y, z - cz, x + cx, y, z + cz]; return; } const dx = x - l[0], dz = z - l[2], d = Math.hypot(dx, dz); if (d < 0.35) return; if (d > 6) { this.last[k] = null; return; }
      const n = [x, y, z, x - cx, y, z - cz, x + cx, y, z + cz], i = (this.mi++ % MARKS) * 4; [[l[3], l[4], l[5]], [l[6], l[7], l[8]], [n[3], n[4], n[5]], [n[6], n[7], n[8]]].forEach((p, j) => M.setXYZ(i + j, p[0], p[1], p[2])); this.last[k] = n; this.used = Math.min(MARKS, this.used + 1); this.marks.geometry.setDrawRange(0, this.used * 6); M.needsUpdate = true; });
  }
  dispose() { for (const o of [this.smoke, this.marks]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }
}
