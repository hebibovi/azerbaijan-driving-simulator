import { useStore, type Toast } from '../core/store';
import { type Cue, Cues } from './cues';
import { Dance } from './dance';
import { audio, type Played } from './engine';
import { Song } from './song';
export { audio };
/** The sound engine tied to the game: what the settings say, and what happens on the road. */
export const cues = new Cues(audio, () => useStore.getState().audio);
let t = 0; const NOTE: Partial<Record<Played, Toast>> = { missing: 'sMissing', muted: 'sMuted', off: 'sOff', locked: 'sLocked' };
/** Says why nothing sounds; a key that does nothing without a word looks broken. */
export const tell = (r: Played) => { const k = NOTE[r]; if (!k) return; const s = useStore.getState(); s.set({ toast: k }); clearTimeout(t); t = window.setTimeout(() => { if (useStore.getState().toast === k) useStore.getState().set({ toast: '' }); }, 3500); };
export const dance = new Dance(audio, tell);
export const song = new Song(audio);
export const isDance = (id: string) => (audio.manifest.cues.dance ?? []).includes(id);
/** A quick key: once to play, again to stop. The dance sound also makes the character dance. */
export async function slot(i: number) {
  const id = useStore.getState().audio.slots[i]; await audio.init(); if (isDance(id)) { const r = await dance.toggle('lulu', id !== audio.manifest.cues.dance[0] && audio.has(id) ? id : ''); if (!dance.active) tell(r); return; }
  if (audio.state(id) !== 'idle') audio.stop(id); else tell(await audio.play(id));
}
/** The horn that was chosen. Without its file, or with meme sounds off, the car's own one sounds: a horn must always work. */
export const hornOf = () => { const { audio: p } = useStore.getState(); return p.memes && p.horn && audio.has(p.horn) ? p.horn : ''; };
/** Into the driver's seat: the funny engine and the joke that goes with it, if they are wanted. */
export function seated() { const { audio: a } = useStore.getState(), joke = () => say('memeEnter'); if (a.start && a.memes && audio.has('funny-start')) void audio.play('funny-start', { onEnd: (w) => { if (w === 'done') joke(); } }); else joke(); }
/** Something was hit this hard. At the wheel the car cries out, once at a time; the joke of Meme Mode follows it. */
export function struck(v: number, driving: boolean) { const joke = () => { if (v > 2.5) say(v > 6 ? 'crash' : 'scrape'); }, id = driving ? cues.pick('hit') : ''; if (id) void audio.play(id, { onEnd: (w) => { if (w === 'done') joke(); } }); else joke(); }
/** Stop everything that is a file, the song of the walk included. */
export const hush = () => { dance.stop(); song.hush(); audio.stopAll(); };
const say = (c: Cue, gain?: number) => void cues.play(c, gain);
/** Follows the state of the game, so that neither the game nor its screens have to know about sounds. Returns the way out. */
export function follow() {
  let p = useStore.getState(); audio.configure(p.audio, p.mute); let loop = false;
  const music = () => { const s = useStore.getState(), want = s.phase === 'menu' && s.audio.vol.music > 0 && !s.mute && !!audio.ctx; if (want === loop) return; loop = want; if (want) void audio.play('menu-music').then((r) => { if (r !== 'playing' && r !== 'busy') loop = false; }); else audio.stop('menu-music', 0.5); };
  const first = () => { if (!useStore.getState().mute) { audio.unlock(); music(); } }, press = (e: Event) => { const b = (e.target as HTMLElement | null)?.closest?.('button'); if (b && !b.closest('[data-quiet]')) say('click'); };
  addEventListener('pointerdown', first, true); addEventListener('keydown', first, true); addEventListener('click', press, true);
  const off = useStore.subscribe((s) => {
    const q = p; p = s; if (s.audio !== q.audio || s.mute !== q.mute) { audio.configure(s.audio, s.mute); if (q.mute && !s.mute) audio.unlock(); }
    if (s.phase !== q.phase || s.audio !== q.audio || s.mute !== q.mute) music();
    if (q.phase === 'loading' && s.phase === 'driving' && !s.benching && !s.foot) seated();
    if (q.phase !== 'driving' && s.phase === 'driving' && !s.mute && s.audio.memes) void audio.load(cues.pick('hit'));   // at hand before the first knock
    if (s.phase === 'menu' && q.phase !== 'menu') { dance.stop(); song.stop(); audio.stopAll('vehicle'); }
    const over: [unknown, unknown, boolean | undefined][] = [[s.result, q.result, s.result?.passed], [s.raceResult, q.raceResult, s.raceResult?.passed], [s.jobDone, q.jobDone, s.jobDone?.ok], [s.workDone, q.workDone, s.workDone?.ok], [s.tripDone, q.tripDone, true]];
    for (const [now, was, ok] of over) if (now && !was) say(ok ? 'win' : 'lose'); if (s.toast !== q.toast && (s.toast === 'water' || s.toast === 'arrive')) say(s.toast);
    if (s.sounds !== q.sounds && s.sounds) say('open');
  });
  return () => { off(); removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); removeEventListener('click', press, true); };
}
