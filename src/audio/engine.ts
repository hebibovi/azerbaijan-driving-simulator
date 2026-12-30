import { kvDel, kvGet, kvKeys, kvSet } from '../core/idb';
import { type Asset, type Cat, CATS, type Manifest, readManifest } from './manifest';
import { type AudioPrefs, loud, newAudio, wanted } from './settings';

/** Why nothing sounds, or 'playing'. */
export type Played = 'playing' | 'missing' | 'muted' | 'off' | 'locked' | 'busy' | 'stopped';
export type Why = 'done' | 'stopped';
export interface PlayOptions { /** 0..1, on top of all settings */ gain?: number; rate?: number; loop?: boolean; onEnd?: (why: Why) => void }
interface Voice { a: Asset; buf: AudioBuffer; src: AudioBufferSourceNode | null; g: GainNode; gain: number; /** when it began, on the clock of the context, less what was played before a pause */ from: number; /** seconds played before the pause, or -1 */ held: number; rate: number; loop: boolean; n: number; onEnd?: (why: Why) => void }
export const MAX_VOICES = 12, /** unpacked sounds kept in memory */ KEEP = 6e6, MAX_FILE = 5e6, MAX_SECONDS = 60;
const own = (id: string) => 'sound:' + id, /** files chosen in v1.18.0 and v1.19.0, by movement, and the sounds they belong to now */ BEFORE: Record<string, string> = { lululu: 'lulu', doctor: 'doctor', scream: 'panic', victory: 'celebrate', funny: 'funny', 'exit-song': 'exit' };
/** The sounds the player has an own file for; files from before are moved over. One look at the names: reading every file took seconds on a busy computer. */
async function kept(): Promise<Set<string>> {
  const k = new Set(((await kvKeys()) ?? []).map(String)), mine = new Set([...k].filter((n) => n.startsWith('sound:')).map((n) => n.slice(6)));
  for (const [id, was] of Object.entries(BEFORE)) { const o = k.has('meme-' + was) ? await kvGet<{ type: string; data: ArrayBuffer } | null>('meme-' + was) : null; if (o?.data && !mine.has(id)) { await kvSet(own(id), new Blob([o.data], { type: o.type })); if (!((await kvGet<Blob>(own(id))) instanceof Blob)) continue; mine.add(id); } if (k.has('meme-' + was)) await kvDel('meme-' + was); }
  return mine;
}
/** The only place that owns an AudioContext. The engine noise of the car (src/game/audio.ts) and every sound file go through it. */
export class AudioEngine {
  ctx: AudioContext | null = null; manifest: Manifest = { sounds: [], preload: [], cues: {} }; /** sounds whose file could not be had */ missing = new Set<string>(); /** sounds played from the player's own file */ mine = new Set<string>();
  private master!: GainNode; private bus!: Record<Cat, GainNode>; private p: AudioPrefs = newAudio(); private muted = false; private bufs = new Map<string, { b: AudioBuffer; n: number }>(); private loads = new Map<string, Promise<AudioBuffer | null>>(); private voices = new Map<string, Voice>(); private wait = new Map<string, number>(); private n = 0;
  private subs = new Set<() => void>(); private v = 0; private ready: Promise<void> | null = null; private checked = false;
  constructor(private base = './assets/audio/', private make: () => AudioContext = () => new AudioContext(), private get: typeof fetch = (...a) => fetch(...a)) {}
  /** for useSyncExternalStore */ subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; }; version = () => this.v; private tell() { this.v++; this.subs.forEach((f) => f()); }
  asset(id: string) { return this.manifest.sounds.find((a) => a.id === id); }
  has(id: string) { const a = this.asset(id); return !!a && (this.mine.has(id) || (a.available && !this.missing.has(id))); }
  /** Reads the list. It is small; no sound is fetched here. */
  init() {
    return (this.ready ??= (async () => {
      const own = kept(); let list: Manifest; try { const r = await this.get(this.base + 'manifest.json'); if (!r.ok) throw new Error(String(r.status)); list = readManifest(await r.json()); } catch (e) { this.ready = null; console.warn('no sound list', e); return; }
      // both at once: a list without the player's own files would call them missing
      this.mine = await own; this.manifest = list; this.tell();
    })());
  }
  /** Browsers allow sound only after a click or key: call this from one. */
  unlock() {
    if (!this.ctx) { try { this.ctx = this.make(); } catch { return; } const c = this.ctx; this.master = c.createGain(); this.master.connect(c.destination); this.bus = Object.fromEntries(CATS.map((k) => { const g = c.createGain(); g.connect(this.master); return [k, g]; })) as Record<Cat, GainNode>; this.levels(true); void this.init().then(() => { for (const id of this.manifest.preload) if (this.allowed(id)) void this.load(id); }); this.tell(); }
    if (this.ctx.state !== 'running') void this.ctx.resume().then(() => this.tell(), () => {});
  }
  /** Goes on after suspend(), but never starts by itself what no click has allowed. */ wake() { if (this.ctx && !this.muted) void this.ctx.resume().catch(() => {}); }
  suspend() { void this.ctx?.suspend(); }
  out(c: Cat): AudioNode { return this.bus[c]; }
  configure(p: AudioPrefs, muted: boolean) {
    const was = this.p; this.p = p; this.muted = muted; for (const v of [...this.voices.values()]) if (muted || !wanted(p, v.a.category)) this.stop(v.a.id, 0.05); else if (was.own[v.a.id] !== p.own[v.a.id] && this.ctx) v.g.gain.setTargetAtTime(this.gainOf(v), this.ctx.currentTime, 0.02); this.levels(); this.tell();
  }
  private levels(now = false) { const c = this.ctx; if (!c) return; const set = (g: AudioParam, x: number) => (now ? (g.value = x) : g.setTargetAtTime(x, c.currentTime, 0.02)); set(this.master.gain, this.muted ? 0 : loud(this.p.master)); for (const k of CATS) set(this.bus[k].gain, wanted(this.p, k) ? loud(this.p.vol[k]) : 0); }
  private gainOf(v: { a: Asset; gain: number }) { return v.a.volume * v.gain * loud(this.p.own[v.a.id] ?? 1); }
  private allowed(id: string) { const a = this.asset(id); return !!a && !this.muted && wanted(this.p, a.category); }
  /** Fetches and unpacks a sound once, when it is first needed. The player's own file comes before the one of the game. */
  load(id: string): Promise<AudioBuffer | null> {
    const h = this.bufs.get(id); if (h) { h.n = ++this.n; return Promise.resolve(h.b); } const l = this.loads.get(id); if (l) return l; const a = this.asset(id), c = this.ctx; if (!a || !c || !this.has(id)) return Promise.resolve(null);
    const job: { p?: Promise<AudioBuffer | null> } = {}, live = () => this.loads.get(id) === job.p, p = (async () => {
      try {
        let raw: ArrayBuffer; if (this.mine.has(id)) raw = await (await kvGet<Blob>(own(id)))!.arrayBuffer(); else { const r = await this.get(this.base + a.file); if (!r.ok) throw new Error(`${a.file}: ${r.status}`); raw = await r.arrayBuffer(); }
        const b = await c.decodeAudioData(raw); if (!live()) return null; this.bufs.set(id, { b, n: ++this.n }); this.trim(id); return b;
      } catch (e) { if (live()) { console.warn('sound not available:', id, e); if (navigator.onLine !== false) this.missing.add(id); } return null; } finally { if (live()) this.loads.delete(id); this.tell(); }
    })(); job.p = p; this.loads.set(id, p); this.tell(); return p;
  }
  /** Lets go of the sounds not heard for longest. */
  private trim(keep: string) { const size = (b: AudioBuffer) => b.length * b.numberOfChannels * 4; let sum = 0; this.bufs.forEach((q) => (sum += size(q.b))); for (const [id, q] of [...this.bufs].sort((a, b) => a[1].n - b[1].n)) { if (sum <= KEEP) break; if (id !== keep && !this.voices.has(id)) { this.bufs.delete(id); sum -= size(q.b); } } }
  get memory() { let n = 0; this.bufs.forEach((q) => (n += q.b.length * q.b.numberOfChannels * 4)); return n; }
  async play(id: string, o: PlayOptions = {}): Promise<Played> {
    const a = this.asset(id); if (!a || !this.has(id)) return 'missing'; if (this.muted) return 'muted'; if (!wanted(this.p, a.category)) return 'off'; const c = this.ctx; if (!c) return 'locked';
    const old = this.voices.get(id); if (a.repeat === 'single' && ((old && old.held < 0) || this.wait.has(id))) return 'busy'; const turn = ++this.n; this.wait.set(id, turn);
    const buf = await this.load(id), mine = this.wait.get(id) === turn; if (mine) this.wait.delete(id); if (!buf) return this.has(id) ? 'stopped' : 'missing'; if (!mine) return 'stopped'; if (!this.allowed(id)) return this.muted ? 'muted' : 'off'; this.end(id, 'stopped');
    if (this.voices.size >= MAX_VOICES) { const low = [...this.voices.values()].sort((x, y) => x.a.priority - y.a.priority || x.n - y.n)[0]; if (low.a.priority > a.priority) return 'busy'; this.end(low.a.id, 'stopped'); }
    const g = c.createGain(), v: Voice = { a, buf, src: null, g, gain: o.gain ?? 1, from: 0, held: 0, rate: o.rate ?? 1, loop: o.loop ?? a.loop, n: turn, onEnd: o.onEnd }; g.gain.value = this.gainOf(v); g.connect(this.bus[a.category]); this.voices.set(id, v); this.run(v); this.tell(); return 'playing';
  }
  private run(v: Voice) { const c = this.ctx!, s = c.createBufferSource(), at = v.held; s.buffer = v.buf; s.loop = v.loop; s.playbackRate.value = v.rate; s.connect(v.g); s.onended = () => { if (v.src === s) this.end(v.a.id, 'done'); }; s.start(0, at); v.src = s; v.from = c.currentTime - at / v.rate; v.held = -1; }
  private end(id: string, why: Why, fade = 0) {
    const v = this.voices.get(id); if (!v) return; this.voices.delete(id); const s = v.src; v.src = null; const t = this.ctx!.currentTime; if (s) { s.onended = () => { s.disconnect(); v.g.disconnect(); }; if (why === 'stopped') { if (fade) v.g.gain.setTargetAtTime(0, t, fade / 3); try { s.stop(t + fade); } catch { /* had ended */ } } else { s.disconnect(); v.g.disconnect(); } } else v.g.disconnect(); this.tell(); v.onEnd?.(why);
  }
  stop(id: string, fade = 0.08) { this.wait.delete(id); this.end(id, 'stopped', fade); }
  /** All sound files, or those of one kind. The noise of the car is not a file and goes on. */
  stopAll(c?: Cat) { for (const id of new Set([...this.wait.keys(), ...this.voices.keys()])) if (!c || this.asset(id)?.category === c) this.stop(id); }
  pause(id: string) { const v = this.voices.get(id); if (!v?.src) return; v.held = this.position(id); const s = v.src; v.src = null; s.stop(); s.disconnect(); this.tell(); }
  resume(id: string) { const v = this.voices.get(id); if (!v || v.held < 0 || this.muted) return; this.run(v); this.tell(); }
  state(id: string): 'playing' | 'paused' | 'loading' | 'idle' { const v = this.voices.get(id); return v ? (v.held >= 0 ? 'paused' : 'playing') : this.loads.has(id) && this.wait.has(id) ? 'loading' : 'idle'; }
  /** Sounding or paused, the newest last. */ get now() { return [...this.voices.values()].sort((a, b) => a.n - b.n).map((v) => v.a); }
  /** Seconds into the sound, or -1. */
  position(id: string) { const v = this.voices.get(id); if (!v || !this.ctx) return -1; const t = v.held >= 0 ? v.held : (this.ctx.currentTime - v.from) * v.rate; return v.loop ? t % v.buf.duration : Math.min(t, v.buf.duration); }
  /** The true length once it was unpacked, before that the one in the list. */ length(id: string) { return this.voices.get(id)?.buf.duration ?? this.bufs.get(id)?.b.duration ?? (this.mine.has(id) ? 0 : this.asset(id)?.seconds ?? 0); }
  /** Asks the server for every file, without its content, so the sound board shows what is really there. Done once. */
  async check() { await this.init(); if (this.checked || !this.manifest.sounds.length) return; this.checked = true; for (const id of this.mine) void this.load(id); await Promise.all(this.manifest.sounds.filter((a) => a.available && !this.mine.has(a.id) && !this.bufs.has(a.id)).map(async (a) => { try { const r = await this.get(this.base + a.file, { method: 'HEAD' }); if (!r.ok || /text\/html/.test(r.headers.get('content-type') ?? '')) this.missing.add(a.id); } catch { this.checked = false; /* offline: not known */ } })); this.tell(); }
  /** The player's own file for a sound. It stays in this browser. Returns what is wrong with it, or ''. */
  async replace(id: string, f: Blob | null): Promise<'' | 'big' | 'long' | 'bad'> {
    let took: AudioBuffer | null = null; if (f) { if (f.size > MAX_FILE) return 'big'; this.unlock(); if (!this.ctx) return 'bad'; let b: AudioBuffer; try { b = await this.ctx.decodeAudioData(await f.arrayBuffer()); } catch { return 'bad'; } if (b.duration > MAX_SECONDS) return 'long'; if (b.duration < 0.02) return 'bad'; took = b; }
    this.stop(id); this.loads.delete(id); this.bufs.delete(id); if (took) this.bufs.set(id, { b: took, n: ++this.n }); await (f ? kvSet(own(id), f) : kvDel(own(id))); if (f) this.mine.add(id); else this.mine.delete(id); this.tell(); return '';
  }
}
/** One for the whole page: the game is built anew at another graphics step, the sound goes on. */
export const audio = new AudioEngine();
