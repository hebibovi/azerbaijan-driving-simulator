/** Roadside infrastructure: file format, object kinds, solid parts and the traffic-light clock. Pure: shared by the chunk worker, the game and the tests.
 *  Data comes from tools/gis/infra.py. `real` objects are mapped in OpenStreetMap; the others are derived by rule from the real road graph. */
import { CHUNK } from '../core/geo';
import { openHeader } from './pack';

export const KINDS = ['sign', 'signal', 'lamp', 'stop', 'bench', 'bin', 'hydrant', 'bollard', 'gate', 'lift', 'pylon', 'pole', 'block', 'fountain', 'booth', 'mast', 'zebra', 'line', 'yield', 'arrow', 'island'] as const;
export type Kind = (typeof KINDS)[number];
export const K = Object.fromEntries(KINDS.map((k, i) => [k, i])) as Record<Kind, number>;
export const LINES = ['rail', 'wall', 'fence', 'hedge', 'jersey'] as const;
/** Order of the pictures in the sign sheet; speed limits are 32 + km/h / 10. */
export const SIGNS = ['give', 'stop', 'prio', 'noentry', 'oneway', 'cross', 'ringgive', 'lights', 'bendl', 'bendr', 'chevl', 'chevr', 'park', 'bus', 'ring', 'lift'] as const;
export const TILE = 8000;

/** x, z chunk-local metres; yaw = heading of the driver it is meant for (0 north, clockwise). Meaning of p by kind: sign number, signal bits, width in decimetres, arrow bits. */
export interface Item { kind: number; real: boolean; x: number; z: number; yaw: number; p: number }
export interface Line { kind: number; real: boolean; pts: Float32Array }
export interface Parking { angle: number; ring: Float32Array }
export interface Board { x: number; z: number; yaw: number; /** 0 blue, 1 green (motorway), 2 name of a settlement */ style: number; rows: { arrow: number; text: string; km: number }[] }
export interface ChunkInfra { items: Item[]; lines: Line[]; parks: Parking[]; boards: Board[] }
export const tileOf = (cx: number, cz: number) => { const n = TILE / CHUNK; return Math.floor(cx / n) + '_' + Math.floor(cz / n); };

export function decodeInfra(raw: Uint8Array, name: string): Map<string, ChunkInfra> {
  const [{ s }, r] = openHeader<{ s: string[] }>(raw), [tx, tz] = name.split('_').map(Number), n = TILE / CHUNK, out = new Map<string, ChunkInfra>(), A = (Math.PI * 2) / 256;
  const line = (m: number) => { const p = new Float32Array(m * 2); let x = 0, z = 0; for (let i = 0; i < m; i++) { x += r.s(); z += r.s(); p[i * 2] = x / 10; p[i * 2 + 1] = z / 10; } return p; };
  for (let c = r.u(); c > 0; c--) {
    const cx = tx * n + r.u(), cz = tz * n + r.u(), q: ChunkInfra = { items: [], lines: [], parks: [], boards: [] };
    for (let i = r.u(); i > 0; i--) { const k = r.u(); q.items.push({ kind: k >> 1, real: !!(k & 1), x: r.u() / 10, z: r.u() / 10, yaw: r.u() * A, p: r.u() }); }
    for (let i = r.u(); i > 0; i--) { const k = r.u(); q.lines.push({ kind: k >> 1, real: !!(k & 1), pts: line(r.u()) }); }
    for (let i = r.u(); i > 0; i--) { const a = (r.u() / 256) * Math.PI; q.parks.push({ angle: a, ring: line(r.u()) }); }
    for (let i = r.u(); i > 0; i--) { const b: Board = { x: r.u() / 10, z: r.u() / 10, yaw: r.u() * A, style: r.u(), rows: [] }; for (let j = r.u(); j > 0; j--) b.rows.push({ arrow: r.u() - 2, text: s[r.u()], km: r.u() }); q.boards.push(b); }
    out.set(cx + ',' + cz, q);
  }
  return out;
}

// ---------------------------------------------------------------- objects as the game receives them
/** Numbers per object in ChunkMesh.props: kind, x, y, z, yaw, p, real. */
export const PROP = 7;
export interface BoardAt extends Board { y: number }
/** Solid parts as single segments in object coordinates (x right of the driver, z towards the driver): x0, z0, x1, z1, height. A thin post is one 10 cm segment. */
const post = (x = 0, z = 0, h = 4) => [x - 0.05, z, x + 0.05, z, h], box = (w: number, d: number, h: number) => [[-w, -d, w, -d, h], [w, -d, w, d, h], [w, d, -w, d, h], [-w, d, -w, -d, h]];
export const SOLID: Partial<Record<Kind, number[][]>> = {
  signal: [post()], lamp: [post()], pole: [post()], mast: [post()], hydrant: [post(0, 0, 0.8)], gate: [post(0, 0, 1.6)], lift: [post(0, 0, 1.1)], stop: [[0.65, -1.6, 0.65, 1.6, 2.4]], bench: [[-0.8, 0, 0.8, 0, 0.8]],
  booth: box(0.9, 1.2, 2.6), pylon: box(2, 2, 6), fountain: [...box(2, 2, 0.6)],
};
/** Light objects a car knocks over instead of stopping at them. */
export const BREAKS = new Set([K.sign, K.bollard, K.bin, K.block]);

// ---------------------------------------------------------------- traffic lights
export const signalBits = (p: number) => ({ group: p & 1, arm: (p >> 1) & 15, offset: p >> 5 });
export const signalP = (group: number, arm: number, offset: number) => group | (arm << 1) | (offset << 5);
export const CYCLE = 60, GREEN = 25, YELLOW = 28, READY = 58;
/** One clock for every light: the picture, the traffic and the autopilot read the same time. */
export const clock = { value: 0 };
export type Light = 'green' | 'yellow' | 'red' | 'ready';
/** The two directions of a junction are half a cycle apart, so they are never open together. */
export function lightAt(p: number, t = clock.value): Light { const { group, offset } = signalBits(p), q = (((t + offset * 2 - group * 30) % CYCLE) + CYCLE) % CYCLE; return q < GREEN ? 'green' : q < YELLOW ? 'yellow' : q < READY ? 'red' : 'ready'; }
export const LIGHT_GLSL = `vec3 lightState(float p,float t){float g=mod(p,2.),o=floor(p/32.),q=mod(t+o*2.-g*30.,${CYCLE}.);return vec3(step(${YELLOW}.,q),max(step(${GREEN}.,q)*step(q,${YELLOW}.),step(${READY}.,q)),step(q,${GREEN}.));}`;
export interface SignalAt { x: number; z: number; hx: number; hz: number; p: number }
/** Highest speed (m/s) a driver may still have because of a light ahead. The post stands at the stop line, right of the lanes it is for. */
export function signalLimit(list: SignalAt[], x: number, z: number, hx: number, hz: number, v: number, t = clock.value): number {
  let lim = Infinity;
  for (const s of list) {
    const dx = s.x - x, dz = s.z - z; if (dx > 60 || dx < -60 || dz > 60 || dz < -60 || s.hx * hx + s.hz * hz < 0.75) continue;
    const f = dx * s.hx + dz * s.hz, side = dz * s.hx - dx * s.hz; if (f < 1.6 || f > 55 || side < -1 || side > 15) continue;
    const c = lightAt(s.p, t); if (c === 'green' || (c === 'yellow' && (v * v) / 8 > f - 3)) continue;
    lim = Math.min(lim, f < 3.4 ? 0 : Math.sqrt(5 * (f - 3.4)));
  }
  return lim;
}
