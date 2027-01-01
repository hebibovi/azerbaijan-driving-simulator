import { audio as shared, type AudioEngine } from '../audio/engine';
/** Synthesised engine, tyre and horn sounds: no audio downloads. They go into the vehicle channel of the one audio engine. */
export class Sound {
  constructor(readonly engine: AudioEngine = shared) {} private made: AudioScheduledSourceNode[] = [];
  private c: AudioContext | null = null; private eng!: GainNode; private o1!: OscillatorNode; private o2!: OscillatorNode; private lp!: BiquadFilterNode; private road!: GainNode; private skid!: GainNode; private rain!: GainNode; private master!: GainNode; private horn: OscillatorNode[] = [];
  start() {
    this.engine.unlock(); if (this.c || !this.engine.ctx) return; const c = (this.c = this.engine.ctx); this.master = c.createGain(); this.master.gain.value = 0.5; this.master.connect(this.engine.out('vehicle'));
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 500; this.eng = c.createGain(); this.eng.gain.value = 0; this.lp.connect(this.eng).connect(this.master);
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o2 = c.createOscillator(); this.o2.type = 'square'; const g2 = c.createGain(); g2.gain.value = 0.4; this.o1.connect(this.lp); this.o2.connect(g2).connect(this.lp); this.o1.start(); this.o2.start(); this.made.push(this.o1, this.o2);
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (f: number, type: BiquadFilterType, q: number) => { const s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q; g.gain.value = 0; s.connect(l).connect(g).connect(this.master); s.start(); this.made.push(s); return g; };
    this.road = noise(420, 'lowpass', 0.5); this.skid = noise(1500, 'bandpass', 3); this.rain = noise(2600, 'highpass', 0.4);
  }
  update(speed: number, throttle: number, slip: number, offroad: boolean, on: boolean, revs = 0.12) {
    const c = this.c; if (!c) return; const t = c.currentTime, v = Math.abs(speed), rpm = 0.18 + revs * 0.8, f = 34 + rpm * 92; const a = (p: AudioParam, x: number) => p.setTargetAtTime(x, t, 0.06);
    a(this.o1.frequency, f); a(this.o2.frequency, f * 0.5); a(this.lp.frequency, 260 + rpm * 700 + throttle * 700); a(this.eng.gain, on ? 0.07 + throttle * 0.08 : 0); a(this.road.gain, on ? Math.min(0.22, v * 0.005) * (offroad ? 2.2 : 1) : 0); a(this.skid.gain, on && v > 4 ? Math.min(0.16, Math.max(0, slip - 1.2) * 0.05) : 0);
  }
  /** Rain on the roof, 0..1. */
  rainfall(k: number) { const c = this.c; if (c) this.rain.gain.setTargetAtTime(k * 0.035, c.currentTime, 0.3); }
  /** The indicator relay: up and down sound a little different. */
  tick(up: boolean) { const c = this.c; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = 'square'; o.frequency.value = up ? 1900 : 1350; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.025); o.connect(g).connect(this.master); o.start(); o.stop(t + 0.03); }
  hit(k: number) { const c = this.c; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = 'triangle'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18); g.gain.setValueAtTime(Math.min(0.9, k * 0.09), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); o.connect(g).connect(this.master); o.start(); o.stop(t + 0.3); }
  private wail: { o: OscillatorNode; g: GainNode } | null = null;
  /** A police siren, 0 far away .. 1 next to the player. Silence takes it down. */
  siren(near: number) {
    const c = this.c; if (!c) return; if (near <= 0) { if (this.wail) { const w = this.wail; this.wail = null; w.g.gain.setTargetAtTime(0, c.currentTime, 0.15); w.o.stop(c.currentTime + 1); } return; }
    if (!this.wail) { const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.8; g.gain.value = 0; o.connect(f).connect(g).connect(this.master); o.start(); this.wail = { o, g }; } const t = c.currentTime, p = (t / 3.4) % 1, up = p < 0.5 ? p * 2 : 2 - p * 2, yelp = near > 0.75 ? (t * 3.2) % 1 : up; this.wail.o.frequency.setTargetAtTime(620 + 780 * yelp, t, 0.03); this.wail.g.gain.setTargetAtTime(0.02 + near * near * 0.16, t, 0.1);
  }
  /** The shutter of a speed camera. */
  shutter() { this.thud(2600, 0.16, 0.03); setTimeout(() => this.thud(1800, 0.12, 0.05), 70); }
  setHorn(on: boolean) { const c = this.c; if (!c || on === this.horn.length > 0) return; if (on) for (const f of [392, 494]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.value = 0.06; o.connect(g).connect(this.master); o.start(); this.horn.push(o); } else { this.horn.forEach((o) => o.stop()); this.horn = []; } }
  /** A short knock of filtered tone: doors, steps. */
  private thud(f: number, g: number, len: number) { const c = this.c; if (!c) return; const o = c.createOscillator(), a = c.createGain(), t = c.currentTime; o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.45, t + len); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(a).connect(this.master); o.start(); o.stop(t + len + 0.02); }
  doorway(shut: boolean, near = 1) { if (shut) { this.thud(150, 0.5 * near, 0.16); this.thud(420, 0.12 * near, 0.05); } else { this.thud(640, 0.1 * near, 0.04); this.thud(240, 0.12 * near, 0.09); } }
  /** Somebody else's horn; `near` 0..1. */
  honk(near: number, len = 0.35) { const c = this.c; if (!c || near <= 0) return; const t = c.currentTime, g = c.createGain(); g.gain.setValueAtTime(0.07 * near, t); g.gain.setValueAtTime(0.07 * near, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.03); g.connect(this.master); for (const f of [349, 440]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + len + 0.05); } }
  /** The locked car answers. */
  chirp() { this.thud(1500, 0.12, 0.07); setTimeout(() => this.thud(1500, 0.12, 0.07), 130); }
  suspend() { this.engine.suspend(); }
  /** The context stays: another game picture may already use it. */
  dispose() { this.setHorn(false); this.siren(0); for (const s of this.made) { s.stop(); s.disconnect(); } this.made = []; if (this.c) this.master.disconnect(); this.c = null; }
}
