import type { AudioEngine, Played } from './engine';
/** The character, as far as the dance needs it. */
export interface Dancer { /** false: it cannot dance now, for example in a car */ startEmote(id: string, seconds: number): boolean; /** back to standing, blended */ stopEmote(): void }
export const EMOTE = 'lululu';
/** The Lülülülü dance: movement and sound begin together, last equally long and end together, whoever ends them. */
export class Dance {
  dancer: Dancer | null = null; /** the sound of the running dance */ id = ''; private on = false; private busy = 0; private left = 0; private turn = 0;
  constructor(private e: AudioEngine, private tell: (p: Played) => void = () => {}) {}
  get active() { return this.on; }
  /** The first sound of the list that is really there: the authorised recording if somebody put it in, else our own. */
  sound() { const l = this.e.manifest.cues.dance ?? []; return l.find((id) => this.e.has(id)) ?? ''; }
  /** On, or off if it is on. */
  toggle(want = '') { if (this.on || this.busy) { this.stop(); return Promise.resolve<Played>('stopped'); } return this.start(want); }
  async start(want = ''): Promise<Played> {
    if (this.on || this.busy) return 'busy'; const turn = (this.busy = ++this.turn); await this.e.init(); const id = want && this.e.has(want) ? want : this.sound();
    // unpack first: a dance that waits for its music is out of step
    if (id) await this.e.load(id); if (this.busy !== turn) return 'stopped'; const s = this.e.length(id) || 6; let end = false; this.e.stop(id);
    const r: Played = id ? await this.e.play(id, { loop: false, onEnd: () => { end = true; if (this.turn === turn) this.finish(false); } }) : 'missing'; if (this.busy !== turn) { this.e.stop(id); return 'stopped'; } this.busy = 0; if (end) return r; this.id = r === 'playing' ? id : '';
    const danced = !!this.dancer?.startEmote(EMOTE, s); if (r !== 'playing') this.tell(r); if (!danced && r !== 'playing') return r; this.on = true; this.left = s; return r;   // without sound the dance still has its length
  }
  /** Every frame, with 0 while the game rests: a dance without sound still ends in time, one with sound waits for it. */
  step(dt: number) { if (!this.on) return; const st = this.id && this.e.state(this.id); if (!this.id) { if ((this.left -= dt) <= 0) this.finish(false); } else if (dt === 0 && st === 'playing') this.e.pause(this.id); else if (dt > 0 && st === 'paused') this.e.resume(this.id); }
  /** The player walked on, jumped or got into a car: the character has already left the dance. */
  interrupted() { this.finish(true); }
  stop() { this.busy = 0; this.finish(false); }
  private finish(left: boolean) { if (!this.on) return; this.on = false; const id = this.id; this.id = ''; if (id) this.e.stop(id, 0.18); if (!left) this.dancer?.stopEmote(); }
}
