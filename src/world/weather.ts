/** Weather: what it is, how it changes, and what it does to the road. Pure: no drawing, so it can be tested. */
/** `wet` is the hour after a shower: clear again, while the road still shines. */
export const KINDS = ['wet', 'sunny', 'cloudy', 'rain', 'fog', 'snow'] as const;
export type Kind = (typeof KINDS)[number];
export const WEATHERS = ['auto', ...KINDS] as const;
export type WeatherMode = (typeof WEATHERS)[number];

/** Metres above sea level: no snow below the first, only snow above the second. Baku lies at -28 to 200 m, Ganja at about 400 m, Sheki at 580 m. */
export const SNOW_LINE = [400, 560] as const;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Share of the precipitation that falls as snow, and of the ground that can be white, at this height. */
export const snowShare = (y: number) => smooth(SNOW_LINE[0], SNOW_LINE[1], y);

const WANT: Record<Kind, { cloud: number; fall: number; fog: number }> = {
  wet: { cloud: 0.32, fall: 0, fog: 0 }, sunny: { cloud: 0, fall: 0, fog: 0 }, cloudy: { cloud: 0.85, fall: 0, fog: 0 }, rain: { cloud: 1, fall: 1, fog: 0 }, fog: { cloud: 0.7, fall: 0, fog: 1 }, snow: { cloud: 1, fall: 1, fog: 0 },
};
/** Seconds for a full change. The road wets faster than it dries. */
export const TAKES = { cloud: 10, fall: 9, fog: 14, wet: 22, dry: 80, cover: 40, melt: 60, /** rain into snow */ turn: 8 };
/** Chance of each kind when the weather runs by itself; rain becomes snow in the mountains. */
/** Average day in Baku by month, °C; the game has no temperature of its own, so the menu shows this, moved by the hour and the sky. */
const MEAN = [4, 4.5, 7, 12.5, 18.5, 24, 26.5, 26.5, 22, 16.5, 11, 6.5];
export const celsius = (month: number, hour: number, k: Kind) => Math.round(k === 'snow' ? Math.min(-1, MEAN[month] - 9) : MEAN[month] + Math.cos(((hour - 15) / 12) * Math.PI) * (k === 'sunny' ? 3.5 : 1.8) - (k === 'rain' ? 2 : k === 'fog' ? 1.5 : 0));
const ODDS: [Kind, number][] = [['wet', 0.12], ['sunny', 0.3], ['cloudy', 0.27], ['rain', 0.25], ['fog', 0.12]];

export class Weather {
  mode: WeatherMode = 'auto'; /** what the sky is heading for */ kind: Kind = 'wet';
  /** 0..1 each */ cloud = 0; /** anything falling, rain or snow */ fall = 0; fog = 0; wet = 0; /** what the eye sees of the water: the road shines long after the tyres have their grip back */ damp = 0; /** snow lying where it is high enough */ cover = 0; /** of `fall`, how much is snow here */ share = 0;
  private left: number; /** height of the car */ private y = 0;
  constructor(private rnd: () => number = Math.random) { this.left = 150 + rnd() * 90; }
  get rain() { return this.fall * (1 - this.share); }
  get snow() { return this.fall * this.share; }
  /** What it looks like here and now: snow chosen by the sea is rain. */
  get now(): Kind { return this.fall > 0.25 ? (this.share > 0.5 ? 'snow' : 'rain') : this.fog > 0.35 ? 'fog' : this.cloud > 0.45 ? 'cloudy' : this.kind === 'wet' ? 'wet' : 'sunny'; }
  /** Dark enough for the headlights to come on by day. */
  get dim() { return this.fog > 0.4 || this.fall > 0.5; }
  /** Wiper speed that suits it. */
  get wipe(): 0 | 1 | 2 { return this.fall < 0.12 ? 0 : this.rain > 0.75 ? 2 : 1; }
  /** Haze added to the clear-day fog density, per metre. Fog leaves about 200 m of sight, snow 600 m, rain 1 km. */
  get haze() { return this.fog * 0.0138 + this.snow * 0.0042 + this.rain * 0.0019 + this.cloud * 0.0001; }
  private pick(): Kind { let r = this.rnd(); const list = ODDS.filter((q) => q[0] !== this.kind && !(q[0] === 'rain' && this.kind === 'snow')); r *= list.reduce((s, q) => s + q[1], 0); for (const [k, p] of list) if ((r -= p) < 0) return this.local(k); return 'sunny'; }
  private local(k: Kind): Kind { return k === 'rain' && snowShare(this.y) > 0.5 ? 'snow' : k; }
  /** `y` height of the car in metres. `still`: the game is paused, so automatic weather waits. */
  update(dt: number, mode: WeatherMode, y: number, still = false) {
    this.y = y; if (mode !== this.mode) { this.mode = mode; if (mode === 'auto') this.left = 150 + this.rnd() * 150; }
    if (mode !== 'auto') this.kind = mode; else { if (!still && (this.left -= dt) <= 0) { this.kind = this.pick(); this.left = 150 + this.rnd() * 210; } this.kind = this.local(this.kind); }
const T = TAKES, here = snowShare(y), form = this.kind === 'snow' ? here : this.kind === 'rain' ? 0 : Math.min(this.share, here);   // a snowfall that ends stays snow to the last flake
    this.share = this.fall < 0.02 ? form : form > this.share ? Math.min(form, this.share + dt / T.turn) : Math.max(form, this.share - dt / T.turn);
    const w = WANT[this.kind], to = (v: number, want: number, up: number, down = up) => (v < want ? Math.min(want, v + dt / up) : Math.max(want, v - dt / down));
    // clouds come first and leave last
    this.cloud = to(this.cloud, this.fall > 0.15 ? Math.max(w.cloud, 0.9) : w.cloud, T.cloud); this.fall = to(this.fall, this.cloud > 0.7 ? w.fall : 0, T.fall); this.fog = to(this.fog, w.fog, T.fog); this.ground(dt);
  }
  private ground(dt: number) {
    const T = TAKES; this.wet = this.fall > 0.05 ? Math.min(Math.max(this.wet, this.fall), this.wet + (dt * this.fall) / T.wet) : Math.max(0, this.wet - (dt * (1.2 - 0.6 * this.cloud)) / T.dry);
    this.damp = this.kind === 'wet' ? Math.min(1, Math.max(this.damp, this.wet) + dt / 6) : Math.max(this.wet, this.damp - (dt * (1.2 - 0.6 * this.cloud)) / (T.dry * 3));
    this.cover = this.kind === 'snow' && this.fall > 0.05 ? Math.min(1, this.cover + (dt * this.fall) / T.cover) : Math.max(0, this.cover - (dt * (1 + this.rain * 2)) / T.melt);
  }
  /** Be there at once: before a drive begins, or for the performance test. */
  snap(mode = this.mode, y = this.y) { this.update(0, mode, y); const w = WANT[this.kind]; this.cloud = w.cloud; this.fall = w.fall; this.fog = w.fog; this.wet = w.fall; this.damp = this.kind === 'wet' ? 1 : w.fall; this.cover = this.kind === 'snow' ? 1 : 0; this.share = this.kind === 'snow' ? snowShare(y) : 0; }
  /** Share of the dry grip left under the tyres at `v` m/s: 0.74 on a wet road, less when fast in heavy rain, 0.42 on snow. */
  grip(v = 0) { const s = this.cover * snowShare(this.y); return (1 - (0.26 * this.wet + 0.14 * this.wet * this.rain * smooth(19, 36, Math.abs(v))) * (1 - s)) * (1 - 0.58 * s); }
}
