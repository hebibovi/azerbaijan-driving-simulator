/** The list of sound files. It lives in public/assets/audio/manifest.json, so a sound can be swapped without touching the code. */
export const CATS = ['meme', 'character', 'vehicle', 'ui', 'music'] as const;
export type Cat = (typeof CATS)[number];
export interface Asset {
  id: string; name: { az: string; en: string }; /** from public/assets/audio/, mp3, ogg or wav */ file: string; category: Cat; seconds: number; /** 0..1 */ volume: number; loop: boolean;
  /** played again while it still sounds: 'single' leaves the running one alone, 'restart' begins it anew; never two at once */ repeat: 'single' | 'restart';
  /** the higher one stays when too many sound at once */ priority: number; available: boolean; /** made for this game, not a recording of somebody else's */ original: boolean; license: string; credit: string;
}
export interface Manifest { sounds: Asset[]; /** fetched after the first click, because they must come at once */ preload: string[]; /** what happens in the game, and the sounds for it */ cues: Record<string, string[]> }
const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, txt = (v: unknown, d = '') => (typeof v === 'string' ? v : d), num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
/** A file name inside the sound folder: no address of another site, no way out of the folder. */
export const goodFile = (f: string) => /^[\w-]+(\/[\w.-]+)*\.(mp3|ogg|wav)$/i.test(f) && !f.includes('..');
/** People edit this file by hand: a broken entry is left out or shown as missing, the rest goes on working. */
export function readManifest(raw: unknown): Manifest {
  const r = obj(raw), sounds: Asset[] = [], seen = new Set<string>();
  for (const q of Array.isArray(r.sounds) ? r.sounds : []) {
    const o = obj(q), id = txt(o.id), n = obj(o.name), category = o.category as Cat, file = txt(o.file); if (!/^[\w-]+$/.test(id) || seen.has(id) || !CATS.includes(category)) continue; seen.add(id);
    sounds.push({ id, name: { az: txt(n.az, id), en: txt(n.en, id) }, file, category, seconds: num(o.seconds, 0, 600, 0), volume: num(o.volume, 0, 1, 0.8), loop: o.loop === true, repeat: o.repeat === 'restart' ? 'restart' : 'single', priority: num(o.priority, 0, 9, 1), available: o.available !== false && goodFile(file), original: o.original === true, license: txt(o.license), credit: txt(o.credit) });
  }
  const ids = (v: unknown) => (Array.isArray(v) ? v : []).filter((i): i is string => seen.has(i as string)); return { sounds, preload: ids(r.preload), cues: Object.fromEntries(Object.entries(obj(r.cues)).map(([k, v]) => [k, ids(v)])) };
}
