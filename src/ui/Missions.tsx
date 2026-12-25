import { useEffect, useRef, useState } from 'react';
import type { Key } from '../core/i18n';
import { useStore } from '../core/store';
import { type Mission, missionOf, MISSIONS, type Result, reward, RULES, stars } from '../game/missions';
import { PLACES } from '../game/places';
import { dist, dur, useT } from './App';
import { Coins, num } from './Upgrades';

export const clock = (s: number) => { const q = Math.max(0, Math.floor(s)); return `${Math.floor(q / 60)}:${String(q % 60).padStart(2, '0')}`; };
const STAR = 'M12 2.6l2.9 6.1 6.7.9-4.900 4.700 1.200 6.600L12 17.700 6.100 20.900l1.200-6.600L2.400 9.600l6.700-.9z';
export function Stars({ n, label }: { n: number; label?: boolean }) { const t = useT(); return <span className="stars" data-stars={n} role="img" aria-label={`${n} / 3 ${t('stars')}`}>{[1, 2, 3].map((i) => <svg key={i} viewBox="0 0 24 24" data-on={i <= n}><path d={STAR} /></svg>)}{label && ` ${n} / 3`}</span>; }
const rule = (m: Mission, t: (k: Key) => string) => t(`r_${m.type}`).replace('#', clock(m.time)).replace('$', String(RULES.over));

/** Mission selection, details with the start button, and the history. */
export function MissionList({ start, resume }: { start: (m: Mission) => void; resume: () => void }) {
  const t = useT(), lang = useStore((s) => s.lang), all = useStore((s) => s.missions), hasSave = useStore((s) => s.hasSave), [tab, setTab] = useState<'pick' | 'log'>('pick'), [id, setId] = useState(() => MISSIONS.find((m) => !all.best[m.id])?.id ?? MISSIONS[0].id), info = useRef<HTMLElement>(null), moved = useRef(false);
  const m = missionOf(id)!, b = all.best[id], open = hasSave && all.now ? missionOf(all.now.id) : undefined, from = PLACES.find((p) => p.id === m.from)!, done = MISSIONS.filter((q) => all.best[q.id]).length;
  useEffect(() => { if (moved.current) info.current?.scrollIntoView({ block: 'nearest' }); }, [id]);
  return <>
    <div className="m-tabs"><button id="m-pick" aria-pressed={tab === 'pick'} onClick={() => setTab('pick')}>{t('mPick')}</button><button id="m-log" aria-pressed={tab === 'log'} onClick={() => setTab('log')}>{t('mLog')} ({all.log.length})</button><span>{t('mDone')}: {done} / {MISSIONS.length}</span></div>
    {open && <div className="m-open" id="m-open"><div><b>{t('mOpen')}: {open[lang]}</b><small>{clock(all.now!.t)}, {dist(all.now!.m)}</small></div><button className="line" id="m-resume" onClick={resume}>{t('cont')}</button></div>}
    {tab === 'pick' ? <div className="m-pick">
      <ul className="h-goals">{MISSIONS.map((q) => <li key={q.id}><button data-mission={q.id} aria-pressed={q.id === id} onClick={() => { moved.current = true; setId(q.id); }}><span><b>{q[lang]}</b><small>{t(`t_${q.type}`)}, {num(q.km, lang, q.km % 1 ? 1 : 0)} km</small></span>{all.best[q.id] ? <Stars n={all.best[q.id].stars} /> : <Coins n={q.coins} />}</button></li>)}</ul>
      <section className="m-info" ref={info} aria-live="polite" aria-label={m[lang]}><small>{t(`t_${m.type}`)}</small><h3>{m[lang]}</h3><p id="m-rule">{rule(m, t)}</p>
        <ol><li><small>{t('from')}</small>{from[lang]}</li>{m.stops.map((s, i) => <li key={i}><small>{t(m.type === 'delivery' ? (i ? 'mDrop' : 'mTake') : 'mTo')}</small>{s[lang]}</li>)}</ol>
        <dl><div><dt>{t('mWay')}</dt><dd>{num(m.km, lang, m.km % 1 ? 1 : 0)} km, {dur(m.min * 60, t)}</dd></div><div><dt>{t('mPay')}</dt><dd><Coins n={reward(m, 3, !!b)} /></dd></div>{b && <div><dt>{t('mBest')}</dt><dd>{clock(b.t)}</dd></div>}</dl>{b && <small>{t('mHalf')}</small>}
        <button className="big" id="m-start" onClick={() => start(m)}><svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>{t('mStart')}</button></section>
    </div> : all.log.length ? <ul className="m-log" id="m-history">{all.log.map((r) => <li key={r.when} data-ok={r.ok}><span><b>{missionOf(r.id)![lang]}</b><small>{when(r.when, lang)}</small></span><span>{r.ok ? <Stars n={r.stars} /> : t(`f_${r.why || 'gaveUp'}`)}</span><span>{clock(r.t)}</span><span>{dist(r.m)}</span><span>{r.coins > 0 ? <Coins n={r.coins} /> : null}</span></li>)}</ul> : <p>{t('mNoLog')}</p>}
  </>;
}
export const when = (ms: number, lang: string) => { const d = new Date(ms), p = (n: number) => String(n).padStart(2, '0'); return `${lang === 'az' ? `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}` : `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`} ${p(d.getHours())}:${p(d.getMinutes())}`; };

/** What to do now, on the road. */
export function MissionHud() {
  const t = useT(), lang = useStore((s) => s.lang), r = useStore((s) => s.run), limit = useStore((s) => s.hud.limit), speed = useStore((s) => s.hud.speed), m = missionOf(r?.id); if (!r || !m) return null;
  const s = m.stops[r.stop], timed = m.type === 'timed', rest = m.time - r.t, hot = (timed && rest < 30) || (m.type === 'limit' && limit > 0 && speed > limit + RULES.over);
  const todo = r.bay ? t(r.bay.ok ? 'gStill' : 'gBay') : m.type === 'delivery' ? t(r.left < RULES.r ? 'gStop' : r.stop ? 'gDrop' : 'gTake') : t(m.type === 'parking' ? 'gPark' : 'gTo');
  return <section className="mis" id="mission" data-mission={m.id} data-hot={hot} aria-label={m[lang]}><small>{m[lang]}</small><b id="m-todo">{todo.replace('#', s[lang])}</b>
    <div><span>{r.bay ? `${num(r.bay.off, lang, 1)} m, ${Math.round(r.bay.skew)}°` : dist(r.left)}</span>{r.bay?.ok && <Stars n={stars(r, m, r.bay.off, r.bay.skew)} />}<time id="m-time">{clock(timed ? rest : r.t)}</time>{m.type === 'delivery' && r.stop > 0 && <span id="m-parcel">{t('mParcel')} {Math.round(r.parcel * 100)}%</span>}{m.type === 'limit' && <span id="m-warn">{t('mWarns')} {r.warn} / {RULES.warnings}</span>}{(m.type === 'reach' || m.type === 'parking') && r.hits > 0 && <span>{t('mHits')} {r.hits}</span>}</div></section>;
}

export function MissionResult({ r, again, list, on }: { r: Result; again: (m: Mission) => void; list: () => void; on: () => void }) {
  const t = useT(), lang = useStore((s) => s.lang), m = missionOf(r.id)!, first = useRef<HTMLButtonElement>(null); useEffect(() => first.current?.focus(), []);
  const rows: [Key, string][] = [['mTime', clock(r.t) + (m.time ? ` / ${clock(m.time)}` : '')], ['mWay', dist(r.m)], ['stTop', `${Math.round(r.top * 3.6)} ${t('kmh')}`], ['mHits', String(r.hits)], ...(m.type === 'delivery' ? [['mParcel', `${Math.round(r.parcel * 100)}%`] as [Key, string]] : []), ...(m.type === 'limit' ? [['mWarns', `${r.warn} / ${RULES.warnings}`] as [Key, string]] : []), ...(m.type === 'parking' && r.ok ? [['mOff', `${num(r.off, lang, 2)} m, ${Math.round(r.skew)}°`] as [Key, string]] : [])];
  return <section className="result" id="result" data-ok={r.ok} role="dialog" aria-modal="true" aria-label={t(r.ok ? 'mWon' : 'mLost')}><div>
    <small>{m[lang]}</small><h1>{t(r.ok ? 'mWon' : 'mLost')}</h1>{r.ok ? <Stars n={r.stars} /> : <p id="m-why">{t(`f_${r.why || 'gaveUp'}`)}</p>}
    <dl>{rows.map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}<div className="pay"><dt>{t('mPay')}</dt><dd id="m-coins"><Coins n={r.coins} /></dd></div></dl>
    <div className="row"><button className="big" id="m-again" ref={r.ok ? undefined : first} onClick={() => again(m)}>{t('mAgain')}</button><button className="line" id="m-more" ref={r.ok ? first : undefined} onClick={list}>{t('mOther')}</button><button className="line" id="m-on" onClick={on}>{t('mDriveOn')}</button></div></div></section>;
}
