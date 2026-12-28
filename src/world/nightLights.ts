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
