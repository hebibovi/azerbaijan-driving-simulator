import * as THREE from 'three';
import { ENV, FOG, LAMP_GLSL, NIGHT_GLSL } from './daytime';
import type { Weather } from './weather';

/** Falling rain and snow in a box that travels with the camera. The card moves every drop; the processor only sets a few numbers per frame. One draw call each. */
const BOX = new THREE.Vector3(30, 16, 30), FALL = { rain: 9.5, snow: 1.5 };
const COMMON = `uniform vec3 uOff,uAt;const vec3 B=vec3(${BOX.x}.,${BOX.y}.,${BOX.z}.);vec3 at(vec3 s){return uAt+mod(s*B+uOff,B)-B*.5;}float edge(vec3 p){vec3 q=abs(p-uAt)/B;return smoothstep(.5,.4,max(q.x,max(q.y,q.z)));}`;
const mod = (a: number, n: number) => ((a % n) + n) % n;
export class Drops {
  group = new THREE.Group(); private rain: THREE.LineSegments; private snow: THREE.Points; private mats: THREE.ShaderMaterial[]; private t = 0; private F = new THREE.Vector3(); private last = new THREE.Vector3(NaN, 0, 0); private vel = new THREE.Vector3();
  /** `n` drops at the heaviest; the quality profile sets it. */
  constructor(private n: number, uH: THREE.IUniform) {
    const base = () => ({ uOff: { value: new THREE.Vector3() }, uAt: { value: new THREE.Vector3() }, uNight: ENV.uNight, uFog: { value: FOG } }), seed = new Float32Array(n * 6), end = new Float32Array(n * 2), one = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const s = [Math.random(), Math.random(), Math.random()]; seed.set([...s, ...s], i * 6); end[i * 2 + 1] = 1; one.set(s, i * 3); }
    const a = new THREE.BufferGeometry(), b = new THREE.BufferGeometry(); a.setAttribute('position', new THREE.BufferAttribute(seed, 3)); a.setAttribute('end', new THREE.BufferAttribute(end, 1)); b.setAttribute('position', new THREE.BufferAttribute(one, 3));
    const rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...base(), uTail: { value: new THREE.Vector3() }, uLamp: ENV.uLamp, uHL: ENV.uHL, uHD: ENV.uHD, uLampAt: ENV.uLampAt },
      vertexShader: `${NIGHT_GLSL}${LAMP_GLSL}attribute float end;uniform vec3 uTail;varying float vA;varying vec3 vL;${COMMON}void main(){vec3 p=at(position);vL=(lampLight(p)*1.7+beam(p)*.55)*uNight;vA=edge(p)*(1.-end*.8)*smoothstep(1.3,3.,distance(p,cameraPosition));gl_Position=projectionMatrix*viewMatrix*vec4(p+uTail*end,1.);}`,
      fragmentShader: 'uniform float uNight;uniform vec3 uFog;varying float vA;varying vec3 vL;void main(){gl_FragColor=vec4(mix(uFog*1.15+.12,vec3(.1,.12,.16),uNight)+vL,vA*(.42+.3*min(1.,vL.g)));\n#include <colorspace_fragment>\n}' });
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...base(), uT: { value: 0 }, uH },
      vertexShader: `uniform float uT,uH;varying float vA;${COMMON}void main(){vec3 p=at(position+vec3(sin(uT*.8+position.y*40.),0.,cos(uT*.7+position.x*40.))*.02);vec4 q=viewMatrix*vec4(p,1.);vA=edge(p)*smoothstep(1.,2.4,-q.z);gl_Position=projectionMatrix*q;gl_PointSize=clamp((.035+.03*fract(position.x*91.))*uH/max(-q.z,1.),1.5,14.);}`,
      fragmentShader: 'uniform float uNight;varying float vA;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(mix(vec3(.93,.95,.98),vec3(.42,.46,.55),uNight),smoothstep(1.,.35,d)*vA*.85);\n#include <colorspace_fragment>\n}' });
    this.mats = [rm, sm]; this.rain = new THREE.LineSegments(a, rm); this.snow = new THREE.Points(b, sm); for (const o of [this.rain, this.snow]) { o.frustumCulled = false; o.renderOrder = 9; o.visible = false; this.group.add(o); }
  }
  /** `ox`, `oz`: world position of the scene's zero point. */
  update(dt: number, w: Weather, cam: THREE.Camera, ox: number, oz: number) {
    const c = cam.position, v = this.vel; if (dt > 0) { const x = c.x + ox, z = c.z + oz, k = 1 / dt; if (Math.hypot(x - this.last.x, z - this.last.z) < 8) v.lerp(this.F.set((x - this.last.x) * k, (c.y - this.last.y) * k, (z - this.last.z) * k), Math.min(1, dt * 8)); else v.set(0, 0, 0); this.last.set(x, c.y, z); }
    this.t += dt; const set = (o: THREE.Object3D & { geometry: THREE.BufferGeometry }, m: THREE.ShaderMaterial, k: number, fall: number, per: number) => {
      const n = Math.round(this.n * k); if (!(o.visible = n > 0)) return; o.geometry.setDrawRange(0, n * per); cam.getWorldDirection(this.F); this.F.y *= 0.4; const A = (m.uniforms.uAt.value as THREE.Vector3).copy(c).addScaledVector(this.F, 9), wx = 0.12 * fall;
      (m.uniforms.uOff.value as THREE.Vector3).set(mod(wx * this.t - A.x - ox, BOX.x), mod(-fall * this.t - A.y, BOX.y), mod(-A.z - oz, BOX.z));
    };
    set(this.rain, this.mats[0], w.rain, FALL.rain, 2); set(this.snow, this.mats[1], w.snow, FALL.snow, 1); this.mats[1].uniforms.uT.value = this.t % 1000;
    // a streak is the way a drop goes past the camera while the shutter is open
    (this.mats[0].uniforms.uTail.value as THREE.Vector3).set(v.x - 0.12 * FALL.rain, v.y + FALL.rain, v.z).multiplyScalar(0.035).clampLength(0.2, 1.4);
  }
  dispose() { this.group.removeFromParent(); this.rain.geometry.dispose(); this.snow.geometry.dispose(); for (const m of this.mats) m.dispose(); }
}

/** Water on the windscreen as the driver sees it. The blades clear what they pass; it fills again until the next sweep. */
export class Screen {
  mesh: THREE.Mesh; private u = { uAmt: { value: 0 }, uW: { value: 0 }, uT: { value: 1.7 }, uIdle: { value: 99 }, uSnow: { value: 0 }, uFog: { value: FOG } }; private amt = 0;
  constructor(at: THREE.Vector3, up: THREE.Vector3, width: number, len: number) {
    const g = new THREE.PlaneGeometry(2.6, 1.9).translate(0, 0.35, 0), x = new THREE.Vector3(1, 0, 0), n = new THREE.Vector3().crossVectors(x, up).normalize();
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 p;uniform float uAmt,uW,uT,uIdle,uSnow;uniform vec3 uFog;const float L=${len.toFixed(3)};
      vec4 h(vec2 c){vec3 q=fract(vec3(c.xyx)*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);return fract(vec4((q.x+q.y)*q.z,(q.x+q.z)*q.y,(q.y+q.z)*q.x,(q.x+q.y)*q.y));}
      float since(vec2 o){vec2 d=p-o;float r=length(d),a=(atan(d.y,d.x)-.05)/1.62;if(r>L||r<.06||a<-.01||a>1.01)return 99.;float k=acos(clamp(1.-2.*a,-1.,1.))/6.2832;return min(fract(uW-k),fract(uW+k))*uT+uIdle;}
      float drops(float size,float t){vec2 q=p/size,c=floor(q);vec4 r=h(c+size*913.);float d=length(fract(q)-.25-r.xy*.5)/(.12+.16*r.z);return smoothstep(1.,.6,d)*step(r.w*5.,t*uAmt)*(.55+.45*smoothstep(-.6,.6,(fract(q).y-.25-r.y*.5)*4.));}
      void main(){float t=min(since(vec2(${(-0.46 * width).toFixed(3)},0.)),since(vec2(${(0.06 * width).toFixed(3)},0.)));float d=max(drops(.05,t),drops(.028,t*.8)),veil=smoothstep(.5,8.,t)*uAmt*.3;
      gl_FragColor=vec4(mix(uFog*.85+.05,vec3(.9),uSnow*.6),min(.75,max(d*(.38+.25*uSnow),veil)));
      #include <colorspace_fragment>
      }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, n)); this.mesh.position.copy(at); this.mesh.renderOrder = 20; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  /** `phase` 0..1 of a sweep that takes `period` seconds; 0 is parked. */
  update(dt: number, w: Weather, phase: number, period: number, inside: boolean) {
    this.amt += (w.fall - this.amt) * Math.min(1, dt * 0.6); const u = this.u; this.mesh.visible = inside && this.amt > 0.02; u.uAmt.value = this.amt; u.uW.value = phase; u.uT.value = period; u.uSnow.value = w.share; u.uIdle.value = phase > 0 ? 0 : Math.min(99, u.uIdle.value + dt);
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
