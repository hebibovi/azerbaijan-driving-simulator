import { describe, expect, it } from 'vitest';
import type { AudioEngine } from '../src/audio/engine';
import { Song } from '../src/audio/song';

/** An engine that only takes notes. */
function made() {
  const log: string[] = [], st: Record<string, string> = {}, gone = new Set<string>(), e = { ctx: {}, manifest: { cues: { song: ['rec', 'tune'] } }, has: (id: string) => !gone.has(id), state: (id: string) => st[id] ?? 'idle', play: async (id: string, o: { loop: boolean }) => { log.push(`${id} ${o.loop ? 'loop' : 'once'}`); st[id] = 'playing'; return 'playing'; }, stop: (id: string) => { log.push('stop'); st[id] = 'idle'; }, pause: (id: string) => { log.push('pause'); st[id] = 'paused'; }, resume: (id: string) => { log.push('resume'); st[id] = 'playing'; } };
  return { log, gone, e, s: new Song(e as unknown as AudioEngine) };
}
describe('the song of the walk', () => {
  it('is started once, looped, and stopped when it is no longer wanted', () => { const { log, s } = made(); for (let i = 0; i < 5; i++) s.play(true, true); s.play(false, true); s.play(false, true); s.play(true, true); expect(log).toEqual(['rec loop', 'stop', 'rec loop']); });
  it('waits in the pause and goes on after it', () => { const { log, s } = made(); s.play(true, true); for (let i = 0; i < 3; i++) s.play(true, true, true); s.play(true, true); s.play(true, true); expect(log).toEqual(['rec loop', 'pause', 'resume']); });
  it('stops with the settings and comes back with them, also in the pause', () => { const { log, s } = made(); s.play(true, false); s.play(true, true); s.play(true, false, true); s.play(true, true, true); s.play(true, true); expect(log).toEqual(['rec loop', 'stop', 'rec loop']); });
  it('stays silent when silenced, until the next time', () => { const { log, s } = made(); s.play(true, true); s.hush(); s.play(true, true); s.play(false, true); s.play(true, true); expect(log).toEqual(['rec loop', 'stop']); s.fresh(); s.play(true, true); expect(log.at(-1)).toBe('rec loop'); });
  it('plays the tune when the recording cannot be read, and nothing before the first click', () => { const { log, gone, e, s } = made(); const c = e.ctx; (e as { ctx: unknown }).ctx = null; s.play(true, true); expect(log).toEqual([]); e.ctx = c; s.play(true, true); gone.add('rec'); s.play(true, true); s.play(true, true); expect(log).toEqual(['rec loop', 'stop', 'tune loop']); });
});
