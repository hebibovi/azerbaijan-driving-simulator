import * as THREE from 'three';
import type { Profile } from '../core/config';

export const FOG = new THREE.Color(0xc3d3de);
const LIN = 'vec3 lin(vec3 c){return pow(c,vec3(2.2));}';
function canvas(n: number) { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d', { willReadFrequently: true })!] as const; }
function rng(s: number) { return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }

function noiseTexture() {
  const n = 256, d = new Uint8Array(n * n * 4), r = rng(7), low = Array.from({ length: 32 * 32 }, r);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = x / 8, fy = y / 8, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, g = (a: number, b: number) => low[(b & 31) * 32 + (a & 31)];
    const l = (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v, k = (y * n + x) * 4;
    d[k] = 255 * r(); d[k + 1] = 255 * l; d[k + 2] = 255 * (r() < 0.02 ? 0 : 1); d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** 4 bays x 4 floors per layer. rgb = surface (multiplied by the building tint), alpha = 0 wall .. 1 glass. */
function facadeTexture(size: number, aniso: number) {
  const L = 10, S = 256, C = S / 4, out = new Uint8Array(size * size * 4 * L);
  for (let l = 0; l < L; l++) {
    const [c, g] = canvas(S), [m, a] = canvas(S), r = rng(100 + l * 31);
    g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); a.fillStyle = '#000'; a.fillRect(0, 0, S, S);
    const rect = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const win = (x: number, y: number, w: number, h: number, frame = '#ddd') => {
      rect(frame, x - 2, y - 2, w + 4, h + 4); const v = 34 + r() * 44 | 0; rect(`rgb(${v},${v + 12},${v + 22})`, x, y, w, h);
      a.fillStyle = '#fff'; a.fillRect(x, y, w, h); if (r() < 0.45) { rect(`rgba(230,220,200,${0.25 + r() * 0.4})`, x, y, w * (0.3 + r() * 0.3), h); }
      rect(frame, x + w / 2 - 1, y, 2, h);
    };
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const X = x * C, Y = y * C;
      if (l === 0) { rect('#e9e4da', X, Y + 58, C, 6); rect('#f8f4ea', X, Y + 55, C, 3); rect('#efe9dc', X + 14, Y + 6, 36, 48); win(X + 19, Y + 14, 26, 36, '#8a7458'); rect('#fff8ea', X + 14, Y + 5, 36, 5); if (y % 2) { rect('#6d675e', X + 13, Y + 44, 38, 2); for (let k = 0; k < 9; k++) rect('#6d675e', X + 14 + k * 4.4, Y + 44, 1, 9); } }
      else if (l === 1) { rect('#c9c5bc', X, Y, C, 2); rect('#c9c5bc', X, Y, 2, C); if (x % 2) { rect('#dcd6ca', X + 5, Y + 32, 54, 26); win(X + 8, Y + 10, 48, 22); rect('#b9b2a4', X + 5, Y + 32, 54, 2); if (r() < 0.5) rect('#c9b893', X + 6, Y + 34, 52, 22); } else win(X + 16, Y + 14, 32, 30); if (r() < 0.35) rect('#efefef', X + 4, Y + 48, 12, 9); }
      else if (l === 2) { rect('#8fa3b0', X, Y, C, C); for (let k = 0; k < 2; k++) { const v = 70 + r() * 40 | 0; rect(`rgb(${v},${v + 28},${v + 46})`, X + k * 32 + 1, Y + 1, 30, 52); a.fillStyle = '#fff'; a.fillRect(X + k * 32 + 1, Y + 1, 30, 52); } rect('#9fb4c0', X, Y + 54, C, 10); }
      else if (l === 3) { if ((x + y) % 2) win(X + 18, Y + 16, 28, 26, '#f7f3ea'); rect('#f1ece2', X, Y + 60, C, 4); }
      else if (l === 4) { for (let k = 0; k < 8; k++) rect(k % 2 ? '#e6e6e6' : '#fafafa', X + k * 8, Y, 8, C); if (y === 1) win(X + 6, Y + 14, 52, 16, '#999'); }
      else if (l === 5) { for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { const v = 225 + r() * 30 | 0; rect(`rgb(${v},${v - 4},${v - 12})`, X + i * 32 + (j % 2) * 8, Y + j * 16, 31, 15); } if (x % 2) win(X + 15, Y + 12, 34, 32, '#7a6248'); }
      else if (l === 6) { rect('#eae6df', X, Y + 56, C, 8); if (x % 2) { win(X + 4, Y + 8, 56, 44, '#5a6066'); rect('rgba(190,205,215,.55)', X + 2, Y + 36, 60, 18); } else win(X + 14, Y + 10, 36, 40, '#5a6066'); }
      else if (l === 9) { if (y === 3) { win(X + 3, Y + 12, 58, 50, '#444'); rect(['#b5483a', '#2f6f9f', '#3c7d4c', '#c08a2c'][x], X, Y, C, 11); } else if (y % 2) win(X + 14, Y + 14, 36, 32); }
    }
    for (let k = 0; k < 220; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '70,60,45' : '255,255,255'},${r() * 0.05})`; g.fillRect(r() * S, r() * S, 2 + r() * 10, 8 + r() * 50); }
    const [q, qg] = canvas(size), get = (s: HTMLCanvasElement) => { qg.clearRect(0, 0, size, size); qg.imageSmoothingQuality = 'high'; qg.drawImage(s, 0, 0, size, size); return qg.getImageData(0, 0, size, size).data; }; void q;
    const C1 = get(c), A1 = get(m);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const s = (y * size + x) * 4, t = ((size - 1 - y) * size + x + l * size * size) * 4; out[t] = C1[s]; out[t + 1] = C1[s + 1]; out[t + 2] = C1[s + 2]; out[t + 3] = A1[s]; }
  }
  const t = new THREE.DataArrayTexture(out, size, size, L); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; return t;
}

const DITHER = `float bayer(vec2 p){ivec2 i=ivec2(p)&3;int v[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);return (float(v[i.y*4+i.x])+.5)/16.;}`;

export class Materials {
  noise = noiseTexture(); facade: THREE.DataArrayTexture; bld: THREE.MeshLambertMaterial; conc: THREE.MeshLambertMaterial; tree: THREE.MeshLambertMaterial; lamp: THREE.MeshLambertMaterial; terrainFar: THREE.MeshLambertMaterial;
  constructor(p: Profile) {
    this.facade = facadeTexture(p.facade, p.aniso);
    this.bld = this.building(null);
    this.conc = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.conc.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor=vec4(pow(color.rgb,vec3(1.75)),1.);'); };
    this.tree = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.lamp = new THREE.MeshLambertMaterial({ color: 0x8d949a });
    this.terrainFar = new THREE.MeshLambertMaterial({ vertexColors: true });
  }
  building(fade: { value: number } | null) {
    const m = new THREE.MeshLambertMaterial(), fac = this.facade;
    m.customProgramCacheKey = () => (fade ? 'bf' : 'b');
    m.onBeforeCompile = (s) => {
      s.uniforms.uFac = { value: fac }; s.uniforms.uSky = { value: FOG }; if (fade) s.uniforms.uFade = fade;
      s.vertexShader = 'attribute vec4 bcol;attribute float layer;varying vec4 vB;varying vec2 vF;varying vec3 vW;' + LIN + '\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvB=vec4(lin(bcol.rgb),layer);vF=uv;vW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = (fade ? 'uniform float uFade;' + DITHER : '') + 'uniform mediump sampler2DArray uFac;uniform vec3 uSky;varying vec4 vB;varying vec2 vF;varying vec3 vW;' + LIN + '\n' +
        s.fragmentShader.replace('#include <map_fragment>', `${fade ? 'if(uFade<bayer(gl_FragCoord.xy))discard;' : ''}
        float glass=0.;vec3 bc=vB.rgb;float ly=floor(vB.a+.5);
        if(ly<14.5){vec4 f=texture(uFac,vec3(vF,ly));glass=f.a;bc=mix(vB.rgb*lin(f.rgb),lin(f.rgb),f.a);}
        diffuseColor.rgb=bc;`).replace('#include <opaque_fragment>', `
        if(glass>.01){vec3 vd=normalize(vW-cameraPosition);float fr=pow(1.-abs(dot(vd,normalize(vWN))),3.);outgoingLight=mix(outgoingLight,uSky*.8,glass*(.16+.6*fr));}
        #include <opaque_fragment>`);
      s.vertexShader = 'varying vec3 vWN;' + '\n' + s.vertexShader.replace('vB=vec4', 'vWN=normal;vB=vec4'); s.fragmentShader = 'varying vec3 vWN;' + '\n' + s.fragmentShader;
    };
    return m;
  }
  /** ground colour + baked shade for one chunk */
  terrain(tex: THREE.Texture, n: number) {
    const m = new THREE.MeshLambertMaterial({ map: tex }), noise = this.noise;
    m.customProgramCacheKey = () => 't';
    m.onBeforeCompile = (s) => {
      s.uniforms.uN = { value: n }; s.uniforms.uNoise = { value: noise };
      s.vertexShader = 'uniform float uN;varying vec2 vG;varying vec2 vP;' + '\n' + s.vertexShader.replace('#include <uv_vertex>', 'vP=position.xz;vG=(.5+position.xz/500.*(uN-1.))/uN;');
      s.fragmentShader = 'uniform sampler2D uNoise;varying vec2 vG;varying vec2 vP;' + '\n' + s.fragmentShader.replace('#include <map_fragment>', `vec4 gt=texture2D(map,vG);vec3 nz=texture2D(uNoise,vP*.21).rgb;float n2=texture2D(uNoise,vP*.013).g;
        diffuseColor.rgb=gt.rgb*(.78+.2*nz.r+.18*nz.g)*(.86+.28*n2)*gt.a;`);
    };
    return m;
  }
  road(tex: THREE.Texture, n: number, walk: boolean) {
    const m = new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: walk ? -1 : -2, polygonOffsetUnits: walk ? -2 : -6, depthWrite: !walk }), noise = this.noise;
    m.customProgramCacheKey = () => (walk ? 'w' : 'r');
    m.onBeforeCompile = (s) => {
      s.uniforms.uN = { value: n }; s.uniforms.uNoise = { value: noise };
      s.vertexShader = `uniform float uN;attribute vec4 ra;${walk ? '' : 'attribute vec3 re;varying vec3 vE;'}varying vec4 vA;varying vec2 vG;varying vec2 vP;` + '\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <uv_vertex>', `vP=position.xz;vA=ra;${walk ? '' : 'vE=re;'}vG=(.5+position.xz/500.*(uN-1.))/uN;`);
      s.fragmentShader = `uniform sampler2D uNoise;${walk ? '' : 'varying vec3 vE;'}varying vec4 vA;varying vec2 vG;varying vec2 vP;` + '\n' + s.fragmentShader.replace('#include <map_fragment>', walk ? `
        float sh=texture2D(map,vG).a;vec3 nz=texture2D(uNoise,vP*.4).rgb;float fw=fwidth(vP.x)+fwidth(vP.y);
        vec2 t=abs(fract(vec2(vA.x,vA.y)/.8)-.5);float j=smoothstep(.46,.5,max(t.x,t.y))*(1.-smoothstep(.05,.3,fw));
        float kerb=smoothstep(vA.z-.12,vA.z,abs(vA.x));diffuseColor.rgb=(vec3(.42,.39,.35)*(.85+.2*nz.g+.08*nz.r)-j*.07-kerb*.06)*sh;` : `
        float sh=texture2D(map,vG).a;vec3 nz=texture2D(uNoise,vP*.37).rgb;vec3 big=texture2D(uNoise,vP*.021).rgb;
        float u=vA.x,v=vA.y,hw=vA.z,ln=vA.w,d=min(vE.x,vE.y),fu=max(fwidth(u),1e-4);
        vec3 c;
        if(ln<0.){c=vec3(.36,.29,.2)*(.8+.3*nz.g+.12*nz.r)*(1.-.18*smoothstep(.5,.0,abs(abs(u)-hw*.45)));}
        else{
          c=vec3(.082,.083,.087)*(.78+.26*nz.r+.3*big.g);
          c*=1.+.35*smoothstep(hw-.8,hw,abs(u));
          float flg=floor(vE.z+.5),one=mod(flg,2.),zb=mod(floor(flg/2.),2.),mj=mod(floor(flg/4.),2.),nom=mod(floor(flg/8.),2.);
          float mk=0.;float cov=clamp(.13/fu,0.,1.);
          if(nom<.5){
            float lw=2.*hw/ln,k=floor((u+hw)/lw+.5),x=abs(u+hw-k*lw),w=.07;
            float line=(1.-smoothstep(w-fu*.5,w+fu*.5,x))*step(.5,k)*step(k,ln-.5);
            float centre=(1.-one)*(1.-step(.5,abs(k-ln*.5)));
            float dash=step(fract(v/9.),.4);
            if(centre>.5&&ln>3.5){float x2=abs(x-.14);line=(1.-smoothstep(w-fu*.5,w+fu*.5,x2));dash=1.;}
            mk=line*dash;
            float e=abs(abs(u)-(hw-.28));mk=max(mk,(1.-smoothstep(w-fu*.5,w+fu*.5,e))*max(mj,step(3.5,ln)));
            mk*=smoothstep(11.,12.,d);
            if(zb>.5){float z=step(6.8,d)*step(d,10.2);mk=max(mk,z*smoothstep(.5,.44,abs(fract(u)-.5)*2.)*step(abs(u),hw-.3));}
          }
          c=mix(c,vec3(.62,.62,.58),mk*(.72+.2*nz.r)*mix(.6,1.,cov));
        }
        diffuseColor.rgb=c*sh;`);
    };
    return m;
  }
  dispose() { this.facade.dispose(); this.noise.dispose(); for (const m of [this.bld, this.conc, this.tree, this.lamp, this.terrainFar]) m.dispose(); }
}
