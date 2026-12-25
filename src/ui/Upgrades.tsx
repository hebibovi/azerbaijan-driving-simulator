import { useEffect, useRef, useState } from 'react';
import type { Key } from '../core/i18n';
import { useStore } from '../core/store';
import type { Vehicle, VehicleId } from '../vehicle/registry';
import { type Figures, levelsOf, MAX_LEVEL, measure, type Part, PARTS, PER_KM, price, SHOWS, tuned } from '../vehicle/upgrades';
import { useT } from './App';

/** Decimal comma in Azerbaijani. Written out, because not every browser ships the az locale. */
export const num = (n: number, lang: string, d = 0) => { const s = n.toFixed(d); return lang === 'az' ? s.replace('.', ',') : s; };
const NAME: Record<Part, Key> = { engine: 'uEngine', brakes: 'uBrakes', tires: 'uTires', handling: 'uHandling', suspension: 'uSuspension' };
const FIG: Record<keyof Figures, [name: Key, unit: Key, digits: number]> = { sprint: ['fSprint', 'sec', 1], top: ['top', 'kmh', 0], stop: ['fStop', 'metre', 1], grip: ['fGrip', 'gee', 2], answer: ['fAnswer', 'sec', 2], lean: ['fLean', 'degree', 1], settle: ['fSettle', 'sec', 2] };

export function Coins({ n, id }: { n: number; id?: string }) {
  const t = useT(); return <span className="coins" id={id} role="img" aria-label={`${n} ${t('coins')}`}><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#e3b53a" /><circle cx="10" cy="10" r="5.8" fill="none" stroke="#7a5a0c" strokeWidth="1.8" /></svg><span aria-hidden="true">{String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0')}</span></span>;
}
/** What the next level does, taken from a test drive of the real physics. */
function Change({ v, part, next }: { v: Vehicle & { id: VehicleId }; part: Part; next: boolean }) {
  const t = useT(), lang = useStore((s) => s.lang), l = levelsOf(useStore((s) => s.career), v.id), a = measure(tuned(v, l)), b = next ? measure(tuned(v, { ...l, [part]: l[part] + 1 })) : null;
  return <dl>{SHOWS[part].map((k) => { const [name, unit, d] = FIG[k]; return <div key={k} data-fig={k}><dt>{t(name)}</dt><dd><span>{num(a[k], lang, d)}</span>{b && <><i aria-hidden="true"> → </i><b>{num(b[k], lang, d)}</b></>} <small>{t(unit)}</small></dd></div>; })}</dl>;
}
/** The upgrade half of the garage panel: level, figures now and after the next level, price, and a question before any coins are spent. */
export function Upgrades({ v, busy, upgrade }: { v: Vehicle & { id: VehicleId }; busy: boolean; upgrade: (id: VehicleId, part: Part) => boolean }) {
  const t = useT(), career = useStore((s) => s.career), l = levelsOf(career, v.id), [ask, setAsk] = useState<Part | null>(null), box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = box.current; if (ask && d && !d.open) d.showModal(); }, [ask]);
  const p = ask ? price(v, ask, l[ask]) : null, close = () => { box.current?.close(); setAsk(null); };
  return <div className="g-look g-up" inert={busy}>
    <div className="g-purse"><span>{t('balance')}</span><Coins n={career.coins} id="balance" /></div>
    <ul>{PARTS.map((k) => { const c = price(v, k, l[k]), short = c === null ? 0 : c - career.coins; return <li key={k} data-part={k} data-level={l[k]}>
      <h3>{t(NAME[k])}</h3><span className="pips" role="img" aria-label={`${t('level')} ${l[k]} / ${MAX_LEVEL}`}>{Array.from({ length: MAX_LEVEL }, (_, i) => <i key={i} data-on={i < l[k]} />)}</span>
      <Change v={v} part={k} next={c !== null} />
      {c === null ? <span className="g-max">{t('maxed')}</span> : <button data-buy={k} disabled={short > 0} aria-label={`${t(NAME[k])}: ${t('buy')}, ${c} ${t('coins')}`} onClick={() => setAsk(k)}><Coins n={c} /></button>}
      {short > 0 && <p>{t('missing')}: {short}</p>}</li>; })}</ul>
    <p className="g-earn">{t('earn').replace('#', String(PER_KM))}</p>
    <dialog ref={box} className="g-ask" aria-labelledby="ask-title" onClose={() => setAsk(null)}>{ask && p !== null && <>
      <h2 id="ask-title">{t('askBuy')}</h2><p>{v.name}: {t(NAME[ask])}, {t('level').toLowerCase()} {l[ask] + 1}</p><Change v={v} part={ask} next />
      <dl className="g-bill"><div><dt>{t('price')}</dt><dd><Coins n={p} /></dd></div><div><dt>{t('after')}</dt><dd><Coins n={career.coins - p} /></dd></div></dl>
      <div className="row"><button className="go" id="buy-yes" onClick={() => { upgrade(v.id, ask); close(); }}>{t('buy')}</button><button className="ghost" id="buy-no" onClick={close}>{t('cancel')}</button></div></>}</dialog>
  </div>;
}
