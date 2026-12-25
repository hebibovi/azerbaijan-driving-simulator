/** Lamps and wipers of the player's car: only the state and its timing, no drawing. */
export const BLINK = 0.72;
export class Signals {
  /** the player's choice; null follows the daylight */ private head: boolean | null = null; private dark = false; high = false; turn: -1 | 0 | 1 = 0; hazard = false; /** the player's choice; null follows the rain */ private wip: 0 | 1 | 2 | null = null; private rain: 0 | 1 | 2 = 0;
  private t = 0; private turned = 0; /** place in the sweep, 0 parked .. 1 back again */ private w = 0;
  /** off, slow, fast */ get wipers(): 0 | 1 | 2 { return this.wip ?? this.rain; }
  /** place in the sweep, 0 parked, and seconds one takes */ get phase() { return this.w; } get period() { return this.wipers === 1 ? 1.7 : 0.9; }
  get lit() { return this.head ?? this.dark; }
  get beam() { return this.lit && this.high; }
  /** Lamps burning at this moment of the blinking. */
  get left() { return (this.hazard || this.turn < 0) && this.t < BLINK / 2; }
  get right() { return (this.hazard || this.turn > 0) && this.t < BLINK / 2; }
  /** 0 parked .. 1 fully swept */
  get sweep() { return 0.5 - 0.5 * Math.cos(this.w * Math.PI * 2); }
  lights() { this.head = !this.lit; if (!this.head) this.high = false; }
  beams() { if (this.beam) this.high = false; else { this.high = true; if (!this.lit) this.head = true; } }
  indicate(d: -1 | 1) { this.turn = this.turn === d ? 0 : d; this.turned = 0; if (!this.hazard) this.t = 0; }
  toggleHazard() { this.hazard = !this.hazard; this.t = 0; }
  wipe() { this.wip = ((this.wipers + 1) % 3) as 0 | 1 | 2; }
  /** A new drive starts with everything off and the headlights following the daylight. */
  reset() { this.head = null; this.high = this.hazard = false; this.turn = 0; this.wip = null; this.w = this.t = this.turned = 0; }
  /** `yawRate` positive to the right, `steer` the wheel angle. Returns true when the relay clicks. */
  update(dt: number, dark: boolean, yawRate: number, steer: number, rain: 0 | 1 | 2 = 0) {
    if (rain !== this.rain) { if (!rain !== !this.rain) this.wip = null; this.rain = rain; }   // it starts or stops raining: automatic again
    if (dark !== this.dark) { this.dark = dark; this.head = null; if (!dark) this.high = false; }   // at dusk and dawn the car decides again
    if (this.turn) { this.turned += yawRate * dt * this.turn; if (this.turned > 0.8 && steer * this.turn < 0.02) this.turn = 0; }   // like the real stalk: off once the corner is done
    let click = false; if (this.turn || this.hazard) { const a = this.t < BLINK / 2; this.t = (this.t + dt) % BLINK; click = a !== this.t < BLINK / 2; } else this.t = 0;
    if (this.wipers || this.w > 0) { const n = this.w + dt / this.period; this.w = n < 1 ? n : this.wipers ? n % 1 : 0; }   // switched off, they still finish the sweep
    return click;
  }
}
