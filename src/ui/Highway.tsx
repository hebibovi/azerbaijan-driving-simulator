import { useEffect, useState } from 'react';
import { useStore } from '../core/store';
import { keysFor } from '../game/bindings';
import { type Challenge, type ChallengeId, challengeOf, CHALLENGES, TYPES } from '../highway/challenges';
import { coinsFor, costOf, FATAL, type Medal, MEDALS, RATE } from '../highway/score';
import type { Run } from '../highway/records';
import { MEDAL, NAME, TYPE, UI, WHY } from '../highway/text';
import { FAULT, say } from '../school/text';
import { vehicleOf } from '../vehicle/registry';
import { Coins, num } from './Upgrades';

type T = readonly [string, string];
const useSay = () => { const l = useStore((s) => s.lang); return (t: T) => say(l, t); };
const clock = (s: number) => { const q = Math.max(0, s); return `${Math.floor(q / 60)}:${String(Math.floor(q % 60)).padStart(2, '0')}`; }, exact = (steps: number) => { const c = Math.round((steps * 100) / RATE); return `${Math.floor(c / 6000)}:${String(Math.floor((c % 6000) / 100)).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
const Disc = ({ m, name }: { m: Medal; name: string }) => <svg className="disc" data-medal={m} viewBox="0 0 24 24" role="img" aria-label={name}><path d="M7 1h10l-3 7h-4z" /><circle cx="12" cy="15" r="7.5" /></svg>;
/** What has to be done, with the numbers of this challenge. */
function useTask() { const t = useSay(), lang = useStore((s) => s.lang); return (c: Challenge) => t(TYPE[c.type].task).replace('@', num((c.target ?? c.metres) / 1000, lang, 1)).replace('#', c.type === 'distance' ? String(c.sec / 60) : c.type === 'time' ? clock(c.par!) : String(c.hold ?? c.gates)); }
function Table({ c, runs, mark = 0 }: { c: Challenge; runs: Run[]; mark?: number }) {
  const t = useSay(), lang = useStore((s) => s.lang), day = (w: string) => { const d = new Date(w); return Number.isNaN(+d) ? '' : `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`; };
  if (!runs.length) return <p>{t(UI.none)}</p>; return <table className="runs" data-runs={c.id}><thead><tr><th /><th>{t(UI.points)}</th><th>{c.type === 'distance' ? 'km' : t(UI.time)}</th><th>{t(UI.car)}</th><th /></tr></thead><tbody>{runs.map((r, i) => <tr key={i} data-now={i + 1 === mark}><td>{i + 1}</td><td><b>{r.score}</b></td><td>{c.type === 'distance' ? num(r.totals.credit / 1000, lang, 2) : exact(r.totals.steps)}</td><td>{vehicleOf(r.car).name}</td><td>{day(r.when)}</td></tr>)}</tbody></table>;
}

/** The list of challenges; the chosen one shows its objective, how points are made, the reward and the records. */
export function Highway({ start, close }: { start: (id: ChallengeId) => void; close: () => void }) {
  const t = useSay(), task = useTask(), lang = useStore((s) => s.lang), rec = useStore((s) => s.records), last = useStore((s) => s.raceResult?.id), [id, setId] = useState<ChallengeId>(() => last ?? CHALLENGES.find((c) => !rec[c.id]?.medal)?.id ?? CHALLENGES[0].id), won = CHALLENGES.reduce((s, c) => s + ((rec[c.id]?.medal ?? 0) > 0 ? 1 : 0), 0);
  useEffect(() => { document.querySelector(`[data-challenge=${id}]`)?.scrollIntoView({ block: 'nearest' }); }, [id]);
  return <main className="school race-list" id="highway">
    <div className="school-top"><h1>{t(UI.title)}</h1><button className="ghost" id="highway-back" onClick={close}>{t(UI.back)}</button></div>
    <p className="tag">{t(UI.intro)}</p><div className="school-bar" role="img" aria-label={`${won} / ${CHALLENGES.length} ${t(UI.medals)}`}><i style={{ width: (won / CHALLENGES.length) * 100 + '%' }} /></div>
    {TYPES.map((k) => <section key={k}><h2>{t(TYPE[k].title)}</h2><ol>{CHALLENGES.filter((c) => c.type === k).map((c) => { const q = rec[c.id], on = c.id === id, n = NAME[c.id]; return <li key={c.id} data-challenge={c.id}>
      <button aria-expanded={on} onClick={() => setId(c.id)}><span>{n.road}<small>{t(n.way)}, {num(c.metres / 1000, lang, 1)} km</small></span>{!!q?.runs.length && <em>{q.runs[0].score}</em>}{q?.medal ? <Disc m={q.medal} name={t(MEDAL[q.medal])} /> : null}</button>
      {on && <div className="brief"><p className="aim"><b>{task(c)}</b></p><p>{t(TYPE[k].score)}</p><p>{t(UI.rules)}</p>
        <h3>{t(UI.reward)}</h3><ul className="pay">{([1, 2, 3] as const).map((m) => <li key={m} data-won={(q?.medal ?? 0) >= m}><Disc m={m} name={t(MEDAL[m])} /><span>{MEDALS[m - 1]}+ {t(UI.points).toLowerCase()}</span><Coins n={coinsFor(c, m)} /></li>)}</ul><p><small>{t(UI.once)}</small></p>
        <h3>{t(UI.records)}{q?.tries ? <small> {q.tries} {t(UI.tries)}</small> : null}</h3><Table c={c} runs={q?.runs ?? []} />
        <div className="row"><button className="go" id="start-challenge" onClick={() => start(c.id)}>{t(UI.start)}</button><small>{t(UI.here)}</small></div></div>}
    </li>; })}</ol></section>)}
  </main>;
}

/** Objective, timer, progress and score while driving. */
export function RaceHud({ touch }: { touch: boolean }) {
  const t = useSay(), task = useTask(), r = useStore((s) => s.race), lang = useStore((s) => s.lang), binds = useStore((s) => s.binds); if (!r) return null; const c = challengeOf(r.id), n = r.note, of = c.target ?? c.metres, at = c.type === 'distance' ? r.credit : r.metres, share = Math.min(1, at / of), left = c.type === 'distance' ? c.sec - r.seconds : 0;
  const low = r.score < MEDALS[0], rows: [T, string, boolean?][] = [[c.type === 'distance' ? UI.done : UI.left, `${num((c.type === 'distance' ? at : Math.max(0, of - at)) / 1000, lang, 1)} km`]];
  if (c.type === 'time') rows.push([UI.par, clock(c.par!), r.seconds > c.par!]); if (c.type === 'speed') rows.push([UI.target, `${c.hold} km/h`], [UI.keep, `${Math.round(r.kept * 100)}%`]); if (c.type === 'endurance') rows.push([UI.gate, `${r.gate} / ${c.gates}`], [UI.timeLeft, clock(r.gateIn), r.gateIn <= 0]); rows.push([UI.mistakes, String(r.mistakes), r.mistakes > 0]);
  return <><section className="lesson race" id="race" aria-label={t(UI.title)}><header><b>{t(TYPE[c.type].title)}</b><strong id="race-clock" data-low={left > 0 && left < 30}>{clock(c.type === 'distance' ? left : r.seconds)}</strong></header>
    <p className="aim">{task(c)}</p><div className="track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}><i style={{ transform: `scaleX(${share})` }} />{c.gates && Array.from({ length: c.gates - 1 }, (_, i) => <u key={i} style={{ left: ((i + 1) / c.gates!) * 100 + '%' }} />)}</div>
    <dl>{rows.map(([k, v, bad]) => <div key={k[1]} data-row={k[1]} data-bad={!!bad}><dt>{t(k)}</dt><dd>{v}</dd></div>)}<div className="most" data-bad={low}><dt>{t(UI.max)}</dt><dd id="race-score">{r.score}</dd></div></dl></section>
    {r.count > 0 && <div className="count" role="status" key={r.count}>{r.count}</div>}{!r.count && r.seconds < 1.2 && <div className="count">{t(UI.go)}</div>}
    <div className="remark" role="status" data-good={!!n && 'gate' in n && n.ok}>{n ? 'gate' in n ? <b>{t(n.ok ? UI.gateOk : UI.gateLate)}: {n.gate} / {c.gates}</b> : <><b>{t(FAULT[n.fault][0])} <u>{FATAL.has(n.fault) ? '' : `−${costOf(n.fault, c.type)}`}</u></b><span>{FATAL.has(n.fault) ? t(UI.ended) : t(FAULT[n.fault][1])}</span></> : r.lost ? <b>{t(UI.lost)} {touch ? '↺' : keysFor(binds, 'reset')}</b> : null}</div></>;
}

/** After the attempt: medal, how the points were made, coins, and the records. */
export function RaceResults({ again, start, list }: { again: () => void; start: (id: ChallengeId) => void; list: () => void }) {
  const t = useSay(), task = useTask(), lang = useStore((s) => s.lang), r = useStore((s) => s.raceResult)!, runs = useStore((s) => s.records[r.id]?.runs) ?? [], c = challengeOf(r.id), next = CHALLENGES[CHALLENGES.indexOf(c) + 1], p = r.points, q = r.totals, sec = q.steps / RATE;
  useEffect(() => { document.getElementById('race-results')?.focus(); }, []); const ended = r.why === 'done' || r.why === 'low';
  return <section className="pause results" id="race-results" tabIndex={-1} data-passed={r.passed} data-why={r.why} aria-label={t(r.passed ? UI.passed : UI.failed)}>
    <p className="which">{NAME[c.id].road}: {t(TYPE[c.type].title).toLowerCase()}</p><h1>{t(r.passed ? UI.passed : UI.failed)}</h1>
    <div className="score"><strong id="race-total">{p.total}</strong><span>/ 1000 {t(UI.points).toLowerCase()}<small>{task(c)}</small></span>{r.medal > 0 && <Disc m={r.medal} name={t(MEDAL[r.medal])} />}</div>
    <p>{r.by ? t(FAULT[r.by][0]) + '. ' : ''}{t(WHY[r.why])}{r.passed && <> <b id="race-medal">{t(MEDAL[r.medal])}.</b>{r.best ? ` ${t(UI.best)}.` : r.place ? ` ${t(UI.place)} ${r.place}.` : ''}</>}</p>
    {r.passed && <p id="race-coins">{r.coins > 0 ? <>{t(UI.earned)}: <Coins n={r.coins} /></> : t(UI.paid)}</p>}
    <div className="row"><button className={r.passed && next ? 'alt' : 'go'} id="again" onClick={again}>{t(UI.again)}</button>{r.passed && next && <button className="go" id="next-challenge" onClick={() => start(next.id)}>{t(UI.next)}</button>}<button className="alt" id="to-challenges" onClick={list}>{t(UI.list)}</button></div>
    {ended && <><h2>{t(UI.points)}</h2><dl className="bench" id="race-points"><div><dt>{t(UI.taskPts)}</dt><dd>{p.task}</dd></div><div><dt>{t(UI.safePts)}</dt><dd>{p.safety}</dd></div>{r.faults.map((f) => <div key={f.id} data-fault={f.id}><dt>{t(FAULT[f.id][0])}{f.n > 1 && ` × ${f.n}`}</dt><dd>−{f.n * costOf(f.id, c.type)}</dd></div>)}<div className="sum"><dt>{t(UI.sum)}</dt><dd>{p.total}</dd></div></dl></>}
    <h2>{t(UI.done)}</h2><dl className="bench"><div><dt>{t(UI.time)}</dt><dd>{exact(q.steps)}</dd></div><div><dt>{t(UI.way)}</dt><dd>{num(q.metres / 1000, lang, 2)} km</dd></div>{c.type === 'distance' && <div><dt>{t(UI.counted)}</dt><dd>{num(q.credit / 1000, lang, 2)} km</dd></div>}<div><dt>{t(UI.avg)}</dt><dd>{sec ? Math.round((q.metres / sec) * 3.6) : 0} km/h</dd></div>{c.type === 'speed' && q.held > 0 && <div><dt>{t(UI.dev)}</dt><dd>{num(q.dev / q.held, lang, 1)} km/h</dd></div>}{c.gates && <div><dt>{t(UI.gateOk)}</dt><dd>{q.gates} / {c.gates}</dd></div>}</dl>
    <h2>{t(UI.records)}</h2><Table c={c} runs={runs} mark={r.place} />
  </section>;
}
