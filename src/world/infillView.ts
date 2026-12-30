import * as THREE from 'three';
import { CHUNK } from '../core/geo';
import type { Pose } from '../traffic/fleet';
import { LOT, STAND, TYPES } from './infill';
import type { Materials } from './materials';
import { AROUND, MIRROR } from './pbr';

/** What a corner belongs to. Fronts and sides differ in how the windows are counted. */
const P = { front: 0, side: 1, shop: 2, shopSide: 3, trim: 4, roof: 5, sign: 6, dark: 7, tile: 8, pale: 9 };
type Span = [number, number];
/** One house of any size. Corners are a share of width, height and depth plus metres, so that a balcony stays a balcony on a wide house. `need`: smallest width and height at which the part is there at all. */
class Shape {
  pos: number[] = []; off: number[] = []; nor: number[] = []; info: number[] = []; idx: number[] = [];
  quad(q: [Span, Span, Span][], n: number[], part: number, base = 0, need: [number, number] = [0, 0]) { const k = this.info.length / 4; for (const [x, y, z] of q) { this.pos.push(x[0], y[0], z[0]); this.off.push(x[1], y[1], z[1]); this.nor.push(...n); this.info.push(part, base, need[0], need[1]); } this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  /** x from the middle (-.5 to .5), y from the ground, z inwards from the front; `faces`: front, back, left, right, top, under */
  box(x0: Span, x1: Span, y0: Span, y1: Span, z0: Span, z1: Span, part: number | ((f: string) => number), faces = 'flrt', base = 0, need: [number, number] = [0, 0]) {
    const p = (f: string) => (typeof part === 'number' ? part : part(f));
    if (faces.includes('f')) this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], p('f'), base, need); if (faces.includes('b')) this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], p('b'), base, need);
    if (faces.includes('l')) this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], p('l'), base, need); if (faces.includes('r')) this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], p('r'), base, need);
    if (faces.includes('t')) this.quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], p('t'), base, need); if (faces.includes('u')) this.quad([[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], [0, -1, 0], p('u'), base, need);
    return this;
  }
  /** the body: windows from `base` metres up, shops below if there are any */
  body(base: number, roof = 0, shops = true) { const w: Span = [0.5, 0], v: Span = [-0.5, 0], a: Span = [0, 0], d: Span = [1, 0], side = (f: string) => (f === 't' ? P.roof : f === 'f' || f === 'b' ? P.front : P.side); this.box(v, w, [0, base], [1, 0], a, d, side, roof ? 'fblr' : 'fblrt', base); if (base && shops) this.box(v, w, [0, 0], [0, base], a, d, (f) => (f === 'f' ? P.shop : P.shopSide), 'fblr'); return this.box(v, w, [0, -3], [0, 0.02], [0, -0.04], [1, 0.04], P.pale, 'fblr'); }
  /** gable roof along the front */
  gable(h: number, e: number) { const L: Span = [-0.5, -e], R: Span = [0.5, e], f: Span = [0, -e], b: Span = [1, e], m: Span = [0.5, 0], y: Span = [1, -0.1], t: Span = [1, h]; this.quad([[R, y, f], [L, y, f], [L, t, m], [R, t, m]], [0, 0.8, -0.6], P.tile); this.quad([[L, y, b], [R, y, b], [R, t, m], [L, t, m]], [0, 0.8, 0.6], P.tile); for (const [q, n] of [[[-0.5, 0] as Span, -1], [[0.5, 0] as Span, 1]] as const) this.quad(n < 0 ? [[q, y, [0, 0]], [q, y, [1, 0]], [q, t, m], [q, t, m]] : [[q, y, [1, 0]], [q, y, [0, 0]], [q, t, m], [q, t, m]], [n, 0, 0], P.trim); return this; }
  geo() { const b = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; b.setAttribute('position', new F(this.pos, 3)); b.setAttribute('off', new F(this.off, 3)); b.setAttribute('normal', new F(this.nor, 3)); b.setAttribute('info', new F(this.info, 4)); b.setIndex(this.idx); return b; }
}
const F = 3.1, L: Span = [-0.5, 0], RR: Span = [0.5, 0], Z0: Span = [0, 0], up = (m: number): Span => [1, m], y = (m: number): Span => [0, m], out = (m: number): Span => [0, -m], x = (s: number, m = 0): Span => [s, m];
/** cornice or parapet all around: height below and above the roof, how far it stands out */
const rim = (s: Shape, lo: number, hi: number, e: number, part = P.trim) => { s.box(x(-0.5, -e), x(0.5, e), up(lo), up(hi), out(e), [1, e], part, 'fblru'); s.box(x(-0.5, -e), x(0.5, e), up(hi), up(hi), out(e), [0, 0.3], part, 't'); s.box(x(-0.5, 0.3), x(0.5, -0.3), up(0), up(hi), [0, 0.3], [1, -0.3], part, ''); };
/** boxes of air conditioners, on some floors */
const cooler = (s: Shape, a: number, f0: number, n: number, base: number) => { for (let k = 0; k < n; k++) { const q = (k * 7 + f0) % 5, h = base + (f0 + k) * F; s.box(x(a, (q - 2) * 0.32), x(a, (q - 2) * 0.32 + 0.85), y(h + 0.25), y(h + 0.85), out(0.34), Z0, P.pale, 'flrtu', 0, [0, h + 2.5]); } };
/** awnings and signs over the shops, every 4.4 m from the left */
const awnings = (s: Shape, n: number) => { for (let k = 0; k < n; k++) { const a = 0.45 + k * 4.4, X0: Span = x(-0.5, a), X1: Span = x(-0.5, a + 3.5), need: [number, number] = [a + 3.9, 0]; if (k % 3 !== 2) { s.quad([[X1, y(2.55), out(1.25)], [X0, y(2.55), out(1.25)], [X0, y(3.05), Z0], [X1, y(3.05), Z0]], [0, 0.85, -0.5], P.sign, 0, need); s.box(X0, X1, y(2.33), y(2.55), out(1.25), out(1.22), P.sign, 'f', 0, need); } else s.box(x(-0.5, a + 3.6), x(-0.5, a + 3.72), y(2.9), y(4.1), out(0.95), out(0.12), P.sign, 'flr', 0, need); } };
const NEAR: Record<(typeof TYPES)[number], () => Shape> = {
  terrace: () => { const s = new Shape().body(0); rim(s, -0.5, 0.35, 0.28); s.box(L, RR, y(F - 0.12), y(F + 0.06), out(0.12), Z0, P.trim, 'ftu', 0, [0, F + 2]); s.box(x(0.12, -0.75), x(0.12, 0.75), y(0), y(2.5), out(0.1), Z0, P.dark, 'flrt'); s.box(x(0.12, -1), x(0.12, 1), y(2.6), y(2.75), out(0.8), Z0, P.trim, 'flrtu'); cooler(s, -0.3, 1, 2, 0); s.box(x(0.25, 0), x(0.25, 1.4), up(0), up(1.3), [0.6, 0], [0.6, 1.2], P.pale, 'fblrt'); return s; },
  shophouse: () => { const s = new Shape().body(3.8); rim(s, -0.5, 0.6, 0.35); s.box(L, RR, y(3.7), y(3.95), out(0.22), Z0, P.trim, 'ftu'); awnings(s, 5); for (let k = 1; k < 5; k++) for (const a of [-0.25, 0.25]) { const h = 3.8 + (k - 1) * F; if ((k + (a > 0 ? 1 : 0)) % 2) { s.box(x(a, -1.4), x(a, 1.4), y(h), y(h + 0.14), out(1), Z0, P.trim, 'flrtu', 0, [0, h + 2.4]); s.box(x(a, -1.4), x(a, 1.4), y(h + 0.14), y(h + 1.05), out(1), out(0.94), P.dark, 'fb', 0, [0, h + 2.4]); } } cooler(s, 0, 0, 4, 3.8); return s; },
  panel: () => { const s = new Shape().body(0); rim(s, -0.15, 0.5, 0.08); for (let k = 1; k < 9; k++) for (const a of [-0.36, -0.12, 0.12, 0.36]) { const h = k * F, need: [number, number] = [0, h + 2.2]; s.box(x(a, -1.5), x(a, 1.5), y(h), y(h + 1.05), out(1.15), Z0, (f) => (f === 'f' && (k * 3 + a * 50) % 4 > 1.6 ? P.pale : P.trim), 'flru', 0, need); if ((k * 5 + Math.round(a * 25)) % 3 === 0) s.box(x(a, -1.5), x(a, 1.5), y(h + 1.05), y(h + 2.5), out(1.1), Z0, P.dark, 'flr', 0, [0, h + 2.9]); } for (const a of [-0.24, 0.24]) { s.box(x(a, -1.5), x(a, 1.5), y(2.6), y(2.8), out(1.8), Z0, P.trim, 'flrtu'); s.box(x(a, -0.8), x(a, 0.8), y(0), y(2.4), out(0.08), Z0, P.dark, 'flrt'); s.box(x(a, -1.6), x(a, 1.6), up(0), up(2.5), [0.4, 0], [0.4, 3], P.trim, 'fblrt'); } cooler(s, 0, 1, 7, 0); return s; },
  modern: () => { const s = new Shape().body(4.2); rim(s, -0.1, 1.1, 0.02); awnings(s, 6); s.box(L, RR, y(4.1), y(4.4), out(0.5), Z0, P.pale, 'flrtu'); for (let k = 0; k < 14; k++) { const h = 4.2 + k * F, need: [number, number] = [0, h + 2.8]; for (const a of [-0.3, 0.3]) { s.box(x(a, -2.4), x(a, 2.4), y(h), y(h + 0.2), out(1.4), Z0, P.pale, 'flrtu', 0, need); s.box(x(a, -2.4), x(a, 2.4), y(h + 0.2), y(h + 1.15), out(1.38), out(1.34), P.dark, 'fb', 0, need); } } for (const a of [-0.5, -0.08, 0.08, 0.5]) s.box(x(a, -0.25), x(a, 0.25), y(4.2), up(1.1), out(0.35), Z0, P.trim, 'flrt'); s.box(x(-0.25), x(0.25), up(0), up(3), [0.3, 0], [0.7, 0], P.pale, 'fblrt'); return s; },
  house: () => { const s = new Shape().body(0, 1).gable(2.3, 0.45); s.box(x(0.2, -0.5), x(0.2, 0.5), y(0), y(2.2), out(0.06), Z0, P.dark, 'flrt'); s.box(x(0.2, -1.1), x(0.2, 1.1), y(2.4), y(2.55), out(1.3), Z0, P.tile, 'flrtu'); for (const q of [-1, 1]) s.box(x(0.2, q - 0.07), x(0.2, q + 0.07), y(0), y(2.4), out(1.2), out(1.06), P.pale, 'fblr'); s.box(x(-0.25, 0), x(-0.25, 0.7), up(0.8), up(2.9), [0.35, 0], [0.35, 0.7], P.trim, 'fblrt'); return s; },
  office: () => { const s = new Shape().body(0); rim(s, -0.2, 0.9, 0.06, P.pale); s.box(x(-0.32), x(0.32), up(0), up(2.8), [0.2, 0], [0.8, 0], P.pale, 'fblrt'); s.box(x(-0.05, -3), x(-0.05, 3), y(3.3), y(3.6), out(2.4), Z0, P.pale, 'flrtu'); for (const q of [-2.7, 2.7]) s.box(x(-0.05, q - 0.1), x(-0.05, q + 0.1), y(0), y(3.3), out(2.3), out(2.1), P.pale, 'fblr'); s.box(x(-0.05, -2.4), x(-0.05, 2.4), up(-1.5), up(0), out(0.25), Z0, P.sign, 'flrtu'); for (let k = -2; k < 3; k++) s.box(x(k * 0.2 + 0.0, -0.09), x(k * 0.2, 0.09), y(3.6), up(0.9), out(0.22), Z0, P.pale, 'flr'); return s; },
  stone: () => { const s = new Shape().body(0); rim(s, -0.7, 0.5, 0.5); rim(s, -1.1, -0.7, 0.25); for (const h of [F, F * 2, F * 3]) s.box(L, RR, y(h - 0.15), y(h + 0.1), out(0.2), Z0, P.trim, 'ftu', 0, [0, h + 2]); for (const a of [-0.5, -0.25, 0, 0.25, 0.5]) s.box(x(a, a === -0.5 ? 0 : -0.3), x(a, a === 0.5 ? 0 : 0.3), y(0), up(-0.7), out(0.16), Z0, P.trim, 'flr'); s.box(x(0.125, -1), x(0.125, 1), y(0), y(2.9), out(0.12), Z0, P.dark, 'f'); s.box(x(0.125, -1.35), x(0.125, 1.35), y(2.9), y(3.3), out(0.4), Z0, P.trim, 'flrtu'); for (const a of [-0.375, -0.125, 0.375]) for (const k of [1, 2]) { const h = k * F, need: [number, number] = [0, h + 2.4]; s.box(x(a, -1.1), x(a, 1.1), y(h - 0.05), y(h + 0.1), out(0.75), Z0, P.trim, 'flrtu', 0, need); s.box(x(a, -1.1), x(a, 1.1), y(h + 0.1), y(h + 0.95), out(0.75), out(0.7), P.dark, 'fb', 0, need); } return s; },
  hall: () => { const s = new Shape().body(0, 1).gable(1.7, 0.25); for (const a of [-0.25, 0.22]) s.box(x(a, -2), x(a, 2), y(0), y(3.9), out(0.06), Z0, P.dark, 'flrt'); s.box(x(-0.4), x(0.4), up(-1.35), up(-0.35), out(0.2), Z0, P.sign, 'flrtu'); return s; },
};
/** Seen from afar: walls, shops and a roof. */
const FAR = (k: (typeof TYPES)[number]) => { const s = new Shape(), base = k === 'shophouse' ? 3.8 : k === 'modern' ? 4.2 : 0; if (k === 'house' || k === 'hall') return s.body(0, 1).gable(k === 'house' ? 2.3 : 1.7, 0.3); return s.body(base).box(x(-0.15), x(0.15), up(0), up(2.4), [0.35, 0], [0.65, 0], P.trim, k === 'panel' || k === 'modern' || k === 'office' ? 'fblrt' : ''); };

/** Colours of the walls per type, their layers of the facade picture, and the share of brick houses. */
const LOOK: Record<(typeof TYPES)[number], { c: number[]; layer: number[]; brick: number }> = {
  terrace: { c: [0xe2cea8, 0xead9bc, 0xd8bf96, 0xe6d2c0, 0xc9d2cf, 0xdcc6a0], layer: [0, 3, 32, 38], brick: 0.25 }, shophouse: { c: [0xe4d6bc, 0xd8c4a4, 0xecdfca, 0xd9b8a0, 0xc8ccc4, 0xe8d3a8], layer: [3, 38, 5, 32], brick: 0.35 }, panel: { c: [0xcec8bc, 0xbebab2, 0xd6c6ac, 0xb8c0c4, 0xd8c0a8], layer: [1, 36], brick: 0.15 },
  modern: { c: [0xe2d8c6, 0xcebea4, 0xece8e0, 0xbeac96, 0xb8bec2, 0x9a8878], layer: [6, 33], brick: 0.2 }, house: { c: [0xe4d6bc, 0xd8c4a6, 0xece4d2, 0xc8d4cc, 0xe0c0a4], layer: [3], brick: 0.4 }, office: { c: [0x96b4c8, 0x82a0b2, 0xa8bec8, 0x788c9c], layer: [2, 37], brick: 0 }, stone: { c: [0xd6c4a0, 0xdeceb0, 0xc8b492, 0xe6d8be], layer: [5, 0], brick: 0 }, hall: { c: [0xb0b4b6, 0x9aa8ae, 0xbeb6a8, 0x94a096, 0xa8886c], layer: [4], brick: 0 },
};
/** Vertex program: puts a house together from its copy's numbers. size: width, height, depth, seed; tint: colour and layer (+20 for brick). */
const GLSL = `attribute vec3 off;attribute vec4 info,size,tint;
vec3 shape(){return info.z>size.x||info.w>size.y?vec3(0.,-6.,1.):position*size.xyz+off;}
void facadeOf(out vec4 c,out float layer,out vec2 u){
  float p=info.x,s=size.w,r1=fract(s*17.31),r2=fract(s*91.7);vec3 q=position*size.xyz+off;float brick=step(90.,tint.a);c=vec4(tint.rgb,brick>.5?.00785:.1+.85*r2);layer=tint.a-100.*brick;
  float wide=(p>.5&&p<1.5)||(p>2.5&&p<3.5)||abs(normal.x)>.5?size.z:size.x,along=abs(normal.x)>.5?position.z:.5+(normal.z<0.?-position.x:position.x);
  if(p<1.5){float hb=size.y-info.y;u=vec2(along*max(1.,floor(wide/3.2+.5)),(q.y-info.y)/hb*max(1.,floor(hb/3.1+.3)))/4.+floor(vec2(r1,r2)*4.)/4.;if(layer>8.5&&layer<31.5)layer=3.;}
  else if(p<3.5){layer=fract(r1*7.)>.5?10.:39.;c.a=.1+.85*r2;u=vec2(along*max(1.,floor(wide/4.4+.5))/4.+floor(r1*4.)/4.,(floor(r2*4.)+clamp(q.y/3.8,.001,.999))/4.);if(p>2.5){layer=15.;c.rgb*=.8;c.a=brick>.5?.00785:1.;u=vec2(along*wide,q.y)/12.6;}}
  else{layer=15.;c.a=1.;u=abs(normal.y)>.5?q.xz/12.6:vec2(abs(normal.x)>.5?q.z:q.x,q.y)/12.6;
    if(p<4.5)c.rgb=mix(tint.rgb,vec3(.93,.9,.84),brick>.5?.75:.35);else if(p<5.5)c.rgb=mix(vec3(.62,.6,.56),vec3(.5,.48,.46),r1);
    else if(p<6.5){float k=floor(fract(r1+floor(off.x/4.4)*.37)*6.);c.rgb=k<.5?vec3(.72,.16,.14):k<1.5?vec3(.1,.34,.62):k<2.5?vec3(.1,.45,.3):k<3.5?vec3(.86,.6,.14):k<4.5?vec3(.2,.2,.24):vec3(.62,.3,.12);layer=11.;}
    else if(p<7.5)c.rgb=vec3(.2,.2,.21)+.08*r2;else if(p<8.5){layer=14.;c.rgb=mix(vec3(.6,.3,.22),vec3(.42,.4,.4),step(.6,r1));u=vec2(q.x/3.,(size.y+3.-q.y)/2.4);}else c.rgb=vec3(.86,.85,.82);}
}
`;
interface Slot { cx: number; cz: number; lots: Float32Array; parked: Float32Array }
const CAP = 1400;
/** All made-up houses around the car: eight shapes as instanced meshes, each once in full and once as a plain box for the distance. */
export class InfillView {
  group = new THREE.Group(); near: THREE.InstancedMesh[]; far: THREE.InstancedMesh[]; private mat: THREE.Material; private at = { x: NaN, z: 0 }; private seen = 0; private M = new THREE.Matrix4(); private C = new THREE.Color(); private ox = 0; private oz = 0; count = 0;
  constructor(mats: Materials) {
    this.mat = mats.building(null, GLSL); const make = (g: THREE.BufferGeometry, n: number) => { g.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); const m = new THREE.InstancedMesh(g, this.mat, n); m.frustumCulled = false; m.renderOrder = -6; m.count = 0; m.visible = false; m.layers.enable(MIRROR); m.layers.enable(AROUND); this.group.add(m); return m; };
    this.near = TYPES.map((k) => make(NEAR[k]().geo(), 90)); this.far = TYPES.map((k) => make(FAR(k).geo(), CAP));
  }
  /** Turn, colours and front of every house of a street, worked out once: matrix 16, size 4, tint 4. */
  private ready = new WeakMap<Float32Array, Float32Array>();
  private prepare(A: Float32Array): Float32Array {
    const R = new Float32Array((A.length / LOT) * 24), g = { r: 0, g: 0, b: 0 };
    for (let i = 0, o = 0; i < A.length; i += LOT, o += 24) {
      const k = A[i + 7], seed = A[i + 8], look = LOOK[TYPES[k]], r = (q: number) => { const v = Math.sin(seed * 9973 + q * 78.2) * 43758.5; return v - Math.floor(v); }, f = 0.9 + r(2) * 0.16;
      this.M.makeRotationY(-A[i + 3]).setPosition(A[i], A[i + 1], A[i + 2]).toArray(R, o); this.C.set(look.c[(r(1) * look.c.length) | 0]).getRGB(g as THREE.RGB, THREE.SRGBColorSpace);
      R.set([A[i + 4], A[i + 5], A[i + 6], seed, g.r * f * (0.98 + r(3) * 0.05), g.g * f, g.b * f * (0.96 + r(4) * 0.06), look.layer[(r(5) * look.layer.length) | 0] + (r(6) < look.brick ? 100 : 0)], o + 16);
    }
    this.ready.set(A, R); return R;
  }
  /** Sort the houses around a point into full and plain ones; `detail` metres is where that changes. */
  update(slots: Iterable<Slot>, x: number, z: number, detail: number, force = false) {
    if (!force && this.seen === detail && Math.hypot(x - this.at.x, z - this.at.z) < 20) return; this.at = { x, z }; this.seen = detail; const list: { A: Float32Array; R: Float32Array; i: number; X: number; Z: number; d: number }[] = []; this.ox = Math.round(x / CHUNK) * CHUNK; this.oz = Math.round(z / CHUNK) * CHUNK;
    for (const s of slots) { const A = s.lots, X = s.cx * CHUNK, Z = s.cz * CHUNK; if (!A.length) continue; const R = this.ready.get(A) ?? this.prepare(A); for (let i = 0; i < A.length; i += LOT) { const a = X + A[i] - x, b = Z + A[i + 2] - z; list.push({ A, R, i, X: X - this.ox, Z: Z - this.oz, d: Math.sqrt(a * a + b * b) }); } } list.sort((a, b) => a.d - b.d); this.count = list.length;   // nearest first: what they hide is then never shaded
    const all = [...this.near, ...this.far], out = all.map((m) => [m.instanceMatrix.array, m.geometry.getAttribute('size').array, m.geometry.getAttribute('tint').array] as Float32Array[]), K = this.near.length; for (const m of all) m.count = 0;
    for (const { A, R, i, X, Z, d } of list) {
      let k = A[i + 7] + (d < detail ? 0 : K); if (all[k].count >= all[k].instanceMatrix.count) { if (k >= K) continue; k += K; if (all[k].count >= CAP) continue; }
      const n = all[k].count++, [M, E, T] = out[k], o = (i / LOT) * 24, p = n * 16, q = n * 4; for (let e = 0; e < 16; e++) M[p + e] = R[o + e]; M[p + 12] += X; M[p + 14] += Z; for (let e = 0; e < 4; e++) { E[q + e] = R[o + 16 + e]; T[q + e] = R[o + 20 + e]; }
    }
    for (const m of all) { m.visible = m.count > 0; if (!m.count) continue; for (const a of [m.instanceMatrix, m.geometry.getAttribute('size') as THREE.BufferAttribute, m.geometry.getAttribute('tint') as THREE.BufferAttribute]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true; } }
  }
  setOrigin(x: number, z: number) { this.group.position.set(this.ox - x, 0, this.oz - z); }
  dispose() { for (const m of [...this.near, ...this.far]) { m.geometry.dispose(); m.dispose(); } this.mat.dispose(); }
}
const PAINT = [0xe8e8e6, 0x1b1d20, 0x9da3a8, 0x4a4f55, 0xc9ccd0, 0x7a1518, 0x1c3557, 0x2f4a3a, 0xb8a98a, 0xf2f2f0, 0x31353a];
const poses: Pose[] = [];
/** Parked cars near a point, ready for the fleet to draw together with the traffic. */
export function standing(slots: Iterable<Slot>, x: number, z: number, ox: number, oz: number, reach: number): Pose[] {
  let n = 0; for (const s of slots) { const X = s.cx * CHUNK, Z = s.cz * CHUNK; if (x < X - reach || z < Z - reach || x > X + CHUNK + reach || z > Z + CHUNK + reach) continue; const A = s.parked;
    for (let i = 0; i < A.length; i += STAND) { const px = X + A[i], pz = Z + A[i + 2]; if (Math.hypot(px - x, pz - z) > reach) continue; const q = A[i + 4], p = (poses[n++] ??= { kind: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, spin: 0, steer: 0, color: new THREE.Color(), brake: false, taxi: false, blink: 0, off: true }); p.kind = Math.floor(q * 599) % 6; p.x = px - ox; p.y = A[i + 1]; p.z = pz - oz; p.yaw = A[i + 3]; p.steer = Math.sin(q * 77) * 0.25; p.color.set(PAINT[Math.floor(q * 7919) % PAINT.length]); p.lot = s; p.at = i; } }
  poses.length = Math.max(n, 0); return poses;
}
