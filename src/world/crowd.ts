import * as THREE from 'three';
import { type Body, loadPerson, type Person, personOf, WALKERS, type WalkerCast } from '../foot/people';
import { clip, CLIPS, type ClipName, NAMES, skeleton } from '../foot/rig';
import { ENV, NIGHT_GLSL } from './daytime';
import { MIRROR } from './pbr';

/** What the renderer needs to know about one person: where, in which moment of which movement, and what they wear. World metres. */
export interface Shown { on: boolean; x: number; y: number; z: number; yaw: number; size: number; look: number; clip: ClipName; /** 0..1 of the clip */ t: number; /** the movement before, and how much of it is left */ was: ClipName; wasT: number; fade: number }
export const KINDS = Object.keys(WALKERS) as WalkerCast[];
/** Movements the crowd knows, with the number of pictures of each. */
const TAPE: [ClipName, number][] = [['walk', 24], ['run', 14], ['idle', 24], ['shock', 12], ['fallB', 12], ['riseB', 24], ['fallF', 12], ['riseF', 24]];
const START = new Map<ClipName, [at: number, n: number]>(); let rows = 0; for (const [c, n] of TAPE) { START.set(c, [rows, n]); rows += n + 1; }
export const ROWS = rows;
/** Every bone in every picture, as three rows of a matrix: the graphics card moves the people, not the script. */
export function tape(who: Body, p: Pick<Person, 'joints' | 'geo'>): Float32Array {
  const joints = p.joints, P = p.geo.getAttribute('position'), J = p.geo.getAttribute('skinIndex'), W = p.geo.getAttribute('skinWeight'), w = NAMES.length * 12;
  const out = new Float32Array(NAMES.length * 3 * 4 * ROWS), s = skeleton(joints), mix = new THREE.AnimationMixer(s.all.root), M = new THREE.Matrix4(); let row = 0;
  for (const [c, n] of TAPE) { mix.stopAllAction(); const a = mix.clipAction(clip(c, who)); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.reset().play();
    for (let i = 0; i <= n; i++, row++) { mix.setTime((i / n) * CLIPS[c].sec * 0.99999); s.all.root.updateMatrixWorld(true); NAMES.forEach((b, k) => { const j = joints[b], e = M.copy(s.all[b].matrixWorld).multiply(new THREE.Matrix4().makeTranslation(-j[0], -j[1], -j[2])).elements; for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) out[(row * NAMES.length * 3 + k * 3 + r) * 4 + q] = e[q * 4 + r]; });
      // falling and getting up: whatever is lowest rests on the ground
      if (/^(fall|rise)/.test(c)) { let lo = 9; for (let v = 0; v < P.count; v += 2) { let y = 0; for (let k = 0; k < 4; k++) { const b = row * w + J.getComponent(v, k) * 12 + 4; y += W.getComponent(v, k) * (out[b] * P.getX(v) + out[b + 1] * P.getY(v) + out[b + 2] * P.getZ(v) + out[b + 3]); } if (y < lo) lo = y; } for (let k = 0; k < NAMES.length; k++) out[row * w + k * 12 + 7] -= lo; } } } return out;
}
/** Row of the tape, with the share of the next one behind the point. */
export const frameOf = (c: ClipName, t: number) => { const [at, n] = START.get(c)!; return at + Math.min(0.9999, Math.max(0, t)) * n; };
// what can have another colour: 1 shirt or jacket, 2 trousers, 3 hair. Read from the places in the picture (tools/people.py): x and y in the part with the clothes, 0..1
const LEGS: Record<WalkerCast, (x: number, y: number) => boolean> = { p0: (_, y) => y > 0.402, p1: (x, y) => y > 0.41 && x < 0.75, p2: (x, y) => y < 0.597 && x > 0.135 && x < 0.805, p3: () => false, p4: (x, y) => y > 0.415 && (x < 0.7 || y < 0.54), p5: (x, y) => y < 0.5 && x < 0.79, p6: (x, y) => y > 0.415 && (x < 0.7 || y < 0.54), p7: (x, y) => y > 0.415 && (x < 0.7 || y < 0.54) };
function parts(k: WalkerCast, p: Person) { const U = p.geo.getAttribute('uv'), n = U.count, o = new Float32Array(n); for (let i = 0; i < n; i++) { const u = U.getX(i) * 1024, v = U.getY(i) * 1024; o[i] = u > 423 && v < 601 ? (LEGS[k]((u - 424) / 600, v / 600) ? 2 : 1) : u > 423 && u < 769 && v > 600 && v < 945 ? 3 : 0; } return o; }
const hex = (l: number[]) => l.map((h) => new THREE.Color(h));
/** Shirts that came without a colour get one of these; everything else is only shaded a little. */
const SHIRT = hex([0x2f5673, 0x8c2f2b, 0xe4e0d6, 0x3a4250, 0x5d6b4a, 0xc49a4e, 0x6c4a6e, 0x9fb4c4, 0x25272d, 0x7f9a8a, 0xb5675a]), SHADE = hex([0xffffff, 0xd8d2c8, 0xb8bcc8, 0xf4e4d2, 0xa8a49c]), LEG = hex([0xffffff, 0xb4b4bc, 0x8a8a92, 0xe8d8c4, 0x70757f]), HAIR = hex([0xffffff, 0x8a7a70, 0xc8a890, 0x5c5450]), PLAIN = new Set<WalkerCast>(['p0', 'p1', 'p4', 'p6', 'p7']);
const HEAD = `attribute vec4 bIdx,bW,iPos,iAnim;attribute float part;attribute vec3 iTop,iLeg,iHair;uniform highp sampler2D uTape;varying vec3 vDye;
mat4 boneAt(int b,int f){vec4 a=texelFetch(uTape,ivec2(b*3,f),0),c=texelFetch(uTape,ivec2(b*3+1,f),0),d=texelFetch(uTape,ivec2(b*3+2,f),0);return mat4(a.x,c.x,d.x,0.,a.y,c.y,d.y,0.,a.z,c.z,d.z,0.,a.w,c.w,d.w,1.);}
mat4 poseAt(int f){
#ifdef FAR
return boneAt(int(bIdx.x),f);
#else
mat4 m=boneAt(int(bIdx.x),f)*bW.x+boneAt(int(bIdx.y),f)*bW.y;if(bW.z>.02)m+=boneAt(int(bIdx.z),f)*bW.z+boneAt(int(bIdx.w),f)*bW.w;return m;
#endif
}
`;
// iPos: place and direction; iAnim: two rows of the tape, how much of the second, size
const MOVE = `mat4 K=poseAt(int(iAnim.x));if(iAnim.z>.01)K=K*(1.-iAnim.z)+poseAt(int(iAnim.y))*iAnim.z;float cy=cos(iPos.w),sy=sin(iPos.w);`;
const patch = (m: THREE.Material, tape: THREE.DataTexture, far: boolean, light: boolean) => {
  m.customProgramCacheKey = () => 'crowd' + far + light;
  m.onBeforeCompile = (s) => {
    s.uniforms.uTape = { value: tape }; let v = (far ? '#define FAR\n' : '') + HEAD + s.vertexShader; const place = 'vec3 q=(K*vec4(position,1.)).xyz*iAnim.w;vec3 transformed=vec3(q.x*cy-q.z*sy,q.y,q.x*sy+q.z*cy)+iPos.xyz;';
    if (!light) { s.vertexShader = v.replace('#include <begin_vertex>', MOVE + place + 'vDye=vec3(1.);'); return; }
    Object.assign(s.uniforms, { uNight: ENV.uNight, uLamp: ENV.uLamp, uHL: ENV.uHL, uHD: ENV.uHD });
    v = v.replace('#include <beginnormal_vertex>', MOVE + 'vec3 n0=normalize(mat3(K)*normal);vec3 objectNormal=vec3(n0.x*cy-n0.z*sy,n0.y,n0.x*sy+n0.z*cy);').replace('#include <begin_vertex>', place + 'vAt=transformed;vDye=part<.5?vec3(1.):part<1.5?iTop:part<2.5?iLeg:iHair;'); s.vertexShader = 'varying vec3 vAt;\n' + v;
    s.fragmentShader = ('varying vec3 vDye,vAt;\n' + NIGHT_GLSL + '\n' + s.fragmentShader).replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=vDye;').replace('#include <opaque_fragment>', 'if(uNight>.01)outgoingLight+=diffuseColor.rgb*(beam(vAt)*.55+vec3(1.,.74,.48)*.06*uLamp)*uNight;\n#include <opaque_fragment>');
  };
};
interface Lot { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; pos: THREE.InstancedBufferAttribute; anim: THREE.InstancedBufferAttribute; top: THREE.InstancedBufferAttribute; leg: THREE.InstancedBufferAttribute; hair: THREE.InstancedBufferAttribute; n: number }
/** Draws everybody on the pavements: one call per kind of person near by, one per kind farther off. */
export class Crowd {
  group = new THREE.Group(); private lots: ({ near: Lot; far: Lot } | null)[] = KINDS.map(() => null); private asked = false; private fr = new THREE.Frustum(); private M = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 1.6); private junk: { dispose(): void }[] = []; private gone = false;
  constructor(private max: number, private cast: boolean, /** metres to which people are drawn in full */ private fine: number) { this.group.name = 'crowd'; }
  /** One kind after the other, so that no single moment has all the work. */
  load(base: string) { if (this.asked) return; this.asked = true; void (async () => { for (let i = 0; i < KINDS.length && !this.gone; i++) try { const p = personOf(KINDS[i]) ?? (await loadPerson(base, KINDS[i])); await new Promise((r) => setTimeout(r, 30)); if (!this.gone) this.make(i, p); } catch { this.asked = false; } })(); }
  /** Kinds that have arrived. */ get ready() { return this.lots.filter(Boolean).length; }
  private make(i: number, p: Person) {
    if (this.lots[i]) return; const t = new THREE.DataTexture(tape(KINDS[i], p), NAMES.length * 3, ROWS, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; const part = new THREE.BufferAttribute(parts(KINDS[i], p), 1), map = p.skin.map; this.junk.push(t);
    const lot = (far: boolean): Lot => {
      const g = new THREE.InstancedBufferGeometry(), A = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(this.max * n), n).setUsage(THREE.DynamicDrawUsage); for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, p.geo.getAttribute(k)); g.setAttribute('bIdx', p.geo.getAttribute('skinIndex')); g.setAttribute('bW', p.geo.getAttribute('skinWeight')); g.setAttribute('part', part); g.setIndex(far && p.far ? new THREE.BufferAttribute(p.far, 1) : p.geo.index); g.instanceCount = 0;
      const L: Lot = { geo: g, pos: A(4), anim: A(4), top: A(3), leg: A(3), hair: A(3), n: 0, mesh: null as unknown as THREE.Mesh }; for (const [k, a] of [['iPos', L.pos], ['iAnim', L.anim], ['iTop', L.top], ['iLeg', L.leg], ['iHair', L.hair]] as const) g.setAttribute(k, a);
      const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide }); patch(m, t, far, true); L.mesh = new THREE.Mesh(g, m); L.mesh.frustumCulled = false; L.mesh.visible = false; L.mesh.layers.enable(MIRROR); this.junk.push(g, m);
      if (this.cast && !far) { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); patch(d, t, false, false); L.mesh.castShadow = true; L.mesh.customDepthMaterial = d; this.junk.push(d); } this.group.add(L.mesh); return L;
    }; this.lots[i] = { near: lot(false), far: lot(true) };
  }
  /** Hand over the people of this frame. `cam` stands in scene space, which begins at ox, oz. */
  draw(all: readonly Shown[], cam: THREE.Camera, ox: number, oz: number) {
    this.fr.setFromProjectionMatrix(this.M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const l of this.lots) if (l) l.near.n = l.far.n = 0; let n = 0;
    for (const w of all) {
      if (!w.on) continue; const k = w.look % KINDS.length, l = this.lots[k]; if (!l) continue; const x = w.x - ox, z = w.z - oz, d = Math.hypot(x - cam.position.x, z - cam.position.z), near = d < this.fine; this.ball.center.set(x, w.y + 0.9, z); if (!this.fr.intersectsSphere(this.ball) && !(near && this.cast)) continue;
      const L = near ? l.near : l.far, i = L.n; if (i >= this.max) continue; L.n++; n++; const a = frameOf(w.clip, w.t), f = Math.floor(a); L.pos.setXYZW(i, x, w.y + 0.05, z, w.yaw); if (w.fade > 0.02) L.anim.setXYZW(i, f, Math.round(frameOf(w.was, w.wasT)), w.fade, w.size); else L.anim.setXYZW(i, f, f + 1, near ? a - f : 0, w.size);
      const c = PLAIN.has(KINDS[k]) ? SHIRT[(w.look >> 3) % SHIRT.length] : SHADE[(w.look >> 3) % SHADE.length], q = LEG[(w.look >> 5) % LEG.length], h = HAIR[(w.look >> 4) % HAIR.length]; L.top.setXYZ(i, c.r, c.g, c.b); L.leg.setXYZ(i, q.r, q.g, q.b); L.hair.setXYZ(i, h.r, h.g, h.b);
    }
    for (const l of this.lots) if (l) for (const L of [l.near, l.far]) { L.geo.instanceCount = L.n; L.mesh.visible = L.n > 0; if (L.n) for (const a of [L.pos, L.anim, L.top, L.leg, L.hair]) a.needsUpdate = true; } return n;
  }
  dispose() { this.gone = true; for (const j of this.junk) j.dispose(); }
}
