import { packGet, packPut } from '../core/idb';
import { getBytes } from '../core/net';
import { type ChunkInfra, decodeInfra, tileOf } from './infra';
import { INFRA_TILES, INFRA_VERSION } from './infraIndex';
import { buildChunk, transferables, type MeshOpts } from './mesher';
import { bundleOf, decodePack, Far, gunzip, packFor, splitBundle, type Manifest, type Pack } from './pack';

let man: Manifest, base = '', far: Far;
const cache = new Map<string, Pack>(), pending = new Map<string, Promise<Pack>>();
let maxPacks = 9, hits = 0, misses = 0;
const bundles = new Map<string, Promise<Map<string, ArrayBuffer>>>();
async function download(name: string): Promise<ArrayBuffer> {
  const n = man.bundle?.[name[0]]; if (!n) return getBytes(`${base}packs/${name}.bin?v=${man.version}`);
  const b = bundleOf(name, n); let p = bundles.get(b);
  if (!p) { p = getBytes(`${base}packs/${b}.bin?v=${man.version}`, 3, 60000).then(splitBundle); bundles.set(b, p); p.catch(() => bundles.delete(b)); if (bundles.size > 5) bundles.delete(bundles.keys().next().value!); }
  const r = (await p).get(name); if (!r) throw new Error('missing in bundle ' + name); return r;
}
const tiles = new Map<string, Promise<Map<string, ChunkInfra>>>();
/** Roadside objects of a chunk. The map is still usable without them, so a failed download is tried again with the next chunk and stops nothing. */
async function infra(cx: number, cz: number): Promise<ChunkInfra | null> {
  const t = tileOf(cx, cz); if (!INFRA_TILES.has(t)) return null; let p = tiles.get(t);
  if (!p) { p = getBytes(`${base}infra/${t}.bin?v=${INFRA_VERSION}`).then(gunzip).then((b) => decodeInfra(b, t)); tiles.set(t, p); p.catch(() => tiles.delete(t)); while (tiles.size > 6) tiles.delete(tiles.keys().next().value!); }
  try { return (await p).get(cx + ',' + cz) ?? null; } catch { return null; }
}
async function load(name: string, f: NonNullable<ReturnType<typeof packFor>>): Promise<Pack> {
  const c = cache.get(name); if (c) { cache.delete(name); cache.set(name, c); return c; }
  let p = pending.get(name);
  if (!p) {
    p = (async () => {
      let raw = await packGet(name, man.version);
      const parse = async (b: ArrayBuffer) => decodePack(await gunzip(b), f.region, f.pi, f.pj);
      let pack: Pack | undefined;
      if (raw) { try { pack = await parse(raw); hits++; } catch { raw = undefined; } }  // corrupted cache entry: refetch
      if (!pack) { raw = await download(name); pack = await parse(raw); misses++; void packPut(name, man.version, raw); }
      cache.set(name, pack); while (cache.size > maxPacks) cache.delete(cache.keys().next().value!);
      return pack;
    })().finally(() => pending.delete(name));
    pending.set(name, p);
  }
  return p;
}
export type ToWorker = { t: 'init'; base: string; man: Manifest; far: Uint8Array; maxPacks: number } | { t: 'chunk'; id: number; cx: number; cz: number; o: MeshOpts } | { t: 'max'; maxPacks: number };
self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.t === 'init') { man = m.man; base = m.base; far = new Far(m.far, man.far); maxPacks = m.maxPacks; return; }
  if (m.t === 'max') { maxPacks = m.maxPacks; return; }
  try {
    const f = packFor(man, m.cx, m.cz), [pack, inf] = await Promise.all([f ? load(f.name, f) : null, infra(m.cx, m.cz)]);
    const mesh = buildChunk({ pack, far, infra: inf, cx: m.cx, cz: m.cz, neighbour: (x, z) => { const q = packFor(man, x, z); return q ? cache.get(q.name)?.chunks.get(x + ',' + z) : undefined; } }, m.o);
    // road polylines stay in the pack cache here, so they are copied, not transferred
    self.postMessage({ id: m.id, mesh, hits, misses }, { transfer: transferables(mesh) });
  } catch (err) { self.postMessage({ id: m.id, error: String(err) }); }
};
