import { useEffect, useState } from 'react';
import type { Key } from '../core/i18n';
import { useStore } from '../core/store';
import { type Action, ACTIONS, allowed, bind, type Binds, DEFAULTS, keyName } from '../game/bindings';
import { useT } from './App';

const NAME: Record<Action, Key> = { gas: 'aGas', brake: 'aBrake', left: 'aLeft', right: 'aRight', hand: 'kHand', gearbox: 'aGearbox', gearUp: 'aUp', gearDown: 'aDown', neutral: 'aNeutral', lights: 'aLights', high: 'aHigh', indL: 'aIndL', indR: 'aIndR', hazard: 'aHazard', wipers: 'aWipers', horn: 'kHorn', use: 'kUse', station: 'kFuel', camera: 'kCam', reset: 'kReset', map: 'kMap', time: 'kTime', weather: 'kWeather', autopilot: 'kAuto', perf: 'kPerf', sounds: 'aBoard', meme1: 'aMeme1', meme2: 'aMeme2', meme3: 'aMeme3', meme4: 'aMeme4', hush: 'aHush', run: 'aRun', emote: 'aEmote' };
type Set = (p: { binds?: Binds; manual?: boolean }) => void;
export function Gearbox({ set }: { set: Set }) { const t = useT(), m = useStore((s) => s.manual); return <><fieldset className="seg"><legend>{t('gearbox')}</legend><button data-gearbox="auto" aria-pressed={!m} onClick={() => set({ manual: false })}>{t('gAuto')}</button><button data-gearbox="manual" aria-pressed={m} onClick={() => set({ manual: true })}>{t('gManual')}</button></fieldset>{m && <p className="g-hintline">{t('gNote')}</p>}</>; }
/** Every action with its two keys. While a key is awaited the game does not see the keyboard. */
export function ControlSettings({ set, close }: { set: Set; close: () => void }) {
  const t = useT(), b = useStore((s) => s.binds), [wait, setWait] = useState<[Action, 0 | 1] | null>(null), [bad, setBad] = useState(false);
  useEffect(() => {
    if (!wait) return; const f = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (e.code === 'Escape') { setWait(null); return; } if (!allowed(e.code)) { setBad(true); return; } set({ binds: bind(useStore.getState().binds, wait[0], wait[1], e.code) }); setWait(null); };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') e.preventDefault(); };   // or Space would click the button that is waiting for it
    addEventListener('keydown', f, true); addEventListener('keyup', up, true); return () => { removeEventListener('keydown', f, true); setTimeout(() => removeEventListener('keyup', up, true), 400); };
  }, [wait, set]);
  return <section className="keyset" aria-label={t('keySet')}>
    <header><h1>{t('keys')}</h1><button className="alt" id="keys-reset" onClick={() => { setWait(null); setBad(false); set({ binds: DEFAULTS }); }}>{t('keyReset')}</button><button className="go" id="keys-done" onClick={close}>{t('done')}</button></header>
    <p role="status" data-bad={bad}>{t(bad ? 'keyBad' : 'keyHint')}</p><Gearbox set={set} />
    <ul>{ACTIONS.map((a) => <li key={a} data-action={a}><span>{t(NAME[a])}</span>{([0, 1] as const).map((i) => { const on = wait?.[0] === a && wait[1] === i; return <button key={i} aria-pressed={on} data-none={!b[a][i]} aria-label={`${t(NAME[a])}: ${keyName(b[a][i]) || t('keyNone')}`} onClick={() => { setBad(false); setWait(on ? null : [a, i]); }}>{on ? t('keyWait') : keyName(b[a][i]) || t('keyNone')}</button>; })}</li>)}</ul>
  </section>;
}
