import { useEffect, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { defaultLook, INTERIORS, LIGHTS, type Look, type Option, PAINTS, RIMS, sameLook, type Swatch, WHEELS } from '../vehicle/customization';
import { drawPlate, LETTERS, plateError, plateParts } from '../vehicle/plate';
import { REGIONS } from '../vehicle/regions';
import type { Vehicle } from '../vehicle/registry';
import { useT } from './App';

const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
/** Only a complete, valid number reaches the car and the saved data; until then the car keeps the last one. */
export function PlateForm({ plate, busy, change }: { plate: string; busy: boolean; change: (p: string) => void }) {
  const t = useT(), [draft, setDraft] = useState(plate), [seen, setSeen] = useState(plate), pic = useRef<HTMLCanvasElement>(null), end = useRef<HTMLInputElement>(null); if (plate !== seen) { setSeen(plate); setDraft(plate); }
  const p = plateParts(draft), err = plateError(draft), edit = (q: Partial<typeof p>) => { const n = { ...p, ...q }, s = `${n.region}-${n.letters}-${n.digits}`; setDraft(s); if (!plateError(s)) { setSeen(s); change(s); } };
  useEffect(() => { if (pic.current) drawPlate(pic.current, plate, false); }, [plate]);
  return <div className="g-look"><fieldset className="g-plate" inert={busy}><legend>{t('plateFull')}</legend><canvas ref={pic} width="1040" height="220" role="img" aria-label={plate} />
    <div><label>{t('plateRegionL')}<select id="plate-region" value={p.region} onChange={(e) => edit({ region: e.target.value })}>{REGIONS.map((r) => <option key={r.code} value={r.code}>{r.code} – {r.name}</option>)}</select></label>
      <label>{t('plateLettersL')}<input id="plate-letters" value={p.letters} maxLength={2} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={err === 'plateLetters'} aria-describedby="plate-msg" onChange={(e) => { const s = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); edit({ letters: s }); if (s.length === 2 && [...s].every((q) => LETTERS.includes(q))) end.current?.select(); }} /></label>
      <label>{t('plateDigitsL')}<input id="plate-digits" ref={end} value={p.digits} maxLength={3} inputMode="numeric" autoComplete="off" aria-invalid={err === 'plateDigits'} aria-describedby="plate-msg" onChange={(e) => edit({ digits: e.target.value.replace(/\D/g, '') })} /></label></div>
    <p id="plate-msg" role="status" data-bad={!!err}>{t(err ?? 'plateNote')}{!err && ' ' + t('autoSaved') + '.'}</p></fieldset></div>;
}
/** The appearance half of the garage panel. Every change is shown on the car at once and kept for that car. */
export function Customize({ v, look, busy, change }: { v: Vehicle; look: Look; busy: boolean; change: (l: Look) => void }) {
  const t = useT(), az = useStore((s) => s.lang) === 'az' ? 0 : 1, fresh = { ...defaultLook(v), plate: look.plate }, put = (p: Partial<Look>) => change({ ...look, ...p }), custom = !PAINTS.some((p) => p.color === look.paint);
  const chips = <K extends 'wheels' | 'lights'>(k: K, list: readonly (Option & { id: Look[K] })[]) => <div className="chips">{list.map((o) => <button key={o.id} data-opt={`${k}-${o.id}`} aria-pressed={look[k] === o.id} onClick={() => put({ [k]: o.id } as Partial<Look>)}>{o.name[az]}</button>)}</div>;
  const dots = <K extends 'rim' | 'interior'>(k: K, list: readonly (Swatch & { id: Look[K] })[]) => <div className="paints">{list.map((o) => <button key={o.id} data-opt={`${k}-${o.id}`} data-none={o.color === null} title={o.name[az]} aria-label={o.name[az]} aria-pressed={look[k] === o.id} style={o.color === null ? undefined : { background: css(o.color) }} onClick={() => put({ [k]: o.id } as Partial<Look>)} />)}</div>;
  return <div className="g-look" inert={busy}>
    <fieldset><legend>{t('colour')}</legend><div className="paints">{PAINTS.map((p) => <button key={p.color} data-paint={css(p.color)} title={p.name[az]} aria-label={p.name[az]} aria-pressed={p.color === look.paint} style={{ background: css(p.color) }} onClick={() => put({ paint: p.color })} />)}
      <label className="own-paint" data-on={custom} title={t('ownColour')}><input type="color" id="paint-custom" aria-label={t('ownColour')} value={css(look.paint)} onChange={(e) => put({ paint: parseInt(e.target.value.slice(1), 16) })} /></label></div></fieldset>
    <fieldset><legend>{t('wheels')}</legend>{chips('wheels', WHEELS)}</fieldset>
    <fieldset><legend>{t('rim')}</legend>{dots('rim', RIMS)}</fieldset>
    <fieldset><legend>{t('tint')} <output>{Math.round(look.tint * 100)}%</output></legend><input type="range" id="tint" aria-label={t('tint')} min="0" max="100" step="5" value={Math.round(look.tint * 100)} onChange={(e) => put({ tint: +e.target.value / 100 })} /></fieldset>
    <fieldset disabled={look.tint >= 0.985}><legend>{t('interior')}{look.tint >= 0.985 && <small> {t('hidden')}</small>}</legend>{dots('interior', INTERIORS)}</fieldset>
    <fieldset><legend>{t('lights')}</legend>{chips('lights', LIGHTS)}</fieldset>
    <div className="g-reset"><button className="ghost" id="look-reset" disabled={sameLook(look, fresh)} onClick={() => change(fresh)}>{t('resetLook')}</button><span>{t('autoSaved')}</span></div>
  </div>;
}
