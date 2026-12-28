import * as THREE from 'three';
import { CHUNK, SEA, toWorld } from '../core/geo';
import type { Profile } from '../core/config';
import { ENV, FOG } from './daytime';
import type { Materials } from './materials';
import type { Far } from './pack';

/** Coarse horizon terrain. Cells covered by streamed chunks are cut out of the index. */
export class FarTerrain {
  mesh: THREE.Mesh; private n: number; private gx = NaN; private gz = NaN; private pos: Float32Array; private col: Float32Array; private idx: Uint32Array;
  constructor(private far: Far, mats: Materials, p: Profile) {
    const n = (this.n = p.farCells), V = (n + 1) ** 2; this.pos = new Float32Array(V * 3); this.col = new Float32Array(V * 3); this.idx = new Uint32Array(n * n * 6);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(V * 3), 3)); g.setIndex(new THREE.BufferAttribute(this.idx, 1));
    this.mesh = new THREE.Mesh(g, mats.terrainFar); this.mesh.frustumCulled = false; this.mesh.renderOrder = -1.5;
  }
  update(x: number, z: number, has: (cx: number, cz: number) => boolean, force = false) {
    const cx = Math.round(x / CHUNK), cz = Math.round(z / CHUNK), n = this.n, g = this.mesh.geometry, moved = cx !== this.gx || cz !== this.gz;
    if (!moved && !force) return;
    if (moved) {
      this.gx = cx; this.gz = cz; const nor = g.getAttribute('normal') as THREE.BufferAttribute, F = this.far, S = CHUNK;
      const C: Record<number, number[]> = { 0: [0.42, 0.35, 0.21], 1: [0.36, 0.32, 0.25], 2: [0.2, 0.26, 0.09], 3: [0.1, 0.16, 0.06], 4: [0.35, 0.31, 0.13], 10: [0.1, 0.17, 0.17], 11: [0.28, 0.26, 0.13] };
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const X = (cx + i - n / 2) * S, Z = (cz + j - n / 2) * S, k = (j * (n + 1) + i) * 3, h = F.at(X, Z); this.pos[k] = X - cx * S; this.pos[k + 1] = h - 1.5; this.pos[k + 2] = Z - cz * S;
        const dx = F.at(X - S, Z) - F.at(X + S, Z), dz = F.at(X, Z - S) - F.at(X, Z + S), l = Math.hypot(dx, 2 * S, dz); nor.setXYZ(k / 3, dx / l, (2 * S) / l, dz / l);
        const c = C[F.coverAt(X, Z)] ?? C[0], sn = h > 2900 ? Math.min(1, (h - 2900) / 500) : 0; for (let q = 0; q < 3; q++) this.col[k + q] = c[q] * (1 - sn) + 0.85 * sn;
      }
      for (const a of ['position', 'color', 'normal']) g.getAttribute(a).needsUpdate = true;
    }
    let q = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (has(cx + i - n / 2, cz + j - n / 2)) continue; const a = j * (n + 1) + i, b = a + 1, c = a + n + 1; this.idx[q++] = a; this.idx[q++] = c; this.idx[q++] = b; this.idx[q++] = b; this.idx[q++] = c; this.idx[q++] = c + 1; }
    g.setDrawRange(0, q); g.index!.needsUpdate = true;
  }
  place(ox: number, oz: number) { this.mesh.position.set(this.gx * CHUNK - ox, 0, this.gz * CHUNK - oz); }
}

export function sky(clouds: THREE.Texture) {
  // drawn after the solid world and only where nothing covers it
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uCl: { value: clouds }, uFog: { value: FOG }, uSun: ENV.uSunR, uMoon: ENV.uMoon, uTop: ENV.uTop, uSunC: ENV.uSunC, uNight: ENV.uNight, uWarm: ENV.uWarm, uT: ENV.uTime, uCloud: ENV.uCloud, uHaze: ENV.uHaze },
    vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform sampler2D uCl;uniform vec3 uFog,uSun,uMoon,uTop,uSunC;uniform float uNight,uWarm,uT,uCloud,uHaze;float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.),s=max(dot(v,uSun),0.),day=1.-uNight;vec3 c=mix(uFog,uTop,pow(y,.52));
      float az=max(dot(normalize(v.xz+1e-4),normalize(uSun.xz)),0.);c+=uSunC*uWarm*pow(az,3.)*exp(-y*5.5)*.42*max(.25,day);
      float mo=smoothstep(.75,1.,uNight)*(1.-uCloud);float up=smoothstep(-.12,.02,uSun.y),lo=smoothstep(.25,.0,uSun.y),mn=max(dot(v,uMoon),0.);c+=uSunC*up*(1.-mo)*(smoothstep(.99962-lo*.0002,.99985-lo*.0002,s)*2.6+pow(s,700.)*(2.2-lo)+pow(s,9.)*.13);c+=vec3(.85,.9,1.)*smoothstep(.35,.9,uNight)*(1.-uCloud)*(smoothstep(.99955,.9997,mn)*.9+pow(mn,220.)*.09);
      if(mo>0.){vec3 a=v*170.;vec2 q=abs(v.y)>.6?a.xz:vec2(atan(v.z,v.x)*170.,a.y);vec2 id=floor(q);float r=h(id);c+=vec3(.9,.95,1.)*step(.988,r)*mo*smoothstep(.04,.3,v.y)*smoothstep(.5,.1,length(fract(q)-.5))*(.25+.75*fract(r*913.))*(.8+.2*sin(uT*2.+r*900.));}
      c+=uSunC*day*(1.-uCloud)*pow(s,5.)*exp(-y*2.2)*.16;
      if(v.y>.015){vec2 p=v.xz/(v.y+.11)*.2+uT*.0006,sd=normalize(uSun.xz+1e-4)*.022;float big=texture2D(uCl,p*.37+.31).g,a=texture2D(uCl,p).r*.62+texture2D(uCl,p*2.7+.17).r*.24+big*.42,q=a-texture2D(uCl,p+sd).g*.62-texture2D(uCl,p*.37+.31+sd*.6).g*.42;
        float lo2=.66-.38*uCloud,al=smoothstep(lo2,lo2+.16+.2*uCloud,a),core=smoothstep(lo2+.05,lo2+.34,a),lit=clamp(.62+q*2.1-core*.42,0.,1.);
        vec3 hi=mix(vec3(1.02,1.,.97),uFog*1.1+uSunC*(.3+.35*az)*uWarm,clamp(uWarm+uNight,0.,1.)),sh=mix(mix(uFog,uTop,.42)*.92,uFog*.62,clamp(uNight+uWarm*.5,0.,1.));vec3 cl=mix(sh,hi,lit);cl+=uSunC*day*(1.-uCloud)*pow(s,14.)*(1.-core)*.5;cl=mix(cl,uFog*mix(1.12,.62,smoothstep(.35,.85,a)),uCloud);
        c=mix(c,mix(cl,uFog,exp(-v.y*13.)*.75),al*smoothstep(.015,.09,v.y)*(.93+.07*uCloud)*(1.-mo*.7));
        float ci=texture2D(uCl,v.xz/(v.y+.3)*vec2(.07,.4)+uT*.0002).r;c=mix(c,mix(hi,uFog,.3),smoothstep(.5,.95,ci)*(1.-al)*(1.-uCloud)*(1.-mo)*smoothstep(.12,.5,v.y)*.42);}
      c=mix(c,uFog,uHaze*(1.-.35*y));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), m); s.frustumCulled = false; s.renderOrder = 5; return s;
}
export function water(noise: THREE.Texture) {
  const u = { uT: { value: 0 }, uO: { value: new THREE.Vector2() } };
  const m = new THREE.MeshLambertMaterial({ color: 0x14566b });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uNoise: { value: noise }, uSky: { value: FOG }, uTop: ENV.uTop, uSun: ENV.uSunD, uSunC: ENV.uSunC, uGlint: ENV.uGlint, uNight: ENV.uNight });
    s.vertexShader = 'varying vec3 vW;' + '\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = 'varying vec3 vW;uniform float uT;uniform vec2 uO;uniform sampler2D uNoise;uniform vec3 uSky,uTop,uSun,uSunC;uniform float uNight,uGlint;' + '\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
      vec2 p=vW.xz+uO;vec2 a=texture2D(uNoise,p*.006+vec2(uT*.006,0.)).gg-.5+texture2D(uNoise,p.yx*.017-vec2(0.,uT*.011)).gg-.5;float far=1./(1.+length(vW-cameraPosition)*.004);
      vec3 n=normalize(vec3(a.x*.5*far,1.,texture2D(uNoise,p*.011+uT*.008).g*.5*far-.25*far)),v=normalize(cameraPosition-vW);float f=.05+.75*pow(1.-max(dot(n,v),0.),4.);
      outgoingLight=mix(outgoingLight*(.8+a.x*.7),mix(uSky,uTop,.45),f)+uSunC*uGlint*pow(max(dot(reflect(-v,n),uSun),0.),90.)*mix(.75,.25,uNight);
      #include <opaque_fragment>`);
  };
  const w = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000, 24, 24).rotateX(-Math.PI / 2), m); w.position.y = SEA; w.frustumCulled = false; w.renderOrder = -1;
  return { mesh: w, u };
}
/** Baku TV Tower (310 m, position from OpenStreetMap) - a simple lathe with beacon bulb. */
export function tvTower() {
  const pts = [[11, 0], [7, 14], [5, 60], [4.2, 170], [9, 174], [10, 178], [10, 188], [5, 193], [3, 196], [2.2, 240], [1.1, 262], [0.6, 310]].map(([r, y]) => new THREE.Vector2(r, y));
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), new THREE.MeshLambertMaterial({ color: 0xcfcac0 })), [x, z] = toWorld(49.823371, 40.351558); m.userData = { x, z }; return m;
}
