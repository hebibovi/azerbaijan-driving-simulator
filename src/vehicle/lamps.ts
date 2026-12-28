import * as THREE from 'three';
import type { Signals } from './signals';

/** Where a car's lamps are, in its own space (front is -z): the right-hand lamp of each pair. */
export interface LampSpots { front: THREE.Vector3; rear: THREE.Vector3; turnF: THREE.Vector3; turnR: THREE.Vector3; /** the left headlamp is smashed */ dead?: boolean }
/** Windscreen as a flat pane: the middle of its lower edge, the way up, and its length. */
export interface Pane { at: THREE.Vector3; up: THREE.Vector3; len: number }

const MAX = 12;
/** All lamps of the player's car in one draw call, and none when nothing burns. Unlike the traffic's glow it covers what is behind it, so amber stays amber on a white car at noon. */
export class PlayerLamps {
  points: THREE.Points; private mat: THREE.ShaderMaterial; private n = 0;
  constructor(uH: THREE.IUniform, uFog: THREE.IUniform) {
    const b = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['tint', 4]] as const) b.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MAX * s), s).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uH, uFog },
      vertexShader: 'attribute vec4 tint;uniform float uH;varying vec4 vC;varying float vD;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vD=-p.z;vC=tint;gl_Position=projectionMatrix*p;gl_Position.z-=.0006*gl_Position.w;gl_PointSize=clamp(tint.a*uH/max(vD,1.),2.,100.);}',
      fragmentShader: 'uniform float uFog;varying vec4 vC;varying float vD;void main(){float d=length(gl_PointCoord-.5)*2.;float a=max(0.,1.-d),c=smoothstep(.62,1.,a),g=a*a*.55+c;gl_FragColor=vec4(vC.rgb*g+c*.25*vC.rgb.r,c)*exp(-vD*uFog*.7);\n#include <colorspace_fragment>\n}' });
    this.points = new THREE.Points(b, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 7; this.points.visible = false;
  }
  private add(p: THREE.Vector3, side: number, r: number, g: number, b: number, size: number) { const G = this.points.geometry; (G.getAttribute('position') as THREE.BufferAttribute).setXYZ(this.n, p.x * side, p.y, p.z); (G.getAttribute('tint') as THREE.BufferAttribute).setXYZW(this.n++, r, g, b, size); }
  /** `night` 0..1 makes the glow of the lamps wider. */
  update(at: LampSpots, s: Signals, night: number, brake: boolean, reverse: boolean) {
    this.n = 0; const wide = 0.42 + 0.38 * night;
    for (const k of [-1, 1]) {
      if (s.lit && !(at.dead && k < 0)) { const h = s.beam ? 1.35 : 0.95; this.add(at.front, k, h, h * 0.96, h * 0.86, wide * (s.beam ? 1.35 : 1)); }
      if (brake) this.add(at.rear, k, 1.1, 0.05, 0.03, 0.46); else if (s.lit) this.add(at.rear, k, 0.5, 0.025, 0.015, 0.36);
      if (k < 0 ? s.left : s.right) { this.add(at.turnF, k, 1.25, 0.42, 0.02, 0.42); this.add(at.turnR, k, 1.25, 0.42, 0.02, 0.42); }
      if (reverse) this.add(new THREE.Vector3(at.rear.x * 0.74, at.rear.y - 0.05, at.rear.z), k, 0.8, 0.8, 0.78, 0.22);
    }
    const G = this.points.geometry; this.points.visible = this.n > 0; G.setDrawRange(0, this.n); G.getAttribute('position').needsUpdate = G.getAttribute('tint').needsUpdate = true;
  }
  dispose() { this.points.removeFromParent(); this.points.geometry.dispose(); this.mat.dispose(); }
}

/** Two blades sweeping side by side over a flat pane. Only drawn while they move. */
export class Wipers {
  group = new THREE.Group(); private arms: THREE.Mesh[] = []; private geo: THREE.BufferGeometry; private mat = new THREE.MeshBasicMaterial({ color: 0x07080a });
  constructor(p: Pane, width: number, thick = 0.022) {
    const L = Math.min(p.len * 0.86, width * 0.62), x = new THREE.Vector3(1, 0, 0), n = new THREE.Vector3().crossVectors(x, p.up).normalize(); this.geo = new THREE.BoxGeometry(L, thick, 0.015).translate(L / 2, 0, 0.02);
    this.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, p.up, n)); this.group.position.copy(p.at); for (const k of [-0.46, 0.06]) { const m = new THREE.Mesh(this.geo, this.mat); m.position.x = k * width; this.arms.push(m); this.group.add(m); } this.set(0);
  }
  set(sweep: number) { this.group.visible = sweep > 0; for (const a of this.arms) a.rotation.z = 0.05 + sweep * 1.62; }
  dispose() { this.group.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}
const mean = (P: THREE.Vector3[]) => P.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / P.length);
/** Lamp places from the lamp vertices of a mesh, mirrored to the right side; `ends` stand in for cars without them. */
export function spots(front: THREE.Vector3[], rear: THREE.Vector3[], ends: [number, number]): LampSpots {
  const pick = (all: THREE.Vector3[], s: 1 | -1) => {
    const P = all.filter((p) => p.x > 0.35 && (s < 0 ? p.z < ends[0] + 0.8 : p.z > ends[1] - 0.8));   // repeaters on the sides are not it
    if (P.length < 6) return s < 0 ? [new THREE.Vector3(0.62, 0.68, ends[0] + 0.08), new THREE.Vector3(0.78, 0.66, ends[0] + 0.2)] : [new THREE.Vector3(0.62, 0.82, ends[1] - 0.04), new THREE.Vector3(0.78, 0.8, ends[1] - 0.12)];
    const x1 = Math.max(...P.map((p) => p.x)), y = mean(P).y, near = (x: number) => { const q = P.filter((p) => Math.abs(p.x - x) < 0.09), z = (q.length ? q : P).map((p) => p.z * s); return new THREE.Vector3(x, y, s * (Math.max(...z) + 0.03)); }; return [near(mean(P).x), near(x1 - 0.07)];
  };
  const [f, tf] = pick(front, -1), [r, tr] = pick(rear, 1); return { front: f, rear: r, turnF: tf, turnR: tr };
}
/** Fits the pane to the glass triangles that face forward and up. */
export function windscreen(glass: THREE.BufferGeometry | undefined): Pane | null {
  if (!glass) return null; const p = glass.getAttribute('position'), I = glass.getIndex()!.array, P: THREE.Vector3[] = [], N = new THREE.Vector3(), v = [0, 1, 2].map(() => new THREE.Vector3()), e = new THREE.Vector3();
  for (let i = 0; i < I.length; i += 3) { v.forEach((q, k) => q.fromBufferAttribute(p, I[i + k])); const n = e.subVectors(v[1], v[0]).cross(v[2].clone().sub(v[0])); if (n.y < 0) n.negate(); const u = n.clone().normalize(); if (u.z < -0.2 && u.y > 0.25 && Math.abs(u.x) < 0.5 && v.every((q) => Math.abs(q.x) < 0.75 && q.z < 0.3)) { N.add(n); P.push(...v.map((q) => q.clone())); } }
  if (P.length < 3) return null; N.x = 0; N.normalize(); const up = new THREE.Vector3(0, -N.z, N.y), mid = P.filter((q) => Math.abs(q.x) < 0.5), M = mid.length > 2 ? mid : P, d = Math.max(...M.map((q) => q.dot(N))) + 0.008, h = P.map((q) => q.dot(up)), a = Math.min(...h) + 0.05, len = Math.max(...h) - a; if (len < 0.25) return null;
  return { at: N.clone().multiplyScalar(d).addScaledVector(up, a), up, len };
}
