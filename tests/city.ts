// The real streets, buildings, walls and roadside objects around a point, built the way the game builds them, for tests that drive.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CHUNK, roadWidth } from '../src/core/geo';
import { NavGraph } from '../src/nav/graph';
import { Ground } from '../src/world/ground';
import { type ChunkInfra, decodeInfra, tileOf } from '../src/world/infra';
import { buildChunk, type ChunkMesh } from '../src/world/mesher';
import { decodePack, Far, type Manifest, type Pack, packFor } from '../src/world/pack';

const D = 'public/data/', man: Manifest = JSON.parse(readFileSync(D + 'manifest.json', 'utf8')), far = new Far(gunzipSync(readFileSync(D + 'far.bin')), man.far), packs = new Map<string, Pack>(), tiles = new Map<string, Map<string, ChunkInfra> | null>();
const pack = (cx: number, cz: number) => { const f = packFor(man, cx, cz); if (!f) return null; let p = packs.get(f.name); if (!p) packs.set(f.name, (p = decodePack(gunzipSync(readFileSync(`${D}packs/${f.name}.bin`)), f.region, f.pi, f.pj))); return p; };
export const infraOf = (cx: number, cz: number) => { const n = tileOf(cx, cz); if (!tiles.has(n)) { const f = `${D}infra/${n}.bin`; tiles.set(n, existsSync(f) ? decodeInfra(gunzipSync(readFileSync(f)), n) : null); } return tiles.get(n)?.get(cx + ',' + cz) ?? null; };
export const nav = () => { const g = new NavGraph(); g.add(gunzipSync(readFileSync(D + 'nav-a.bin'))); return g; };
export class City {
  ground = new Ground(far); meshes = new Map<string, ChunkMesh>();
  /** Makes sure that everything within `r` of the point is there. */
  need(x: number, z: number, r = 60, texN = 16) {
    for (let j = Math.floor((z - r) / CHUNK); j <= Math.floor((z + r) / CHUNK); j++) for (let i = Math.floor((x - r) / CHUNK); i <= Math.floor((x + r) / CHUNK); i++) { const k = i + ',' + j; if (this.meshes.has(k)) continue; const m = buildChunk({ pack: pack(i, j), far, infra: infraOf(i, j), cx: i, cz: j, neighbour: (a, b) => pack(a, b)?.chunks.get(a + ',' + b) }, { lod: 0, trees: 0, lamps: false, texN }); this.meshes.set(k, m); this.ground.chunks.set(k, m.phys); }
  }
  road(x: number, z: number) { return this.ground.nearestRoad(x, z, 9, undefined, (r) => roadWidth(r.cls, r.oneway, r.link) / 2); }
}
