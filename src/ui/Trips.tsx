import { useEffect, useRef, useState } from 'react';
import type { Key } from '../core/i18n';
import { useStore } from '../core/store';
import type { Game } from '../game/Game';
import type { Route } from '../nav/graph';
import { say } from '../nav/say';
import { CITIES, type CityId, cityOf } from '../trip/cities';
import { keyOf, newTrip, reward, share, stopsFor, type Trip, type TripResult } from '../trip/trip';
import { vehicleOf } from '../vehicle/registry';
import { PRICE } from '../vehicle/service';
import { PER_KM } from '../vehicle/upgrades';
import { dist, dur, useT } from './App';
import { RouteMap } from './MapView';
import { TurnIcon } from './TurnIcon';
import { Coins, num } from './Upgrades';
import { when } from './Missions';

export interface Pair { from: CityId; to: CityId }
const name = (id: CityId, lang: 'az' | 'en') => cityOf(id)![lang];
const useFuel = () => { const t = useT(), lang = useStore((s) => s.lang), v = vehicleOf(useStore((s) => s.car)), ev = v.fuel.type === 'electric'; return { v, ev, amount: (n: number) => `${num(n, lang, 0)} ${t(ev ? 'kwh' : 'litre')}` }; };

/** Choose where from and where to, see the real route, and go. */
export function TripPlanner({ g, pair, set, start }: { g: Game | null; pair: Pair; set: (p: Pair) => void; start: (t: Trip) => void }) {
  const t = useT(), lang = useStore((s) => s.lang), all = useStore((s) => s.trips), stage = useStore((s) => s.navStage), online = useStore((s) => s.online), svc = useStore((s) => s.svc), { v, ev, amount } = useFuel(), [tab, setTab] = useState<'plan' | 'log'>('plan'), [plan, setPlan] = useState<{ r: Route; need: number; key: string } | null>(null), [bad, setBad] = useState(false), [again, retry] = useState(0);
  const { from, to } = pair, key = keyOf(pair), p = plan?.key === key ? plan : null, now = svc[v.id]?.fuel ?? v.fuel.capacity, stops = p ? stopsFor(p.need, now, v.fuel.capacity) : 0, done = all.done[key] ?? 0, open = all.now;
  useEffect(() => { if (!g) return; let on = true; setBad(false); void g.plan(from, to).then((q) => { if (!on) return; setPlan(q && { ...q, key: keyOf({ from, to }) }); setBad(!q); }); return () => { on = false; }; }, [g, from, to, v.id, online, again]);
  const pick = (k: 'from' | 'to', id: CityId) => { const o = k === 'from' ? 'to' : 'from'; set(id === pair[o] ? { from: to, to: from } : { ...pair, [k]: id }); };
  const City = (k: 'from' | 'to') => <label>{t(k === 'from' ? 'pFrom' : 'pTo')}<select id={`trip-${k}`} value={pair[k]} onChange={(e) => pick(k, e.target.value as CityId)}>{CITIES.map((c) => <option key={c.id} value={c.id}>{c[lang]}</option>)}</select></label>;
  return <>
    <div className="m-tabs"><button id="t-plan" aria-pressed={tab === 'plan'} onClick={() => setTab('plan')}>{t('pPlan')}</button><button id="t-log" aria-pressed={tab === 'log'} onClick={() => setTab('log')}>{t('mLog')} ({all.log.length})</button></div>
    {open && <div className="m-open" id="t-open"><div><b>{t('pOpen')}: {name(open.from, lang)} → {name(open.to, lang)}</b><small>{Math.round(share(open) * 100)}%, {t('pRest')} {dist(open.left)}. {t('pDrops')}</small></div><button className="line" id="t-resume" onClick={() => start(open)}>{t('cont')}</button></div>}
    {tab === 'log' ? all.log.length ? <ul className="m-log" id="t-history">{all.log.map((r) => <li key={r.when}><span><b>{name(r.from, lang)} → {name(r.to, lang)}</b><small>{when(r.when, lang)}</small></span><span>{dist(r.m)}</span><span>{dur(r.s, t)}</span><span /><span><Coins n={r.coins} /></span></li>)}</ul> : <p>{t('pNoLog')}</p> : <div className="t-plan">
      <div className="t-pick">{City('from')}<button className="line" id="t-swap" aria-label={t('pSwap')} title={t('pSwap')} onClick={() => set({ from: to, to: from })}><svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7" /></svg></button>{City('to')}</div>
      <div className="t-map">{g && <RouteMap g={g} r={p?.r ?? null} from={from} to={to} />}{!p && <p role="status">{bad ? <>{t('pFail')} <button className="line" id="t-retry" onClick={() => retry(again + 1)}>{t('retry')}</button></> : t(stage < 2 ? 'countryLoading' : 'routing')}</p>}</div>
      <section className="t-info" aria-live="polite" aria-busy={!p}>
        <dl><div><dt>{t('mWay')}</dt><dd id="t-km">{p ? `${num(p.r.length / 1000, lang, 0)} km` : '…'}</dd></div><div><dt>{t('pTime')}</dt><dd id="t-time">{p ? dur(p.r.time, t) : '…'}</dd></div><div><dt>{t(ev ? 'pPower' : 'pFuel')}</dt><dd id="t-fuel">{p ? `≈ ${amount(p.need)}` : '…'}</dd></div><div><dt>{t(done ? 'pAgain' : 'mPay')}</dt><dd id="t-pay">{p ? <Coins n={reward(p.r.length, done > 0)} /> : '…'}</dd></div></dl>
        {p && <p id="t-tank">{t(ev ? 'pHaveE' : 'pHave').replace('#', amount(now)).replace('$', amount(v.fuel.capacity))} {stops ? t(ev ? 'pStopsE' : 'pStops').replace('#', String(stops)).replace('$', num(Math.max(0, p.need - now) * PRICE[v.fuel.type], lang, 0)) : t('pEnough')}</p>}
        <button className="big" id="t-start" disabled={!p} onClick={() => p && start(newTrip(from, to, p.r, p.need))}><svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>{t('pStart')}</button>
        <p className="t-note">{t('pNote').replace('#', String(PER_KM))}</p>
      </section>
      {p && <details className="t-steps"><summary>{t('steps')} ({p.r.turns.length})</summary><ol id="t-steps">{p.r.turns.map((s, i) => <li key={i}><TurnIcon s={s} /><span>{say(lang, s)}</span><small>{dist(s.at)}</small></li>)}</ol></details>}
    </div>}
  </>;
}

/** Progress on the road. Directions, speed and fuel have their own places on the screen. */
export function TripHud() {
  const t = useT(), lang = useStore((s) => s.lang), r = useStore((s) => s.trip), have = useStore((s) => s.hud.fuelAmt), { amount } = useFuel(); if (!r) return null; const k = share(r), need = r.need * Math.min(1.5, r.left / r.len), short = need > have;
  return <section className="mis tripping" id="trip-hud" aria-label="Road Trip"><small>Road Trip</small><b>{name(r.from, lang)} → {name(r.to, lang)}</b><i role="progressbar" aria-label={t('pDone')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(k * 100)}><i style={{ transform: `scaleX(${k})` }} /></i>
    <div><span id="p-share">{Math.floor(k * 100)}%</span><span id="p-left">{t('pRest')} {dist(r.left)}</span><span id="p-eta">{dur(r.eta, t)}</span><span id="p-fuel" data-short={short}>{t(short ? 'pShort' : 'pFine').replace('#', amount(need))}</span></div></section>;
}

export function TripDone({ r, list, on }: { r: TripResult; list: () => void; on: () => void }) {
  const t = useT(), lang = useStore((s) => s.lang), { amount } = useFuel(), first = useRef<HTMLButtonElement>(null); useEffect(() => first.current?.focus(), []);
  const rows: [Key, string][] = [['mWay', dist(r.m)], ['mTime', `${dur(r.s, t)} (${t('pPlanned')} ${dur(r.time, t)})`], ['stAvg', `${r.s ? Math.round((r.m / r.s) * 3.6) : 0} ${t('kmh')}`], ['pUsed', amount(r.fuel)], ['mHits', String(r.hits)]];
  return <section className="result" id="trip-done" data-ok="true" role="dialog" aria-modal="true" aria-label={t('pHere').replace('#', name(r.to, lang))}><div>
    <small>{name(r.from, lang)} → {name(r.to, lang)}</small><h1>{t('pHere').replace('#', name(r.to, lang))}</h1>
    <dl>{rows.map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}<div className="pay"><dt>{t(r.first ? 'pFirst' : 'pAgain')}</dt><dd id="t-coins"><Coins n={r.coins} /></dd></div></dl>
    <div className="row"><button className="big" id="t-on" ref={first} onClick={on}>{t('mDriveOn')}</button><button className="line" id="t-next" onClick={list}>{t('pNext')}</button></div></div></section>;
}
/** Giving up loses hours of driving, so it asks once more. */
export function QuitTrip({ quit }: { quit: () => void }) { const t = useT(), [sure, setSure] = useState(false); return <div className="row" id="t-pause"><button className="alt" id="t-quit" onClick={() => (sure ? quit() : setSure(true))}>{t(sure ? 'pSure' : 'pQuit')}</button>{sure && <button className="alt" onClick={() => setSure(false)}>{t('cancel')}</button>}</div>; }
