import type { AudioEngine, Played } from './engine';
import type { Cue } from './cues';
/** The figure, as far as a movement needs it. */
export interface Dancer { /** false: it cannot move now, for example in a car */ startEmote(id: Move, seconds: number): boolean; /** back to standing, blended */ stopEmote(): void }
export type Move = 'lulu' | 'doctor' | 'panic' | 'celebrate' | 'funny';
/** The sounds of a movement in the manifest; the seconds it lasts at least; and whether the sound comes again until then. A movement with least 0 is exactly as long as its sound. The dance has none: it is silent. */
export const MOVES: Record<Move, { cue: Cue; least: number; again?: boolean }> = { lulu: { cue: 'dance', least: 0 }, doctor: { cue: 'doctor', least: 6.4 }, panic: { cue: 'panic', least: 7, again: true }, celebrate: { cue: 'celebrate', least: 4.4 }, funny: { cue: 'funny', least: 5 } };
/** Movement and sound begin together and end together, whoever ends them. */
export class Dance {
  dancer: Dancer | null = null; /** the sound that goes with the running movement */ id = ''; move: Move | null = null; /** what was started last, for the tests */ last: { move: Move; id: string; played: Played } | null = null; private busy = 0; private want: Move | null = null; private left = 0; private turn = 0;
  constructor(private e: AudioEngine, private tell: (p: Played) => void = () => {}) {}
  get active() { return !!this.move; }
  /** The player's own file first, then the first of the list that is really there. */
  sound(m: Move = 'lulu') { const l = this.e.manifest.cues[MOVES[m].cue] ?? []; return l.find((id) => this.e.mine.has(id)) ?? l.find((id) => this.e.has(id)) ?? ''; }
  /** On, or off if it is on. Another movement takes the place of the running one. */
  toggle(m: Move = 'lulu', want = '') { const same = (this.move ?? this.want) === m; if (this.move || this.busy) this.stop(); return same ? Promise.resolve<Played>('stopped') : this.start(m, want); }
  async start(m: Move = 'lulu', want = ''): Promise<Played> {
    if (this.move || this.busy) return 'busy'; const turn = (this.busy = ++this.turn); this.want = m; await this.e.init(); let id = want && this.e.has(want) ? want : this.sound(m);
    // unpack first: a dance that waits for its music is out of step
    // one that cannot be read is taken off the list by the engine: then the next one
    while (id && this.busy === turn && !(await this.e.load(id)) && !this.e.has(id)) id = this.sound(m); if (this.busy !== turn) return 'stopped'; const s = this.e.length(id) || 6, { least, again } = MOVES[m]; let end = false; this.e.stop(id);
    const over = (why: string) => { end = true; if (this.turn !== turn) return; if (why === 'done' && s < least && this.left > 0.3) { if (again && this.move) void this.e.play(id, { onEnd: over }); else this.id = ''; } else this.finish(false); };
    const r: Played = id ? await this.e.play(id, { loop: false, onEnd: over }) : 'missing'; if (this.busy !== turn) { this.e.stop(id); return 'stopped'; } this.busy = 0; this.want = null; if (end) return r;
    this.id = r === 'playing' ? id : ''; this.left = Math.max(s, least); const danced = !!this.dancer?.startEmote(m, this.left); this.last = { move: m, id, played: r }; if (r === 'missing' && this.e.manifest.cues[MOVES[m].cue]?.length) this.tell(r); if (!danced && r !== 'playing') return r; if (!danced) this.left = 0; this.move = m; return r;   // without sound the movement still has its length
  }
  /** Every frame, with 0 while the game rests: what has no sound (any more) ends in time, a dance waits for its sound. */
  step(dt: number) { if (!this.move) return; this.left -= dt; if (!this.id) { if (this.left <= 0) this.finish(false); return; } const st = this.e.state(this.id); if (dt === 0 && st === 'playing') this.e.pause(this.id); else if (dt > 0 && st === 'paused') this.e.resume(this.id); }
  /** The player walked on, jumped or got into a car: the figure has already left the movement. */
  interrupted() { this.finish(true); }
  stop() { this.busy = 0; this.want = null; this.finish(false); }
  private finish(left: boolean) { if (!this.move) return; this.move = null; this.left = 0; const id = this.id; this.id = ''; if (id) this.e.stop(id, 0.18); if (!left) this.dancer?.stopEmote(); }
}
