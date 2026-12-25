import * as THREE from 'three';
import type { Ground } from '../world/ground';
import { junctionsNear, light, type Stop } from './signals';

const MAX = 40, REACH = 260, LAMP = { red: [3.55, 1, 0.035, 0.02], yellow: [3.13, 1, 0.52, 0.015], green: [2.71, 0.02, 0.85, 0.3] } as const;
/** Poles, burning lamps and stop lines of the lights around the car: three draw calls, none where there are no lights. */
export class LightView {
  group = new THREE.Group(); private pole: THREE.InstancedMesh; private lamp: THREE.InstancedMesh; private line: THREE.InstancedMesh; private near: { s: Stop; x: number; z: number; y: number }[] = []; private at = { x: NaN, z: NaN }; private mid = { x: 0, z: 0 }; private n = 0; private shown = ''; private M = new THREE.Matrix4(); private T = new THREE.Matrix4(); private c = new THREE.Color();
  constructor(private ground: Pick<Ground, 'height' | 'get'>) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = []; const add = (g: THREE.BufferGeometry, hex: number) => { const o = pos.length / 3, c = new THREE.Color(hex); pos.push(...g.getAttribute('position').array); nor.push(...g.getAttribute('normal').array); for (let i = 0; i < g.getAttribute('position').count; i++) col.push(c.r, c.g, c.b); for (const i of g.index!.array) idx.push(i + o); g.dispose(); };
    add(new THREE.CylinderGeometry(0.06, 0.08, 3.7, 8, 1, true).translate(0, 1.85, 0), 0x6f777d); add(new THREE.BoxGeometry(0.46, 1.36, 0.26).translate(0, 3.13, 0.06), 0x17191b); for (const [y] of Object.values(LAMP)) { add(new THREE.CircleGeometry(0.17, 14).translate(0, y, 0.195), 0x2b2e30); add(new THREE.CylinderGeometry(0.195, 0.195, 0.18, 10, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, y, 0.28), 0x101213); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const make = (b: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.InstancedMesh(b, m, MAX); q.count = 0; q.visible = false; q.frustumCulled = false; this.group.add(q); return q; };
    this.pole = make(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); this.lamp = make(new THREE.CircleGeometry(0.18, 16).translate(0, 0, 0.205), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    this.line = make(new THREE.PlaneGeometry(1, 0.4).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xdedede, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 })); this.line.renderOrder = -1;
  }
  /** The loaded map changed: look again. */
  refresh() { this.at.x = NaN; }
  update(x: number, z: number, t: number) {
    if (!(Math.hypot(x - this.at.x, z - this.at.z) < 40)) {   // stand them on the ground again when the car has moved on
      this.at = { x: Math.round(x), z: Math.round(z) }; this.mid = { ...this.at }; this.shown = ''; const G = this.ground, up = new THREE.Vector3(), X = new THREE.Vector3(), Z = new THREE.Vector3(); this.near = junctionsNear(x, z, REACH).flatMap((j) => j.stops).filter((s) => G.get(Math.floor(s.x / 500), Math.floor(s.z / 500))).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, MAX).map((s) => { const rx = Math.cos(s.h), rz = Math.sin(s.h), px = s.x + rx * (s.hw + 0.7) + Math.sin(s.h) * 1.2, pz = s.z + rz * (s.hw + 0.7) - Math.cos(s.h) * 1.2; return { s, x: px, z: pz, y: G.height(px, pz) }; }); this.n = this.near.length;
      this.near.forEach(({ s, x: px, z: pz, y }, i) => {
        this.pole.setMatrixAt(i, this.T.makeRotationY(-s.h).setPosition(px - this.at.x, y, pz - this.at.z));
        /* traffic also comes the other way on a two-way road, so the line covers only the right half */ const two = !s.oneway, w = two ? s.hw : s.hw * 2, o = two ? s.hw / 2 : 0, rx = Math.cos(s.h), rz = Math.sin(s.h), H = (a: number, b: number) => G.height(s.x + rx * a + Math.sin(s.h) * b, s.z + rz * a - Math.cos(s.h) * b, Infinity), l = H(o - w / 2, 0), r = H(o + w / 2, 0), f = H(o, 0.5), b = H(o, -0.5); X.set(rx * w, r - l, rz * w); Z.set(-Math.sin(s.h), b - f, Math.cos(s.h)); up.crossVectors(Z, X).normalize(); Z.crossVectors(X.normalize(), up); this.M.makeBasis(X.multiplyScalar(w - 0.3), up, Z).setPosition(s.x + rx * o - this.at.x, (l + r) / 2 + 0.11, s.z + rz * o - this.at.z); this.line.setMatrixAt(i, this.M);
      });
      for (const m of [this.pole, this.lamp, this.line]) { m.count = this.n; m.visible = this.n > 0; m.instanceMatrix.needsUpdate = true; }
    }
    if (!this.n) return; const now = this.near.map((q) => light(q.s.junction, q.s.phase, t)), key = now.join(); if (key === this.shown) return; this.shown = key;
    this.near.forEach((q, i) => { const [y, r, g, b] = LAMP[now[i]]; this.lamp.setMatrixAt(i, this.T.makeRotationY(-q.s.h).setPosition(q.x - this.at.x, q.y + y, q.z - this.at.z)); this.lamp.setColorAt(i, this.c.setRGB(r, g, b)); }); this.lamp.instanceMatrix.needsUpdate = true; if (this.lamp.instanceColor) this.lamp.instanceColor.needsUpdate = true;
  }
  place(ox: number, oz: number) { if (this.n) this.group.position.set(this.mid.x - ox, 0, this.mid.z - oz); }
  dispose() { for (const m of [this.pole, this.lamp, this.line]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } }
}
