/** What a lesson puts into the world: the marked parking bay and the finish banner. Two small meshes without lighting. */
import * as THREE from 'three';
import { BAY, type Bay } from './parking';

const mat = (color: number) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.92, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
export class SchoolView {
  group = new THREE.Group(); private bay = new THREE.Mesh(new THREE.BufferGeometry(), mat(0xffc02e)); private gate = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); private at = { x: 0, z: 0 }; private gateAt = { x: 0, z: 0 };
  constructor(private height: (x: number, z: number) => number) { for (const m of [this.bay, this.gate]) { m.visible = false; m.renderOrder = 2; this.group.add(m); } }
  /** Frame of the bay, an arrow that shows where the nose points, and a pointer above that can be seen between cars. */
  show(b: Bay | null) {
    this.bay.visible = !!b; if (!b) return; const s = Math.sin(b.yaw), c = Math.cos(b.yaw), P: number[] = [], y = (u: number, v: number) => this.height(b.x + c * u + s * v, b.z + s * u - c * v) + 0.13, put = (...q: [number, number][]) => { for (const [u, v] of q) P.push(c * u + s * v, y(u, v), s * u - c * v); }, rect = (u0: number, v0: number, u1: number, v1: number) => put([u0, v0], [u1, v0], [u1, v1], [u0, v0], [u1, v1], [u0, v1]);
    const w = BAY.w / 2, d = BAY.d / 2, t = 0.16, n = b.reverse ? -1 : 1; rect(-w, -d, -w + t, d); rect(w - t, -d, w, d); rect(-w, -d, w, -d + t); rect(-w, d - t, w, d); rect(-0.16, -1.2 * n, 0.16, 0.5 * n); put([-0.6, 0.45 * n], [0.6, 0.45 * n], [0, 1.4 * n]);
    const h = this.height(b.x, b.z); for (const [ax, az] of [[c, s], [s, -c]]) P.push(-ax * 0.5, h + 3.9, -az * 0.5, ax * 0.5, h + 3.9, az * 0.5, 0, h + 2.9, 0);
    this.set(this.bay, P); this.at = { x: b.x, z: b.z }; this.colour(false);
  }
  colour(ok: boolean) { (this.bay.material as THREE.MeshBasicMaterial).color.setHex(ok ? 0x46d07a : 0xffc02e); }
  /** Chequered banner over the road where the course ends. */
  finish(p: { x: number; z: number; yaw: number; hw: number } | null) {
    this.gate.visible = !!p; if (!p) return; const c = Math.cos(p.yaw), s = Math.sin(p.yaw), P: number[] = [], C: number[] = [], w = p.hw + 1.2, h = this.height(p.x, p.z), quad = (u0: number, y0: number, u1: number, y1: number, v: number) => { for (const [u, y] of [[u0, y0], [u1, y0], [u1, y1], [u0, y0], [u1, y1], [u0, y1]]) { P.push(c * u, h + y, s * u); C.push(v, v, v); } };
    for (const e of [-1, 1]) quad(e * w - 0.07, -0.5, e * w + 0.07, 5.9, 0.75); const n = Math.round((2 * w) / 0.5), q = (2 * w) / n; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) quad(-w + i * q, 5 + j * 0.45, -w + (i + 1) * q, 5.45 + j * 0.45, (i + j) % 2 ? 0.95 : 0.03);
    this.set(this.gate, P, C); this.gateAt = { x: p.x, z: p.z };
  }
  private set(m: THREE.Mesh, P: number[], C?: number[]) { m.geometry.dispose(); const g = (m.geometry = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (C) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere(); }
  place(ox: number, oz: number) { this.bay.position.set(this.at.x - ox, 0, this.at.z - oz); this.gate.position.set(this.gateAt.x - ox, 0, this.gateAt.z - oz); }
  dispose() { for (const m of [this.bay, this.gate]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.group.removeFromParent(); }
}
