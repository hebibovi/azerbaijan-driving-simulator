import * as THREE from 'three';

/** The front doors of a car, in its own frame: metres, front = -z, up = +y. The driver sits on the left, so the driver's door is side -1. */
export interface DoorSpec { /** outer skin */ x: number; /** hinge at the front, lock at the back */ z0: number; z1: number; /** sill and top of the frame */ y0: number; y1: number; /** height where the front edge starts to follow the windscreen pillar */ belt: number; /** where the pillar meets y1 */ zt: number; /** hips of the driver */ seat: readonly [x: number, y: number, z: number]; /** the lining right above the seat */ roof: number }
export type Side = -1 | 1;
export const SWING = 1.12;
/** the inner face of the block leans like the windows: this far from the middle at the top, and so much further out at the sill */
const INNER = 0.42, LEAN = 0.24;
type Mat = THREE.MeshPhongMaterial | THREE.MeshBasicMaterial;
/** Planes of the door block with the kept side inside: hinge edge, lock edge, sill, top, pillar, and the inner face. */
function block(d: DoorSpec, side: Side): THREE.Plane[] {
  const p = (x: number, y: number, z: number, at: [number, number, number]) => { const n = new THREE.Vector3(x, y, z).normalize(); return new THREE.Plane(n, -n.dot(new THREE.Vector3(...at))); };
  return [p(0, 0, 1, [0, 0, d.z0]), p(0, 0, -1, [0, 0, d.z1]), p(0, 1, 0, [0, d.y0, 0]), p(0, -1, 0, [0, d.y1, 0]), p(0, -(d.zt - d.z0), d.y1 - d.belt, [0, d.belt, d.z0]), p(side * (d.y1 - d.y0), LEAN, 0, [side * INNER, d.y1, 0])];
}
/** Lets one front door of a car swing open without a door in the mesh: the body leaves out a block of space, and a second copy of the same shapes shows only that block, turned about the hinge. Costs nothing while the door is shut. */
export class Doors {
  private hinge = new THREE.Group(); private outer: THREE.Plane[] = []; private inner: THREE.Plane[] = []; private local: THREE.Plane[] = []; private mats: { from: Mat; to: Mat }[] = []; private card: THREE.Mesh | null = null; private tub: THREE.Mesh | null = null; private side: Side | 0 = 0; private shown = false; /** 0 shut, 1 wide open */ open = 0;
  constructor(private body: THREE.Group, private parts: THREE.Mesh[], private spec: DoorSpec) {}
  private build(side: Side) {
    this.clear(); this.side = side; const d = this.spec; this.local = block(d, side); this.outer = this.local.map(() => new THREE.Plane()); this.inner = this.local.map(() => new THREE.Plane());
    this.hinge.position.set(side * d.x, 0, d.z0); for (const m of this.parts) {
      const from = m.material as Mat, to = from.clone() as Mat; to.onBeforeCompile = from.onBeforeCompile; to.customProgramCacheKey = from.customProgramCacheKey; to.clippingPlanes = this.inner; this.mats.push({ from, to });
      const q = new THREE.Mesh(m.geometry, to); q.position.set(-side * d.x, 0, -d.z0); q.renderOrder = m.renderOrder; this.hinge.add(q); }
    // the inside of the door: lining, armrest and handle
    const h = d.belt - d.y0, L = d.z1 - d.z0 - 0.08, X = side * -0.13; const g = new THREE.BoxGeometry(0.05, h - 0.06, L).translate(X, d.y0 + h / 2, L / 2 + 0.04), a = new THREE.BoxGeometry(0.07, 0.06, L * 0.5).translate(X - side * 0.05, d.y0 + h * 0.62, L * 0.55);
    this.card = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x4d4a46, emissive: 0x0c0b0a })); const arm = new THREE.Mesh(a, new THREE.MeshLambertMaterial({ color: 0x77736c })); this.card.add(arm); this.hinge.add(this.card);
    // footwell and far side, else one looks out through the bottom of the car
    this.tub = new THREE.Mesh(new THREE.BoxGeometry(1.36, d.belt - d.y0 - 0.02, d.z1 - d.z0 + 1).translate(0, (d.belt + d.y0) / 2, (d.z0 + d.z1) / 2 + 0.44), new THREE.MeshBasicMaterial({ color: 0x0b0c0e, side: THREE.BackSide })); this.body.add(this.tub, this.hinge);
  }
  /** Everything stays ready for the next time, with its shaders. */
  private shut() { this.shown = false; this.hinge.visible = false; if (this.tub) this.tub.visible = false; for (const { from } of this.mats) { from.clippingPlanes = null; from.clipIntersection = false; } }
  private clear() { this.shut(); this.hinge.removeFromParent(); this.hinge.clear(); for (const { to } of this.mats) to.dispose(); this.mats.length = 0; if (this.card) { const c = this.card, k = c.children[0] as THREE.Mesh; this.tub!.removeFromParent(); for (const m of [c, k, this.tub!]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.card = this.tub = null; } this.side = 0; }
  /** Call after the car has been put in its place for this frame. */
  set(side: Side, open: number) {
    this.open = open; if (open <= 0) { if (this.shown) this.shut(); return; } if (this.side !== side) this.build(side); if (!this.shown) { this.shown = true; this.hinge.visible = this.tub!.visible = true; for (const { from } of this.mats) { from.clippingPlanes = this.outer; from.clipIntersection = true; } } this.hinge.rotation.y = side * SWING * open;
    for (const { from, to } of this.mats) { to.color.copy(from.color); to.opacity = from.opacity; } this.hinge.updateWorldMatrix(true, true); const M = this.body.matrixWorld, H = (this.hinge.children[0] as THREE.Mesh).matrixWorld;
    this.local.forEach((p, i) => { this.outer[i].copy(p).applyMatrix4(M).negate(); this.inner[i].copy(p).applyMatrix4(H); });
  }
  dispose() { this.clear(); }
}
