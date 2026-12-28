import { useEffect, useMemo, useRef, useState } from 'react';
import type { Key } from '../core/i18n';
import { useStore } from '../core/store';
import type { Game } from '../game/Game';
import { reshuffle } from '../game/jobRun';
import { away, type Done, grade, GRADES, itemOf, type Job, offers, paid, siteOf, tradeOf, TRADES } from '../jobs/jobs';
import { dist, useT } from './App';
import { clock, Stars, when } from './Missions';
import { Coins, num } from './Upgrades';

/** What is on offer, details with the button that takes the job, grades and history. `at`: where the driver is, when on the road. */
export function JobBoard({ take, resume, at }: { take: (j: Job) => void; resume?: () => void; at?: { x: number; z: number } }) {
  const t = useT(), lang = useStore((s) => s.lang), all = useStore((s) => s.jobs), hasSave = useStore((s) => s.hasSave), [tab, setTab] = useState<'pick' | 'log'>('pick'), [trade, setTrade] = useState(''), info = useRef<HTMLElement>(null), moved = useRef(false);
  const x = Math.round((at?.x ?? 0) / 100) * 100, z = Math.round((at?.z ?? 0) / 100) * 100, list = useMemo(() => offers(all.n, x, z), [all.n, x, z]), j = list.find((q) => q.trade === trade) ?? list[0], T = tradeOf(j.trade)!, it = itemOf(j), n = all.done[j.trade] ?? 0, open = resume && hasSave ? all.now : null;
  useEffect(() => { if (moved.current) info.current?.scrollIntoView({ block: 'nearest' }); }, [trade]);
  return <>
    <div className="m-tabs"><button id="j-pick" aria-pressed={tab === 'pick'} onClick={() => setTab('pick')}>{t('jBoard')}</button><button id="j-log" aria-pressed={tab === 'log'} onClick={() => setTab('log')}>{t('mLog')} ({all.log.length})</button>{tab === 'pick' && <button id="j-other" onClick={reshuffle}>{t('jOther')}</button>}</div>
    {open && <div className="m-open" id="j-open"><div><b>{t('jOpen')}: {itemOf(open.job)[lang]} → {siteOf(open.job.stops[open.stop].at)![lang]}</b><small>{t('jDrops')}</small></div><button className="line" id="j-resume" onClick={resume}>{t('cont')}</button></div>}
    {tab === 'pick' ? <div className="m-pick">
      <ul className="h-goals">{list.map((q) => <li key={q.trade}><button data-job={q.trade} aria-pressed={q === j} onClick={() => { moved.current = true; setTrade(q.trade); }}><span><b>{itemOf(q)[lang]}</b><small>{tradeOf(q.trade)![lang]}, {num(q.m / 1000, lang, 1)} km{at && `, ${t('jAway').replace('#', dist(away(q, at.x, at.z)))}`}</small></span><Coins n={paid(q, all.done[q.trade] ?? 0)} /></button></li>)}</ul>
      <section className="m-info" ref={info} aria-live="polite" aria-label={it[lang]}><small>{T[lang]}</small><h3>{it[lang]}</h3>
        <ol id="j-stops">{j.stops.map((s, i) => <li key={i}><small>{t(`a_${s.act}`)}</small>{siteOf(s.at)![lang]}</li>)}</ol>
        <dl><div><dt>{t('mWay')}</dt><dd>{num(j.m / 1000, lang, 1)} km</dd></div><div><dt>{t('jTime')}</dt><dd id="j-time">{clock(j.time)}</dd></div><div><dt>{t('jPay')}</dt><dd id="j-pay"><Coins n={paid(j, n)} /></dd></div><div><dt>{t('jGrade')}</dt><dd id="j-grade">{grade(n)} / {GRADES.length - 1}</dd></div></dl>
        <p>{t('jRule')} {it.soft >= 1.5 && t('jSoft')} {T.late >= 0.6 && t('jHurry')}</p>
        <button className="big" id="j-start" onClick={() => take(j)}><svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>{t('jStart')}</button></section>
    </div> : <>
      <ul className="j-grades" id="j-grades">{TRADES.map((q) => { const k = all.done[q.id] ?? 0, g = grade(k); return <li key={q.id}><b>{q[lang]}</b><span>{t('jGrade')} {g}</span><small>{g < GRADES.length - 1 ? `${k} / ${GRADES[g + 1]}` : k}</small></li>; })}</ul>
      {all.log.length ? <><p>{t('jEarned')}: <Coins n={all.earned} /></p><ul className="m-log" id="j-history">{all.log.map((r) => <li key={r.when} data-ok={r.ok}><span><b>{tradeOf(r.trade)!.items[r.item][lang]} → {siteOf(r.to)![lang]}</b><small>{when(r.when, lang)}</small></span><span>{r.ok ? <Stars n={r.stars} /> : t(r.why === 'broken' ? 'jFailed' : 'f_gaveUp')}</span><span>{clock(r.t)}</span><span>{dist(r.m)}</span><span>{r.coins > 0 ? <Coins n={r.coins} /> : null}</span></li>)}</ul></> : <p>{t('jNone')}</p>}
    </>}
  </>;
}

/** The job board on the road. */
export function Board({ g, take, close }: { g: Game; take: (j: Job) => void; close: () => void }) {
  const t = useT(), { x, z } = g.car.s, box = useRef<HTMLElement>(null); useEffect(() => box.current?.focus(), []);
  return <div className="home boards" id="board"><section className="h-panel" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('jBoard')}><header><button className="line" id="board-close" onClick={close}>‹ {t('mDriveOn')}</button><h2>{t('jTitle')}</h2></header><JobBoard take={take} at={{ x, z }} /></section></div>;
}

/** What to do now, on the road. */
export function JobHud() {
  const t = useT(), lang = useStore((s) => s.lang), w = useStore((s) => s.work); if (!w) return null;
  const s = w.job.stops[w.stop], rest = w.job.time - w.t, late = w.stop > 0 && rest < 0, taxi = w.job.trade === 'taxi', busy = w.here && w.doing > 0;
  return <section className="mis working" id="job" data-job={w.job.trade} data-stop={w.stop} data-hot={late || w.state < 0.5} aria-label={itemOf(w.job)[lang]}><small>{itemOf(w.job)[lang]}{w.job.stops.length > 2 && ` · ${w.stop + 1} / ${w.job.stops.length}`}</small><b id="j-todo">{busy ? t(`n_${s.act}`) : w.here ? t('gStop') : t(`h_${s.act}`).replace('#', siteOf(s.at)![lang])}</b>
    {busy && <i role="progressbar" aria-label={t(`n_${s.act}`)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(w.doing * 100)}><i style={{ transform: `scaleX(${w.doing})` }} /></i>}
    <div><span id="j-left">{dist(w.left)}</span><time id="j-clock">{late ? `${t('jLate')} ${clock(-rest)}` : clock(rest)}</time>{w.stop > 0 && s.act !== 'back' && <span id="j-state">{t(taxi ? 'jMood' : 'jState')} {Math.round(w.state * 100)}%</span>}</div></section>;
}

export function JobDone({ r, next, on }: { r: Done; next: () => void; on: () => void }) {
  const t = useT(), lang = useStore((s) => s.lang), first = useRef<HTMLButtonElement>(null); useEffect(() => first.current?.focus(), []);
  const rows: [Key, string][] = [['mTime', `${clock(r.t)} / ${clock(r.time)}`], ['mWay', dist(r.m)], [r.trade === 'taxi' ? 'jMood' : 'jState', `${Math.round(r.state * 100)}%`], ['mHits', String(r.hits)]];
  return <section className="result" id="job-done" data-ok={r.ok} role="dialog" aria-modal="true" aria-label={t(r.ok ? 'jDone' : 'jFailed')}><div>
    <small>{tradeOf(r.trade)!.items[r.item][lang]} → {siteOf(r.to)![lang]}</small><h1>{t(r.ok ? 'jDone' : 'jFailed')}</h1>{r.ok ? <Stars n={r.stars} /> : <p>{t('jLost')}</p>}
    <dl>{rows.map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}<div className="pay"><dt>{t('jPay')}</dt><dd id="j-coins"><Coins n={r.coins} /></dd></div></dl>{r.up > 0 && <strong id="j-up">{t('jUp').replace('#', String(r.up))}</strong>}
    <div className="row"><button className="big" id="j-next" ref={first} onClick={next}>{t('jNext')}</button><button className="line" id="j-on" onClick={on}>{t('mDriveOn')}</button></div></div></section>;
}
