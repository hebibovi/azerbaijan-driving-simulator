/** How much the picture may cost. The game starts at the best step a profile allows and climbs down while the graphics card is too slow, before it gives up sharpness. */
export interface Tier {
  /** flat colours in place of the surface pictures */ plain?: boolean;
  /** mirrored street: share of the screen's width. Drawn every frame: a picture that costs more every other frame looks like stutter */ mirror: number; /** shaded corners */ ao: boolean; /** light around lamps */ bloom: boolean; /** visible beams: most lamps, steps per ray, 0 off */ beams: number; steps: number; /** blurred edges at speed */ blur: boolean; /** side of the cube around the car, one side drawn every n-th frame, 0 never again */ cube: number; cubeEvery: number; /** metres: full street furniture and houses, simple ones beyond */ detail: number;
}
export const TIERS: Tier[] = [
  { plain: true, mirror: 0, ao: false, bloom: false, beams: 0, steps: 0, blur: false, cube: 0, cubeEvery: 60, detail: 60 },   // for computers without a real graphics card
  { mirror: 0, ao: false, bloom: true, beams: 0, steps: 0, blur: false, cube: 64, cubeEvery: 30, detail: 70 },
  { mirror: 0.2, ao: false, bloom: true, beams: 6, steps: 5, blur: false, cube: 64, cubeEvery: 12, detail: 110 },
  { mirror: 0.33, ao: true, bloom: true, beams: 12, steps: 6, blur: true, cube: 64, cubeEvery: 6, detail: 150 },
  { mirror: 0.45, ao: true, bloom: true, beams: 18, steps: 8, blur: true, cube: 128, cubeEvery: 3, detail: 210 },
];
/** Decides on the step from the measured frame times. Pure: unit-tested. */
export class Ladder {
  at: number; private wait = 0; private good = 0; private pause = 45; private rose = false; private tried = false; private since = 0;
  constructor(public top: number) { this.at = top; }
  /** `ms` median frame time, `fps` the aim, `dt` seconds since the last call. Returns true if the step changed. */
  judge(ms: number, fps: number, dt: number) {
    const T = 1000 / fps; this.wait -= dt; this.since += dt;
    if (ms > T * 1.12) { this.good = 0; if (this.at === 0) return false; if (this.rose && this.since < 12) { this.wait = this.pause; this.pause = Math.min(1200, this.pause * 4); } this.rose = false; this.at = Math.max(0, this.at - (ms > T * 4 ? 9 : ms > T * 2 ? 2 : 1)); this.since = 0; return true; }
    // the step above the lowest costs far more and the shaders are built again for it, so that one is tried only once
    if (this.at < this.top && !(this.at === 0 && this.tried) && this.wait <= 0 && ms <= T * 0.95) { if ((this.good += dt) >= 6) { this.good = 0; if (!this.at) this.tried = true; this.at++; this.rose = true; this.since = 0; return true; } } else this.good = 0;
    return false;
  }
  reset() { const c = this.at !== this.top; this.at = this.top; this.wait = this.good = this.since = 0; this.pause = 45; this.rose = this.tried = false; return c; }
}
