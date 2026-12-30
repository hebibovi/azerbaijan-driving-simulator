import type { AudioEngine } from './engine';
/** The song of the walk: over and over while the player is on foot. It gives way to the sound of a movement and starts again after it. */
export class Song {
  /** the sound it is playing, or '' */ id = ''; private hushed = false;
  constructor(private e: AudioEngine) {}
  /** The first of the list that is really there: the recording, else our own tune. */
  private pick() { return (this.e.manifest.cues.song ?? []).find((id) => this.e.has(id)) ?? ''; }
  /** Called every frame. `may`: the settings allow it; `rest`: the game stands still, so the song waits where it is. */
  play(want: boolean, may: boolean, rest = false) {
    if (!want || !may || !this.e.ctx) { this.stop(); return; }
    if (rest) { if (this.id && this.e.state(this.id) === 'playing') { this.e.pause(this.id); this.held = this.id; } return; }
    if (this.held) { if (this.e.state(this.held) === 'paused') this.e.resume(this.held); this.held = ''; }
    // a recording that cannot be read is taken off the list: then the tune comes
    const id = this.pick(); if (this.hushed || !id || id === this.id) return; this.stop(); this.id = id; void this.e.play(id, { loop: true });
  }
  private held = '';
  stop() { if (!this.id) return; this.e.stop(this.id, 0.3); this.id = this.held = ''; }
  /** The player wants silence: until the next time they get out of a car. */ hush() { this.stop(); this.hushed = true; } fresh() { this.hushed = false; }
}
