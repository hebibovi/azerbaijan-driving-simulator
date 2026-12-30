import * as THREE from 'three';
import { type Bone, NAMES } from './rig';

/** The figures of the game, made by tools/people.py: the player as cockroach or human, and three drivers. `hips` and `tall` (hips to the top of the head) in metres; a test keeps them equal to the files. */
export const CAST = { roach: { hips: 0.977, tall: 0.88 }, h0: { hips: 0.977, tall: 0.816 }, h1: { hips: 0.952, tall: 0.802 }, h2: { hips: 0.961, tall: 0.813 }, h3: { hips: 0.865, tall: 0.775 } } as const;
export type Cast = keyof typeof CAST;
/** the people in other cars */ export const DRIVERS = ['h1', 'h2', 'h3'] as const satisfies readonly Cast[];
export interface Person { geo: THREE.BufferGeometry; skin: THREE.MeshPhongMaterial; joints: Record<Bone, [number, number, number]>; tall: number; triangles: number }
/** One .bin: length of the head, the head as JSON, then points (16 bit in a box), places in the picture, normals, bones, weights, triangles. */
export function readPerson(b: ArrayBuffer, map: THREE.Texture | null = null, shine = 14): Person {
  const L = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, L))) as { n: number; t: number; lo: number[]; s: number[]; tall: number; joints: Person['joints'] }, n = h.n, P = new Uint16Array(b, 4 + L, n * 3), V = new Float32Array(n * 3); for (let i = 0; i < P.length; i++) V[i] = h.lo[i % 3] + P[i] * h.s[i % 3];
  let o = 4 + L + n * 6; o += (4 - (o % 4)) % 4; const g = new THREE.BufferGeometry(), put = (k: string, a: Uint16Array | Int8Array | Uint8Array, size: number, unit: boolean) => { g.setAttribute(k, new THREE.BufferAttribute(a, size, unit)); o += n * 4; };
  g.setAttribute('position', new THREE.BufferAttribute(V, 3)); put('uv', new Uint16Array(b, o, n * 2), 2, true); put('normal', new Int8Array(b, o, n * 4), 4, true); put('skinIndex', new Uint8Array(b, o, n * 4), 4, false); put('skinWeight', new Uint8Array(b, o, n * 4), 4, true); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, o, h.t * 3), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.7);
  for (const k of NAMES) if (!h.joints[k]) throw new Error('joint ' + k); return { geo: g, skin: new THREE.MeshPhongMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, specular: 0x2c2824, shininess: shine }), joints: h.joints, tall: h.tall, triangles: h.t };
}
const got = new Map<Cast, Person>(), under = new Map<Cast, Promise<Person>>();
export const personOf = (c: Cast) => got.get(c);
export function setPerson(c: Cast, p: Person) { got.set(c, p); }
/** Fetched once, shared by every figure of that kind; after a failure the next figure tries again. */
export function loadPerson(base: string, c: Cast): Promise<Person> {
  const old = got.get(c); if (old) return Promise.resolve(old); let p = under.get(c); if (p) return p;
  const file = (e: string) => `${base}data/people/${c}.${e}`, bin = fetch(file('bin')).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))), pic = new THREE.TextureLoader().loadAsync(file('webp'));
  p = Promise.all([bin, pic]).then(([b, t]) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const q = readPerson(b, t, c === 'roach' ? 42 : 14); got.set(c, q); return q; }).finally(() => under.delete(c)); under.set(c, p); return p;
}
