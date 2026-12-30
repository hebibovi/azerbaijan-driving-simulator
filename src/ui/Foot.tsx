import { useEffect, useRef, useState } from 'react';
import type { Key } from '../core/i18n';
import { useStore } from '../core/store';
import { HEROES, type Hero } from '../foot/figure';
import { type Cue, CUES, TAPES } from '../foot/meme';
import type { MemeSet } from '../foot/memeSet';
import { type Emote, EMOTES } from '../foot/rig';
import { keysFor } from '../game/bindings';
import type { Game } from '../game/Game';
import { type VehicleId, VEHICLES, vehicleOf } from '../vehicle/registry';
import { useT } from './App';

export const EMOTE: Record<Emote, Key> = { lulu: 'eLulu', doctor: 'eDoctor', panic: 'ePanic', celebrate: 'eCelebrate', funny: 'eFunny', jump: 'eJump' };
const LABEL: Record<Cue, Key> = { ...EMOTE, exit: 'eExit' };
const ART: Record<Emote, string> = { lulu: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', doctor: 'M6 3v5a4.5 4.5 0 0 0 9 0V3M10.5 12.5V16a4.5 4.5 0 0 0 9 0v-2M19.5 14a2 2 0 1 0-.01-4 2 2 0 0 0 .01 4z', panic: 'M12 3v11M12 19.5v.5M4 6l2 3M20 6l-2 3M3 13h3M21 13h-3', celebrate: 'M4 21l5-13 8 8zM14 4v3M20 10h-3M18 5l-2.5 2.5', funny: 'M12 3a9 9 0 1 0 .01 0zM8.5 9.5v.5M15.5 9l-2 1M8 14c2 3 6 3 8 0', jump: 'M12 20V5M6 11l6-6 6 6M5 21h14' };
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** The screen while the player is out of the car. */
export function FootHud({ g, touch }: { g: Game; touch: boolean }) {
  const t = useT(), f = useStore((s) => s.foot), b = useStore((s) => s.binds), wheel = useStore((s) => s.wheel), [list, setList] = useState(false); if (!f) return null; const key = keysFor(b, 'use'), busy = f.stage !== 'free' && f.stage !== 'walk';
  const text = f.prompt === 'own' ? t('fEnter').replace('#', f.name) : f.prompt === 'load' ? t('fLoad') : f.prompt === 'busy' ? t('fBusy') : f.prompt === 'locked' ? t('fOther') : f.prompt === 'stop' ? t('fWalk') : busy ? t(f.stage === 'unlatch' || f.stage === 'out' || f.stage === 'close' ? 'fGetOut' : 'fGetIn') : t('fFree');
  return <div className="foot" data-stage={f.stage}>
    <p className="foot-say" id="foot-say" data-prompt={f.prompt} role="status">{!touch && f.prompt && f.prompt !== 'load' && <kbd>{key}</kbd>}{text}</p>
    {!busy && <div className="foot-row"><button id="wheel-open" aria-pressed={wheel} onClick={() => g.foot.wheel()}>{!touch && <kbd>{keysFor(b, 'emote')}</kbd>}{t('fMoves')}</button><button id="bring-open" aria-pressed={list} onClick={() => setList(!list)}>{t('fBring')}</button></div>}
    {list && !busy && <Bring g={g} close={() => setList(false)} />}
  </div>;
}
/** All of the player's cars: any of them can be brought to the street here. */
function Bring({ g, close }: { g: Game; close: () => void }) {
  const t = useT(), car = useStore((s) => s.car), yard = useStore((s) => s.yard), [wait, setWait] = useState<VehicleId | null>(null), [bad, setBad] = useState<Key | null>(null), [ok, setOk] = useState<VehicleId | null>(null);
  const go = async (id: VehicleId) => { setWait(id); setBad(null); setOk(null); const r = await g.foot.bring(id); setWait(null); if (r) setBad(r); else setOk(id); };
  const where = (id: VehicleId) => { const p = id === car ? g.car.s : yard.find((q) => q.id === id); return p ? `${Math.round(Math.hypot(p.x - g.me.x, p.z - g.me.z))} m` : ''; };
  return <section className="bring" id="bring" aria-label={t('fBring')}><header><b>{t('fBring')}</b><button aria-label={t('close')} id="bring-close" onClick={close}>×</button></header><p role="status">{bad ? t(bad) : ok ? t('fHere').replace('#', vehicleOf(ok).name) : t('fBringHint')}</p>
    <ul>{VEHICLES.map((v) => <li key={v.id}><button data-bring={v.id} disabled={!!wait} onClick={() => void go(v.id)}><span>{v.name}</span><small>{wait === v.id ? t('fLoad') : where(v.id)}</small></button></li>)}</ul></section>;
}
/** The wheel of movements: click, or press the number. */
export function Wheel({ g }: { g: Game }) {
  const t = useT(), now = useStore((s) => s.foot?.emote), touch = useRef<HTMLDivElement>(null);
  useEffect(() => { const f = (e: KeyboardEvent) => { const i = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1]; if (!i || !EMOTES[+i - 1]) return; e.preventDefault(); e.stopImmediatePropagation(); g.foot.act(EMOTES[+i - 1]); }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true); }, [g]);
  return <div className="wheel" id="wheel" ref={touch} role="menu" aria-label={t('fMoves')}><button className="hub" aria-label={t('close')} onClick={() => g.foot.wheel(false)}>×</button>{EMOTES.map((e, i) => { const a = (i / EMOTES.length) * Math.PI * 2 - Math.PI / 2; return <button key={e} role="menuitem" data-emote={e} aria-pressed={now === e} style={{ left: `${50 + Math.cos(a) * 36}%`, top: `${50 + Math.sin(a) * 36}%` }} onClick={() => g.foot.act(e)}><Icon d={ART[e]} /><span>{t(EMOTE[e])}</span><small>{i + 1}</small></button>; })}</div>;
}
type Set = (p: { hero?: Hero; meme?: MemeSet; reacts?: boolean }) => void;
/** Settings: who the player is, whether people react, and the sounds of the movements. */
export function HeroSet({ g, set }: { g: Game | null; set: Set }) {
  const t = useT(), hero = useStore((s) => s.hero), reacts = useStore((s) => s.reacts);
  return <><fieldset className="seg" id="hero"><legend>{t('heroSet')}</legend>{HEROES.map((h) => <button key={h} data-hero={h} aria-pressed={hero === h} onClick={() => set({ hero: h })}>{t(h === 'roach' ? 'hRoach' : 'hHuman')}</button>)}</fieldset>
    <fieldset className="seg" id="reacts"><legend>{t('reacts')}</legend><button aria-pressed={reacts} onClick={() => set({ reacts: true })}>{t('on')}</button><button aria-pressed={!reacts} onClick={() => set({ reacts: false })}>{t('off')}</button></fieldset>{g && <MemeSettings g={g} set={set} />}</>;
}
function MemeSettings({ g, set }: { g: Game; set: Set }) {
  const t = useT(), m = useStore((s) => s.meme), [own, setOwn] = useState(() => g.foot.memes.names()), [bad, setBad] = useState<Key | null>(null); useEffect(() => { let on = true; void g.foot.memes.load().then(() => { if (on) setOwn(g.foot.memes.names()); }); return () => { on = false; }; }, [g]);
  const take = async (c: Cue, f?: File) => { if (!f) return; const r = await g.foot.memes.choose(c, f); setBad(r === 'big' ? 'mmBig' : r === 'long' ? 'mmLong' : r === 'bad' ? 'mmBad' : null); setOwn(g.foot.memes.names()); };
  return <fieldset className="seg meme" id="meme"><legend>{t('mmTitle')}</legend><button data-meme="on" aria-pressed={m.on} onClick={() => set({ meme: { ...m, on: true } })}>{t('on')}</button><button data-meme="off" aria-pressed={!m.on} onClick={() => { g.foot.memes.quiet(); set({ meme: { ...m, on: false } }); }}>{t('off')}</button>
    <label><span>{t('mmVol')} <b>{Math.round(m.vol * 100)}%</b></span><input id="meme-vol" type="range" min={0} max={1} step={0.05} value={m.vol} disabled={!m.on} onChange={(e) => set({ meme: { ...m, vol: +e.target.value } })} /></label>
    <ul>{CUES.map((c) => <li key={c} data-cue={c}><span>{t(LABEL[c])}<small>{own[c] ?? t(TAPES[c] ? 'mmTape' : 'mmOurs')}</small></span><button aria-label={`${t('mmPlay')}: ${t(LABEL[c])}`} disabled={!m.on} onClick={() => { g.sound.start(); g.foot.memes.play(c); }}>▶</button><label className="file">{t('mmOwn')}<input type="file" accept="audio/*" aria-label={`${t('mmOwn')}: ${t(LABEL[c])}`} onChange={(e) => { void take(c, e.target.files?.[0]); e.target.value = ''; }} /></label>{own[c] && <button aria-label={`${t('mmDrop')}: ${t(LABEL[c])}`} onClick={() => void g.foot.memes.drop(c).then(() => setOwn(g.foot.memes.names()))}>×</button>}</li>)}</ul>
    <p data-bad={!!bad} role="status">{t(bad ?? 'mmNote')}</p></fieldset>;
}
