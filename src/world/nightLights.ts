import * as THREE from 'three';
import { ENV } from './daytime';

/** Lamps that a wet road mirrors. Each is worked out in the road's own shader, so the scene is not drawn twice. */
export const MIRRORED = { low: 6, medium: 10, high: 20 } as const;
/** Metres from the eye beyond which no lamp is mirrored. */
export const REACH = 150;
/** x, y, z, r, g, b per lamp. */
const W = 6;

/** Collects the lamps near the eye and keeps the nearest. The last ones fade out with distance, so none switches off in plain sight. */
export class Shine {
  n = { value: 0 }; pos: { value: Float32Array }; col: { value: Float32Array }; private buf: number[] = []; private order: number[] = []; private d: number[] = [];
  constructor(readonly max: number) { this.pos = { value: new Float32Array(max * 4) }; this.col = { value: new Float32Array(max * 3) }; }
  begin() { this.buf.length = this.d.length = this.order.length = 0; }
  /** `ex, ez` the eye, `fx, fz` where it looks. A lamp behind it cannot be mirrored in front of it. */
  add(ex: number, ez: number, fx: number, fz: number, x: number, y: number, z: number, r: number, g: number, b: number) {
    const dx = x - ex, dz = z - ez; if (dx * fx + dz * fz < 0) return; const d = Math.hypot(dx, dz); if (d > REACH || r + g + b <= 0) return; this.order.push(this.d.length); this.d.push(d); this.buf.push(x, y, z, r, g, b);
  }
  end() {
    const { d, order, buf, max } = this, P = this.pos.value, C = this.col.value; order.sort((a, b) => d[a] - d[b]); const R = order.length > max ? d[order[max]] : REACH, n = Math.min(max, order.length);
    for (let i = 0; i < n; i++) { const q = order[i], k = q * W, f = Math.min(1, Math.max(0, (R - d[q]) / (R * 0.3))); P[i * 4] = buf[k]; P[i * 4 + 1] = buf[k + 1]; P[i * 4 + 2] = buf[k + 2]; P[i * 4 + 3] = 1; for (let c = 0; c < 3; c++) C[i * 3 + c] = buf[k + 3 + c] * f; }
    this.n.value = n;
  }
  get uniforms() { return { uLN: this.n, uLP: this.pos, uLC: this.col }; }
  /** `rough` small for a puddle, larger for wet asphalt. The long streak towards the eye comes out of the half vector by itself. */
  glsl() {
    return `uniform int uLN;uniform vec4 uLP[${this.max}];uniform vec3 uLC[${this.max}];
// the player's car stands in the way of lamps behind it: a box from its nose (uHL) 4.6 m back
float past(vec2 q,vec3 l){vec2 d=vec2(dot(l.xz,uHD),dot(l.xz,vec2(-uHD.y,uHD.x)));d+=vec2(1e-4)*step(abs(d),vec2(1e-4));vec2 a=(vec2(-4.6,-.92)-q)/d,b=(vec2(0.,.92)-q)/d,lo=min(a,b),hi=max(a,b);float t=max(max(lo.x,lo.y),0.),e=min(hi.x,hi.y);return t<e&&t<.95?smoothstep(.95,1.55,l.y*t):1.;}
vec3 shine(vec3 p,vec3 vd,vec2 rip,float rough){vec3 s=vec3(0.);vec2 g=p.xz-uHL.xy,q=vec2(dot(g,uHD),dot(g,vec2(-uHD.y,uHD.x)));bool car=dot(g,g)<260.&&abs(p.y-uHL.z)<3.;for(int i=0;i<${this.max};i++){if(i>=uLN)break;vec3 l=uLP[i].xyz-p;float d2=dot(l,l);vec3 h=normalize(l*inversesqrt(d2)-vd);
 vec2 e=h.xz/h.y+rip;float t=dot(e,e)/rough;if(t>30.)continue;   // most lamps end here for most pixels
 float c=1.-clamp(dot(h,-vd),0.,1.);s+=uLC[i]*(exp(-t)+.12*exp(-t*.11))*(.04+.96*c*c*c*c*c)/(1.+d2*.0012)*(car?past(q,l):1.);}return s;}\n`;
  }
}

const QUAD = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
/** Light that spills over around lamps, windows and signs. Works on the finished picture: nothing in the scene has to change for it, and by day it costs nothing. */
export class Bloom {
  /** given up on a computer that is too slow for it */ off = false;
  private grab: THREE.FramebufferTexture | null = null; private rt: THREE.WebGLRenderTarget[] = []; private size = new THREE.Vector2(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private scene = new THREE.Scene(); private quad: THREE.Mesh;
  private mk = (fragmentShader: string, more: Record<string, THREE.IUniform> = {}, blend: Partial<THREE.ShaderMaterialParameters> = {}) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: 'varying vec2 v;uniform sampler2D t;uniform vec2 px;\n' + fragmentShader, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, ...more }, depthTest: false, depthWrite: false, ...blend });
  // the hue of a lamp is kept: the brightest channel decides
  private bright = this.mk('vec3 q(vec2 o){vec3 c=texture2D(t,v+o*px).rgb;float m=max(c.r,max(c.g,c.b));return c*smoothstep(.76,1.,m);}void main(){gl_FragColor=vec4((q(vec2(-1.,-1.))+q(vec2(1.,-1.))+q(vec2(-1.,1.))+q(vec2(1.,1.)))*.25,1.);}');
  private down = this.mk('void main(){vec3 c=texture2D(t,v).rgb*4.;c+=texture2D(t,v+px*vec2(-1.,-1.)).rgb+texture2D(t,v+px*vec2(1.,-1.)).rgb+texture2D(t,v+px*vec2(-1.,1.)).rgb+texture2D(t,v+px).rgb;gl_FragColor=vec4(c/8.,1.);}');
  private static UP = 'vec3 up(){vec3 c=(texture2D(t,v+px*vec2(-.5,-.5)).rgb+texture2D(t,v+px*vec2(.5,-.5)).rgb+texture2D(t,v+px*vec2(-.5,.5)).rgb+texture2D(t,v+px*.5).rgb)*2.;return (c+texture2D(t,v+px*vec2(-1.,0.)).rgb+texture2D(t,v+px*vec2(1.,0.)).rgb+texture2D(t,v+px*vec2(0.,-1.)).rgb+texture2D(t,v+px*vec2(0.,1.)).rgb)/12.;}';
  private up = this.mk(Bloom.UP + 'void main(){gl_FragColor=vec4(up()*.62,1.);}', {}, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  /** laid over like a second exposure, so nothing burns out; a little noise hides the steps of 8-bit colour in the dark sky */
  private last = this.mk(Bloom.UP + 'uniform float k;void main(){vec3 c=up()*k;c+=(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5)/255.*step(.002,c.r+c.g+c.b);gl_FragColor=vec4(max(c,0.),0.);}', { k: { value: 0 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor });
  constructor(private R: THREE.WebGLRenderer) { this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bright); this.quad.frustumCulled = false; this.scene.add(this.quad); }
  /** How strong it is now: none by day, more when the air is wet. */
  static strength() { return ENV.uLamp.value * (0.35 + 0.65 * ENV.uNight.value) * (0.8 + 0.35 * ENV.uHaze.value); }
  render() {
    const k = Bloom.strength(); if (this.off || k < 0.02) return; const { R, size, quad } = this; R.getDrawingBufferSize(size); const w = size.x, h = size.y; if (w < 64 || h < 64) return;
    if (!this.grab || this.grab.image.width !== w || this.grab.image.height !== h) { this.free(); this.grab = new THREE.FramebufferTexture(w, h); this.grab.minFilter = this.grab.magFilter = THREE.LinearFilter; for (let i = 0, a = w >> 2, b = h >> 2; i < 5 && a > 7 && b > 7; i++, a >>= 1, b >>= 1) this.rt.push(new THREE.WebGLRenderTarget(a, b, { depthBuffer: false })); }
    R.copyFramebufferToTexture(this.grab); const clear = R.autoClear; R.autoClear = false;
    const pass = (m: THREE.ShaderMaterial, from: THREE.Texture, sx: number, sy: number, to: THREE.WebGLRenderTarget | null) => { m.uniforms.t.value = from; m.uniforms.px.value.set(1 / sx, 1 / sy); quad.material = m; R.setRenderTarget(to); R.render(this.scene, this.cam); };
    const T = this.rt; pass(this.bright, this.grab, w, h, T[0]); for (let i = 1; i < T.length; i++) pass(this.down, T[i - 1].texture, T[i - 1].width, T[i - 1].height, T[i]); for (let i = T.length - 1; i > 0; i--) pass(this.up, T[i].texture, T[i].width, T[i].height, T[i - 1]);
    this.last.uniforms.k.value = k; pass(this.last, T[0].texture, T[0].width, T[0].height, null); R.autoClear = clear;
  }
  private free() { this.grab?.dispose(); this.grab = null; for (const t of this.rt) t.dispose(); this.rt.length = 0; }
  dispose() { this.free(); this.quad.geometry.dispose(); for (const m of [this.bright, this.down, this.up, this.last]) m.dispose(); }
}
