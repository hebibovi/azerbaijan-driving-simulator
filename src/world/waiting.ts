import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const paint = (g: THREE.BufferGeometry, hex: number) => { const q = g.index ? g.toNonIndexed() : g, n = q.getAttribute('position').count, c = new THREE.Color(hex), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, turn = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y + h / 2, z), hex);
const limb = (r0: number, r1: number, h: number, x: number, y: number, z: number, hex: number, tilt = 0) => paint(new THREE.CylinderGeometry(r1, r0, h, 8).translate(0, h / 2, 0).rotateZ(tilt).translate(x, y, z), hex);
/** Goods on a pallet, and a person with a bag; both look towards -z. Small enough to stand anywhere, one draw call. */
export function waiting(): Record<'goods' | 'person', THREE.BufferGeometry> {
  const card = 0xb98a55, dark = 0x9a7042, tape = 0xd9c39a, crate = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, turn = 0) => [box(w, h, d, x, y, z, c, turn), box(w * 0.14, 0.012, d * 1.005, x, y + h, z, tape, turn)];
  const goods = mergeGeometries([...[-0.42, 0, 0.42].map((z) => box(1.2, 0.09, 0.1, 0, 0, z, 0x8a6a44)), box(1.2, 0.03, 1, 0, 0.09, 0, 0xa07c50), ...crate(-0.29, 0.12, -0.2, 0.56, 0.42, 0.52, card), ...crate(0.3, 0.12, -0.18, 0.52, 0.5, 0.56, dark), ...crate(0, 0.12, 0.3, 0.9, 0.36, 0.34, card), ...crate(-0.26, 0.54, -0.17, 0.46, 0.34, 0.42, dark, 0.14), ...crate(0.28, 0.62, -0.16, 0.38, 0.28, 0.38, card, -0.2)])!;
  const skin = 0xc79a78, coat = 0x2f5673, legs = 0x2b2f38, shoe = 0x15161a, head = new THREE.SphereGeometry(0.105, 12, 9).scale(0.92, 1.18, 1).translate(0, 1.63, 0), hair = new THREE.SphereGeometry(0.113, 12, 6, 0, 7, 0, 1.75).scale(0.94, 1.12, 1.02).translate(0, 1.645, 0.014);
  const body = new THREE.CylinderGeometry(0.2, 0.165, 0.6, 12).scale(1, 1, 0.62).translate(0, 1.13, 0), shoulders = new THREE.SphereGeometry(0.2, 12, 5, 0, 7, 0, 1.57).scale(1, 0.42, 0.62).translate(0, 1.43, 0);
  const person = mergeGeometries([paint(head, skin), paint(hair, 0x2a211b), limb(0.05, 0.05, 0.1, 0, 1.46, 0, skin), paint(body, coat), paint(shoulders, coat), ...[-1, 1].flatMap((s) => [limb(0.06, 0.088, 0.82, s * 0.09, 0.06, 0, legs), box(0.1, 0.07, 0.26, s * 0.09, 0, -0.04, shoe), limb(0.042, 0.055, 0.56, s * 0.265, 0.88, 0, coat, s * 0.1), paint(new THREE.SphereGeometry(0.045, 8, 6).translate(s * 0.27, 0.85, 0), skin)]), box(0.13, 0.34, 0.42, 0.36, 0.42, 0, 0x6b3f2a), box(0.02, 0.1, 0.16, 0.34, 0.76, 0, 0x3a2418)])!;
  return { goods, person };
}
