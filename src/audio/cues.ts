import type { AudioEngine, Played } from './engine';
import type { AudioPrefs } from './settings';
/** Things that make a sound by themselves. The sounds for them are in the manifest, under "cues". */
export type Cue = 'step' | 'runStep' | 'jump' | 'land' | 'enter' | 'exit' | 'idle' | 'dance' | 'doctor' | 'funny' | 'panic' | 'celebrate' | 'talk' | 'npcReact' | 'hit' | 'crash' | 'scrape' | 'water' | 'win' | 'lose' | 'arrive' | 'memeEnter' | 'click' | 'open' | 'denied';
/** Jokes about what happens on the road: only in Meme Mode, and not one after another. */
const JOKES: ReadonlySet<Cue> = new Set<Cue>(['crash', 'scrape', 'water', 'win', 'lose', 'arrive']); export const REST = 5;
export class Cues {
  private last = -REST; private was = '';
  constructor(private e: AudioEngine, private prefs: () => AudioPrefs, private rnd: () => number = Math.random, private now: () => number = () => performance.now() / 1000) {}
  /** Which sound it would be, or ''. */
  pick(c: Cue) { const l = (this.e.manifest.cues[c] ?? []).filter((id) => this.e.has(id)), other = l.length > 1 ? l.filter((id) => id !== this.was) : l; return other[Math.floor(this.rnd() * other.length)] ?? ''; }
  play(c: Cue, gain = 1): Promise<Played> {
    const p = this.prefs(), joke = JOKES.has(c); if (joke && (!p.mode || !p.memes)) return Promise.resolve('off'); if (c === 'memeEnter' && !p.enter && !p.mode) return Promise.resolve('off'); if (joke && this.now() - this.last < REST) return Promise.resolve('busy');
    const id = this.pick(c); if (!id) return Promise.resolve('missing'); if (joke) this.last = this.now(); this.was = id; return this.e.play(id, { gain, rate: c === 'step' || c === 'runStep' ? 0.92 + this.rnd() * 0.16 : 1 });
  }
}
