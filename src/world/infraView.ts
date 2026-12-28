import * as THREE from 'three';
import { CHUNK } from '../core/geo';
import type { Car } from '../vehicle/physics';
import { ENV, NIGHT_GLSL } from './daytime';
import { type BoardAt, BREAKS, type Kind, KINDS, PROP, SIGNS, signalBits } from './infra';
import { CYCLE, TIMES } from '../traffic/signals';
const clock = { value: 0 }, G2 = TIMES.main + TIMES.yellow + TIMES.clear;
/** light() of traffic/signals.ts for the graphics card: red, yellow, green. */
const LIGHT_GLSL = `vec3 lightState(float p,float t){float s=mod(t+floor(p/32.)*17.3,${CYCLE}.),h=mod(p,2.),a=s-h*${G2}.,g=mix(${TIMES.main}.,${TIMES.side}.,h),G=step(0.,a)*step(a,g),Y=step(g,a)*step(a,g+${TIMES.yellow}.);return vec3(1.-max(G,Y),Y*(1.-G),G);}`;

/** Extra meaning of a vertex, kept in the alpha of its colour: up to 1 how much it shines at night, REFLECT for sign faces, then the three lenses of a light. */
const REFLECT = 2, RED = 3, YELLOW = 4, GREEN = 5;
const CELLS = [8, 5], white: [number, number] = [0.5 / CELLS[0], 1 - 4.5 / CELLS[1]];
/** Cell of a sign picture: 0-15 signs, then speeds 10-130, then plain white. */
const cellOf = (p: number) => (p >= 32 ? 16 + Math.min(13, Math.max(1, p - 32)) - 1 : p);

/** Coloured parts of one object in one buffer. Local axes: x to the right of the driver it is for, z towards that driver, y up. */
class Parts {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = [];
  private tri(p: number[][], n: number[], c: THREE.Color, a: number, uv?: number[][]) { p.forEach((v, i) => { this.pos.push(...v); this.nor.push(...n); this.col.push(c.r, c.g, c.b, a); this.uv.push(...(uv ? uv[i] : white)); }); }
  add(g: THREE.BufferGeometry, hex: number, a = 0) { const q = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex); this.pos.push(...q.getAttribute('position').array); this.nor.push(...q.getAttribute('normal').array); for (let i = 0; i < q.getAttribute('position').count; i++) { this.col.push(c.r, c.g, c.b, a); this.uv.push(...white); } return this; }
  box(x: number, y: number, z: number, w: number, h: number, d: number, hex: number, a = 0) { return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex, a); }
  tube(x: number, z: number, y: number, h: number, r: number, n: number, hex: number, r1 = r) { return this.add(new THREE.CylinderGeometry(r1, r, h, n, 1, true).translate(x, y + h / 2, z), hex); }
  /** Flat sign face towards the driver with a grey back; outline in units of the half size. */
  plate(cell: number, y: number, r: number, out: number[][], back = true, x = 0, z = 0.05) {
    const w = new THREE.Color(0xffffff), g = new THREE.Color(0x7d8489), cx = cell % CELLS[0], cy = Math.floor(cell / CELLS[0]), P = (q: number[], zz: number) => [x + q[0] * r, y + q[1] * r, zz], U = (q: number[]) => [(cx + 0.5 + q[0] * 0.47) / CELLS[0], 1 - (cy + 0.5 - q[1] * 0.47) / CELLS[1]];
    for (let i = 1; i + 1 < out.length; i++) { const t = [out[0], out[i], out[i + 1]]; this.tri(t.map((q) => P(q, z)), [0, 0, 1], w, REFLECT, t.map(U)); if (back) this.tri([t[0], t[2], t[1]].map((q) => P(q, z - 0.015)), [0, 0, -1], g, 0); } return this;
  }
  geo() { const b = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 4], ['uv', this.uv, 2]] as const) b.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return b; }
}
const ngon = (n: number, a0 = 0) => Array.from({ length: n }, (_, i) => [Math.cos(a0 + (i / n) * 2 * Math.PI), Math.sin(a0 + (i / n) * 2 * Math.PI)]), SQ = [[-1, -1], [1, -1], [1, 1], [-1, 1]], DIA = ngon(4), TRI = [[0, 1], [-1, -0.78], [1, -0.78]], INV = [[0, -1], [1, 0.78], [-1, 0.78]];
const shape = (s: string, far: boolean) => (s === 'give' ? INV : s === 'lights' || s === 'bendl' || s === 'bendr' ? TRI : s === 'prio' ? DIA : s === 'stop' ? ngon(8, Math.PI / 8) : s === 'noentry' || s === 'ring' || s === 'speed' ? ngon(far ? 7 : 16, Math.PI / 2) : SQ);
const STEEL = 0x8d949a;
function signGeo(p: number, far: boolean) {
  const G = new Parts(), name = p >= 32 ? 'speed' : SIGNS[p] ?? 'give'; far ? G.tube(0, 0, 0, 2.7, 0.045, 3, STEEL) : G.tube(0, 0, 0, 2.95, 0.035, 5, STEEL);
  if (name === 'chevl' || name === 'chevr') return G.plate(cellOf(p), 1.5, 0.62, SQ).geo();
  if (name === 'ringgive') return G.plate(SIGNS.indexOf('ring'), 2.75, 0.42, shape('ring', far)).plate(0, 1.9, 0.46, INV).geo();
  return G.plate(cellOf(p), 2.5, name === 'speed' || name === 'noentry' ? 0.42 : 0.46, shape(name, far)).geo();
}
/** Traffic light; `arm` 0 a post, 1 and 2 with a second set of lenses over the road. */
function signalGeo(arm: number, far: boolean) {
  const G = new Parts(), L = [0, 4.6, 7.4][arm], head = (x: number, y: number) => { G.box(x, y, 0.06, 0.34, 1.05, far ? 0.1 : 0.22, 0x1c1f21); [RED, YELLOW, GREEN].forEach((m, i) => { const c = [0x5a1512, 0x5a4410, 0x0f4a26][i]; G.add((far ? new THREE.PlaneGeometry(0.24, 0.24) : new THREE.CircleGeometry(0.125, 10)).translate(x, y + 0.84 - i * 0.32, far ? 0.13 : 0.18), c, m); if (!far) G.box(x, y + 0.97 - i * 0.32, 0.25, 0.27, 0.02, 0.16, 0x1c1f21); }); };
  G.tube(0, 0, 0, arm ? 5.9 : 3.5, arm ? 0.1 : 0.06, far ? 3 : 6, STEEL); head(0, 2.35); if (arm) { G.box(-L / 2, 5.72, 0, L, 0.1, 0.1, STEEL); head(-L + 0.3, 4.85); } return G.geo();
}
function lampGeo(far: boolean) {
  const G = new Parts(); if (far) return G.tube(0, 0, 0, 8, 0.09, 3, STEEL).box(0, 8.1, 1.1, 0.1, 0.08, 2.2, STEEL).box(0, 8.18, 2.1, 0.3, 0.1, 0.8, 0xc9ccc8, 1).geo();
  return G.tube(0, 0, 0, 8, 0.1, 6, STEEL, 0.06).tube(0, 0, 0, 0.9, 0.17, 6, STEEL, 0.14).add(new THREE.BoxGeometry(0.07, 0.07, 1.1).rotateX(-0.35).translate(0, 8.12, 0.5), STEEL).box(0, 8.27, 1.45, 0.07, 0.07, 1, STEEL).box(0, 8.25, 2.1, 0.26, 0.09, 0.75, STEEL).box(0, 8.22, 2.1, 0.22, 0.03, 0.66, 0xe9e2cf, 1).geo();
}
function pylonGeo(far: boolean) {
  const G = new Parts(), c = 0x9aa0a3, H = 27, arm = (y: number, w: number) => G.box(0, y, 0, w * 2, 0.35, 0.35, c), leg = (x: number, z: number) => { const g = new THREE.BoxGeometry(far ? 0.5 : 0.24, H, far ? 0.5 : 0.24).translate(0, H / 2, 0), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const t = 1 - (p.getY(i) / H) * 0.86; p.setX(i, p.getX(i) + x * 2.2 * t); p.setZ(i, p.getZ(i) + z * 2.2 * t); } G.add(g, c); };
  if (far) { leg(-1, 0); leg(1, 0); arm(17, 4); arm(22, 5); return G.geo(); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) leg(x, z); arm(16, 4.2); arm(20, 5.4); arm(24, 3.8);
  for (let k = 0; k < 5; k++) { const y = 1 + k * 4.4, t = 2.2 * (1 - ((y + 2) / H) * 0.86), h = 4.4, w = Math.hypot(2 * t, h), a = Math.atan2(h, 2 * t) * (k % 2 ? 1 : -1); for (const s of [-1, 1]) { G.add(new THREE.BoxGeometry(w, 0.12, 0.12).rotateZ(a * s).translate(0, y + h / 2, s * t), c); G.add(new THREE.BoxGeometry(0.12, 0.12, w).rotateX(a * s).translate(s * t, y + h / 2, 0), c); } }
  for (const [y, w] of [[16, 4], [20, 5.2], [24, 3.6]]) for (const s of [-1, 1]) G.box(s * w, y - 1.3, 0, 0.16, 1.3, 0.16, 0x5b6a6e); return G.geo();
}
/** Near and far shape of a kind. */
function geometry(k: Kind, p: number, far: boolean): THREE.BufferGeometry {
  const G = new Parts(), wood = 0x7a5534, red = 0xb3271e;
  switch (k) {
    case 'sign': return signGeo(p, far);
    case 'signal': return signalGeo(p, far);
    case 'lamp': return lampGeo(far);
    case 'pylon': return pylonGeo(far);
    case 'stop': G.box(0, 2.4, 0, 1.5, 0.1, 3.6, 0x5d666c).box(0.65, 0.25, 0, 0.05, 2, 3.4, 0x9fb4bd); if (far) return G.box(0, 0, 0, 0.1, 2.4, 0.1, STEEL).geo();
      for (const z of [-1.65, 1.65]) G.box(0.65, 0, z, 0.08, 2.4, 0.08, 0x4a5257).box(-0.55, 0, z, 0.06, 2.4, 0.06, 0x4a5257); return G.box(0.35, 0.42, 0, 0.4, 0.06, 2.4, wood).box(0.35, 0, 0.9, 0.3, 0.42, 0.06, 0x4a5257).box(0.35, 0, -0.9, 0.3, 0.42, 0.06, 0x4a5257).box(0, 2.32, 0, 1, 0.05, 2.6, 0xfff4dc, 0.7).tube(-0.4, 2.1, 0, 2.7, 0.035, 5, STEEL).plate(SIGNS.indexOf('bus'), 2.45, 0.32, SQ, true, -0.4, 2.15).geo();
    case 'bench': G.box(0, 0.42, 0, 1.6, 0.07, 0.42, wood); return far ? G.geo() : G.box(0, 0.62, -0.22, 1.6, 0.32, 0.05, wood).box(-0.6, 0, 0, 0.07, 0.42, 0.4, 0x3b3f42).box(0.6, 0, 0, 0.07, 0.42, 0.4, 0x3b3f42).geo();
    case 'bin': return far ? G.box(0, 0, 0, 0.42, 0.85, 0.42, 0x3f6b4c).geo() : G.tube(0, 0, 0, 0.8, 0.2, 8, 0x3f6b4c, 0.25).box(0, 0.8, 0, 0.36, 0.05, 0.36, 0x2b4a35).geo();
    case 'hydrant': return far ? G.box(0, 0, 0, 0.24, 0.75, 0.24, red).geo() : G.tube(0, 0, 0, 0.6, 0.12, 8, red).box(0, 0.42, 0, 0.44, 0.12, 0.12, red).add(new THREE.SphereGeometry(0.14, 8, 4).translate(0, 0.62, 0), red).geo();
    case 'bollard': case 'block': return far ? G.box(0, 0, 0, 0.18, 0.85, 0.18, 0x44494c).geo() : G.tube(0, 0, 0, 0.85, 0.08, 7, 0x44494c).tube(0, 0, 0.6, 0.12, 0.085, 7, 0xe8e8e4).box(0, 0.84, 0, 0.12, 0.03, 0.12, 0x44494c).geo();
    case 'gate': G.box(0, 0, 0, 0.24, 1.8, 0.24, 0x6b6f72); if (far) return G.box(0, 0.3, -1.3, 0.04, 1.2, 2.4, 0x4d5b52).geo(); for (let i = 0; i < 7; i++) G.box(0, 0.25, -0.35 - i * 0.36, 0.03, 1.3, 0.03, 0x4d5b52); return G.box(0, 0.25, -1.4, 0.05, 0.06, 2.4, 0x4d5b52).box(0, 1.5, -1.4, 0.05, 0.06, 2.4, 0x4d5b52).geo();
    case 'lift': G.box(0, 0, 0, 0.36, 1.05, 0.36, 0xd98a1f); for (let i = 0; i < (far ? 1 : 6); i++) { const h = far ? 3.8 : 3.8 / 6; G.add(new THREE.BoxGeometry(0.1, h, 0.06).translate(0, 0.9 + h * (i + 0.5), 0.1).rotateZ(0.12), i % 2 ? red : 0xeeeeea); } return G.geo();
    case 'pole': return G.tube(0, 0, 0, 9, 0.14, far ? 3 : 7, 0x8b7d68, 0.1).box(0, 8.3, 0, 1.9, 0.1, 0.1, 0x6f6658).geo();
    case 'mast': return G.tube(0, 0, 0, 18, 0.24, far ? 4 : 8, STEEL, 0.12).box(0, 17.6, 0, 2, 0.4, 2, 0xe4e0d2, 1).geo();
    case 'fountain': G.tube(0, 0, 0, 0.6, 2.4, far ? 8 : 16, 0xb9b2a3).add(new THREE.CircleGeometry(2.3, far ? 8 : 16).rotateX(-Math.PI / 2).translate(0, 0.48, 0), 0x4f8ea3); return far ? G.geo() : G.tube(0, 0, 0.4, 0.9, 0.22, 8, 0xa9a294, 0.16).tube(0, 0, 1.25, 0.14, 0.2, 10, 0xb9b2a3, 0.8).add(new THREE.CircleGeometry(0.78, 10).rotateX(-Math.PI / 2).translate(0, 1.37, 0), 0x6aa6b8).tube(0, 0, 1.35, 1, 0.05, 6, 0xdfeff4, 0.02).geo();
    case 'booth': G.box(0, 0, 0, 1.8, 2.5, 2.4, 0xe2e4e2).box(0, 2.5, 0, 2.2, 0.16, 2.9, 0x2f4d63); return far ? G.geo() : G.box(-0.91, 1, 0, 0.04, 1.1, 1.8, 0x5e7785, 0.5).box(0, 1, 1.21, 1.3, 1.1, 0.04, 0x5e7785, 0.5).geo();
    default: return G.box(0, 0, 0, 0.2, 1, 0.2, STEEL).geo();
  }
}

/** Sheet with all sign faces, drawn once: 8 x 5 cells of 128 px. */
function signSheet() {
  const S = 128, c = document.createElement('canvas'); c.width = CELLS[0] * S; c.height = CELLS[1] * S; const g = c.getContext('2d')!, BLUE = '#12499b', RED = '#c4161c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const at = (i: number, f: () => void) => { g.save(); g.translate((i % CELLS[0]) * S + S / 2, Math.floor(i / CELLS[0]) * S + S / 2); g.beginPath(); g.rect(-S / 2, -S / 2, S, S); g.clip(); f(); g.restore(); };
  const poly = (P: number[][], k: number, col: string) => { g.fillStyle = col; g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x * k, -y * k) : g.moveTo(x * k, -y * k))); g.fill(); }, all = (col: string) => { g.fillStyle = col; g.fillRect(-S, -S, 2 * S, 2 * S); }, disc = (r: number, col: string) => { g.fillStyle = col; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }, line = (w: number, col: string, ...P: number[][]) => { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }, text = (t: string, size: number, col: string, y = 0) => { g.font = `800 ${size}px "Overpass Variable", Arial, sans-serif`; g.fillStyle = col; g.fillText(t, 0, y, 112); };
  const warn = (f: () => void) => { all(RED); poly(TRI, 60, RED); g.save(); g.translate(0, 5); poly(TRI, 38, '#fff'); g.restore(); f(); }, man = (col: string) => { g.fillStyle = col; g.beginPath(); g.arc(3, -20, 6, 0, 7); g.fill(); line(8, col, [2, -12], [0, 6]); line(6, col, [0, 5], [-11, 26]); line(6, col, [0, 5], [11, 26]); line(5, col, [2, -9], [-12, 2]); line(5, col, [2, -9], [13, 3]); };
  const chev = (d: number) => { all(RED); for (const x of [-34, 6]) line(17, '#fff', [d * (x - 4), -44], [d * (x + 24), 0], [d * (x - 4), 44]); };
  const bend = (d: number) => warn(() => line(9, '#111', [-d * 9, 30], [-d * 9, 10], [d * 9, -4], [d * 9, -20]));
  const F: Record<string, () => void> = {
    give: () => { all(RED); g.save(); g.translate(0, -5); poly(INV, 38, '#fff'); g.restore(); }, stop: () => { all('#fff'); poly(ngon(8, Math.PI / 8), 57, RED); text('STOP', 40, '#fff', 3); }, prio: () => { all('#fff'); poly(DIA, 57, '#111'); poly(DIA, 55, '#fff'); poly(DIA, 40, '#f5b800'); },
    noentry: () => { all(RED); g.fillStyle = '#fff'; g.fillRect(-42, -11, 84, 22); }, oneway: () => { all(BLUE); line(15, '#fff', [0, 46], [0, -14]); poly([[0, 0.8], [-0.5, 0.05], [0.5, 0.05]], 60, '#fff'); }, cross: () => { all(BLUE); poly([[0, 0.84], [-0.86, -0.7], [0.86, -0.7]], 58, '#fff'); g.save(); g.translate(0, 9); g.scale(0.9, 0.9); man('#111'); g.restore(); for (const x of [-30, -18, 18, 30]) line(4, '#111', [x * 0.8, 36], [x, 40]); },
    ringgive: () => all('#fff'), lights: () => warn(() => { [RED, '#e0a100', '#1b8a3c'].forEach((q, i) => { g.fillStyle = q; g.beginPath(); g.arc(0, -10 + i * 17, 7, 0, 7); g.fill(); }); }), bendl: () => bend(-1), bendr: () => bend(1), chevl: () => chev(-1), chevr: () => chev(1),
    park: () => { all(BLUE); text('P', 104, '#fff', 8); }, bus: () => { all(BLUE); g.fillStyle = '#fff'; g.fillRect(-42, -30, 84, 52); g.fillStyle = BLUE; g.fillRect(-36, -22, 50, 18); g.fillRect(20, -22, 16, 32); for (const x of [-24, 22]) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, 24, 10, 0, 7); g.fill(); g.fillStyle = BLUE; g.beginPath(); g.arc(x, 24, 5, 0, 7); g.fill(); } },
    ring: () => { all(BLUE); for (let i = 0; i < 3; i++) { g.save(); g.rotate((i * 2 * Math.PI) / 3); g.lineWidth = 11; g.strokeStyle = '#fff'; g.beginPath(); g.arc(0, 0, 32, 0.25, 1.75, false); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(Math.cos(-0.35) * 32, Math.sin(-0.35) * 32); g.lineTo(18, 9); g.lineTo(47, 12); g.fill(); g.restore(); } }, lift: () => all('#fff'),
  };
  SIGNS.forEach((n, i) => at(i, F[n])); for (let v = 10; v <= 130; v += 10) at(15 + v / 10, () => { all(RED); disc(42, '#fff'); text(String(v), v > 99 ? 44 : 58, '#111', 4); });
  at(32, () => all('#fff')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** One material for every object: colours, sign sheet, night glow, signs that light up in the headlights, and the lenses of the traffic lights. */
function material(map: THREE.Texture, batched: boolean) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map }); m.customProgramCacheKey = () => (batched ? 'infra' : 'board');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNight: ENV.uNight, uLamp: ENV.uLamp, uHL: ENV.uHL, uHD: ENV.uHD, uClock: clock });
    s.vertexShader = 'uniform float uClock;varying vec3 vWi;varying float vLit;\n' + LIGHT_GLSL + '\n' + s.vertexShader.replace('#include <color_vertex>', `vColor=color;vLit=0.;
      #ifdef USE_BATCHING_COLOR
      if(color.a>2.5){vec3 q=lightState(getBatchingColor(getIndirectIndex(gl_DrawID)).r,uClock);vLit=color.a<3.5?q.x:color.a<4.5?q.y:q.z;}
      #endif`).replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wi=vec4(transformed,1.);\n#ifdef USE_BATCHING\nwi=batchingMatrix*wi;\n#endif\nvWi=(modelMatrix*wi).xyz;');
    s.fragmentShader = NIGHT_GLSL + 'float gGlow=0.;varying vec3 vWi;varying float vLit;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb*=vColor.rgb;').replace('#include <opaque_fragment>', `
      if(vColor.a>2.5)outgoingLight=mix(outgoingLight*.6,vColor.a<3.5?vec3(1.4,.06,.03):vColor.a<4.5?vec3(1.4,.7,.04):vec3(.05,1.15,.35),vLit),gGlow=vLit*.9;
      else if(uNight>.01){if(vColor.a>1.5)outgoingLight+=diffuseColor.rgb*(.1+min(1.1,beam(vec3(vWi.x,uHL.z,vWi.z)).r*1.6))*uNight;else gGlow=vColor.a*uLamp*.8,outgoingLight+=diffuseColor.rgb*vColor.a*3.2*vec3(1.,.82,.55)*uLamp+diffuseColor.rgb*(beam(vWi)*.5+vec3(1.,.7,.42)*.05)*uNight;}
      #include <opaque_fragment>
      gl_FragColor.a+=gGlow;`);
  };
  return m;
}

/** Metres at which a kind changes to its far shape and at which it is no longer drawn. */
export const LOD: Partial<Record<Kind, [number, number]>> = { sign: [55, 230], signal: [70, 340], lamp: [90, 420], stop: [70, 320], bench: [30, 110], bin: [30, 110], hydrant: [30, 100], bollard: [30, 130], block: [30, 130], gate: [45, 200], lift: [55, 240], pylon: [260, 1100], pole: [90, 420], mast: [120, 900], fountain: [60, 260], booth: [60, 280] };
export const tier = (k: Kind, d: number, q = 1) => { const [n, f] = LOD[k] ?? [50, 200]; return d < n * q ? 0 : d < f * q ? 1 : 2; };
const CAP = 1600, SLOTS = 6, BW = 512, BH = 320, ROW = 60;
interface Hot { x: number; y: number; z: number; id: string; slot: number; yaw: number }

/** All roadside objects around the car in one draw call (a batched mesh with its own culling per object), plus one for the direction boards. */
export class InfraView {
  group = new THREE.Group(); count = 0; private mesh: THREE.BatchedMesh; private map = signSheet(); private ids = new Map<string, number>(); private at = { x: 0, z: 0 }; private last = { x: NaN, z: NaN }; private M = new THREE.Matrix4(); private C = new THREE.Color(); private used = 0;
  private near: Hot[] = []; private down = new Map<string, { t: number; dir: number }>(); private geoms: number[] = [];
  private boards: THREE.Mesh; private sheet: THREE.DataTexture; private slots: (string | null)[] = Array(SLOTS).fill(null); private paper = document.createElement('canvas'); private paperTex: THREE.CanvasTexture; private boardKey = '';
  constructor(private slotsOf: () => Iterable<{ cx: number; cz: number; lod: number; props: Float32Array; boards: BoardAt[] }>, private renderer: THREE.WebGLRenderer, private quality = 1) {
    // every shape once, near and far
    const list: [string, THREE.BufferGeometry][] = []; for (const k of KINDS) { if (!LOD[k]) continue; const P = k === 'sign' ? [...SIGNS.keys(), ...Array.from({ length: 13 }, (_, i) => 33 + i)] : k === 'signal' ? [0, 1, 2] : [0]; for (const p of P) for (const far of [0, 1]) list.push([`${k}${p}/${far}`, geometry(k, p, !!far)]); }
    const nv = list.reduce((s, [, g]) => s + g.getAttribute('position').count, 0); this.mesh = new THREE.BatchedMesh(CAP, nv, 0, material(this.map, true));
    for (const [k, g] of list) { this.ids.set(k, this.mesh.addGeometry(g)); g.dispose(); } const g0 = this.ids.get('lamp0/0')!; for (let i = 0; i < CAP; i++) { const id = this.mesh.addInstance(g0); this.mesh.setVisibleAt(id, false); this.geoms.push(g0); } this.mesh.setColorAt(0, this.C.setRGB(0, 0, 0));
    this.mesh.sortObjects = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = -5.5; this.mesh.layers.enable(1); this.group.add(this.mesh);
    this.sheet = new THREE.DataTexture(new Uint8Array(BW * 2 * BH * 3 * 4), BW * 2, BH * 3); this.sheet.colorSpace = THREE.SRGBColorSpace; this.sheet.generateMipmaps = true; this.sheet.minFilter = THREE.LinearMipmapLinearFilter; this.sheet.magFilter = THREE.LinearFilter; this.sheet.anisotropy = 8; this.sheet.needsUpdate = true;
    this.paper.width = BW; this.paper.height = BH; this.paperTex = new THREE.CanvasTexture(this.paper); this.paperTex.colorSpace = THREE.SRGBColorSpace; this.paperTex.flipY = false; this.paperTex.generateMipmaps = false;
    this.boards = new THREE.Mesh(new THREE.BufferGeometry(), material(this.sheet, false)); this.boards.visible = false; this.boards.renderOrder = -5.4; this.group.add(this.boards);
  }
  /** Choose what is drawn, and how finely, when the car has moved on or the loaded map has changed. */
  update(x: number, z: number, dt: number, car: Car | null, force = false, time = clock.value) {
    clock.value = time % CYCLE; if (car) this.knock(car, dt);
    if (!force && Math.hypot(x - this.last.x, z - this.last.z) < 12) return; this.last = { x, z }; this.at = { x: Math.round(x), z: Math.round(z) };
    const { mesh, M, C } = this; let n = 0; this.near = []; const B: { b: BoardAt; X: number; Z: number; d: number }[] = [];
    const R: { d: number; P: Float32Array; i: number; X: number; Z: number; k: Kind; t: number }[] = [];
    for (const s of this.slotsOf()) {
      const X = s.cx * CHUNK, Z = s.cz * CHUNK, P = s.props;
      for (let i = 0; i < P.length; i += PROP) { const k = KINDS[P[i]], d = Math.hypot(P[i + 1] + X - x, P[i + 3] + Z - z), t = tier(k, d, this.quality); if (t < 2) R.push({ d, P, i, X, Z, k, t }); }
      for (const b of s.boards) { const d = Math.hypot(b.x + X - x, b.z + Z - z); if (d < 260 * this.quality) B.push({ b, X, Z, d }); }
    }
    if (R.length > CAP) R.sort((a, b) => a.d - b.d);
    for (const { P, i, X, Z, k, t, d } of R) {
      if (n >= CAP) break; const p = P[i + 5], arm = k === 'signal' ? signalBits(p).arm : 0, v = k === 'signal' ? (arm >= 8 ? 2 : arm ? 1 : 0) : k === 'sign' ? p : 0, g = this.ids.get(`${k}${v}/${t}`); if (g === undefined) continue;
      const wx = P[i + 1] + X, wz = P[i + 3] + Z, id = Math.round(wx * 10) + ',' + Math.round(wz * 10), fall = this.down.get(id); this.pose(wx, P[i + 2], wz, P[i + 4], fall); mesh.setMatrixAt(n, M);
      if (this.geoms[n] !== g) { mesh.setGeometryIdAt(n, g); this.geoms[n] = g; } if (k === 'signal') mesh.setColorAt(n, C.setRGB(p, 0, 0)); if (n >= this.used) mesh.setVisibleAt(n, true); if (d < 40 && BREAKS.has(P[i])) this.near.push({ x: wx, y: P[i + 2], z: wz, id, slot: n, yaw: P[i + 4] }); n++;
    }
    for (let i = n; i < this.used; i++) mesh.setVisibleAt(i, false); this.used = this.count = n; mesh.visible = n > 0;
    B.sort((a, b) => a.d - b.d); this.panels(B.slice(0, SLOTS));
  }
  private pose(x: number, y: number, z: number, yaw: number, fall?: { t: number; dir: number }) { this.M.makeRotationY(-yaw); if (fall) { const a = Math.min(1.45, fall.t * fall.t * 9 + 0.1); this.M.premultiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(fall.dir), 0, Math.sin(fall.dir)), -a)); } this.M.setPosition(x - this.at.x, y, z - this.at.z); }
  /** Thin posts give way: the object falls over and the car loses a little speed. */
  private knock(car: Car, dt: number) {
    const s = car.s, fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    for (const q of this.near) {
      let f = this.down.get(q.id); if (!f) { const dx = q.x - s.x, dz = q.z - s.z, a = dx * fx + dz * fz, b = dx * -fz + dz * fx; if (Math.abs(a) > 2.4 || Math.abs(b) > 1.05 || Math.abs(q.y - s.y) > 1.5 || Math.hypot(s.vx, s.vz) < 0.7) continue; f = { t: 0, dir: Math.atan2(s.vx, -s.vz) }; this.down.set(q.id, f); if (this.down.size > 200) this.down.delete(this.down.keys().next().value!); s.vx *= 0.93; s.vz *= 0.93; this.onHit(); }
      if (f.t < 0.5) { f.t += dt; this.pose(q.x, q.y, q.z, q.yaw, f); this.mesh.setMatrixAt(q.slot, this.M); }
    }
  }
  onHit: () => void = () => {};
  /** Direction boards: each picture is painted when its board comes near and copied into its place on the sheet. */
  private panels(L: { b: BoardAt; X: number; Z: number }[]) {
    const id = (q: { b: BoardAt; X: number; Z: number }) => `${q.b.x + q.X},${q.b.z + q.Z}`, want = new Set(L.map(id)), key = [...want].join(';') + `@${this.at.x},${this.at.z}`; if (key === this.boardKey) return; this.boardKey = key; this.boards.visible = L.length > 0; if (!L.length) return;
    const G = new Parts();
    for (const q of L) {
      const k = id(q); let i = this.slots.indexOf(k); if (i < 0) { i = this.slots.findIndex((s) => !s || !want.has(s)); this.slots[i] = k; this.paint(q.b); this.paperTex.needsUpdate = true; this.renderer.copyTextureToTexture(this.paperTex, this.sheet, null, new THREE.Vector2((i % 2) * BW, Math.floor(i / 2) * BH)); }
      const { b } = q, name = b.style === 2, w = name ? 1.6 : 3.4, px = name ? 96 : 16 + b.rows.length * ROW, h = (w * px) / BW, y0 = name ? 1.7 : 2.1, u0 = (i % 2) / 2, v0 = Math.floor(i / 2) / 3, c = Math.cos(b.yaw), s = Math.sin(b.yaw), ox = b.x + q.X - this.at.x, oz = b.z + q.Z - this.at.z, from = G.pos.length;
      for (const e of [0, name ? 1.6 : 3.4]) G.tube(e, 0, 0, y0 + h, name ? 0.04 : 0.07, 5, STEEL); G.box(w / 2, y0, -0.03, w, h, 0.03, 0x7d8489); for (let j = from / 3 * 2; j < G.uv.length; j += 2) { G.uv[j] = u0 + 0.006; G.uv[j + 1] = v0 + (BH - 4) / BH / 3; }
      const F = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]; for (const [a, d] of F) { G.pos.push(a * w, y0 + d * h, 0.08); G.nor.push(0, 0, 1); G.col.push(1, 1, 1, REFLECT); G.uv.push(u0 + a / 2, v0 + ((1 - d) * px) / BH / 3); }
      for (let j = from; j < G.pos.length; j += 3) { const X = G.pos[j], Zz = G.pos[j + 2], a = G.nor[j], d = G.nor[j + 2]; G.pos[j] = ox + c * X - s * Zz; G.pos[j + 1] += b.y; G.pos[j + 2] = oz + s * X + c * Zz; G.nor[j] = c * a - s * d; G.nor[j + 2] = s * a + c * d; }
    }
    this.boards.geometry.dispose(); this.boards.geometry = G.geo(); this.boards.geometry.computeBoundingSphere();
  }
  private paint(b: BoardAt) {
    const g = this.paper.getContext('2d')!, name = b.style === 2, H = name ? 96 : 16 + b.rows.length * ROW, bg = name ? '#ffffff' : b.style ? '#0b6b3a' : '#12499b', ink = name ? '#111' : '#fff'; g.fillStyle = '#fff'; g.fillRect(0, 0, BW, BH); g.fillStyle = bg; g.fillRect(0, 0, BW, H); g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(6, 6, BW - 12, H - 12);
    g.fillStyle = ink; g.textBaseline = 'middle'; const font = (n: number) => (g.font = `700 ${n}px "Overpass Variable", Arial, sans-serif`); if (name) { font(52); g.textAlign = 'center'; g.fillText(b.rows[0].text, BW / 2, 51, BW - 40); return; }
    b.rows.forEach((r, i) => { const y = 8 + (i + 0.5) * ROW; g.save(); g.translate(44, y); g.rotate((r.arrow * Math.PI) / 4); g.lineWidth = 8; g.beginPath(); g.moveTo(0, 20); g.lineTo(0, -10); g.stroke(); g.beginPath(); g.moveTo(0, -24); g.lineTo(-14, -4); g.lineTo(14, -4); g.fill(); g.restore(); font(40); g.textAlign = 'left'; g.fillText(r.text, 82, y + 3, r.km ? 318 : 410); if (r.km) { g.textAlign = 'right'; g.fillText(String(r.km), BW - 22, y + 3); } });
  }
  /** After a lost graphics context the sheet of direction boards is empty: paint them again. */
  redo() { this.slots.fill(null); this.boardKey = ''; this.last.x = NaN; }
  place(ox: number, oz: number) { this.group.position.set(this.at.x - ox, 0, this.at.z - oz); }
  dispose() { this.mesh.dispose(); (this.mesh.material as THREE.Material).dispose(); this.map.dispose(); this.sheet.dispose(); this.paperTex.dispose(); this.boards.geometry.dispose(); (this.boards.material as THREE.Material).dispose(); }
}
