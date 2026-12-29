/** How many pixels the world is drawn with. Full sharpness is the aim; it is given up in small steps only while the graphics card is really too slow, and comes back. */
export interface Budget { maxPx: number; /** never fewer than this, as long as the game stays playable */ minPx: number; targetFps: number }
/** Slower than this (ms per frame) and driving matters more than a sharp picture. */
const UNPLAYABLE = 50, LAST = 0.55;
/** Device pixels per CSS pixel at full sharpness. Counted in pixels, so an upright phone gets as many as a wide screen. */
export const fullRatio = (w: number, h: number, dpr: number, maxPx: number) => { const d = Math.min(dpr || 1, 2); return d * Math.min(1, Math.sqrt(maxPx / (w * h * d * d))); };
export const median = (a: ArrayLike<number>, n: number) => (n ? Array.from({ length: n }, (_, i) => a[i]).sort((x, y) => x - y)[n >> 1] : 16);

/** What the driver feels: the median, unless about every seventh frame or more is late. A steady 60 with regular late frames is not smooth. */
export const felt = (a: ArrayLike<number>, n: number, fps: number) => { if (!n) return 16; const v = Array.from({ length: n }, (_, i) => a[i]).sort((x, y) => x - y), late = v[Math.min(n - 1, Math.floor(n * 0.85))]; return late > (1000 / fps) * 1.12 ? late : v[n >> 1]; };

export class Sharpness {
  scale = 1; /** ms when the last way down began */ private from = 0; /** a scale that turned out too slow, and for how long it is not tried again */ private bad = 2; private wait = 0; private pause = 15; private rose = false; private hold = 0;
  /** One judgement; `ms` is the median frame time, `px` the pixels at full sharpness, `dt` the seconds since the last one. Returns true if the scale changed. */
  judge(ms: number, px: number, b: Budget, dt: number) {
    const T = 1000 / b.targetFps, k = this.scale, floor = Math.min(1, Math.sqrt(b.minPx / px)), low = ms > UNPLAYABLE ? Math.min(floor, LAST) : Math.min(floor, k);
    this.wait -= dt; this.hold -= dt; if (this.wait <= 0) this.bad = 2;
    if (ms > T * 1.12) {
      if (this.hold > 0) return false; if (this.rose) { this.bad = k; this.wait = this.pause; this.pause = Math.min(240, this.pause * 2); this.rose = false; }
      if (k >= 1) this.from = ms;
      if (k <= low + 0.001) { if (k < 1 && this.from && ms > this.from * 0.93) { this.hold = 60; this.from = 0; return this.to(1); } return false; }   // fewer pixels did not help: the processor is the limit, so be sharp at least
      return this.to(Math.max(low, k - (ms > T * 1.5 ? 0.12 : 0.05)));
    }
    if (ms <= T * 0.95 && k < 1) { const up = Math.min(1, k + 0.05); if (up >= this.bad - 0.001) return false; this.rose = true; return this.to(up); }
    return false;
  }
  reset() { this.bad = 2; this.wait = this.hold = this.from = 0; this.pause = 15; this.rose = false; return this.to(1); }
  private to(k: number) { const d = Math.abs(k - this.scale) > 0.001; this.scale = k; return d; }
}
