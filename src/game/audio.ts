/** Synthesised engine, tyre and horn sounds: no audio downloads. */
export class Sound {
  private c: AudioContext | null = null; private eng!: GainNode; private o1!: OscillatorNode; private o2!: OscillatorNode; private lp!: BiquadFilterNode; private road!: GainNode; private skid!: GainNode; private rain!: GainNode; private master!: GainNode; private horn: OscillatorNode[] = [];
  start() {
    if (this.c) { void this.c.resume(); return; } try { this.c = new AudioContext(); } catch { return; } const c = this.c; this.master = c.createGain(); this.master.gain.value = 0.5; this.master.connect(c.destination);
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 500; this.eng = c.createGain(); this.eng.gain.value = 0; this.lp.connect(this.eng).connect(this.master);
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o2 = c.createOscillator(); this.o2.type = 'square'; const g2 = c.createGain(); g2.gain.value = 0.4; this.o1.connect(this.lp); this.o2.connect(g2).connect(this.lp); this.o1.start(); this.o2.start();
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (f: number, type: BiquadFilterType, q: number) => { const s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q; g.gain.value = 0; s.connect(l).connect(g).connect(this.master); s.start(); return g; };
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
  setHorn(on: boolean) { const c = this.c; if (!c || on === this.horn.length > 0) return; if (on) for (const f of [392, 494]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.value = 0.06; o.connect(g).connect(this.master); o.start(); this.horn.push(o); } else { this.horn.forEach((o) => o.stop()); this.horn = []; } }
  mute(m: boolean) { if (this.c) this.master.gain.value = m ? 0 : 0.5; }
  suspend() { void this.c?.suspend(); }
  dispose() { void this.c?.close(); }
}
