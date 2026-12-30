import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useStore } from '../core/store';
import { audio, dance, isDance, tell } from '../audio/play';
import { type Asset, type Cat, CATS } from '../audio/manifest';
import { type AudioPrefs, SLOTS, wanted } from '../audio/settings';
import { CAT, type SoundText, word } from '../audio/text';
import { type Action, keyName } from '../game/bindings';

type Save = (p: { audio?: AudioPrefs; mute?: boolean }) => void;
const useW = () => { const l = useStore((s) => s.lang); return (k: SoundText) => word(l, k); };
const useSounds = () => useSyncExternalStore(audio.subscribe, audio.version);
const change = (set: Save, p: Partial<AudioPrefs>) => set({ audio: { ...useStore.getState().audio, ...p } });
const level = (set: Save, c: Cat, v: number) => { const { vol } = useStore.getState().audio; change(set, { vol: { ...vol, [c]: v } }); };
/** A slider moves many times a second: the sound follows at once, the storage when it rests. */
function Slide({ id, label, value, on, bare = false }: { id: string; label: string; value: number; on: (v: number) => void; bare?: boolean }) {
  const pc = Math.round(value * 100); return <label className="slide" data-bare={bare}><span>{label}</span><input id={id} type="range" min={0} max={100} step={1} value={pc} aria-valuetext={`${pc}%`} onChange={(e) => on(+e.target.value / 100)} /><b>{pc}%</b></label>;
}
function Switch({ id, label, hint, on, set }: { id: string; label: string; hint?: string; on: boolean; set: (v: boolean) => void }) { return <button type="button" className="switch" id={id} role="switch" aria-checked={on} onClick={() => set(!on)}><span>{label}{hint && <small>{hint}</small>}</span><i /></button>; }
/** The volumes and switches, in the settings of the menu and in the pause. */
export function AudioSettings({ set, open }: { set: Save; open: () => void }) {
  const w = useW(), a = useStore((s) => s.audio), mute = useStore((s) => s.mute), rows: Cat[] = ['music', 'vehicle', 'character', 'meme', 'ui'];
  return <fieldset className="seg sound-set" id="audio-settings"><legend>{w('settings')}</legend>
    <Switch id="mute-all" label={w('muteAll')} on={mute} set={(m) => set({ mute: m })} />
    <Slide id="vol-master" label={w('master')} value={a.master} on={(v) => change(set, { master: v })} />
    {rows.map((c) => <Slide key={c} id={`vol-${c}`} label={w(CAT[c])} value={a.vol[c]} on={(v) => level(set, c, v)} />)}
    <Switch id="memes-on" label={w('memes')} on={a.memes} set={(v) => change(set, { memes: v })} /><Switch id="chars-on" label={w('chars')} on={a.characters} set={(v) => change(set, { characters: v })} /><Switch id="meme-mode" label={w('mode')} hint={w('modeHint')} on={a.mode} set={(v) => change(set, { mode: v })} />
    <button type="button" className="alt" id="board-open" onClick={open}>{w('open')}</button></fieldset>;
}
const Ic = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="currentColor" /></svg>;
const PLAY = 'M7 4.500v15l13-7.500z', STOP = 'M6 6h12v12H6z', PAUSE = 'M6 5h4.500v14H6zM13.500 5H18v14h-4.500z';
function Bar({ id }: { id: string }) {
  const i = useRef<HTMLElement>(null), st = audio.state(id); useEffect(() => { const f = () => { if (i.current) i.current.style.transform = `scaleX(${Math.max(0, audio.position(id)) / (audio.length(id) || 1)})`; }; f(); if (st !== 'playing') return; const t = setInterval(f, 100); return () => clearInterval(t); }, [id, st]);
  return <span className="s-bar" aria-hidden="true"><i ref={i} /></span>;
}
function Card({ a, set, close }: { a: Asset; set: Save; close: () => void }) {
  const w = useW(), lang = useStore((s) => s.lang), p = useStore((s) => s.audio), st = audio.state(a.id), has = audio.has(a.id), mine = audio.mine.has(a.id), [bad, setBad] = useState<'' | 'big' | 'long' | 'bad'>(''), busy = st === 'playing' || st === 'paused', name = a.name[lang];
  const pick = async (f?: File) => { if (f) setBad(await audio.replace(a.id, f)); };
  return <li data-sound={a.id} data-state={has ? st : 'missing'}>
    <header><h3>{name}</h3><span className="s-state">{w(!has ? 'missing' : st === 'idle' ? (mine ? 'yours' : 'ready') : st)}</span></header>
    <p>{w(CAT[a.category])}{has && audio.length(a.id) > 0 && `, ${audio.length(a.id).toFixed(1)} ${w('sec')}`}{has && !mine && a.original && `, ${w('original')}`}</p>
    {!has && <p className="s-need">{a.id === 'lululu-viral' ? w('needs') : a.file}</p>}{busy && <Bar id={a.id} />}
    <div className="s-act"><button className="s-play" aria-label={`${w('play')}: ${name}`} title={w('play')} disabled={!has || st === 'loading'} hidden={st === 'playing'} onClick={() => { if (st === 'paused') audio.resume(a.id); else void audio.play(a.id).then(tell); }}><Ic d={PLAY} /></button>
      <button className="s-play" aria-label={`${w('pause')}: ${name}`} title={w('pause')} hidden={st !== 'playing'} onClick={() => audio.pause(a.id)}><Ic d={PAUSE} /></button>
      <button className="s-stop" aria-label={`${w('stop')}: ${name}`} title={w('stop')} disabled={st === 'idle'} onClick={() => audio.stop(a.id)}><Ic d={STOP} /></button>
      {isDance(a.id) && dance.dancer && has && <button className="s-dance" onClick={() => { audio.stop(a.id); close(); dance.stop(); void dance.start('lulu', a.id); }}>{w('dance')}</button>}
      <Slide bare id={`own-${a.id}`} label={`${w('volOf')}: ${name}`} value={p.own[a.id] ?? 1} on={(v) => change(set, { own: { ...useStore.getState().audio.own, [a.id]: v } })} /></div>
    <details open={!has || undefined}><summary>{w('licence')}</summary><p>{mine ? w('yours') : a.license || '–'}</p><p>{w('local')}</p><label className="s-file"><input type="file" accept=".mp3,.ogg,.wav,audio/mpeg,audio/ogg,audio/wav" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />{w('add')}</label>{mine && <button onClick={() => { setBad(''); void audio.replace(a.id, null); }}>{w('remove')}</button>}</details>
    {bad && <p className="s-bad" role="alert">{w(bad)}</p>}
  </li>;
}
export function Soundboard({ set, close, keys }: { set: Save; close: () => void; keys: () => void }) {
  useSounds(); const w = useW(), lang = useStore((s) => s.lang), a = useStore((s) => s.audio), mute = useStore((s) => s.mute), binds = useStore((s) => s.binds), [tab, setTab] = useState<Cat>('meme'), [read, setRead] = useState(false), box = useRef<HTMLElement>(null), all = audio.manifest.sounds, now = audio.now, at = (i: number) => binds[`meme${i + 1}` as Action];
  const load = () => { setRead(false); void audio.check().then(() => setRead(true)); }; useEffect(() => { load(); box.current?.focus(); }, []);
  const horns = all.filter((q) => q.id.startsWith('horn-')), blocked = mute ? 'isMuted' : wanted(a, tab) ? '' : 'isOff';
  return <section className="board" role="dialog" aria-modal="true" aria-label={w('title')} ref={box} tabIndex={-1}>
    <header className="s-top"><h1>{w('title')}</h1><div className="s-now" role="status" data-on={now.length > 0}>{now.length ? <><small>{w('now')}</small><b>{now[now.length - 1].name[lang]}</b></> : <small>{w('none')}</small>}</div>
      <button id="stop-all" data-quiet aria-label={w('stopAll')} disabled={!now.length} onClick={() => { dance.stop(); audio.stopAll(); }}><Ic d={STOP} /><span>{w('stopAll')}</span></button><button id="board-close" onClick={close}>{w('close')}</button></header>
    <div className="s-main"><nav role="tablist">{CATS.map((c) => <button key={c} role="tab" data-tab={c} aria-selected={tab === c} onClick={() => setTab(c)}>{w(CAT[c])}</button>)}</nav>
      {blocked && <p className="s-off" id="board-off">{w(blocked)} <button onClick={() => (mute ? set({ mute: false }) : change(set, tab === 'meme' ? { memes: true } : { characters: true }))}>{w('turnOn')}</button></p>}
      {!all.length && read && <p className="s-off">{w('failed')} <button onClick={load}>{w('retry')}</button></p>}
      <ul data-quiet>{all.filter((q) => q.category === tab).map((q) => <Card key={q.id} a={q} set={set} close={close} />)}</ul></div>
    <aside>
      <Switch id="board-mute" label={w('muteAll')} on={mute} set={(m) => set({ mute: m })} /><Slide id="board-master" label={w('master')} value={a.master} on={(v) => change(set, { master: v })} /><Slide id="board-cat" label={w(CAT[tab])} value={a.vol[tab]} on={(v) => level(set, tab, v)} />
      <Switch id="board-mode" label={w('mode')} hint={w('modeHint')} on={a.mode} set={(v) => change(set, { mode: v })} /><Switch id="board-start" label={w('start')} on={a.start} set={(v) => change(set, { start: v })} /><Switch id="board-enter" label={w('enter')} on={a.enter} set={(v) => change(set, { enter: v })} />
      <label className="s-pick"><span>{w('horn')}</span><select id="horn" value={a.horn} onChange={(e) => { change(set, { horn: e.target.value }); if (e.target.value) void audio.play(e.target.value).then(tell); }}><option value="">{w('own')}</option>{horns.map((h) => <option key={h.id} value={h.id} disabled={!audio.has(h.id)}>{h.name[lang]}</option>)}</select></label>
      <h2>{w('quick')}</h2>{Array.from({ length: SLOTS }, (_, i) => <label key={i} className="s-pick"><kbd>{keyName(at(i)[0] || at(i)[1]) || '–'}</kbd><select id={`slot-${i + 1}`} aria-label={`${w('slot')} ${i + 1}`} value={a.slots[i]} onChange={(e) => change(set, { slots: a.slots.map((s, k) => (k === i ? e.target.value : s)) })}>{all.filter((q) => q.category !== 'ui' && q.category !== 'music').map((q) => <option key={q.id} value={q.id} disabled={!audio.has(q.id)}>{q.name[lang]}</option>)}</select></label>)}
      <button className="s-keys" id="board-keys" onClick={keys}>{w('change')}</button></aside>
  </section>;
}
