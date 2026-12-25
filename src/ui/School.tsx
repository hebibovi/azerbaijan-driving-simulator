import { useEffect, useState } from 'react';
import { useStore } from '../core/store';
import { keysFor } from '../game/bindings';
import { type LessonId, LESSONS, lessonOf } from '../school/lessons';
import { COST, FAULTS } from '../school/marks';
import { nextLesson } from '../school/progress';
import { type Goal } from '../school/session';
import { DEED, FAULT, LESSON, PARK, say, UI, WHY } from '../school/text';

type T = readonly [string, string];
const useSay = () => { const l = useStore((s) => s.lang); return (t: T) => say(l, t); };
const Stars = ({ n }: { n: number }) => <span className="stars" role="img" aria-label={`${n} / 3`}>{[1, 2, 3].map((i) => <svg key={i} viewBox="0 0 24 24" data-on={i <= n} aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.6 1.3 6.7L12 17.5l-6 3.3 1.3-6.7-5-4.6 6.8-.8z" /></svg>)}</span>;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const count = (g: Goal) => (g.need >= 50 ? `${Math.floor(g.have / 10) * 10} / ${g.need} m` : `${g.have} / ${g.need}`);

/** List of lessons; the chosen one shows what to do. */
export function School({ start, close }: { start: (id: LessonId) => void; close: () => void }) {
  const t = useSay(), p = useStore((s) => s.learned), [id, setId] = useState<LessonId>(() => nextLesson(p) ?? LESSONS[0].id), done = LESSONS.filter((l) => p[l.id]?.passed).length;
  useEffect(() => { document.querySelector(`[data-lesson=${id}]`)?.scrollIntoView({ block: 'nearest' }); }, [id]);
  return <main className="menu school" id="school">
    <div className="school-top"><h1>{t(UI.school)}</h1><button className="ghost" id="school-back" onClick={close}>{t(UI.back)}</button></div>
    <p className="tag">{done === LESSONS.length ? t(UI.all) : t(UI.intro)}</p>
    <div className="school-bar" role="img" aria-label={`${done} / ${LESSONS.length} ${t(UI.done)}`}><i style={{ width: (done / LESSONS.length) * 100 + '%' }} /></div>
    <ol>{LESSONS.map((l, i) => { const q = p[l.id], on = l.id === id, x = LESSON[l.id]; return <li key={l.id} data-lesson={l.id} data-passed={!!q?.passed}>
      <button aria-expanded={on} onClick={() => setId(l.id)}><b>{i + 1}</b><span>{t(x.title)}</span>{q?.passed ? <><em>{q.best}</em><Stars n={q.stars} /></> : q ? <small>{q.tries} {t(UI.tries)}</small> : null}</button>
      {on && <div className="brief"><p>{t(x.about)}</p><h2>{t(UI.goals)}</h2><ul>{l.goals.map(([d, n], k) => <li key={k}>{t(DEED[d][0])}{n > 1 && <b>{n >= 50 ? `${n} m` : `× ${n}`}</b>}</li>)}</ul>
        <h2>{t(UI.how)}</h2><ul>{x.rules.map((r, k) => <li key={k}>{t(r)}</li>)}</ul><div className="row"><button className="go" id="start-lesson" onClick={() => start(l.id)}>{t(UI.start)}</button><small>{t(UI.pass)}: {l.pass} / 100</small></div></div>}
    </li>; })}</ol>
  </main>;
}
/** Goals, score and the last remark while driving. */
export function LessonHud({ touch }: { touch: boolean }) {
  const t = useSay(), l = useStore((s) => s.lesson), binds = useStore((s) => s.binds); if (!l) return null; const n = l.note, turn = ['turning', 'junctions', 'lanes', 'signs', 'lights', 'safe'].includes(l.id), now = l.step >= 0 ? l.step : l.goals.findIndex((g) => g.have < g.need);
  return <><section className="lesson" id="lesson" aria-label={t(LESSON[l.id].title)}><header><b>{t(LESSON[l.id].title)}</b><strong id="lesson-score" data-low={l.score < lessonOf(l.id).pass}>{l.score}</strong></header>
    <ul>{l.goals.map((g, i) => <li key={i} data-goal={g.deed} data-done={g.have >= g.need} data-now={i === now}><span>{t(DEED[g.deed][0])}</span>{g.need > 1 && <b>{count(g)}</b>}</li>)}</ul>
    {l.park && <p id="park-state">{t(PARK[l.park.state][l.park.reverse ? 1 : 0])}</p>}{turn && !touch && <small>{t(UI.signal)}: {keysFor(binds, 'indL')} ← → {keysFor(binds, 'indR')}</small>}</section>
    <div className="remark" role="status" data-good={n?.good}>{n && (n.good ? <b>{t(DEED[n.id][1])}</b> : <><b>{t(FAULT[n.id][0])} <u>−{COST[FAULTS[n.id]]}</u></b><span>{t(FAULT[n.id][1])}</span></>)}</div></>;
}
/** After the lesson: score, goals, every mistake with its cost, and what to work on. */
export function Results({ again, start, list }: { again: () => void; start: (id: LessonId) => void; list: () => void }) {
  const t = useSay(), r = useStore((s) => s.result)!, i = LESSONS.findIndex((l) => l.id === r.id), next = LESSONS[i + 1], tips = r.faults.slice(0, 3);
  useEffect(() => { document.getElementById('results')?.focus(); }, []);
  return <section className="pause results" id="results" tabIndex={-1} data-passed={r.passed} aria-label={t(r.passed ? UI.passed : UI.failed)}>
    <p className="which">{i + 1}. {t(LESSON[r.id].title)}</p><h1>{t(r.passed ? UI.passed : UI.failed)}</h1>
    <div className="score"><strong id="result-score">{r.score}</strong><span>/ 100 {t(UI.points)}<small>{t(UI.pass)}: {lessonOf(r.id).pass}</small></span>{r.passed && <Stars n={r.stars} />}</div>
    <p>{t(WHY[r.why])}</p>
    <div className="row"><button className={r.passed && next ? 'alt' : 'go'} id="again" onClick={again}>{t(UI.again)}</button>{r.passed && next && <button className="go" id="next-lesson" onClick={() => start(next.id)}>{t(UI.next)}</button>}<button className="alt" id="to-lessons" onClick={list}>{t(UI.list)}</button></div>
    <h2>{t(UI.advice)}</h2><div id="advice">{tips.length ? <><p>{t(r.passed ? UI.good : UI.work)}</p><ul>{tips.map((f) => <li key={f.id}>{t(FAULT[f.id][1])}</li>)}</ul></> : <p>{t(r.passed ? UI.perfect : UI.retry)}</p>}</div>
    <h2>{t(UI.mistakes)}</h2>{r.faults.length ? <dl className="bench" id="mistakes">{r.faults.map((f) => <div key={f.id} data-fault={f.id}><dt>{t(FAULT[f.id][0])}{f.n > 1 && ` × ${f.n}`}</dt><dd>−{f.points}</dd></div>)}</dl> : <p>{t(UI.none)}</p>}
    <h2>{t(UI.goals)}</h2><dl className="bench">{r.goals.map((g, k) => <div key={k} data-done={g.have >= g.need}><dt>{t(DEED[g.deed][0])}</dt><dd>{g.have >= g.need ? '✓' : count(g)}</dd></div>)}<div><dt>{t(UI.time)}</dt><dd>{mmss(r.seconds)}</dd></div><div><dt>{t(UI.way)}</dt><dd>{r.metres < 1000 ? r.metres + ' m' : (r.metres / 1000).toFixed(1) + ' km'}</dd></div></dl>
  </section>;
}
