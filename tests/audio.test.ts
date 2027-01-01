import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Cues } from '../src/audio/cues';
import { Dance } from '../src/audio/dance';
import { AudioEngine, KEEP, MAX_VOICES } from '../src/audio/engine';
import { goodFile, readManifest } from '../src/audio/manifest';
import { type AudioPrefs, cleanAudio, newAudio } from '../src/audio/settings';

const RAW = JSON.parse(readFileSync('public/assets/audio/manifest.json', 'utf8')), REAL = readManifest(RAW), DIR = 'public/assets/audio/';
/** A sound card for tests: time goes on only when told to, and a sound ends when its time is over. */
class Param { value = 1; setTargetAtTime(v: number) { this.value = v; } }
class FakeCtx {
  currentTime = 0; state = 'running'; destination = {}; live = new Set<any>(); started = 0; decoded = 0; bytes = 44100;
  createGain() { return { gain: new Param(), connect: (x: unknown) => x, disconnect() {} }; }
  createBufferSource() { const c = this, s: any = { buffer: null, loop: false, playbackRate: new Param(), onended: null, connect: (x: unknown) => x, disconnect() {}, start(_: number, at: number) { s.end = c.currentTime + s.buffer.duration - at; c.live.add(s); c.started++; }, stop(t = 0) { s.end = Math.max(t, c.currentTime); s.loop = false; } }; return s; }
  async decodeAudioData(b: ArrayBuffer) { this.decoded++; if (b.byteLength === 1) throw new Error('not a sound'); return { duration: b.byteLength / 1000, length: b.byteLength * (this.bytes / 1000), numberOfChannels: 1 }; }
  async resume() { this.state = 'running'; } async suspend() { this.state = 'suspended'; }
  go(s: number) { this.currentTime += s; for (const q of [...this.live]) if (!q.loop && q.end <= this.currentTime + 1e-9) { this.live.delete(q); q.onended?.(); } }
}
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
async function rig(o: { gone?: string[]; bytes?: number; p?: Partial<AudioPrefs>; unlock?: boolean } = {}) {
  const c = new FakeCtx(), asked: string[] = []; if (o.bytes) c.bytes = o.bytes;
  const e = new AudioEngine('', () => c as unknown as AudioContext, (async (u: string) => { asked.push(u); if (u === 'manifest.json') return { ok: true, json: async () => ({ ...RAW, preload: [] }) }; const a = REAL.sounds.find((s) => s.file === u)!; return { ok: !o.gone?.includes(a.id), status: 404, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(Math.round(a.seconds * 1000)) }; }) as unknown as typeof fetch);
  const p = { ...newAudio(), ...o.p }; e.configure(p, false); await e.init(); if (o.unlock !== false) e.unlock(); await settle(); return { e, c, asked, p };
}

describe('sound files', () => {
  it('every sound of the list is there, small, and says where it is from', () => {
    expect(REAL.sounds.length).toBe(RAW.sounds.length); let sum = 0;
    for (const a of REAL.sounds) { expect(a.license, a.id).not.toBe(''); if (!a.available) continue; expect(existsSync(DIR + a.file), a.file).toBe(true); expect(a.seconds, a.id).toBeGreaterThan(0); if (a === REAL.sounds.find((b) => b.file === a.file)) sum += statSync(DIR + a.file).size; } expect(sum).toBeLessThan(620e3);
    for (const [c, ids] of Object.entries(RAW.cues) as [string, string[]][]) expect(REAL.cues[c], c).toEqual(ids); for (const c of ['meme', 'character', 'vehicle', 'ui']) expect(REAL.sounds.some((a) => a.category === c)).toBe(true);
  });
  it('the Lülülü is heard only when the car hits something: no other sound, cue or key has it', () => {
    for (const a of REAL.sounds) if (a.id !== 'car-hit') expect(`${a.id} ${a.name.az} ${a.file}`, a.id).not.toMatch(/l[uü]l[uü]l|exit-/i); expect(REAL.sounds.filter((a) => !a.original).map((a) => a.id)).toEqual(['car-hit']); for (const [c, ids] of Object.entries(REAL.cues)) if (c !== 'hit') expect(ids, c).not.toContain('car-hit'); expect(REAL.cues.dance).toEqual([]); expect(REAL.cues.song).toBeUndefined(); for (const id of newAudio().slots) expect(REAL.sounds.some((a) => a.id === id), id).toBe(true);
    const v = REAL.sounds.find((a) => a.id === 'car-hit')!; expect(v.license).toMatch(/project owner/); expect(v.credit).toMatch(/YouTube/);
  });
  it('a broken list keeps its good entries; files outside the folder are refused', () => {
    expect(readManifest(null)).toEqual({ sounds: [], preload: [], cues: {} }); const m = readManifest({ sounds: [{ id: 'a', category: 'meme', file: 'meme/a.ogg', volume: 7 }, { id: 'a', category: 'meme' }, { id: 'b', category: 'x' }, 4, { id: 'c', category: 'ui', file: 'http://x.y/z.mp3' }], cues: { step: ['a', 'zz'] }, preload: ['zz'] });
    expect(m.sounds.map((s) => [s.id, s.available, s.volume])).toEqual([['a', true, 1], ['c', false, 0.8]]); expect(m.cues.step).toEqual(['a']); expect(m.preload).toEqual([]); for (const f of ['../x.mp3', 'a/../../x.mp3', '/x.mp3', 'x.exe', '//h/x.mp3']) expect(goodFile(f), f).toBe(false); for (const f of ['meme/a.MP3', 'ui/b.wav', 'c.ogg']) expect(goodFile(f), f).toBe(true);
  });
});
describe('sound settings', () => {
  it('survive saving, and damaged ones are repaired', () => {
    const p = { ...newAudio(), master: 0.4, memes: false, horn: 'horn-duck', own: { laugh: 0.2 } }; expect(cleanAudio(JSON.parse(JSON.stringify(p)))).toEqual(p); for (const bad of [undefined, null, 3, 'x', {}, { master: 9, vol: { meme: -1 }, memes: 'no', slots: 'x', own: { 'a b': 1, c: 4 }, horn: '<b>' }]) expect(cleanAudio(bad)).toEqual(newAudio());
  });
});
describe('settings of earlier versions', () => { it('are taken over once; quick keys on sounds that are gone get another one', () => { const n = newAudio(), had = (...slots: string[]) => cleanAudio({ ...n, slots }).slots; expect(had('lululu-viral', 'cry', 'fail', 'troll')).toEqual([n.slots[0], 'cry', 'fail', 'troll']); expect(had('laugh', 'exit-song', 'lululu', 'exit-tune')).toEqual(['laugh', ...n.slots.slice(1)]); expect(cleanAudio(undefined, { on: false, vol: 0.3 })).toEqual({ ...n, memes: false, vol: { ...n.vol, meme: 0.3 } }); expect(cleanAudio(n, { on: false, vol: 0.3 })).toEqual(n); }); });
describe('sound engine', () => {
  it('is silent before the first click and fetches no sound for it', async () => { const { e, asked } = await rig({ unlock: false }); expect(await e.play('laugh')).toBe('locked'); expect(asked).toEqual(['manifest.json']); });
  it('fetches a sound when it is needed, once', async () => { const { e, c, asked } = await rig(); expect(asked.length).toBe(1); expect(await e.play('laugh')).toBe('playing'); c.go(5); expect(e.state('laugh')).toBe('idle'); expect(await e.play('laugh')).toBe('playing'); expect(asked.filter((a) => a.includes('laugh')).length).toBe(1); expect(c.decoded).toBe(1); });
  it('never plays a sound twice at once', async () => {
    const { e, c } = await rig(); expect(await Promise.all([e.play('car-hit'), e.play('car-hit'), e.play('car-hit')])).toEqual(['playing', 'busy', 'busy']); expect(await e.play('car-hit')).toBe('busy'); expect(c.started).toBe(1);
    for (let i = 0; i < 5; i++) { await e.play('step'); c.go(0.01); } expect(e.now.filter((a) => a.id === 'step').length).toBe(1); expect(c.live.size).toBe(2);
  });
  it('stops, also while it is still loading; pauses and goes on from there', async () => {
    const { e, c } = await rig(); let why = ''; const q = e.play('cry', { onEnd: (w) => (why = w) }); e.stop('cry'); expect(await q).toBe('stopped'); expect(c.started).toBe(0);
    await e.play('cry', { onEnd: (w) => (why = w) }); c.go(1); expect(e.position('cry')).toBeCloseTo(1); e.pause('cry'); c.go(9); expect(e.state('cry')).toBe('paused'); expect(e.position('cry')).toBeCloseTo(1); expect(why).toBe(''); e.resume('cry'); c.go(1); expect(e.position('cry')).toBeCloseTo(2); c.go(1); expect(why).toBe('done'); expect(e.state('cry')).toBe('idle');
  });
  it('says that a file is missing and plays nothing in its place', async () => { const { e, c } = await rig({ gone: ['fail'] }); expect(e.has('fail')).toBe(true); expect(await e.play('fail')).toBe('missing'); expect(e.has('fail')).toBe(false); expect(await e.play('nothing')).toBe('missing'); expect(c.started).toBe(0); });
  it('muting stops what sounds; one kind can be off on its own', async () => {
    const { e, p } = await rig(); await e.play('laugh'); await e.play('horn-duck'); e.configure({ ...p, memes: false }, false); expect(e.now.map((a) => a.id)).toEqual(['horn-duck']); expect(await e.play('laugh')).toBe('off'); e.configure(p, true); expect(e.now).toEqual([]); expect(await e.play('laugh')).toBe('muted'); e.configure(p, false); expect(await e.play('laugh')).toBe('playing');
  });
  it('gives way to what is more important when too much sounds', async () => {
    const { e } = await rig(), ids = REAL.sounds.filter((a) => a.available && a.id !== 'car-hit').sort((a, b) => a.priority - b.priority).slice(0, MAX_VOICES); for (const a of ids) await e.play(a.id); expect(e.now.length).toBe(MAX_VOICES); await e.play('car-hit'); expect(e.now.length).toBe(MAX_VOICES); expect(e.state('car-hit')).toBe('playing'); expect(e.state(ids[0].id)).toBe('idle');
  });
  it('lets go of unpacked sounds beyond its share of memory', async () => { const { e, c } = await rig({ bytes: 200000 }); for (const a of REAL.sounds) if (a.available && a.category !== 'music') { await e.play(a.id); c.go(30); e.stop(a.id); } expect(e.memory).toBeLessThanOrEqual(KEEP); });
});
describe('movements and their sounds', () => {
  const floor = async (o = {}) => { const r = await rig(o), log: string[] = [], said: string[] = [], d = (r.e.manifest.cues.dance = ['cry', 'laugh'], new Dance(r.e, (p) => said.push(p))); let free = true; d.dancer = { startEmote: (_, s) => { if (!free) return false; log.push('start ' + s); return true; }, stopEmote: () => log.push('stop') }; return { ...r, d, log, said, block: () => (free = false) }; };
  it('lasts exactly as long as the sound and ends with it', async () => { const { e, c, d, log } = await floor(); expect(await d.start()).toBe('playing'); expect(d.id).toBe('cry'); expect(log).toEqual(['start ' + REAL.sounds.find((a) => a.id === 'cry')!.seconds]); c.go(2.6); expect(d.active).toBe(true); expect(log.length).toBe(1); c.go(0.2); expect(d.active).toBe(false); expect(log[1]).toBe('stop'); expect(e.now).toEqual([]); });
  it('starts once however often the key is hit; the key again ends it', async () => { const { c, d, log } = await floor(); await Promise.all([d.start(), d.start(), d.start()]); expect(log.length).toBe(1); expect(c.started).toBe(1); await d.toggle(); c.go(1); expect(d.active).toBe(false); expect(log).toEqual([log[0], 'stop']); expect(c.live.size).toBe(0); });
  it('walking on ends the sound, without calling the character back', async () => { const { e, d, log } = await floor(); await d.start(); d.interrupted(); expect(e.now).toEqual([]); expect(log.length).toBe(1); expect(await d.start()).toBe('playing'); });
  it('stopping the sound ends the dance', async () => { const { e, d, log } = await floor(); await d.start(); e.stop('cry'); expect(d.active).toBe(false); expect(log[1]).toBe('stop'); });
  it('waits with the game', async () => { const { e, c, d } = await floor(); await d.start(); c.go(2); d.step(0); expect(e.state('cry')).toBe('paused'); c.go(60); expect(d.active).toBe(true); d.step(0.016); expect(e.state('cry')).toBe('playing'); c.go(0.5); expect(d.active).toBe(true); c.go(0.5); expect(d.active).toBe(false); });
  it('without a file it says so and dances in silence', async () => { const { c, d, log, said } = await floor({ gone: ['cry', 'laugh'] }); expect(await d.start()).toBe('missing'); expect(said).toEqual(['missing']); expect(c.started).toBe(0); expect(d.active).toBe(true); for (let t = 0; t < 7; t += 0.1) d.step(0.1); expect(d.active).toBe(false); expect(log[1]).toBe('stop'); });
  it('another movement takes its place; one with a short sound goes on after it, panic screams again', async () => { const { e, c, d, log } = await floor(); await d.start(); await d.toggle('celebrate'); expect(d.move).toBe('celebrate'); expect(e.state('cry')).toBe('idle'); expect(log).toEqual(['start 2.75', 'stop', 'start 4.4']); for (let t = 0; t < 2.5; t += 0.1) { d.step(0.1); c.go(0.1); } expect(e.now).toEqual([]); expect(d.active).toBe(true); for (let t = 0; t < 2.2; t += 0.1) d.step(0.1); expect(d.active).toBe(false); await d.start('panic'); for (let t = 0; t < 2; t += 0.1) { d.step(0.1); c.go(0.1); await settle(); } expect(e.state('scream')).toBe('playing'); for (let t = 0; t < 8; t += 0.1) { d.step(0.1); c.go(0.1); await settle(); } expect(d.active).toBe(false); expect(e.now).toEqual([]); });
  it('plays the first sound of the list, else the next; a file of the player goes before both', async () => { const { e, d } = await floor(); expect(d.sound()).toBe('cry'); e.missing.add('cry'); expect(d.sound()).toBe('laugh'); e.missing.clear(); e.mine.add('laugh'); expect(d.sound()).toBe('laugh'); });
  it('takes the next sound when the first cannot be fetched', async () => { const { d, said } = await floor({ gone: ['cry'] }); expect(await d.start()).toBe('playing'); expect(d.id).toBe('laugh'); expect(said).toEqual([]); });
  it('the dance has no sound: it lasts its time in silence, and nobody is told off', async () => { const { e, c, d, log, said } = await floor(); e.manifest.cues.dance = []; await d.start(); expect(said).toEqual([]); expect(c.started).toBe(0); expect(log).toEqual(['start 6']); expect(d.active).toBe(true); for (let t = 0; t < 6.2; t += 0.1) d.step(0.1); expect(d.active).toBe(false); expect(log[1]).toBe('stop'); });
});
describe('sounds of the game', () => {
  it('jokes only in Meme Mode and not one after another', async () => { const { e, p } = await rig(); let now = 0, q = p; const c = new Cues(e, () => q, () => 0, () => now); expect(await c.play('crash')).toBe('off'); q = { ...p, mode: true }; expect(await c.play('crash')).toBe('playing'); expect(await c.play('win')).toBe('busy'); now = 9; expect(await c.play('win')).toBe('playing'); q = { ...q, memes: false }; now = 99; expect(await c.play('crash')).toBe('off'); expect(await c.play('step')).toBe('playing'); });
  it('a knock has the sound of the video, Meme Mode or not, once at a time', async () => { const { e, c, p } = await rig(); const q = new Cues(e, () => p); expect(p.mode).toBe(false); expect(q.pick('hit')).toBe('car-hit'); const a = REAL.sounds.find((s) => s.id === 'car-hit')!; expect(a.original).toBe(false); expect(a.license).toMatch(/permission/); expect(a.seconds).toBeLessThan(2); void c; expect(await q.play('hit')).toBe('playing'); expect(await q.play('hit')).toBe('busy'); e.stop('car-hit'); expect(await q.play('hit')).toBe('playing'); e.configure({ ...p, memes: false }, false); expect(await q.play('hit')).toBe('off'); });
});
