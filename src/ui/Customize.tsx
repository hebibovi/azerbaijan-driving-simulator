import { useStore } from '../core/store';
import { defaultLook, INTERIORS, LIGHTS, type Look, type Option, PAINTS, RIMS, sameLook, type Swatch, WHEELS } from '../vehicle/customization';
import type { Vehicle } from '../vehicle/registry';
import { useT } from './App';

const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
/** The appearance half of the garage panel. Every change is shown on the car at once and kept for that car. */
export function Customize({ v, look, busy, change }: { v: Vehicle; look: Look; busy: boolean; change: (l: Look) => void }) {
  const t = useT(), az = useStore((s) => s.lang) === 'az' ? 0 : 1, put = (p: Partial<Look>) => change({ ...look, ...p }), custom = !PAINTS.some((p) => p.color === look.paint);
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
    <div className="g-reset"><button className="ghost" id="look-reset" disabled={sameLook(look, defaultLook(v))} onClick={() => change(defaultLook(v))}>{t('resetLook')}</button><span>{t('autoSaved')}</span></div>
  </div>;
}
