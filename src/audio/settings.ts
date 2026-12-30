import { type Cat, CATS } from './manifest';
export const SLOTS = 4;
export interface AudioPrefs {
  /** 0..1 each */ master: number; vol: Record<Cat, number>; memes: boolean; characters: boolean; /** funny sounds by themselves: at a crash, at the finish and so on */ mode: boolean;
  /** 0..1 for single sounds, on top of the manifest */ own: Record<string, number>; /** 2: the recording is on the first quick key; before v1.22.0 it was our own Lülülülü */ seen: number; /** the sounds on the quick keys */ slots: string[]; /** '' is the car's own horn */ horn: string; /** the funny engine start */ start: boolean; /** a meme sound on getting into a car */ enter: boolean;
}
/** The music starts at nothing: nobody asked the menu to play. */
export const newAudio = (): AudioPrefs => ({ master: 1, vol: { meme: 0.8, character: 0.7, vehicle: 1, ui: 0.5, music: 0 }, memes: true, characters: true, mode: false, own: {}, seen: 2, slots: ['lululu-viral', 'laugh', 'surprise', 'victory'], horn: '', start: false, enter: false });
const unit = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
/** `old`: what v1.18.0 kept for the sounds of the movements, used once if there is nothing newer. */
export function cleanAudio(raw: unknown, old?: unknown): AudioPrefs {
  if (!raw && old && typeof old === 'object') { const o = old as { on?: unknown; vol?: unknown }, n = newAudio(); return { ...n, memes: o.on !== false, vol: { ...n.vol, meme: unit(o.vol, n.vol.meme) } }; }
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof AudioPrefs, unknown>>, d = newAudio(), v = (r.vol && typeof r.vol === 'object' ? r.vol : {}) as Record<string, unknown>, o = (r.own && typeof r.own === 'object' ? r.own : {}) as Record<string, unknown>, yes = (x: unknown, b: boolean) => (typeof x === 'boolean' ? x : b), q = Array.isArray(r.slots) ? r.slots : [];
  return { master: unit(r.master, d.master), vol: Object.fromEntries(CATS.map((c) => [c, unit(v[c], d.vol[c])])) as Record<Cat, number>, memes: yes(r.memes, d.memes), characters: yes(r.characters, d.characters), mode: yes(r.mode, d.mode),
    own: Object.fromEntries(Object.entries(o).filter(([k, x]) => /^[\w-]+$/.test(k) && unit(x, -1) >= 0)) as Record<string, number>, seen: 2, slots: d.slots.map((s, i) => (i === 0 && r.seen !== 2 && q[0] === 'lululu' ? s : typeof q[i] === 'string' && /^[\w-]+$/.test(q[i]) ? q[i] : s)), horn: typeof r.horn === 'string' && /^[\w-]*$/.test(r.horn) ? r.horn : '', start: yes(r.start, false), enter: yes(r.enter, false) };
}
/** What the ear takes for half as loud is much less than half the signal. */
export const loud = (v: number) => v * v;
/** Whether sounds of this kind are wanted at all. The rest has only a volume. */
export const wanted = (p: AudioPrefs, c: Cat) => (c === 'meme' ? p.memes : c === 'character' ? p.characters : true);
