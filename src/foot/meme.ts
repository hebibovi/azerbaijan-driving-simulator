import exitTape from '../assets/exit.mp3?url';
import hitTape from '../assets/hit.mp3?url';
import { kvGet, kvSet } from '../core/idb';
import type { Sound } from '../game/audio';
import type { MemeSet } from './memeSet';

/** Recordings that come with the game, supplied by its owner. A tune stands in when one cannot be read. */
export const TAPES: Partial<Record<Cue, string>> = { exit: exitTape, hit: hitTape };
/** Sounds for the movements. Apart from the recordings above, what the game brings is made here from plain tones; a file the player chooses stays in this browser and is never sent anywhere. */
/** `exit`: the song that starts when the player gets out of a car; `hit`: the car has run into something */
export const CUES = ['exit', 'hit', 'lulu', 'doctor', 'panic', 'celebrate', 'funny'] as const;
export type Cue = (typeof CUES)[number];
export const LIMIT = { bytes: 4e6, sec: 60 };
interface Stored { name: string; type: string; data: ArrayBuffer }
/** One note: when, how long, pitch at start and end (Hz), loudness, and which vowel the filter makes of it. */
export interface Note { at: number; len: number; f0: number; f1: number; g: number; v: 'u' | 'a' | 'i' | 'o' }
const VOWEL = { u: [330, 900], a: [760, 1250], i: [290, 2250], o: [470, 880] } as const, st = (n: number) => 330 * 2 ** (n / 12);
/** The placeholder sounds: melodies written for this game. */
export const TUNES: Record<Cue, { sec: number; notes: Note[] }> = {
  // a merry walk out of the car: a bass note and an answer above it, eight bars of 0.96 s
  exit: { sec: 7.68, notes: [0, -4, 5, -2, 0, -4, -5, 0].flatMap((r, b) => [[0, r - 12, 'o'], [1, r + 4, 'a'], [2, r + 7, 'i'], [3, r + (b % 2 ? 2 : 9), 'a']].map(([k, n, v]) => ({ at: b * 0.96 + (k as number) * 0.24, len: b === 7 && k === 3 ? 0.23 : 0.18, f0: st(n as number), f1: st((n as number) + (k === 3 ? 2 : 0)), g: k ? 0.8 : 1, v }) as Note)) },
  // a trill that slides down
  hit: { sec: 1.2, notes: Array.from({ length: 12 }, (_, i) => ({ at: i * 0.1, len: 0.095, f0: st(9 - i + (i % 2 ? 1.5 : 0)), f1: st(8 - i), g: 1, v: i % 2 ? 'i' : 'u' }) as Note) },
  // a tongue-trill on a small rising and falling tune, in time with the dance: 4 beats of 0.48 s
  lulu: { sec: 3.84, notes: Array.from({ length: 48 }, (_, i) => { const b = Math.floor(i / 6), t = [0, 3, 5, 3, 7, 5, 3, -2][b]; return { at: i * 0.08, len: 0.075, f0: st(t + (i % 2 ? 1.5 : 0)), f1: st(t + (i % 2 ? 0 : 1.5)), g: i % 6 === 5 ? 0.35 : 1, v: i % 2 ? 'i' : 'u' } as Note; }) },
  doctor: { sec: 1.5, notes: [{ at: 0, len: 0.16, f0: st(-8), f1: st(-9), g: 1, v: 'o' }, { at: 0.2, len: 0.3, f0: st(-5), f1: st(-10), g: 1, v: 'u' }, { at: 0.75, len: 0.55, f0: st(-10), f1: st(-6), g: 0.8, v: 'o' }] },
  panic: { sec: 1.6, notes: Array.from({ length: 8 }, (_, i) => ({ at: i * 0.2, len: 0.19, f0: st(14 + (i % 3)), f1: st(9 + (i % 2) * 8), g: 0.8, v: 'a' }) as Note) },
  celebrate: { sec: 1.2, notes: [0, 4, 7, 12, 7, 12].map((n, i) => ({ at: i * 0.14 + (i > 3 ? 0.08 : 0), len: i === 5 ? 0.4 : 0.13, f0: st(n), f1: st(n + (i === 5 ? 1 : 0)), g: 0.9, v: 'a' }) as Note) },
  funny: { sec: 0.9, notes: [{ at: 0, len: 0.22, f0: st(2), f1: st(12), g: 0.7, v: 'u' }, { at: 0.3, len: 0.14, f0: st(9), f1: st(5), g: 0.7, v: 'i' }, { at: 0.5, len: 0.3, f0: st(12), f1: st(-3), g: 0.7, v: 'o' }] },
};
export class Memes {
  private own = new Map<Cue, { name: string; buf: AudioBuffer | null; raw: Stored }>(); private stop: (() => void) | null = null; /** what was played last, for the tests */ last: { cue: Cue; own: boolean; /** a recording of the game */ tape?: true } | null = null; /** the song that goes on until it is told to stop, and when it has to be started again (a tune cannot loop by itself) */ private bed: { again: number } | null = null; private tapes = new Map<Cue, Promise<AudioBuffer | null>>();
  constructor(private sound: Sound, private set: () => MemeSet) {}
  /** The recording for a movement, fetched once; null if there is none or it cannot be read. */
  tape(cue: Cue): Promise<AudioBuffer | null> { const url = TAPES[cue]; if (!url) return Promise.resolve(null); let p = this.tapes.get(cue); if (!p) { p = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((d) => this.sound.decode(d)).catch(() => { this.tapes.delete(cue); return null; }); this.tapes.set(cue, p); } return p; }
  /** Files chosen on an earlier visit. */
  async load() { for (const c of CUES) void this.tape(c); for (const c of CUES) { const s = await kvGet<Stored | null>('meme-' + c); if (s?.data && s.name) this.own.set(c, { name: s.name, buf: null, raw: s }); } }
  names(): Partial<Record<Cue, string>> { return Object.fromEntries([...this.own].map(([k, v]) => [k, v.name])); }
  /** Take a sound file for one movement. Says why not if it does not fit. */
  async choose(cue: Cue, file: File): Promise<'' | 'big' | 'long' | 'bad'> {
    if (file.size > LIMIT.bytes) return 'big'; const data = await file.arrayBuffer(); let buf: AudioBuffer | null = null; try { buf = await this.sound.decode(data.slice(0)); } catch { return 'bad'; } if (!buf) return 'bad'; if (buf.duration > LIMIT.sec) return 'long';
    const raw: Stored = { name: file.name.slice(0, 80), type: file.type, data }; this.own.set(cue, { name: raw.name, buf, raw }); await kvSet('meme-' + cue, raw); return '';
  }
  async drop(cue: Cue) { this.own.delete(cue); await kvSet('meme-' + cue, null); }
  /** Play the sound of a movement; `again` in a loop, at the end of the last one. Returns its length in seconds. */
  play(cue: Cue, loop = false): number {
    const m = this.set(); if (!m.on || m.vol <= 0) return 0; this.quiet(); const bed = (this.bed = loop ? { again: Infinity } : null), o = this.own.get(cue); this.last = { cue, own: !!o }; const tune = () => { this.stop = this.sound.sing(TUNES[cue].notes.map((n) => ({ ...n, form: VOWEL[n.v] })), m.vol); if (bed) bed.again = performance.now() + TUNES[cue].sec * 1000; };
    if (!o) { if (!TAPES[cue]) tune(); else { let off = false; this.stop = () => { off = true; }; const now = this.last; void this.tape(cue).then((b) => { if (off) return; if (b) { now.tape = true; this.stop = this.sound.clip(b, m.vol, loop); } else tune(); }); } return TUNES[cue].sec; }
    if (o.buf) { this.stop = this.sound.clip(o.buf, m.vol, loop); return o.buf.duration; } let off = false; this.stop = () => { off = true; }; void this.sound.decode(o.raw.data.slice(0)).then((b) => { o.buf = b; if (!off && b) this.stop = this.sound.clip(b, m.vol, loop); }).catch(() => { this.own.delete(cue); if (bed) bed.again = 0; }); return 2;
  }
  private hitT = 0;
  /** The car has run into something. A second knock does not cut off the sound of the first. */
  hit() { const now = performance.now(); if (now < this.hitT) return; const sec = this.play('hit'); if (sec) this.hitT = now + Math.max(1.5, Math.min(sec, 6)) * 1000; }
  quiet() { this.stop?.(); this.stop = null; this.bed = null; }
  /** Called every frame: the song of the walk, over and over while `want`. */
  song(want: boolean) { const m = this.set(); if (!want || !m.on || m.vol <= 0) { if (this.bed) this.quiet(); } else if (!this.bed || performance.now() >= this.bed.again) this.play('exit', true); }
}
