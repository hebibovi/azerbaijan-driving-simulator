import * as THREE from 'three';
import { ENV, FOG } from '../world/daytime';
import type { Tier } from './tiers';

const VERT = 'varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEPTH = 'uniform highp sampler2D uZ;uniform vec4 uProj;/* near, far, tan x, tan y */\nfloat dist(vec2 u){float z=texture2D(uZ,u).x;return uProj.x*uProj.y/(uProj.y-z*(uProj.y-uProj.x));}\nvec3 eye(vec2 u){float d=dist(u);return vec3((u*2.-1.)*uProj.zw*d,d);}\nfloat ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n';
/** Lamps whose light is seen in the air. */
export const MAX_BEAMS = 24;

/** Everything that happens to the picture after the street is drawn. The street is drawn in linear HDR; surfaces that give light say so in the alpha channel (above 1), and only they bloom. */
export class Post {
  main: THREE.WebGLRenderTarget; private half: THREE.WebGLRenderTarget; private half2: THREE.WebGLRenderTarget; private air: THREE.WebGLRenderTarget; private chain: THREE.WebGLRenderTarget[] = [];
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh; private scene = new THREE.Scene(); private airScene = new THREE.Scene(); private hulls: THREE.InstancedMesh; private white: THREE.DataTexture; private black: THREE.DataTexture;
  private ao: THREE.ShaderMaterial; private soft: THREE.ShaderMaterial; private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private last: THREE.ShaderMaterial; private hull: THREE.ShaderMaterial; private proj = { value: new THREE.Vector4() };
  /** speed 0..1 for the blurred edges */ rush = 0; /** 0..1: how much there is in the air for light to fall on */ haze = 0.3; private lamps = 0; private A: THREE.InstancedBufferAttribute; private D: THREE.InstancedBufferAttribute; private C: THREE.InstancedBufferAttribute;
  constructor(samples: number) {
    const rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, ...o });
    this.main = rt({ depthBuffer: true, samples }); this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.half = rt({ type: THREE.UnsignedByteType, format: THREE.RedFormat }); this.half2 = rt({ type: THREE.UnsignedByteType, format: THREE.RedFormat }); this.air = rt(); for (let i = 0; i < 5; i++) this.chain.push(rt());
    const px = (v: number[]) => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; }; this.white = px([255, 255, 255, 255]); this.black = px([0, 0, 0, 0]);
    const mat = (f: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'varying vec2 vU;\n' + f, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    const z = { value: this.main.depthTexture }, tx = () => ({ value: new THREE.Vector2() });
    // eight looks around each point: what stands close in front of its surface takes light from it
    this.ao = mat(DEPTH + `void main(){vec3 p=eye(vU);if(p.z>90.){gl_FragColor=vec4(1.);return;}
      vec3 dx=dFdx(p),dy=dFdy(p),n=normalize(cross(dx,dy));if(n.z>0.)n=-n;float a=ign(gl_FragCoord.xy)*6.2832,R=.85,k=0.;vec2 s=R/(uProj.zw*2.*p.z);s=min(s,vec2(.09,.14));
      for(int i=0;i<8;i++){float r=(float(i)+.5)/8.,t=a+float(i)*2.39996;vec2 u=vU+vec2(cos(t),sin(t))*s*sqrt(r);vec3 v=eye(u)-p;float l=length(v)+1e-4;k+=max(0.,dot(v/l,n)-.12-.0015*p.z)*smoothstep(R*1.6,R*.35,l);}
      gl_FragColor=vec4(mix(clamp(1.-k*.34,0.,1.),1.,smoothstep(45.,90.,p.z)));}`, { uZ: z, uProj: this.proj });
    this.soft = mat(DEPTH + 'uniform sampler2D uT;uniform vec2 uD;void main(){float c=dist(vU),s=0.,w=0.;for(int j=-1;j<=2;j++)for(int i=-1;i<=2;i++){vec2 u=vU+(vec2(i,j)-.5)*uD;float k=step(abs(dist(u)-c),.12+c*.03)+.001;s+=texture2D(uT,u).r*k;w+=k;}gl_FragColor=vec4(s/w);}', { uZ: z, uProj: this.proj, uT: { value: null }, uD: tx() });
    this.down = mat('uniform sampler2D uT;uniform vec2 uD;uniform float uPick;void main(){vec4 s=vec4(0.);for(int j=0;j<2;j++)for(int i=0;i<2;i++){vec4 c=texture2D(uT,vU+(vec2(i,j)-.5)*uD*2.);if(uPick>.5){c.rgb=min(c.rgb,vec3(12.))*clamp(c.a-1.,0.,1.);c.a=1.;}s+=c;}gl_FragColor=s*.25;}', { uT: { value: null }, uD: tx(), uPick: { value: 0 } });
    this.up = mat('uniform sampler2D uT,uB;uniform vec2 uD;uniform float uK;void main(){vec3 s=texture2D(uT,vU).rgb*4.;for(int i=0;i<4;i++){float a=float(i)*1.5708;vec2 d=vec2(cos(a),sin(a));s+=texture2D(uT,vU+d*uD).rgb*2.+texture2D(uT,vU+(d+d.yx*vec2(-1.,1.))*uD).rgb;}gl_FragColor=vec4(texture2D(uB,vU).rgb+s/16.*uK,1.);}', { uT: { value: null }, uB: { value: null }, uD: tx(), uK: { value: 1 } });
    this.last = mat(`uniform sampler2D uT,uAo,uGl,uAir;uniform float uExp,uRush,uAsp,uGlow,uNight;
      vec3 aces(vec3 c){c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*(c/.6);c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.432951)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
      void main(){vec2 q=vU-vec2(.5,.52);vec3 c=texture2D(uT,vU).rgb;
      float e=smoothstep(.27,.62,length(q*vec2(1.,.62)))*uRush;
      if(e>.01){float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));for(int i=1;i<7;i++)c+=texture2D(uT,vU-q*e*.085*(float(i)-j)/6.).rgb;c/=7.;}   // streaks run away from the middle, where the car stays sharp
      c*=texture2D(uAo,vU).r;c+=texture2D(uAir,vU).rgb;c+=texture2D(uGl,vU).rgb*uGlow;
      c=aces(c*uExp);float l=dot(c,vec3(.2126,.7152,.0722));
      c=max(mix(vec3(l),c,1.1),0.);vec3 s=sqrt(c);s=mix(s,s*s*(3.-2.*s),.3*smoothstep(.0,.35,l));s+=.017*exp(-s*9.);   // more contrast in the middle
      s=s*(1.-.018)+vec3(.012,.016,.024)*(1.-smoothstep(0.,.35,l));               // the darkest parts keep their detail
      c=s*s*mix(vec3(.9,1.,1.14),vec3(1.05,1.,.92),smoothstep(.02,.55,l));       // cool shadows, warm light
      c*=1.-.2*smoothstep(.35,1.,length(q*vec2(1.15,1.)))*(1.-.3*uNight);
      gl_FragColor=linearToOutputTexel(vec4(c,1.));gl_FragColor.rgb+=(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5)/255.;}`,
      { uT: { value: this.main.texture }, uAo: { value: this.white }, uGl: { value: this.black }, uAir: { value: this.black }, uExp: { value: 1 }, uRush: { value: 0 }, uAsp: { value: 1 }, uGlow: { value: 0.9 }, uNight: ENV.uNight });
    // light in the air: each lamp is a cone; every ray that passes through one is followed in a few steps
    const g = new THREE.CylinderGeometry(1, 0.02, 1, 14, 1).translate(0, 0.5, 0); this.A = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BEAMS * 4), 4); this.D = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BEAMS * 4), 4); this.C = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BEAMS * 4), 4);
    for (const [k, a] of [['apex', this.A], ['way', this.D], ['tint', this.C]] as const) g.setAttribute(k, a.setUsage(THREE.DynamicDrawUsage));
    this.hull = new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, defines: { STEPS: 8 }, uniforms: { uZ: z, uProj: this.proj, uFwd: { value: new THREE.Vector3() }, uRes: tx(), uFog: { value: FOG } },
      vertexShader: 'attribute vec4 apex,way,tint;varying vec3 vP;varying vec4 vA,vD,vC;void main(){vec3 d=way.xyz,a=normalize(abs(d.y)>.9?cross(d,vec3(1.,0.,0.)):cross(d,vec3(0.,1.,0.))),b=cross(a,d);vP=apex.xyz+d*position.y*apex.w+(a*position.x+b*position.z)*way.w*apex.w*1.06;vA=apex;vD=way;vC=tint;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}',
      fragmentShader: DEPTH + `uniform vec3 uFwd;uniform vec2 uRes;varying vec3 vP;varying vec4 vA,vD,vC;void main(){vec3 r=vP-cameraPosition;float t1=length(r);r/=t1;t1=min(t1,dist(gl_FragCoord.xy/uRes)/max(dot(r,uFwd),.05));
        vec3 m=vA.xyz+vD.xyz*vA.w*.55-cameraPosition;float b=dot(m,r),R=vA.w*(.56+vD.w*.6),h=b*b-dot(m,m)+R*R;if(h<0.)discard;float t0=max(0.,b-sqrt(h));t1=min(t1,b+sqrt(h));if(t1<=t0)discard;
        float s=(t1-t0)/float(STEPS),t=t0+s*ign(gl_FragCoord.xy),k=0.;for(int i=0;i<STEPS;i++){vec3 q=cameraPosition+r*t-vA.xyz;float y=dot(q,vD.xyz);if(y>0.){float w=length(q-vD.xyz*y)/(y*vD.w+.04);k+=smoothstep(1.,.15,w)*(1.-smoothstep(.45,1.,y/vA.w))/(1.+y*y*vC.a);}t+=s;}
        gl_FragColor=vec4(vC.rgb*k*s,0.);}` });
    this.hull.blending = THREE.CustomBlending; this.hull.blendSrc = THREE.OneFactor; this.hull.blendDst = THREE.OneFactor;
    this.hulls = new THREE.InstancedMesh(g, this.hull, MAX_BEAMS); this.hulls.frustumCulled = false; this.airScene.add(this.hulls); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.last); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  setSize(w: number, h: number) {
    if (this.main.width === w && this.main.height === h) return; this.main.setSize(w, h); const a = Math.ceil(w / 2), b = Math.ceil(h / 2); for (const t of [this.half, this.half2, this.air]) t.setSize(a, b);
    this.chain.forEach((t, i) => t.setSize(Math.max(2, Math.ceil(w / 2 ** (i + 1))), Math.max(2, Math.ceil(h / 2 ** (i + 1)))));
  }
  /** Forget last frame's lamps. */
  clearBeams() { this.lamps = 0; }
  /** A lamp at x, y, z (scene space) that shines `len` metres along d in a cone of slope `wide`. */
  beam(x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, wide: number, r: number, g: number, b: number, fall = 0.05) { if (this.lamps >= MAX_BEAMS) return; const i = this.lamps++; this.A.setXYZW(i, x, y, z, len); this.D.setXYZW(i, dx, dy, dz, wide); this.C.setXYZW(i, r, g, b, fall); }
  private pass(R: THREE.WebGLRenderer, m: THREE.Material, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; R.setRenderTarget(to); R.render(this.scene, this.cam); }
  /** Draw the street and finish the picture on the screen. */
  render(R: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, T: Tier) {
    const ty = Math.tan((cam.fov * Math.PI) / 360), L = this.last.uniforms, auto = R.autoClear; this.proj.value.set(cam.near, cam.far, ty * cam.aspect, ty); R.setRenderTarget(this.main); R.render(scene, cam); R.shadowMap.autoUpdate = false;
    if (T.ao) { this.pass(R, this.ao, this.half); this.soft.uniforms.uT.value = this.half.texture; this.soft.uniforms.uD.value.set(1 / this.half.width, 1 / this.half.height); this.pass(R, this.soft, this.half2); L.uAo.value = this.half2.texture; } else L.uAo.value = this.white;
    if (T.bloom) {
      const c = this.chain, d = this.down.uniforms, u = this.up.uniforms; for (let i = 0; i < c.length; i++) { const from = i ? c[i - 1] : this.main; d.uT.value = from.texture; d.uD.value.set(0.5 / from.width, 0.5 / from.height); d.uPick.value = i ? 0 : 1; this.pass(R, this.down, c[i]); }
      // up again: every level adds a wider, softer ring. The levels are reused, so each is read from its half-size copy
      for (let i = c.length - 1; i > 0; i--) { u.uT.value = c[i].texture; u.uD.value.set(1 / c[i].width, 1 / c[i].height); u.uB.value = this.black; u.uK.value = [0, 0.5, 0.42, 0.36, 0.3][i]; const m = this.up; m.blending = THREE.CustomBlending; m.blendSrc = m.blendDst = THREE.OneFactor; m.transparent = true; R.autoClear = false; this.pass(R, m, c[i - 1]); R.autoClear = auto; }
      L.uGl.value = c[0].texture;
    } else L.uGl.value = this.black;
    const n = Math.min(this.lamps, T.beams ? MAX_BEAMS : 0);
    if (n) { this.hulls.count = n; this.A.needsUpdate = this.D.needsUpdate = this.C.needsUpdate = true; if (this.hull.defines.STEPS !== T.steps) { this.hull.defines.STEPS = T.steps; this.hull.needsUpdate = true; } cam.getWorldDirection(this.hull.uniforms.uFwd.value); this.hull.uniforms.uRes.value.set(this.air.width, this.air.height); const c = R.getClearColor(new THREE.Color()), a = R.getClearAlpha(); R.setClearColor(0, 0); R.setRenderTarget(this.air); R.render(this.airScene, cam); R.setClearColor(c, a); L.uAir.value = this.air.texture; } else L.uAir.value = this.black;
    L.uExp.value = R.toneMappingExposure; L.uRush.value = T.blur ? this.rush : 0; this.pass(R, this.last, null);
  }
  dispose() { for (const t of [this.main, this.half, this.half2, this.air, ...this.chain]) t.dispose(); this.main.depthTexture?.dispose(); for (const m of [this.ao, this.soft, this.down, this.up, this.last, this.hull]) m.dispose(); this.quad.geometry.dispose(); this.hulls.geometry.dispose(); this.hulls.dispose(); this.white.dispose(); this.black.dispose(); }
}
