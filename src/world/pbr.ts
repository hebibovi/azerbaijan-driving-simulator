import * as THREE from 'three';

/** Tiles of public/data/pbr-*.webp, top to bottom; tools/pbr_textures.py makes them. */
export const PBR = { asphalt: 0, paving: 1, brick: 2, stone: 3, plaster: 4, concrete: 5, gravel: 6, grass: 7, car: 8 } as const;
export const TILES = 9;
const N = 512;
/** One grey pixel per tile until the pictures arrive: flat, half rough. */
const blank = (r: number, g: number, b: number) => { const d = new Uint8Array(TILES * 4); for (let i = 0; i < TILES; i++) d.set([r, g, b, 255], i * 4); const t = new THREE.DataArrayTexture(d, 1, 1, TILES); t.needsUpdate = true; return t; };
/** Shared by every material: colour, slope and roughness of the surfaces, and what stands around the car as a cube of light in HDR. */
export const SURF = {
  uPc: { value: blank(188, 188, 188) as THREE.DataArrayTexture }, uPn: { value: blank(128, 128, 200) as THREE.DataArrayTexture },
  /** the street as seen from the car, all six sides, blurred step by step in its mip levels */ uEnvC: { value: null as THREE.Texture | null }, /** 0 until it was drawn for the first time */ uEnvK: { value: 0 }, /** 0 on the lowest step of the ladder: no relief */ uFine: { value: 1 },
  /** the mirrored street: picture, matrix from the world to it, plane of the road, 0 off to 1 on */ uMir: { value: null as THREE.Texture | null }, uMirM: { value: new THREE.Matrix4() }, uMirP: { value: new THREE.Vector4(0, 1, 0, 0) }, uMirK: { value: 0 },
};
/** Layers of the scene: what the wet road mirrors, and what the cube of light around the car shows. */
export const MIRROR = 1, AROUND = 2;
export const seen = <T extends THREE.Object3D>(o: T, mirror = true, around = false) => { o.traverse((q) => { if (mirror) q.layers.enable(MIRROR); if (around) q.layers.enable(AROUND); }); return o; };

/** `pbr` samples a tile. `bump` tilts a normal by it. `shine` is the mirrored light of a surface: sun (GGX) and surroundings (Fresnel, blurred by roughness). */
export const PBR_GLSL = `uniform mediump sampler2DArray uPc,uPn;uniform samplerCube uEnvC;uniform float uEnvK,uFine;
float gGlow=0.;
#ifdef PLAIN
const vec3 AV[9]=vec3[9](vec3(.065,.065,.067),vec3(.321,.282,.225),vec3(.346,.163,.108),vec3(.633,.513,.325),vec3(.678,.639,.561),vec3(.477,.458,.414),vec3(.329,.254,.162),vec3(.079,.096,.028),vec3(0.));
vec3 pc(vec2 u,float l){return AV[int(l+.5)];}
vec3 pn(vec2 u,float l){return vec3(0.,0.,.85);}
vec3 pcg(vec2 u,float l,vec2 a,vec2 b){return AV[int(l+.5)];}
vec3 png(vec2 u,float l,vec2 a,vec2 b){return vec3(0.,0.,.85);}
vec3 around(vec3 r,float rough){return vec3(0.);}
#else
vec3 pc(vec2 u,float l){vec3 c=texture(uPc,vec3(u,l)).rgb;return c*(c*(c*.3053+.6822)+.0125);}
vec3 pn(vec2 u,float l){vec3 n=texture(uPn,vec3(u,l)).rgb;return vec3(n.rg*2.-1.004,n.b);}
vec3 pcg(vec2 u,float l,vec2 a,vec2 b){vec3 c=textureGrad(uPc,vec3(u,l),a,b).rgb;return c*(c*(c*.3053+.6822)+.0125);}
vec3 png(vec2 u,float l,vec2 a,vec2 b){vec3 n=textureGrad(uPn,vec3(u,l),a,b).rgb;return vec3(n.rg*2.-1.004,n.b);}
vec3 around(vec3 r,float rough){return min(textureLod(uEnvC,r,rough*6.).rgb,vec3(30.));}
#endif
vec3 bump(vec3 n,vec3 t,vec3 b,vec2 s){return normalize(n+t*s.x+b*s.y);}
float ggx(vec3 n,vec3 v,vec3 l,float rough){float a=rough*rough,a2=a*a;vec3 h=normalize(v+l);float nh=max(dot(n,h),0.),nv=max(dot(n,v),.05),nl=max(dot(n,l),0.),d=nh*nh*(a2-1.)+1.,k=a*.5;return min(a2/(3.14159*d*d)/(4.*(nv*(1.-k)+k)*(nl*(1.-k)+k)),40.);}
float fres(float f0,float c,float rough){return f0+(max(1.-rough,f0)-f0)*pow(1.-clamp(c,0.,1.),5.);}
`;
async function strip(url: string) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'), d = new Uint8Array(N * N * TILES * 4); c.width = N; c.height = N; const g = c.getContext('2d', { willReadFrequently: true })!;
  for (let i = 0; i < TILES; i++) { g.drawImage(b, 0, i * N, N, N, 0, 0, N, N); d.set(g.getImageData(0, 0, N, N).data, i * N * N * 4); await new Promise((q) => setTimeout(q)); } b.close(); return d;
}
let loading: Promise<void> | null = null;
/** Fetch the surfaces once; the game can start without them and gets them as soon as they are there. */
export function loadSurfaces(base: string, aniso: number) {
  return (loading ??= Promise.all(['pbr-c.webp', 'pbr-n.webp'].map((f) => strip(base + f + '?v=1'))).then((all) => {
    all.forEach((d, i) => { const t = new THREE.DataArrayTexture(d, N, N, TILES), u = i ? SURF.uPn : SURF.uPc; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; u.value.dispose(); u.value = t; });
  }).catch((e) => { loading = null; console.warn('surfaces', e); }));
}
