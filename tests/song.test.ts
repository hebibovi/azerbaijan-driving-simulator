import { afterEach, describe, expect, it, vi } from 'vitest';
import { Memes } from '../src/foot/meme';
import type { Sound } from '../src/game/audio';

const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
/** A sound card that only takes notes. */
function made(readable = true) {
  const log: string[] = [], set = { on: true, vol: 0.6 }; vi.stubGlobal('fetch', async () => ({ ok: readable, status: 404, arrayBuffer: async () => new ArrayBuffer(4) }));
  const sound = { decode: async () => ({ duration: 9 }), clip: (_: unknown, __: number, loop = false) => { log.push(loop ? 'loop' : 'once'); return () => { log.push('stop'); }; }, sing: () => { log.push('tune'); return () => { log.push('stop'); }; } } as unknown as Sound; return { log, set, m: new Memes(sound, () => set) };
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
describe('the song of the walk', () => {
  it('is started once, looped, and stopped when it is no longer wanted', async () => { const { log, m } = made(); for (let i = 0; i < 5; i++) { m.song(true); await flush(); } expect(log).toEqual(['loop']); m.song(false); m.song(false); expect(log).toEqual(['loop', 'stop']); m.song(true); await flush(); expect(log).toEqual(['loop', 'stop', 'loop']); });
  it('gives way to the sound of a movement and comes back after it', async () => { const { log, m } = made(); m.song(true); await flush(); m.play('doctor'); m.song(false); expect(log).toEqual(['loop', 'stop', 'tune']); m.quiet(); m.song(true); await flush(); expect(log.at(-1)).toBe('loop'); });
  it('leaves a sound tried in the settings alone, which plays once', async () => { const { log, m } = made(); m.play('exit'); await flush(); m.song(false); expect(log).toEqual(['once']); });
  it('stops with the settings, also before it could begin', async () => { const { log, set, m } = made(); m.song(true); set.on = false; m.song(true); await flush(); expect(log).toEqual([]); set.on = true; m.song(true); await flush(); set.vol = 0; m.song(true); expect(log).toEqual(['loop', 'stop']); });
  it('repeats the tune when the recording cannot be read', async () => { vi.useFakeTimers({ toFake: ['performance'] }); const { log, m } = made(false); m.song(true); await flush(); m.song(true); expect(log).toEqual(['tune']); vi.advanceTimersByTime(7700); m.song(true); await flush(); expect(log).toEqual(['tune', 'stop', 'tune']); });
});
describe('the car runs into something', () => {
  it('is heard once, and again only after the sound has ended', async () => { vi.useFakeTimers({ toFake: ['performance'], now: 0 }); vi.advanceTimersByTime(10); const { log, m } = made(); for (let i = 0; i < 4; i++) { m.hit(); await flush(); } expect(log).toEqual(['once']); expect(m.last).toEqual({ cue: 'hit', own: false, tape: true }); vi.advanceTimersByTime(1600); m.hit(); await flush(); expect(log).toEqual(['once', 'stop', 'once']); });
  it('is silent when the sounds are off, and there again as soon as they are on', async () => { const { log, set, m } = made(); set.on = false; m.hit(); await flush(); expect(log).toEqual([]); set.on = true; m.hit(); await flush(); expect(log).toEqual(['once']); });
});
