import * as THREE from 'three';
import type { Profile } from '../core/config';

import { ENV, FOG, NIGHT_GLSL, SNOW_GLSL } from './daytime';
import { PBR_GLSL, SURF } from './pbr';
import { MIRRORED, Shine } from './nightLights';
export { FOG };
const NU = { uNight: ENV.uNight, uLamp: ENV.uLamp, uShade: ENV.uShade, uHL: ENV.uHL, uHD: ENV.uHD }, WX = { uWet: ENV.uWet, uCover: ENV.uCover };
/** Shared 1 x 1 black light map for chunks without street lamps. */
const W_VERT = '#include <project_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;', GROUND_LIT = 'if(uNight>.01){vec3 gl=beam(vWp)*uNight+vec3(1.,.66,.34)*(texture2D(uLit,vG).r*1.7*uLamp+.05*uNight);outgoingLight+=diffuseColor.rgb*gl/(1.+.7*max(0.,gl.r-.5));}\n#include <opaque_fragment>';
/** building shadows: afternoon ones in the alpha of the ground picture, morning ones in the light map */
type Defined = THREE.Material & { defines?: Record<string, string> };
const SHADE = 'uniform vec2 uShade;float shade(float a,vec2 g,sampler2D l){return max(.5,1.-(1.-a)*uShade.x-texture2D(l,g).g*.46*uShade.y);}\n';
/** Wet ground. Puddles are smooth and mirror the street itself (the picture RoadMirror draws); the wet asphalt between them is rougher, so its reflection is dim and drawn out; what is dry does not mirror.
 *  `n` normal, `R` roughness of the dry surface, `pu` 0 damp .. 1 puddle, `k` how wet. */
const WET_GLSL = `uniform sampler2D uMir;uniform mat4 uMirM;uniform vec4 uMirP;uniform float uMirK,uRain,uT;uniform vec3 uSky,uTop,uSunD,uSunC;uniform float uGlint;
float puddle(vec2 p,sampler2D noise,float low){float a=texture2D(noise,p*.021).g*.62+texture2D(noise,p*.083+.3).g*.38;return smoothstep(.56-.13*uWet-low,.64-.09*uWet-low,a)*smoothstep(.15,.5,uWet);}
vec3 wetGround(vec3 dry,vec3 w,vec3 n,float R,float pu,float k,vec2 p,sampler2D noise){
 vec3 v=w-cameraPosition;float d=length(v);v/=d;float still=1.-smoothstep(30.,90.,d);
 n=normalize(mix(n,vec3(0.,1.,0.),pu*.94));
 #ifndef PLAIN
 if(uRain>.02&&still>0.){vec2 r=texture2D(noise,p*.9+vec2(uT*.7,-uT*.5)).rg-texture2D(noise,p*.9-vec2(uT*.6,uT*.8)).gr;n.xz+=r*.05*uRain*still*pu;}
 #endif
 float rough=mix(mix(R,.34,.75*k),.015,pu),c=clamp(dot(-v,n),0.,1.);float F=(.02+(1.-rough*.72)*pow(1.-c,4.6))*k*mix(.8,1.,pu);
 vec3 r=reflect(v,n);r.y=max(abs(r.y),.01);vec3 s=mix(mix(uSky*.86,uTop*1.35,clamp(r.y*1.7,0.,1.)),around(r,rough),uEnvK*.8);
 #ifndef PLAIN
 if(uMirK>0.&&(uMirM*vec4(w,1.)).w>.05){float off=abs(dot(uMirP,vec4(w,1.))),m=1.-smoothstep(.3+d*.006,1.3+d*.012,off);
  if(m>0.){vec4 q=uMirM*vec4(w,1.);vec2 u=q.xy/q.w+n.xz*vec2(.11,.16)*(.3+.7*still);float l=rough*7.5,e=rough*.075;
   #ifdef LITE
   vec3 t=textureLod(uMir,u,l+.5).rgb*.6+textureLod(uMir,u+vec2(0.,e*1.6),l+1.).rgb*.4;
   #else
   vec3 t=textureLod(uMir,u,l).rgb*.4+(textureLod(uMir,u+vec2(0.,e),l).rgb+textureLod(uMir,u-vec2(0.,e),l).rgb)*.22+textureLod(uMir,u+vec2(0.,e*2.3),l+.6).rgb*.16;
   #endif
   vec2 b=smoothstep(vec2(-.02),vec2(.03),u)*smoothstep(vec2(1.02),vec2(.97),u);s=mix(s,t,m*b.x*b.y);}}
 s+=uSunC*uGlint*ggx(n,-v,uSunD,max(rough,.09))*.05;
 #endif
 #ifdef PLAIN
 F*=.6;
 #endif
 return mix(dry,min(s,vec3(30.)),clamp(F,0.,1.));}
`;
const WETU = { uMir: SURF.uMir, uMirM: SURF.uMirM, uMirP: SURF.uMirP, uMirK: SURF.uMirK, uRain: ENV.uRain, uT: ENV.uTime, uSky: { value: FOG }, uTop: ENV.uTop, uSunD: ENV.uSunD, uSunC: ENV.uSunC, uGlint: ENV.uGlint }, PBRU = { uPc: SURF.uPc, uPn: SURF.uPn, uEnvC: SURF.uEnvC, uEnvK: SURF.uEnvK, uFine: SURF.uFine };
const GROUND_OUT = 'if(uWet>.01)outgoingLight=wetGround(outgoingLight,vWp,wN,gR,gPu,gK*(1.-snowAt(vWp.y)),vP,uNoise);\n' + GROUND_LIT;
/** lamps mirrored one by one, on the steps that do not draw the street a second time */
const ROAD_OUT = 'if(uLN>0&&uWet>.01)outgoingLight+=shine(vWp,normalize(vWp-cameraPosition),(nz.rg-.5)*mix(.075,.03,gPu),mix(.016,.005,gPu)*(1.+.4*uHaze))*(1.8+2.2*gPu)*uWet*uLamp*(1.-snowAt(vWp.y));\n' + GROUND_OUT;
/** average colour of the tiles, so that a wall keeps the tint it had while it gets the grain of the material */
const MEAN = 'const vec3 mPav=vec3(.312,.271,.217),mSto=vec3(.62,.505,.316),mPla=vec3(.677,.637,.56),mCon=vec3(.476,.456,.413),mGra=vec3(.326,.249,.158),mGrs=vec3(.066,.082,.02);\n';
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

/** 4 bays x 4 floors per layer. rgb = surface (multiplied by the building tint), alpha = 0 wall .. 1 glass.
 *  Depth is painted in (recess shadow, sill light, balcony shade), so a flat wall reads as a facade. */
function facadeTexture(size: number, aniso: number) {
  const L = 19, S = 512, C = 64, out = new Uint8Array(size * size * 4 * L), rel = new Uint8Array(size * size * 2 * L);
  for (let l = 0; l < L; l++) {
    const [c, g] = canvas(S), [m, a] = canvas(S), r = rng(100 + l * 31); g.scale(2, 2); a.scale(2, 2);
    g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); a.fillStyle = '#000'; a.fillRect(0, 0, S, S);
    const rect = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const grad = (x: number, y: number, w: number, h: number, c0: string, c1: string) => { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, c0); q.addColorStop(1, c1); g.fillStyle = q; g.fillRect(x, y, w, h); };
    const glass = (x: number, y: number, w: number, h: number) => { const v = 26 + r() * 30 | 0; grad(x, y, w, h, `rgb(${v},${v + 9},${v + 17})`, `rgb(${v + 26},${v + 38},${v + 48})`); a.fillStyle = '#fff'; a.fillRect(x, y, w, h); };
    const win = (x: number, y: number, w: number, h: number, frame = '#e8e6e0', panes = 2) => {
      rect('rgba(40,32,22,.35)', x - 3, y - 3, w + 6, 2); rect(frame, x - 1.5, y - 1.5, w + 3, h + 3); glass(x, y, w, h);
      const k = r(); if (k < 0.35) { g.fillStyle = `rgba(236,228,212,${0.45 + r() * 0.35})`; g.fillRect(x, y, w * 0.26, h); g.fillRect(x + w * 0.74, y, w * 0.26, h); a.fillStyle = '#777'; a.fillRect(x, y, w * 0.26, h); a.fillRect(x + w * 0.74, y, w * 0.26, h); } else if (k < 0.5) { rect('rgba(226,220,206,.75)', x, y, w, h * (0.25 + r() * 0.4)); }
      grad(x, y, w, h * 0.22, 'rgba(0,0,0,.6)', 'rgba(0,0,0,0)'); a.fillStyle = '#000';
      for (let i = 1; i < panes; i++) { rect(frame, x + (w * i) / panes - 0.7, y, 1.4, h); a.fillRect(x + (w * i) / panes - 0.7, y, 1.4, h); }
      rect(frame, x, y + h * 0.3, w, 1); a.fillRect(x, y + h * 0.3, w, 1);
      rect('rgba(255,252,244,.95)', x - 3, y + h + 1, w + 6, 1.8); grad(x - 3, y + h + 2.8, w + 6, 5, 'rgba(50,40,28,.4)', 'rgba(50,40,28,0)');
    };
    const ac = (x: number, y: number) => { rect('rgba(40,34,26,.4)', x + 1, y + 1.5, 13, 9); rect('#eeeeec', x, y, 13, 9); g.strokeStyle = '#8d9092'; g.lineWidth = 1; g.beginPath(); g.arc(x + 4.7, y + 4.5, 3, 0, 7); g.stroke(); rect('#c4c6c6', x + 9.5, y + 1, 0.7, 7); };
    const rail = (x: number, y: number, w: number, h: number, col = '#38352f') => { rect(col, x, y, w, 1.2); rect(col, x, y + h - 1, w, 1); for (let k = 0; k <= w; k += 2.6) rect(col, x + k, y, 0.7, h); };
    const blocks = (X: number, Y: number, h: number, w: number) => { for (let j = 0; j * h < C; j++) for (let i = -1; i * w < C; i++) { const v = 240 + r() * 15 | 0, x0 = Math.max(0, i * w + (j % 2) * w * 0.5), x1 = Math.min(C, (i + 1) * w + (j % 2) * w * 0.5); if (x1 > x0) { rect(`rgb(${v},${v - 3},${v - 9})`, X + x0, Y + j * h, x1 - x0, h); rect('rgba(110,92,66,.05)', X + x0, Y + j * h, x1 - x0, 0.6); } } };
    const SIGN = ['#a8322a', '#1f5f94', '#2f6f45', '#b9801f', '#5a3478', '#22262b', '#c4541f', '#147a78'], WORD = ['APTEK', 'MARKET', 'ÇAY EVİ', 'KAFE', 'BANK', 'OPTİKA', 'GÜL', 'KİTAB', 'ÇÖRƏK', 'BƏRBƏR', 'DÖNƏR', 'MOBİL', 'TEXNİKA', 'ŞİRNİYYAT', 'GEYİM', 'NOTARİUS'];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const X = x * C, Y = y * C;
      if (l === 0) { blocks(X, Y, 8, 21); grad(X, Y, 5, C, 'rgba(255,250,238,.9)', 'rgba(255,250,238,.9)'); rect('rgba(90,74,50,.35)', X + 5, Y, 1, C); rect('#fffaf0', X + 13, Y + 7, 38, 46); win(X + 19, Y + 14, 26, 36, '#6f573c'); rect('#fffaf0', X + 11, Y + 3.5, 42, 4.5); grad(X + 12, Y + 8, 40, 3.5, 'rgba(60,46,28,.55)', 'rgba(60,46,28,0)'); rect('#fff8ea', X + 29, Y + 1, 6, 8); rect('#fffdf6', X, Y + 57, C, 4); grad(X, Y + 61, C, 3, 'rgba(60,46,28,.5)', 'rgba(60,46,28,.1)'); if (y % 2 && x % 2) { rect('rgba(50,40,28,.45)', X + 10, Y + 53, 44, 4); rail(X + 10, Y + 38, 44, 15); } }
      else if (l === 1) { rect('#efebe2', X, Y, C, C); rect('rgba(70,62,50,.5)', X, Y, C, 1.2); rect('rgba(70,62,50,.4)', X, Y, 1, C); rect('rgba(255,255,255,.7)', X, Y + 1.2, C, 0.8); if (x % 2) { rect('rgba(38,32,26,.72)', X + 5, Y + 6, 54, 28); win(X + 8, Y + 9, 48, 24, '#d9d6cc', 4); grad(X + 5, Y + 6, 54, 10, 'rgba(0,0,0,.5)', 'rgba(0,0,0,0)'); const q = r(); rect(q < 0.3 ? '#d6c49a' : q < 0.5 ? '#a9bccb' : '#f4f1e8', X + 4, Y + 34, 56, 20); for (let k = 0; k < 7; k++) rect('rgba(80,70,56,.18)', X + 4 + k * 8, Y + 34, 0.8, 20); rect('rgba(255,255,255,.9)', X + 4, Y + 33, 56, 1.4); grad(X + 4, Y + 54, 56, 7, 'rgba(40,32,24,.55)', 'rgba(40,32,24,0)'); } else { win(X + 15, Y + 13, 34, 30, '#f4f2ec', 2 + (r() * 2 | 0)); if (r() < 0.45) ac(X + 47, Y + 47); } }
      else if (l === 2) { rect('#86a0b2', X, Y, C, C); for (let k = 0; k < 2; k++) { const v = 58 + r() * 34 | 0; grad(X + k * 32 + 1, Y + 1, 30, 50, `rgb(${v},${v + 30},${v + 52})`, `rgb(${v + 26},${v + 58},${v + 80})`); a.fillStyle = '#fff'; a.fillRect(X + k * 32 + 1, Y + 1, 30, 50); } grad(X, Y + 52, C, 12, '#5f7e94', '#7f9fb4'); rect('#c2d3de', X, Y + 51, C, 1); }
      else if (l === 3) { rect('#f7f3ea', X, Y, C, C); if ((x + y) % 2) win(X + 18, Y + 15, 28, 27, '#fffdf6'); rect('#e4dccb', X, Y + 58, C, 6); }
      else if (l === 4) { for (let k = 0; k < 16; k++) { rect(k % 2 ? '#dcdcdc' : '#fbfbfb', X + k * 4, Y, 4, C); } rect('rgba(60,60,60,.25)', X, Y, C, 1); if (y === 1) win(X + 6, Y + 14, 52, 16, '#8a8c8e', 4); }
      else if (l === 5) { blocks(X, Y, 10.67, 25); if (x % 2) win(X + 15, Y + 12, 34, 34, '#6b533a'); }
      else if (l === 6) { rect('#f6f3ec', X, Y, C, C); if (x % 2) { rect('rgba(30,30,32,.55)', X + 2, Y + 4, 60, 52); win(X + 4, Y + 7, 56, 46, '#3f454a', 3); g.fillStyle = 'rgba(196,214,224,.5)'; g.fillRect(X + 2, Y + 36, 60, 18); rect('#dfe6ea', X + 2, Y + 35, 60, 1.2); } else { rect('#c9b28c', X + 6, Y, 5, C); win(X + 17, Y + 9, 34, 42, '#3f454a'); } rect('#fffefa', X, Y + 56, C, 6); grad(X, Y + 62, C, 2, 'rgba(40,34,28,.5)', 'rgba(40,34,28,.2)'); }
      else if (l === 9) { rect('#f7f4ec', X, Y, C, C); if (y === 3) { rect('#2b2d30', X + 1, Y + 11, 62, 53); glass(X + 3, Y + 13, 58, 46); rect(SIGN[x], X, Y, C, 11); } else if (y % 2) win(X + 14, Y + 14, 36, 32); }
      else if (l === 11) { // classic with arches: pilasters, tall round-headed windows, a balcony in every other bay
        blocks(X, Y, 10.67, 32); rect('#fffaf0', X, Y, 6, C); rect('#fffaf0', X + 58, Y, 6, C); rect('rgba(90,74,50,.3)', X + 6, Y, 1, C); rect('rgba(90,74,50,.18)', X + 57, Y, 1, C);
        g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(X + 32, Y + 21, 17, Math.PI, 0); g.fill(); rect('#fffaf0', X + 15, Y + 21, 34, 33); g.save(); a.save(); for (const q of [g, a]) { q.beginPath(); q.arc(X + 32, Y + 21, 12.5, Math.PI, 0); q.lineTo(X + 44.5, Y + 53); q.lineTo(X + 19.5, Y + 53); q.closePath(); q.clip(); } win(X + 20, Y + 8, 24, 45, '#7a6247'); g.restore(); a.restore(); rect('#fff8ea', X + 29.5, Y + 2, 5, 8);
        rect('#fffdf6', X, Y + 58, C, 3.5); grad(X, Y + 61.5, C, 2.5, 'rgba(60,46,28,.45)', 'rgba(60,46,28,.1)'); if ((x + y) % 2) { rect('#efe6d2', X + 9, Y + 54, 46, 4); for (let k = 0; k < 9; k++) rect('#fffaf0', X + 10.5 + k * 5, Y + 41, 2.6, 13); rect('#fffaf0', X + 9, Y + 39.5, 46, 2.4); grad(X + 9, Y + 58, 46, 5, 'rgba(50,38,24,.5)', 'rgba(50,38,24,0)'); } }
      else if (l === 12) { // new tower clad in stone: pairs of narrow windows between broad piers, darker bays in between
        rect('#f5f1e8', X, Y, C, C); for (let j = 0; j < 4; j++) rect('rgba(100,86,64,.16)', X, Y + j * 16, C, 0.7); if (x % 2) { rect('#8d8272', X + 4, Y, 56, C); win(X + 7, Y + 8, 50, 40, '#4a4238', 3); rect('#b7ab97', X + 4, Y + 52, 56, 9); rail(X + 7, Y + 33, 50, 15, '#5b5348'); } else { rect('rgba(100,86,64,.2)', X + 31.5, Y, 0.8, C); win(X + 9, Y + 11, 17, 38, '#5a5044', 1); win(X + 38, Y + 11, 17, 38, '#5a5044', 1); if (r() < 0.25) ac(X + 25, Y + 50); } rect('#fffdf8', X, Y + 60, C, 3); }
      else if (l === 13) { // front of a stack of balconies: every flat has done its own thing
        const q = r(), base = ['#f0ece2', '#ddd3bf', '#c9d0d2', '#e6dcc6', '#b9a585'][r() * 5 | 0]; rect('#e9e4d8', X, Y, C, C); rect('rgba(34,30,26,.85)', X + 3, Y + 5, 58, 31); if (q < 0.62) win(X + 5, Y + 7, 54, 27, q < 0.3 ? '#f3f1ec' : '#a38a66', 4 + (r() * 2 | 0)); else if (q < 0.82) { grad(X + 3, Y + 5, 58, 31, '#8b8377', '#b9b0a0'); rect('#6b6459', X + 12, Y + 9, 20, 27); glass(X + 14, Y + 11, 16, 23); rect('#d9d2c4', X + 38, Y + 14, 9, 12); rect('#7d93a8', X + 48, Y + 15, 7, 9); } else { grad(X + 3, Y + 5, 58, 31, '#857c70', '#aea594'); win(X + 24, Y + 11, 28, 24, '#efece4'); rect('#4a443d', X + 10, Y + 10, 10, 26); for (let k = 0; k < 2; k++) rect('#e9e4d8', X + 3 + k * 55, Y + 5, 3, 31); }
        rect(base, X + 2, Y + 36, 60, 20); if (r() < 0.4) for (let k = 0; k < 15; k++) rect('rgba(60,50,40,.22)', X + 2 + k * 4, Y + 36, 0.7, 20); rect('#fbf9f3', X + 1, Y + 35, 62, 1.8); grad(X, Y, C, 7, 'rgba(24,20,16,.7)', 'rgba(24,20,16,.1)'); rect('#cfc8ba', X, Y + 57, C, 7); rect('rgba(50,42,32,.45)', X, Y + 56, C, 1.2); }
      else if (l === 14) { // ground floor of flats: plinth, barred windows, an entrance in every fourth bay
        rect('#ece6da', X, Y, C, C); rect('#fbf8f0', X, Y, C, 3); rect('#a39a8b', X, Y + 48, C, 16); rect('rgba(50,42,32,.4)', X, Y + 48, C, 1); for (let k = 0; k < 4; k++) rect('rgba(50,42,32,.25)', X + k * 16, Y + 48, 0.7, 16);
        if (x === (y * 3 + 1) % 4) { rect('#d8d0c0', X + 14, Y + 10, 36, 54); const m = ['#5d4634', '#3f4a50', '#6b2f2a', '#2f4a3c'][y]; rect(m, X + 18, Y + 20, 28, 44); rect('rgba(0,0,0,.4)', X + 31.6, Y + 20, 0.9, 44); glass(X + 21, Y + 24, 8, 13); glass(X + 35, Y + 24, 8, 13); rect('#e9e4d8', X + 8, Y + 12, 48, 4); grad(X + 8, Y + 16, 48, 9, 'rgba(20,16,12,.6)', 'rgba(20,16,12,0)'); rect('#f4d9a0', X + 29, Y + 17, 6, 2.4); }
        else { win(X + 17, Y + 12, 30, 27, '#efece4'); if (r() < 0.7) for (let k = 0; k < 8; k++) rect('rgba(38,36,34,.85)', X + 18 + k * 4, Y + 12, 0.8, 27); if (r() < 0.3) ac(X + 48, Y + 40); } }
      else if (l === 15) { // panel block, second series: tiled panels, wider windows, few seams
        rect('#e6e2d8', X, Y, C, C); for (let k = 0; k < 16; k++) { rect('rgba(90,84,74,.12)', X + k * 4, Y, 0.5, C); rect('rgba(90,84,74,.12)', X, Y + k * 4, C, 0.5); } rect('rgba(60,54,46,.55)', X, Y, C, 1.4); rect('rgba(60,54,46,.35)', X, Y, 1.2, C); if (x % 2) win(X + 8, Y + 12, 48, 28, '#f6f4ee', 3); else win(X + 20, Y + 12, 26, 28, '#f6f4ee'); if (x % 2) { rect('#c7b79a', X + 1.2, Y + 44, 63, 18.6); for (let k = 1; k < 8; k++) rect('rgba(70,56,36,.2)', X + k * 8, Y + 44, 0.7, 18.6); } if (r() < 0.35) ac(X + 48, Y + 45); if (r() < 0.12) { rect('#f1f1ef', X + 5, Y + 45, 8, 8); } }
      else if (l === 16) { // offices: bands of stone and of glass
        rect('#ece8df', X, Y, C, C); glass(X, Y + 12, C, 36); for (let k = 0; k < 4; k++) { rect('#3c4348', X + k * 16, Y + 12, 1.2, 36); a.fillStyle = '#000'; a.fillRect(X + k * 16, Y + 12, 1.2, 36); if (r() < 0.3) { rect('rgba(222,216,202,.7)', X + k * 16 + 1.2, Y + 12, 14.8, 6 + r() * 18); } } grad(X, Y + 12, C, 7, 'rgba(0,0,0,.6)', 'rgba(0,0,0,0)'); rect('#fffdf8', X, Y + 48, C, 2); rect('rgba(70,60,46,.25)', X, Y + 4, C, 0.7); for (let k = 0; k < 2; k++) rect('rgba(70,60,46,.22)', X + k * 32, Y + 50, 0.7, 14); }
      else if (l === 18) { // street level, quieter: awnings, plain glass, small lettering
        const k = x + y * 4, col = ['#6d3a34', '#33505f', '#4b5a45', '#7b6440', '#3b3f45', '#5d4a5f', '#87694a', '#2f4f4c'][(k * 3) % 8]; blocks(X, Y, 10.67, 32); rect('#efe7d6', X + 3, Y + 8, 58, 56); rect('#2b2c2e', X + 6, Y + 14, 52, 50); glass(X + 8, Y + 16, 30, 42); glass(X + 41, Y + 16, 15, 47); grad(X + 8, Y + 38, 30, 20, 'rgba(255,214,150,0)', 'rgba(255,214,150,.42)'); if (k % 3 === 0) for (let j = 0; j < 5; j++) rect(`rgba(${110 + r() * 110 | 0},${100 + r() * 90 | 0},${84 + r() * 80 | 0},.6)`, X + 10 + j * 5.4, Y + 47 + r() * 5, 3.4, 9);
        const word = ['Kafe', 'Mebel', 'Ofis', 'Çay evi', 'Kitab', 'Apteka', 'Parça', 'Restoran', 'Dərzi', 'Hədiyyə', 'Klinika', 'Salon', 'Pendir', 'Ayaqqabı', 'Foto', 'Zərgər'][k]; if (k % 4 === 1) { for (let j = 0; j < 9; j++) rect(j % 2 ? '#f1ece0' : col, X + 5 + j * 6, Y + 13, 6, 10); grad(X + 5, Y + 23, 54, 6, 'rgba(0,0,0,.5)', 'rgba(0,0,0,0)'); } else if (k % 4 !== 2) { rect(col, X + 5, Y + 8, 54, 7); g.fillStyle = '#f6f0e2'; } else g.fillStyle = '#3a332a';
        if (k % 4 !== 1) { g.font = '600 6px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, X + 32, Y + (k % 4 === 2 ? 5.5 : 11.7), 50); } rect('#8d877b', X, Y + 61, C, 3); }
      else if (l === 17) { // plaster front of an older street house: moulded frames, no stone joints
        rect('#f6f1e6', X, Y, C, C); rect('#fffdf8', X + 14, Y + 8, 36, 46); win(X + 19, Y + 13, 26, 37, '#8a7458'); rect('#fffdf8', X + 11, Y + 4, 42, 4); g.fillStyle = '#fffdf8'; g.beginPath(); g.moveTo(X + 12, Y + 4); g.lineTo(X + 32, Y - 0.5 + 0.8); g.lineTo(X + 52, Y + 4); g.fill(); grad(X + 13, Y + 8, 38, 3, 'rgba(60,46,28,.5)', 'rgba(60,46,28,0)'); rect('#fffdf8', X, Y + 58, C, 4); grad(X, Y + 62, C, 2, 'rgba(60,46,28,.4)', 'rgba(60,46,28,.1)'); if (x === 1 && y % 2) { rect('rgba(50,40,28,.45)', X + 9, Y + 54, 46, 4); rail(X + 9, Y + 38, 46, 16); } }
      else if (l === 10) { // street level: shop window, sign and door per bay
        const k = (x + y * 4), col = SIGN[(k * 5 + 1) % 8]; rect('#d8d2c6', X, Y, C, C); for (let j = 0; j < 4; j++) rect('rgba(70,60,46,.25)', X, Y + j * 16, C, 0.7);
        rect('#26282b', X + 3, Y + 18, 58, 44); if (k % 4 === 3) { rect('#8d9296', X + 4, Y + 19, 56, 43); for (let j = 0; j < 11; j++) rect('rgba(30,34,38,.35)', X + 4, Y + 19 + j * 4, 56, 1); }
        else { glass(X + 5, Y + 20, 34, 36); glass(X + 42, Y + 20, 17, 41); grad(X + 5, Y + 40, 34, 16, 'rgba(255,214,150,0)', 'rgba(255,214,150,.38)'); for (let j = 0; j < 6; j++) rect(`rgba(${120 + r() * 130 | 0},${110 + r() * 100 | 0},${90 + r() * 90 | 0},.7)`, X + 7 + j * 5.2, Y + 45 + r() * 5, 3.6, 10); a.fillStyle = '#999'; a.fillRect(X + 5, Y + 44, 34, 12); rect('#d8dadb', X + 44, Y + 40, 1.4, 7); }
        rect(col, X + 2, Y + 4, 60, 12.5); rect('rgba(255,255,255,.35)', X + 2, Y + 4, 60, 0.8); g.fillStyle = '#fff'; g.font = '700 8.5px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(WORD[k], X + 32, Y + 10.8, 54); grad(X + 2, Y + 16.5, 60, 6, 'rgba(0,0,0,.55)', 'rgba(0,0,0,0)'); rect('#8d877b', X, Y + 61, C, 3);
      }
    }
    if (l !== 10 && l !== 18) for (let k = 0; k < 200; k++) { g.fillStyle = `rgba(${r() < 0.6 ? '84,70,50' : '255,255,255'},${r() * 0.06})`; g.fillRect(r() * 256, r() * 256, 1 + r() * 6, 8 + r() * 46); }
    const [, qg] = canvas(size), get = (s: HTMLCanvasElement) => { qg.clearRect(0, 0, size, size); qg.imageSmoothingQuality = 'high'; qg.drawImage(s, 0, 0, size, size); return qg.getImageData(0, 0, size, size).data; };
    const C1 = get(c), A1 = get(m);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const s = (y * size + x) * 4, t = ((size - 1 - y) * size + x + l * size * size) * 4; out[t] = C1[s]; out[t + 1] = C1[s + 1]; out[t + 2] = C1[s + 2]; out[t + 3] = A1[s]; }
    // relief: glass lies back in the wall, dark paint is a recess, light paint stands out
    const o = l * size * size, H = (x: number, y: number) => { const t = (o + (y & (size - 1)) * size + (x & (size - 1))) * 4; return (1 - out[t + 3] / 255) * 1.5 + (out[t] + out[t + 1]) / 700; };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const a = H(x - 1, y) - H(x + 1, y), b = H(x, y - 1) - H(x, y + 1), k = 1 / Math.sqrt(a * a + b * b + 1), t = (o + y * size + x) * 2; rel[t] = 127.5 + a * k * 127; rel[t + 1] = 127.5 + b * k * 127; }
  }
  const make = (d: Uint8Array<ArrayBuffer>, f: THREE.PixelFormat, a: number) => { const t = new THREE.DataArrayTexture(d, size, size, L); t.format = f; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = a; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  return [make(out, THREE.RGBAFormat, aniso), make(rel, THREE.RGFormat, 2)] as const;
}

/** 2 x 2 foliage atlas: broad leaves, needles, palm frond, plain. Mips keep their coverage so distant crowns do not thin out. */
function leafTexture() {
  const S = 256, H = S / 2, [c, g] = canvas(S), r = rng(77);
  const leaf = (x: number, y: number, a: number, w: number, h: number, v: number) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgb(${v},${v},${v * 0.92 | 0})`; g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, 7); g.fill(); g.restore(); };
  for (let k = 0; k < 330; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 54 * (0.8 + 0.2 * Math.sin(a * 5)); leaf(H / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d, r() * 6.3, 3 + r() * 2, 6 + r() * 3.5, 120 + r() * 135 | 0); }
  for (let k = 0; k < 420; k++) { const y = 6 + r() * (H - 12), w = 14 + 34 * Math.sin((Math.PI * y) / H), x = H * 1.5 + (r() - 0.5) * 2 * w; leaf(x, y, (x - H * 1.5) * -0.012 + (r() - 0.5) * 0.7, 1.7, 8 + r() * 5, 105 + r() * 150 | 0); }
  for (let k = 0; k < 44; k++) { const x = 4 + k * 2.75, h = 46 * Math.sin((Math.PI * (k + 5)) / 54); for (const s of [-1, 1]) { g.strokeStyle = `rgb(${150 + r() * 100 | 0},${150 + r() * 100 | 0},140)`; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, H * 1.5); g.lineTo(x + 12, H * 1.5 + s * h); g.stroke(); } } g.strokeStyle = '#ddd'; g.lineWidth = 3; g.beginPath(); g.moveTo(2, H * 1.5); g.lineTo(H - 6, H * 1.5); g.stroke();
  g.fillStyle = '#fff'; g.fillRect(H, H, H, H);
  const mips: { data: Uint8Array<ArrayBuffer>; width: number; height: number }[] = [], base = g.getImageData(0, 0, S, S).data; let cur = new Uint8Array(S * S * 4), w = S;
  for (let i = 0; i < S * S; i++) { const a = base[i * 4 + 3]; for (let q = 0; q < 3; q++) cur[i * 4 + q] = a > 8 ? base[i * 4 + q] : 165; cur[i * 4 + 3] = a; }
  const keep = (d: Uint8Array, k: number) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * k > 115) n++; return n / (d.length / 4); }, want = keep(cur, 1);
  for (; ;) { let k = 1; while (w < S && k < 4 && keep(cur, k) < want) k += 0.1; const o = cur.slice(); for (let i = 3; i < o.length; i += 4) o[i] = Math.min(255, o[i] * k); mips.push({ data: o, width: w, height: w }); if (w === 1) break; const n = w / 2, d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let q = 0; q < 4; q++) d[(y * n + x) * 4 + q] = (cur[(y * 2 * w + x * 2) * 4 + q] + cur[(y * 2 * w + x * 2 + 1) * 4 + q] + cur[((y * 2 + 1) * w + x * 2) * 4 + q] + cur[((y * 2 + 1) * w + x * 2 + 1) * 4 + q]) / 4; cur = d; w = n; }
  void c; const t = new THREE.DataTexture(mips[0].data, S, S); t.mipmaps = mips; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}

const DITHER = `float bayer(vec2 p){ivec2 i=ivec2(p)&3;int v[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);return (float(v[i.y*4+i.x])+.5)/16.;}`;

/** Clouds as a picture that repeats: r = how thick, g = the same, softer. Made once at the start; three samples of it replace a dozen sums per pixel of sky. */
function cloudTexture() {
  const n = 256, d = new Uint8Array(n * n * 2), F = new Float32Array(n * n), r = rng(23), sm = (t: number) => t * t * (3 - 2 * t);
  for (let o = 0, c = 4, a = 0.52; o < 6; o++, c *= 2, a *= 0.5) { const L = Array.from({ length: c * c }, r), g = (i: number, j: number) => L[(j % c) * c + (i % c)]; for (let y = 0; y < n; y++) { const fy = (y / n) * c, j = fy | 0, v = sm(fy - j); for (let x = 0; x < n; x++) { const fx = (x / n) * c, i = fx | 0, u = sm(fx - i), q = (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; F[y * n + x] += a * (o < 2 ? q : 1 - Math.abs(q * 2 - 1)); } } }
  let lo = 1e9, hi = -1e9; for (const v of F) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < n * n; i++) { d[i * 2] = ((F[i] - lo) / (hi - lo)) * 255; } for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let b = -6; b <= 6; b += 3) for (let a = -6; a <= 6; a += 3) s += d[(((y + b + n) % n) * n + ((x + a + n) % n)) * 2]; d[(y * n + x) * 2 + 1] = s / 25; }
  const t = new THREE.DataTexture(d, n, n, THREE.RGFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

export class Materials {
  noise = noiseTexture(); clouds = cloudTexture(); leaves = leafTexture(); time = { value: 0 }; facade: THREE.DataArrayTexture; relief: THREE.DataArrayTexture; bld: THREE.MeshLambertMaterial; conc: THREE.MeshLambertMaterial; tree: THREE.MeshLambertMaterial; terrainFar: THREE.MeshLambertMaterial;
  /** lamps mirrored in the wet road */ shine: Shine;
  /** Low and Medium: fewer looks at the pictures per pixel, the same materials */ private defs: Record<string, string>;
  constructor(p: Profile) {
    this.defs = p.id === 'high' ? {} : { LITE: '' };
    this.shine = new Shine(MIRRORED[p.id]); [this.facade, this.relief] = facadeTexture(p.facade, p.aniso);
    this.bld = this.building(null);
    this.conc = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.conc.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor=vec4(pow(color.rgb,vec3(1.75)),1.);').replace('#include <project_vertex>', '#include <project_vertex>\nvCw=(modelMatrix*vec4(position,1.)).xyz;vCn=normal;'); s.vertexShader = 'varying vec3 vCw,vCn;\n' + s.vertexShader; Object.assign(s.uniforms, PBRU, WX);
      s.fragmentShader = 'varying vec3 vCw,vCn;uniform float uWet;' + PBR_GLSL + MEAN + 'vec3 wN;\n' + s.fragmentShader.replace('#include <color_fragment>', 'vec3 cn=normalize(vCn);vec2 cu=abs(cn.y)>.5?vCw.xz:vec2(abs(cn.x)>abs(cn.z)?vCw.z:vCw.x,vCw.y);cu*=.25;diffuseColor.rgb*=vColor.rgb*pc(cu,5.)/mCon*(1.-.25*uWet);vec2 cs=pn(cu,5.).xy;wN=abs(cn.y)>.5?bump(cn,vec3(1.,0.,0.),vec3(0.,0.,1.),cs):bump(cn,vec3(cn.z,0.,-cn.x),vec3(0.,1.,0.),cs);').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(wN,0.)).xyz);'); };
    this.tree = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.leaves, alphaTest: 0.45, side: THREE.DoubleSide });
    this.tree.onBeforeCompile = (s) => { // crowns are lit as volumes (no back-face flip) and sway a little
      s.uniforms.uT = this.time; Object.assign(s.uniforms, WX); s.vertexShader = 'uniform float uT;varying float vSn;' + SNOW_GLSL + '\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvec4 sp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nsp=instanceMatrix*sp;\n#endif\nvSn=snowAt((modelMatrix*sp).y)*smoothstep(1.5,3.,position.y);').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        float sw=max(position.y-1.5,0.)*.012;transformed.x+=sin(uT*1.3+instanceMatrix[3].x*.7+position.y*.6)*sw;transformed.z+=cos(uT*1.1+instanceMatrix[3].z*.7+position.x)*sw;
        #endif`);
      s.fragmentShader = 'varying float vSn;\n' + s.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.78,.84),vSn*.62);').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;');
    };
    this.terrainFar = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.terrainFar.onBeforeCompile = (s) => { Object.assign(s.uniforms, WX); s.vertexShader = SNOW_GLSL + s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb=mix(vColor.rgb,SNOW,snowAt(position.y)*.85);'); };
  }
  /** Soft light dots for lamps and cars: one draw call per set, additive, only shown at night. Size in metres comes per point. */
  glow = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uNight: ENV.uLamp, uH: { value: 720 }, uFog: { value: 0.0005 }, uHaze: ENV.uHaze, /** 1: a wide halo in place of the bloom */ uHalo: { value: 0 } },
    vertexShader: 'attribute vec4 tint;uniform float uH,uHalo;varying vec4 vC;varying float vD;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vD=-p.z;vC=tint;gl_Position=projectionMatrix*p;gl_Position.z-=.0004*gl_Position.w;gl_PointSize=clamp(tint.a*(1.+1.4*uHalo)*uH/max(vD,1.),1.5,90.+80.*uHalo);}',
    fragmentShader: 'uniform float uNight,uFog,uHaze,uHalo;varying vec4 vC;varying float vD;void main(){float d=length(gl_PointCoord-.5)*2.;float h=max(0.,1.-d),a=max(0.,1.-d*(1.+uHalo));a=a*a*(.55+a)+h*h*h*(.14+.3*uHaze)*uHalo;a*=uNight*exp(-vD*uFog*.7);gl_FragColor=vec4(vC.rgb*a*1.25,a);\n#include <colorspace_fragment>\n}' });
  /** Flame Towers: a curtain wall of real panes. No second picture of the scene is drawn: what the glass shows is worked out from the direction of the mirrored view: sky, clouds, sun, the town and the bay. */
  towers() {
    const m = new THREE.MeshLambertMaterial(); m.customProgramCacheKey = () => 'ft';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, NU, WX, { uNoise: { value: this.noise }, uCl: { value: this.clouds }, uSky: { value: FOG }, uTop: ENV.uTop, uT: this.time, uSunD: ENV.uSunD, uSunC: ENV.uSunC, uGlint: ENV.uGlint, uCloud: ENV.uCloud });
      s.vertexShader = 'attribute float layer;varying float vL;varying vec2 vF;varying vec3 vW,vWN;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvL=layer;vF=uv*vec2(6.,12.);vW=(modelMatrix*vec4(position,1.)).xyz;vWN=normal;');
      s.fragmentShader = NIGHT_GLSL + `float gGlow=0.;uniform vec3 uSky,uTop,uSunD,uSunC;uniform float uT,uGlint,uCloud;uniform sampler2D uNoise,uCl;varying float vL;varying vec2 vF;varying vec3 vW,vWN;
        float h2(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}
        vec3 seen(vec3 r){   // r: mirrored view
          float day=1.-uNight,y=max(r.y,0.),lum=dot(uSky,vec3(.33));vec3 c=mix(uSky,uTop,1.-exp(-y*3.2));
          float a=texture2D(uCl,r.xz/(y+.32)*.11+uT*.00035).g;c=mix(c,mix(uSky*1.08+uSunC*.1,vec3(1.)*lum*1.7,.65),smoothstep(.44-.3*uCloud,.66,a)*smoothstep(.02,.16,y)*(.3+.65*day));
          float s=max(dot(r,uSunD),0.);c+=uSunC*uGlint*(pow(s,1400.)*9.+pow(s,90.)*.75+pow(s,9.)*.12);
          float az=atan(r.z,r.x)*9.,b=floor(az*3.),sea=smoothstep(.15,.5,r.x),top=mix(.012+.05*h2(vec2(b,3.))*h2(vec2(b,7.)),0.,sea);
          vec3 town=mix(vec3(.5,.46,.4),vec3(.33,.32,.3),h2(vec2(b,1.)))*(.2+lum)*.75;town+=vec3(1.,.72,.4)*uNight*step(.72,h2(floor(vec2(az*30.,r.y*160.))))*.55*(1.-sea);
          vec3 low=mix(mix(town,vec3(.2,.22,.15)*(.25+lum),smoothstep(-.05,-.45,r.y)),mix(uSky*.55,uTop*.42,.55),sea);low=mix(low,uSky*.8,exp(r.y*14.)*.35);
          return mix(low,c,smoothstep(top-.008,top+.008,r.y));}
        ` + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vL>14.?vec3(.62,.65,.68):vec3(.5,.54,.58);').replace('#include <opaque_fragment>', `
        if(vL<14.){
          vec2 g=vec2(vF.x,vF.y/3.9),fw=fwidth(g),id=floor(g),q=fract(g);float near=1.-smoothstep(.25,.9,max(fw.x,fw.y));
          vec3 vd=normalize(vW-cameraPosition),n=normalize(vWN);float r1=h2(id),r2=h2(id+37.);
          n=normalize(n+(vec3(r1,r2,h2(id+71.))-.5)*.022*near+(texture2D(uNoise,g*.31).rgb-.5)*.012*near);   // no two panes hang quite alike
          float cs=clamp(-dot(vd,n),0.,1.),fr=.3+.7*pow(1.-cs,3.2);vec3 rf=reflect(vd,n);vec3 sky=seen(rf);
          float lum=dot(uSky,vec3(.33)),band=smoothstep(.72-fw.y,.72+fw.y,q.y);band=mix(band,.28,smoothstep(.3,1.2,fw.y));   // the strip that hides the floor slab
          vec3 room=mix(vec3(.012,.03,.045),vec3(.09,.1,.105),step(.84,r1)*step(.3+.4*r2,q.y)*near)*(.35+lum);room=mix(room,vec3(.035,.075,.11)*(.35+lum),band);
          sky=mix(sky,sky*sky*1.15,.35);vec3 tint=mix(vec3(.86,.95,1.),vec3(.62,.74,.86),band);vec3 gl=mix(room,sky*tint,fr*(1.-.18*band)*(.94+.12*r2*near));
          // aluminium frame: thin posts, a wider rail at every floor
          vec2 e=min(q,1.-q),w=vec2(.035,.028);vec2 ln=(1.-smoothstep(w,w+fw,e))*min(vec2(1.),w*2./max(fw,1e-4)*.5+.06);float fm=max(ln.x*.8,ln.y);
          outgoingLight=mix(gl,outgoingLight*.8,fm*.85);
          if(uNight>.01){   // the light show: tongues that lick upwards on rows of lamps along the floors
            float y=vF.y/176.,x=vF.x*.0333,t=uT;vec2 wv=(texture2D(uNoise,vec2(x*.5,y*.35-t*.03)).rg-.5)*.35;
            float a=texture2D(uNoise,vec2(x*.75+wv.x,y*.42-t*.055)).g*.62+texture2D(uNoise,vec2(x*1.9-wv.y,y*.9-t*.12)).r*.38;
            float f=clamp((a-.34)*2.1+.62*(1.-y)-.22,0.,1.);vec3 fire=mix(vec3(.32,.008,.004),vec3(1.2,.16,.012),smoothstep(.12,.5,f));fire=mix(fire,vec3(1.7,.72,.1),smoothstep(.55,.95,f));
            float row=mix(.35+1.1*exp(-pow((q.y-.86)*7.,2.)),.72,smoothstep(.12,.5,fw.y));
            outgoingLight+=fire*(.25+f)*row*uNight*(1.-.5*fm);gGlow=f*row*uNight*.45;
            outgoingLight+=vec3(1.,.74,.42)*step(.93,r1)*(1.-band)*near*uLamp*.35*(1.-fm);}
        }else outgoingLight+=seen(reflect(normalize(vW-cameraPosition),normalize(vWN)))*.25+vec3(1.,.3,.05)*uNight*.4;
        #include <opaque_fragment>
        gl_FragColor.a+=gGlow;`);
    };
    return m;
  }
  /** `made`: the made-up houses of infillView.ts, whose size, colour and rows of windows come per copy */
  /** Flat colours for cards that cannot keep up; the shaders are built again once. */
  plain(on: boolean, all: THREE.Object3D) { if (on === 'PLAIN' in this.defs) return; if (on) this.defs.PLAIN = ''; else delete this.defs.PLAIN; all.traverse((o) => { const m = (o as THREE.Mesh).material as Defined | undefined; if (m?.defines === this.defs) m.needsUpdate = true; }); }
  building(fade: { value: number } | null, made = '') {
    const m = new THREE.MeshLambertMaterial(), fac = this.facade, rel = this.relief; (m as Defined).defines = this.defs;
    m.customProgramCacheKey = () => (made ? 'bm' : fade ? 'bf' : 'b');
    m.onBeforeCompile = (s) => {
      s.uniforms.uFac = { value: fac }; s.uniforms.uRel = { value: rel }; Object.assign(s.uniforms, PBRU, { uSunD: ENV.uSunD, uSunC: ENV.uSunC, uGlint: ENV.uGlint }); s.uniforms.uNoise = { value: this.noise }; s.uniforms.uSky = { value: FOG }; Object.assign(s.uniforms, NU, WX, { uTop: ENV.uTop, uT: this.time }); if (fade) s.uniforms.uFade = fade;
      s.vertexShader = 'attribute vec4 bcol;attribute float layer;varying float vM;varying vec4 vB;varying vec2 vF;varying vec3 vW;' + LIN + '\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvB=vec4(lin(bcol.rgb),layer);vM=bcol.a*255.;vF=uv;vW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = (fade ? 'uniform float uFade;' + DITHER : '') + NIGHT_GLSL + SNOW_GLSL + PBR_GLSL + MEAN + 'uniform vec3 uTop,uSunD,uSunC;uniform float uT,uGlint;uniform mediump sampler2DArray uFac,uRel;varying float vM;uniform sampler2D uNoise;uniform vec3 uSky;varying vec4 vB;varying vec2 vF;varying vec3 vW;' + LIN + '\n' +
        s.fragmentShader.replace('#include <map_fragment>', `${fade ? 'if(uFade<bayer(gl_FragCoord.xy))discard;' : ''}
        float glass=0.,gR=.85;vec3 wN=normalize(vWN),bc=vB.rgb;float ly=floor(vB.a+.5),flood=0.,tx=ly;vec4 f=vec4(0.);if(ly>31.5){tx=ly-21.;ly=tx>17.5?10.:tx>15.5&&tx<16.5?2.:0.;}else if(ly>15.5){flood=1.;ly-=16.;}if(ly>10.5&&ly<11.5){flood=1.;ly=15.;}if(tx<31.5&&vB.a<31.5)tx=ly;
        if(ly<12.5){f=texture(uFac,vec3(vF,tx));glass=f.a;bc=mix((ly>9.5?mix(vec3(.6),vB.rgb,.5):vB.rgb)*lin(f.rgb),lin(f.rgb),f.a);}
        else{vec3 rn=texture2D(uNoise,vF*.9).rgb;bc*=.8+.22*rn.r+.2*texture2D(uNoise,vF*.06).g;
          if(ly<14.5){float row=fract(vF.y*8.),fw=fwidth(vF.y*8.);bc*=1.-.4*smoothstep(.72,1.,row)*(1.-smoothstep(.3,1.,fw));}}
        if(vWN.y<.45&&ly<12.5)bc*=1.-.34*smoothstep(-.035,-.002,vF.y);   // shade under the eaves
        if(vWN.y>.45)bc=mix(bc,SNOW,snowAt(vW.y)*.92);
        { // the material of the wall: brick, sawn limestone, plaster or concrete, with its grain and joints
          float tl=vM<8.5?floor(vM+.5):tx>10.5&&tx<17.5&&ly<12.5?(tx<12.5?3.:tx>15.5&&tx<16.5?5.:4.):ly<.5||(ly>4.5&&ly<5.5)?3.:ly<1.5?5.:ly<2.5?-1.:ly<3.5?4.:ly<4.5?-1.:ly<12.5?4.:ly<14.5?-1.:5.,far=length(vW-cameraPosition),nk=1.-smoothstep(70.,170.,far),keep=step(0.,tl)*(1.-glass);
          vec2 mu=vF*12.6/(tl>4.5?5.:tl>3.5?4.:tl>2.5?2.:1.9);vec2 m1=dFdx(mu),m2=dFdy(mu),q1=dFdx(vF),q2=dFdy(vF);vec3 a=vec3(1.),st=vec3(0.,0.,.8);if(keep>.01){a=pcg(mu,tl,m1,m2);
          #ifdef LITE
          if(uFine>.5&&far<45.)
          #else
          if(nk>.01)
          #endif
          st=png(mu,tl,m1,m2);}
          if(tl>1.5&&tl<2.5){float pt=ly<12.5?dot(f.rgb,vec3(.33)):.9;bc=mix(bc,a*1.35*mix(vec3(1.),vB.rgb*1.5,.35)*smoothstep(.0,.85,pt),keep);}
          else bc=mix(bc,bc*a/(tl>4.5?mCon:tl>3.5?mPla:mSto),keep*(.3+.5*nk));
          gR=mix(st.b,.06,glass);vec3 T=wN.y>.45?vec3(1.,0.,0.):normalize(vec3(-wN.z,0.,wN.x)+1e-5),Bt=wN.y>.45?vec3(0.,0.,1.):vec3(0.,1.,0.);
          vec2 sl=st.xy*keep*(tl>3.5&&tl<4.5?.3:.75);
          #ifndef PLAIN
          if(uFine>.5&&ly<12.5&&nk>.01)sl+=(textureGrad(uRel,vec3(vF,tx),q1,q2).rg*2.-1.)*.75;
          #endif
          wN=bump(wN,T,Bt,sl*nk);
        }
        diffuseColor.rgb=bc;`).replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(wN,0.)).xyz);').replace('#include <opaque_fragment>', `
        if(glass>.01){vec3 vd=normalize(vW-cameraPosition),wn=normalize(vWN);wn.xz+=(texture2D(uNoise,floor(vF*4.)*.137).rg-.5)*.07;float fr=pow(clamp(1.-abs(dot(vd,normalize(wn))),0.,1.),3.);vec3 rf=reflect(vd,normalize(wn));vec3 sk=mix(uSky,uTop*1.35,clamp(rf.y*1.7,0.,1.));sk=mix(vec3(.2,.19,.17)*(1.-uNight*.85),sk,smoothstep(-.02,.1,rf.y+(texture2D(uNoise,rf.xz*.35).g-.5)*.16));sk=mix(sk,vec3(dot(sk,vec3(.3,.5,.2))),.38);sk=mix(sk,around(rf,.12),uEnvK*.7*(1.-smoothstep(90.,260.,length(vW-cameraPosition))));sk+=uSunC*uGlint*ggx(wn,-vd,uSunD,.12)*.03*(1.-uNight);outgoingLight=mix(outgoingLight,sk,glass*(ly>1.5&&ly<2.5?.26+.6*fr:.2+.6*fr));}
        if(uNight>.01){
          outgoingLight+=diffuseColor.rgb*(beam(vW)*.35+vec3(1.,.7,.42)*.055)*uNight;
          if(ly>8.5&&ly<10.5){float y=fract(vF.y*4.),sg=(ly<9.5?step(.83,y)*step(fract(vF.y),.25):tx<10.5?smoothstep(.735,.75,y)*(1.-smoothstep(.93,.945,y)):.4*smoothstep(.755,.77,y)*(1.-smoothstep(.87,.885,y)))*(1.-glass);outgoingLight+=diffuseColor.rgb*sg*uLamp*2.8;gGlow=sg*uLamp*.5;}   // shop signs are lit from inside
          outgoingLight+=diffuseColor.rgb*vec3(1.,.78,.5)*flood*uLamp*(.2+.24*abs(dot(vWN,vec3(.55,-.25,.8))));
          if(glass>.05){vec2 id=floor(vF*4.);float h1=fract(sin(dot(id+floor(vB.r*97.),vec2(12.98,78.23)))*43758.5),h2=fract(h1*57.3);
            float ev=smoothstep(.05,.8,uNight),on=step(h1,(ly>9.5?.72:ly>1.5&&ly<2.5?.2:.36)*ev);float sh=step(9.5,ly);vec2 sv=fract(vF*4.);outgoingLight+=mix(vec3(1.,.62,.26),vec3(.8,.86,.92),step(.84,h2)*(1.-.6*sh))*on*glass*(.35+.65*h2)*uLamp*mix(.72,(.3+.55*sv.y)*(.55+.75*texture2D(uNoise,vF*vec2(5.,2.)).g),sh);gGlow=on*glass*(.35+.65*h2)*uLamp*.5+gGlow;}
        }
        #include <opaque_fragment>
        gl_FragColor.a+=gGlow;`);
      s.vertexShader = 'varying vec3 vWN;' + '\n' + s.vertexShader.replace('vB=vec4', 'vWN=normal;vB=vec4'); if (made) s.vertexShader = s.vertexShader.replace('attribute vec4 bcol;attribute float layer;', made).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=shape();').replace('vWN=normal;', 'vec4 bcol;float layer;vec2 bu;facadeOf(bcol,layer,bu);vWN=mat3(instanceMatrix)*normal;').replace('vF=uv;vW=(modelMatrix*vec4(position,1.)).xyz;', 'vF=bu;vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;'); s.fragmentShader = 'varying vec3 vWN;' + '\n' + s.fragmentShader;
    };
    return m;
  }
  /** ground colour + baked shade for one chunk */
  terrain(tex: THREE.Texture, n: number, lit: THREE.Texture) {
    const m = new THREE.MeshLambertMaterial({ map: tex }), noise = this.noise; (m as Defined).defines = this.defs;
    m.customProgramCacheKey = () => 't';
    m.onBeforeCompile = (s) => {
      s.uniforms.uN = { value: n }; s.uniforms.uNoise = { value: noise }; Object.assign(s.uniforms, NU, WX, WETU, PBRU, { uLit: { value: lit } });
      s.vertexShader = 'uniform float uN;varying vec2 vG;varying vec2 vP;varying vec3 vWp;' + '\n' + s.vertexShader.replace('#include <project_vertex>', W_VERT).replace('#include <uv_vertex>', 'vP=position.xz;vG=(.5+position.xz/500.*(uN-1.))/uN;');
      s.fragmentShader = NIGHT_GLSL + SHADE + SNOW_GLSL + PBR_GLSL + WET_GLSL + MEAN + 'vec3 wN;float gR=.9,gPu=0.,gK=0.;uniform sampler2D uNoise,uLit;varying vec2 vG;varying vec2 vP;varying vec3 vWp;' + '\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', 'if(gW>.01)normal=normalize(normal+(viewMatrix*vec4(gSl.x,0.,gSl.y,0.)).xyz*gW);wN=inverseTransformDirection(normal,viewMatrix);').replace('#include <opaque_fragment>', GROUND_OUT).replace('#include <map_fragment>', `vec2 gSl=vec2(0.);float gW=0.;vec4 gt=texture2D(map,vG);vec3 nz=texture2D(uNoise,vP*.21).rgb;float n2=texture2D(uNoise,vP*.013).g;
        vec2 gx=dFdx(vP),gy=dFdy(vP);
        float fw=fwidth(vP.x)+fwidth(vP.y),near=1.-smoothstep(.04,.5,fw),gr=smoothstep(.0,.05,gt.g-gt.r*1.02);
        #ifdef LITE
        vec3 fn=nz,md=vec3(n2);
        #else
        vec3 fn=texture2D(uNoise,vP*1.3).rgb,md=texture2D(uNoise,vP.yx*.057).rgb;
        #endif
        vec3 base=gt.rgb*(.72+.18*nz.r+.22*nz.g)*(.8+.4*n2);
        vec3 lawn=base*mix(vec3(1.),mix(vec3(.62,.72,.5),vec3(1.3,1.22,1.05),fn.r*.65+md.g*.35),.35+.65*near);
        vec3 dirt=base*(1.-near*.34*step(fn.b,.5))*(1.+near*.3*(fn.r-.5))*mix(vec3(.9,.92,.88),vec3(1.1,1.06,1.),md.g);
        float pv=(1.-smoothstep(.13,.22,(gt.r-gt.b)/gt.r))*smoothstep(.17,.22,gt.r);
        if(pv>.01){vec2 pq=vP/vec2(1.2,.6);pq.x+=.5*mod(floor(pq.y),2.);vec2 pt=abs(fract(pq)-.5),pi=floor(pq);float jt=0.,to=fract(sin(dot(pi,vec2(12.9,78.2)))*437.5)-.5;dirt=mix(dirt,gt.rgb*(.86+.28*n2)*(1.+.12*to*(1.-smoothstep(.2,.9,fw))),pv);}
        vec2 g1=vP/3.125,g2=vP/2.;float nr=1.-smoothstep(.06,.7,fw);vec3 s6=vec3(0.,0.,.8),s7=vec3(0.,0.,.95);gR=.85;
        if(gr<.97){float hard=step(.5,pv);vec3 tg=pcg(g1,hard>.5?1.:6.,gx/3.125,gy/3.125)/(hard>.5?mPav:mGra);dirt*=mix(vec3(1.),tg,(.25+.7*nr)*mix(1.,abs(pv*2.-1.),.6));if(uFine>.5&&nr>.02&&uWet+pv>.1)s6=png(g1,hard>.5?1.:6.,gx/3.125,gy/3.125);}
        if(gr>.03){lawn*=mix(vec3(1.),min(pcg(g2,7.,gx*.5,gy*.5)/mGrs,vec3(2.6)),.2+.55*nr);
          #ifndef LITE
          if(uFine>.5&&nr>.02)s7=png(g2,7.,gx*.5,gy*.5);
          #endif
        }
        gSl=mix(s6.xy,s7.xy*.6,gr);gW=nr;gR=mix(s6.b,.95,gr);gK=mix(.3*uWet,uWet,pv)*(1.-.85*gr);if(uWet>.15&&gr<.97)gPu=puddle(vP,uNoise,-.03)*(1.-gr)*(.45+.55*pv);
        diffuseColor.rgb=mix(mix(dirt,lawn,gr)*(1.-(.24+.18*pv+.2*gPu)*uWet),SNOW*(.88+.14*nz.g),snowAt(vWp.y)*(.8+.2*n2))*shade(gt.a,vG,uLit);`);
    };
    return m;
  }
  road(tex: THREE.Texture, n: number, walk: boolean, lit: THREE.Texture) {
    const m = new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: walk ? -1 : -2, polygonOffsetUnits: walk ? -2 : -6 }), noise = this.noise; (m as Defined).defines = this.defs;
    m.customProgramCacheKey = () => (walk ? 'w' : 'r');
    m.onBeforeCompile = (s) => {
      s.uniforms.uN = { value: n }; s.uniforms.uNoise = { value: noise }; Object.assign(s.uniforms, NU, WX, WETU, PBRU, { uLit: { value: lit }, uHaze: ENV.uHaze }, this.shine.uniforms);
      s.vertexShader = `uniform float uN;attribute vec4 ra;${walk ? '' : 'attribute vec4 re;varying vec4 vE;'}varying vec4 vA;varying vec2 vG;varying vec2 vP;varying vec3 vWp;` + '\n' + s.vertexShader.replace('#include <project_vertex>', W_VERT).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <uv_vertex>', `vP=position.xz;vA=ra;${walk ? '' : 'vE=re;'}vG=(.5+position.xz/500.*(uN-1.))/uN;`);
      s.fragmentShader = `${NIGHT_GLSL}${SHADE}${SNOW_GLSL}${PBR_GLSL}${WET_GLSL}${MEAN}${this.shine.glsl()}uniform float uHaze;vec3 wN;float gR=.9,gPu=0.,gK=1.;uniform sampler2D uNoise,uLit;varying vec3 vWp;${walk ? '' : 'varying vec4 vE;'}varying vec4 vA;varying vec2 vG;varying vec2 vP;` + '\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(wN,0.)).xyz);').replace('#include <opaque_fragment>', ROAD_OUT).replace('#include <map_fragment>', walk ? `
        float sh=shade(texture2D(map,vG).a,vG,uLit);vec3 nz=texture2D(uNoise,vP*.4).rgb;float fw=fwidth(vP.x)+fwidth(vP.y);
        vec2 pq=vA.xy/3.2;vec3 tp=pc(pq,1.),ts=pn(pq,1.);
        float kerb=smoothstep(vA.z-.12,vA.z,abs(vA.x));vec2 id=floor(vec2(vA.x,vA.y)/.8);float tone=fract(sin(dot(id,vec2(12.9,78.2)))*437.5);vec3 pv=mix(tp,mPav,.3)*mix(vec3(1.4,1.42,1.45),vec3(1.28,1.24,1.2),step(.5,fract((id.x+id.y)*.25)));
        pv=mix(pv,mCon*(.85+.2*nz.g),kerb);wN=normalize(vec3(ts.x,1.,-ts.y)*vec3((1.-kerb)*(1.-smoothstep(.1,.8,fw)),1.,(1.-kerb)*(1.-smoothstep(.1,.8,fw))));gR=ts.b;gPu=puddle(vP,uNoise,-.02);gK=uWet;
        diffuseColor.rgb=(pv*(.86+.18*nz.g+.1*(tone-.5)*(1.-smoothstep(.1,.6,fw)))-kerb*.03)*sh*(1.-(.3+.2*gPu)*uWet);diffuseColor.rgb=mix(diffuseColor.rgb,SNOW*(.88+.14*nz.g)*sh,snowAt(vWp.y)*.9);` : `
        float sh=shade(texture2D(map,vG).a,vG,uLit);vec3 nz=texture2D(uNoise,vP*.37).rgb;vec3 big=texture2D(uNoise,vP*.021).rgb;
        float u=vA.x,v=vA.y,hw=vA.z,ln=vA.w,d=min(vE.x,vE.y),fu=max(fwidth(u),1e-4),trk=0.;
        vec2 aq=vP/3.125;float dirtR=step(ln,-.5);vec3 as=pc(aq,dirtR*6.),an=pn(aq,dirtR*6.);
        #ifndef LITE
        as=mix(as,pc(vP.yx/7.8125+.37,0.),.45*(1.-dirtR));
        #endif
        as=mix(as,vec3(dot(as,vec3(.33))),.3)*1.75;float flat_=0.;
        vec3 c;
        if(ln<0.){c=pc(aq,6.)*(.85+.3*nz.g)*1.1*(1.-.18*smoothstep(.5,.0,abs(abs(u)-hw*.45)));}
        else if(ln>19.5){ // painted patches: 20 crossing, 21 stop line, 22 give way, 23 lane arrow, 24 parking bays
          c=as*(.8+.35*big.g);float fv=max(fwidth(v),1e-4),mk=0.;
          if(ln<20.5)mk=smoothstep(.25+fu,.25-fu,abs(fract(u)-.5))*step(abs(u),hw-.2);
          else if(ln<21.5)mk=1.;
          else if(ln<22.5){float q=(v+.35)/.7;mk=smoothstep(-fu,fu,.5*q-abs(fract(u/.8)-.5))*step(abs(u),hw-.15);}
          else if(ln<23.5){float p=floor(vE.x+.5),st=mod(p,2.),ri=mod(floor(p/2.),2.),le=floor(p/4.),a=abs(u);
            mk=smoothstep(.09+fu,.09-fu,a)*step(.2,v)*step(v,st>.5?3.4:2.2);
            mk=max(mk,st*step(3.3,v)*smoothstep(-fu,fu,(4.8-v)*.24-a));
            float sd=u>0.?ri:le;mk=max(mk,sd*(step(abs(v-2.1),.12)*step(a,.55)+step(.5,a)*smoothstep(-fu,fu,(1.05-a)*.95-abs(v-2.1))));mk=min(mk,1.);}
          else{c=as*1.25*(.85+.25*big.g);float x=abs(fract(u/2.5+.5)-.5)*2.5;mk=smoothstep(.06+fu,.06-fu,x)*clamp(.12/fu,.25,1.);float e=vE.x>.5?2.5-v:v+2.5;mk=max(mk,smoothstep(.12+fv,.12-fv,e));}
          flat_=mk;c=mix(c,vec3(.68,.68,.64)*(.7+3.*as.g),mk*(.62+.34*nz.r)*(.8+.2*big.g));}
        else{
          c=as*(.8+.35*big.g);
          c*=1.+.06*smoothstep(hw-.8,hw,abs(u));
          float flg=floor(vE.z+.5),one=mod(flg,2.),mj=mod(floor(flg/4.),2.),nom=mod(floor(flg/8.),2.),urb=mod(floor(flg/16.),2.);
          float lwt=2.*hw/ln,xl=abs(fract((u+hw)/lwt)*lwt-lwt*.5);trk=exp(-pow((xl-.82)*2.6,2.));c*=1.-.16*exp(-pow((xl-.82)*3.2,2.))*smoothstep(4.,14.,d);
          float cr=abs(texture2D(uNoise,vP*.043).g-.5),cl=smoothstep(.62,.75,texture2D(uNoise,vP*.0071).g);c*=1.-.16*cl*(1.-smoothstep(.004,.016,cr))*(1.-smoothstep(.02,.12,fu));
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
          }
          flat_=mk;c=mix(c,vec3(.68,.68,.64)*(.7+3.*as.g),mk*(.66+.3*nz.r)*mix(.6,1.,cov)*(.8+.2*big.g));
          if(urb>.5&&vE.w>.02){float kb=smoothstep(.5,.6,vE.w)*smoothstep(hw-.24-fu,hw-.24,abs(u))*smoothstep(hw+.5,hw+3.,d);float jt=smoothstep(.93,.98,abs(fract(v)-.5)*2.)*(1.-smoothstep(.05,.3,fwidth(v)));c=mix(c*(1.-.35*smoothstep(hw-.6,hw-.24,abs(u))*kb),vec3(.44,.43,.4)*(.85+.25*nz.r)*(1.-.4*jt),kb);c*=1.-.3*smoothstep(hw-.55,hw-.26,abs(u))*(1.-kb)*smoothstep(hw+.5,hw+3.,d);}
        }
        float nr=1.-smoothstep(.02,.22,fwidth(vP.x)+fwidth(vP.y));wN=normalize(vec3(an.x*nr*.6,1.,an.y*nr*.6));gR=mix(an.b,.7,flat_*.5);gPu=puddle(vP,uNoise,.05*smoothstep(hw-1.6,hw-.4,abs(u))*step(-.5,ln)-.02);gK=uWet*(ln<-.5?.6:1.);
        diffuseColor.rgb=mix(c*(1.-(.36+.3*gPu)*uWet),SNOW*(.86+.16*nz.g),snowAt(vWp.y)*(.88-.42*trk-.1*big.g))*sh;`);
    };
    return m;
  }
  dispose() { this.facade.dispose(); this.relief.dispose(); this.noise.dispose(); this.clouds.dispose(); this.leaves.dispose(); this.glow.dispose(); for (const m of [this.bld, this.conc, this.tree, this.terrainFar]) m.dispose(); }
}
