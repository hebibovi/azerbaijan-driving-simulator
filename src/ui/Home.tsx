import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Key } from '../core/i18n';
import { kvSet } from '../core/idb';
import { useStore } from '../core/store';
import type { Game } from '../game/Game';
import { type Award, AWARDS, cleanName, type Goal, GOALS, progress, rank, SIGHTS, TRIPS } from '../game/journal';
import { PLACES } from '../game/places';
import { type VehicleId, vehicleOf } from '../vehicle/registry';
import { PER_KM } from '../vehicle/upgrades';
import { celsius } from '../world/weather';
import { hhmm } from '../world/daytime';
import { dist, dur, Keys, SKY, useT } from './App';
import type { Mission } from '../game/missions';
import type { Trip } from '../trip/trip';
import type { CityId } from '../trip/cities';
import { type Pair, TripPlanner } from './Trips';
import type { Job } from '../jobs/jobs';
import { JobBoard } from './Jobs';
import { MissionList } from './Missions';
import { Coins, num } from './Upgrades';
import free from './img/free.webp';
import hero from './img/hero.webp';
import map from './img/map.webp';
import jobs from './img/jobs.webp';
import mission from './img/mission.webp';
import road from './img/road.webp';
import school from './img/school.webp';
import sheki from './img/sheki.webp';
import tour from './img/tour.webp';
import trip from './img/trip.webp';

export type View = 'home' | 'jobs' | 'missions' | 'free' | 'trip' | 'tour' | 'career' | 'awards' | 'stats' | 'settings' | 'help';
const D = {
  case: 'M3 8h18v12H3zM8 8V4h8v4M3 13h18M12 11.500v3',
  sound: 'M4 9.500v5h4l6 4.500V5L8 9.500zM17.500 9a4 4 0 0 1 0 6M19.800 6.500a8 8 0 0 1 0 11',
  home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z', garage: 'M4 11l2-5h12l2 5M3 11h18v6H3zM5 17v2.5M19 17v2.5M6.5 14h2M15.5 14h2', career: 'M7 3h10v6a5 5 0 0 1-10 0zM7 5H3.5a4 4 0 0 0 4 5M17 5h3.500a4 4 0 0 1-4 5M12 14v4M8 21h8M9.5 18h5', awards: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.300L12 17.2 6.4 20.300l1.2-6.300L3 9.600l6.3-.8z', stats: 'M3 21h18M5 21v-6h3v6M10.5 21V11h3v10M16 21V8h3v13M4 10l6-5 4 2 6-5M16.5 2H20v3.5',
  play: 'M7 4l13 8-13 8z', pin: 'M12 22s7-7 7-12.500a7 7 0 0 0-14 0C5 15 12 22 12 22zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', cap: 'M1 9l11-5 11 5-11 5zM6 11.500V17c3 3 9 3 12 0v-5.500M22 9.500V16', target: 'M12 3a9 9 0 1 0 9 9M12 7.500a4.5 4.5 0 1 0 4.5 4.500M12 12l8-8M17 3.500V7h3.5', eyes: 'M6.5 12a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM17.5 12a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM11 16.500h2M2.5 14.500L6 5h3l1.5 9M21.5 14.500L18 5h-3l-1.5 9',
  next: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-5 4-7 8-7s8 2 8 7', road: 'M8 3L3 21M16 3l5 18M12 3v3M12 10v4M12 18v3', fuel: 'M4 21V4h10v17M2.5 21h13M6.5 7h5v4h-5zM14 11h3v6a1.8 1.8 0 0 0 3.5 0V9l-3-3', tool: 'M14.5 6a4.5 4.5 0 0 1 6-3l-3 3 .5 2.5 2.5.5 3-3a4.5 4.5 0 0 1-6 6L8 21a2.5 2.5 0 0 1-4-4z', dist: 'M5 20c6 0 0-8 7-8s1-8 7-8', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  gear: 'M12 8.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10 2h4l.6 3 2.4 1.4 2.9-1 2 3.400L19.6 11v2l2.3 2.2-2 3.4-2.9-1-2.4 1.4-.6 3h-4l-.6-3L7 17.600l-2.9 1-2-3.400L4.4 13v-2L2.1 8.800l2-3.4 2.9 1L9.4 5z', pad: 'M7 7h10a5 5 0 0 1 5 5l.5 4a2.5 2.5 0 0 1-4.5 1.500L16.5 15h-9L6 17.500A2.5 2.5 0 0 1 1.5 16L2 12a5 5 0 0 1 5-5zM8 9.500v3M6.5 11h3M15 11h.1M17.5 11h.1', help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.500a2.5 2.5 0 1 1 3.5 2.300c-.7.3-1 .8-1 1.700M12 16.500v.1',
};
const I = ({ k }: { k: keyof typeof D }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={D[k]} /></svg>;
const DAYS = { az: ['Bazar', 'B.e.', 'Ç.a.', 'Çərş.', 'C.a.', 'Cümə', 'Şənbə'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] }, MONTHS = { az: ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'İyn', 'İyl', 'Avq', 'Sen', 'Okt', 'Noy', 'Dek'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
const AWAY = ['sumqayit', 'ganja', 'sheki'];   // start points outside Baku

/** Cut-out picture of the car as the player has it. */
function Portrait({ g, id }: { g: Game | null; id: VehicleId }) { const ref = useRef<HTMLCanvasElement>(null); useEffect(() => { if (g && ref.current) g.portrait(ref.current); }, [g, id]); return <canvas ref={ref} width={420} height={190} id="car-shot" aria-hidden="true" />; }
function Widgets({ g, place }: { g: Game | null; place: string }) {
  const t = useT(), lang = useStore((s) => s.lang), sky = useStore((s) => s.hud.sky), h = useStore((s) => Math.floor(s.hud.hour * 60) / 60), fuel = useStore((s) => Math.round(s.hud.fuel * 100)), cond = useStore((s) => Math.round(s.hud.cond * 100)), ev = vehicleOf(useStore((s) => s.car)).fuel.type === 'electric', now = new Date(), w = g?.weather, state: Key = w && w.cover > 0.3 ? 'roadSnow' : w && w.wet > 0.3 ? 'roadWet' : 'roadDry', p = PLACES.find((q) => q.id === place);
  return <aside className="h-side" aria-label={t('weather')}>
    <div className="h-box h-sky"><svg className="wx" data-sky={sky} viewBox="0 0 24 24" role="img" aria-label={t(sky)}><path d={SKY[sky]} /></svg><div><b>{celsius(now.getMonth(), h, sky)}°C</b><small>{p && AWAY.includes(p.id) ? p[lang] : t('baku')}</small></div><div><b id="menu-clock">{hhmm(h)}</b><small>{DAYS[lang][now.getDay()]}, {now.getDate()} {MONTHS[lang][now.getMonth()]}</small></div></div>
    <div className="h-box" id="road-state" data-state={state}><I k="road" /><div><small>{t('roadState')}</small><b>{t(state)}</b></div></div>
    <div className="h-box lime"><I k="fuel" /><div><small>{t(ev ? 'charge' : 'fuel')}</small><b id="menu-fuel">{fuel}%</b></div></div>
    <div className="h-box lime"><I k="tool" /><div><small>{t('condShort')}</small><b id="menu-cond">{cond}%</b></div></div>
  </aside>;
}
/** Name of the spot where the last drive ended, from the game's own map. */
function useSpot(g: Game | null) {
  const last = useStore((s) => s.log.last), stage = useStore((s) => s.navStage), [name, setName] = useState('');
  useEffect(() => { if (!g || !last) return; let on = true; void g.nav.where(last.x, last.z).then((w) => { if (on && w) setName([w.town || w.region, w.street].filter(Boolean).join(' – ')); }); return () => { on = false; }; }, [g, last?.x, last?.z, stage]); // eslint-disable-line
  return name;
}
function Tile({ id, k, img, title, sub, to, go }: { go: (v: View) => void; id: string; k: keyof typeof D; img: string; title: string; sub: Key; to?: View }) { const t = useT(); return <button className="h-tile" id={id} disabled={!to} onClick={() => to && go(to)}><i style={{ backgroundImage: `url(${img})` }} /><I k={k} /><span><b>{title}</b><small>{t(sub)}</small></span>{!to && <em>{t('soon')}</em>}</button>; }
function Goals({ list, done, enter }: { list: Goal[]; done: Key; enter: (save?: boolean, to?: Goal) => void }) { const t = useT(), lang = useStore((s) => s.lang), log = useStore((s) => s.log); return <ul className="h-goals">{list.map((q) => <li key={q.id}><button data-goal={q.id} onClick={() => enter(false, q)}><span><b>{q[lang]}</b><small>{num(q.km, lang, q.km % 1 ? 1 : 0)} km, {dur(q.min * 60, t)}</small></span>{log.seen.includes(q.id) ? <em>✓ {t(done)}</em> : <I k="play" />}</button></li>)}</ul>; }
export function Home({ g, place, pick, enter, garage, touch, options, first, job, journey, work }: { work: (j: Job) => void; journey: (t: Trip) => void; first: View; job: (m: Mission) => void; g: Game | null; place: string; pick: (id: string) => void; enter: (save?: boolean, to?: Goal) => void; garage: () => void; touch: boolean; options: ReactNode }) {
  const t = useT(), lang = useStore((s) => s.lang), log = useStore((s) => s.log), coins = useStore((s) => s.career.coins), car = useStore((s) => s.car), hasSave = useStore((s) => s.hasSave), caps = useStore((s) => s.caps), online = useStore((s) => s.online), set = useStore((s) => s.set), open = useStore((s) => s.settings), [view, setView] = useState<View>(first), r = rank(log), spot = useSpot(g), body = useRef<HTMLDivElement>(null), from = useRef('');
  const go = (v: View) => { if (v !== 'home' && view === 'home') from.current = document.activeElement?.id ?? ''; setView(v); };
  useEffect(() => { if (view !== 'home') body.current?.focus(); else if (from.current) document.getElementById(from.current)?.focus(); }, [view]);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !open) setView('home'); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [open]);
  const next = TRIPS.find((q) => !log.seen.includes(q.id)), found = GOALS.find((q) => q.id === log.seen[log.seen.length - 1]), show = found ?? GOALS.find((q) => q.id === 'sheki')!, name = log.name.trim() || t('driver');
  const [pair, setPair] = useState<Pair>(() => { const n = useStore.getState().trips.log[0], to = (next?.id ?? 'ganja') as CityId; return n && n.to !== to ? { from: n.to, to } : { from: 'baku', to }; });   // the next trip starts where the last one ended
  const rename = (s: string) => { const j = { ...useStore.getState().log, name: cleanName(s) }; set({ log: j }); void kvSet('journal', j); };
  const titles: Record<View, string> = { home: '', jobs: t('jTitle'), missions: 'Missions', free: 'Free Drive', trip: 'Road Trip', tour: 'Tourism & Discovery', career: 'Career', awards: 'Achievements', stats: 'Statistics', settings: t('settings'), help: t('keys') };
  const nav: [View | 'garage', keyof typeof D, string][] = [['home', 'home', 'Home'], ['garage', 'garage', 'Garage'], ['career', 'career', 'Career'], ['awards', 'awards', 'Achievements'], ['stats', 'stats', 'Statistics']];
  return <main className="home" data-view={view}>
    <div className="h-bg" style={{ backgroundImage: `url(${hero})` }} />
    <header className="h-top">
      <h1 className="h-logo" aria-label={t('title')}><svg viewBox="0 0 74 44" aria-hidden="true"><path d="M0 44L26 4h9L9 44z" /><path d="M16 44L42 4h9L25 44z" /><path d="M32 44L58 4h9L41 44z" /></svg><b>ADS</b><span>AZERBAIJAN<br />DRIVING SIMULATOR</span></h1>
      <nav>{nav.map(([v, k, n]) => <button key={v} id={v === 'garage' ? 'open-garage' : `nav-${v}`} aria-current={view === v ? 'page' : undefined} onClick={() => (v === 'garage' ? garage() : go(v))}><I k={k} />{n}</button>)}</nav>
      <div className="h-me"><button id="player" aria-label={`${name}, ${t('lvl')} ${r.level}`} onClick={() => go('career')}><span className="face"><I k="user" /></span><span><b>{name}</b><small>Level {r.level}</small><i><i style={{ transform: `scaleX(${r.share})` }} /></i></span></button><span className="cash"><Coins n={coins} id="menu-coins" /><button aria-label={t('balance')} onClick={() => go('career')}><I k="plus" /></button></span></div>
    </header>
    {view === 'home' ? <>
      <div className="h-tiles">
        <Tile go={go} id="free-drive" k="play" img={free} title="Free Drive" sub="tFree" to="free" /><Tile go={go} id="road-trip" k="pin" img={trip} title="Road Trip" sub="tTrip" to="trip" /><Tile go={go} id="jobs" k="case" img={jobs} title="Jobs" sub="tJobs" to="jobs" /><Tile go={() => set({ school: true })} id="open-school" k="cap" img={school} title="Driving School" sub="tSchool" to="home" /><Tile go={go} id="missions" k="target" img={mission} title="Missions" sub="tMission" to="missions" /><Tile go={() => set({ highway: true })} id="open-highway" k="road" img={road} title="Highway Challenge" sub="tHighway" to="home" /><Tile go={go} id="tourism" k="eyes" img={tour} title="Tourism & Discovery" sub="tTour" to="tour" />
      </div>
      <div className="h-say"><p>Discover<b>Azerbaijan</b></p><span>{t('slogan')}</span></div>
      <Widgets g={g} place={place} />
      <div className="h-row">
        <section className="h-card"><h2>{t('lastDrive')}</h2><img src={map} alt="" />{hasSave && log.last ? <><div><b id="last-spot">{spot || t('lastDrive')}</b><small><I k="dist" />{dist(log.last.m)}<I k="clock" />{dur(log.last.s, t)}</small></div><button id="continue" aria-label={t('cont')} title={t('cont')} onClick={() => enter(true)}><I k="play" /></button></> : <><div><b>{t(hasSave ? 'cont' : 'noDrive')}</b><small>{!hasSave && t('noDriveB')}</small></div><button id={hasSave ? 'continue' : undefined} aria-label={t(hasSave ? 'cont' : 'startDrive')} onClick={() => (hasSave ? enter(true) : go('free'))}><I k="play" /></button></>}</section>
        <section className="h-card car"><h2>{t('myCar')}</h2><Portrait g={g} id={car} /><div><b id="car-now">{vehicleOf(car).name}</b><button className="line" id="change-car" onClick={garage}>{t('change')}</button></div></section>
        <section className="h-card"><h2>{t('nextGoal')}</h2><img src={road} alt="" />{next ? <><div><b>{next[lang]} Road Trip</b><small>{t('baku')} → {next[lang]} ({next.km} km)</small></div><button id="next-goal" aria-label={`${t('startDrive')}: ${next[lang]}`} onClick={() => { setPair({ from: 'baku', to: next.id as CityId }); go('trip'); }}><I k="next" /></button></> : <div><b>{t('allDone')}</b></div>}</section>
        <button className="h-card new" id="new-place" onClick={() => go(TRIPS.includes(show) ? 'trip' : 'tour')}><i style={{ backgroundImage: `url(${sheki})` }} /><span>{t(found ? 'newPlace' : 'findPlace')}</span><b>{show[lang]}</b></button>
      </div>
    </> : <section className="h-panel" ref={body} tabIndex={-1} aria-label={titles[view]}>
      <header><button className="line" id="go-home" onClick={() => go('home')}>‹ {t('home')}</button><h2>{titles[view]}</h2></header>
      {view === 'free' && <><h3>{t('from')}</h3><div className="places">{PLACES.map((p) => <button key={p.id} aria-pressed={place === p.id} onClick={() => pick(p.id)}>{p[lang]}</button>)}</div><div className="row"><button className="big" id="start-drive" onClick={() => enter()}><I k="play" />{t('startDrive')}</button>{hasSave && <button className="line" id="resume-last" onClick={() => enter(true)}>{t('cont')}: {t('lastDrive').toLowerCase()}</button>}</div></>}
      {view === 'trip' && <TripPlanner g={g} pair={pair} set={setPair} start={journey} />}
      {view === 'jobs' && <JobBoard take={work} resume={() => enter(true)} />}
      {view === 'missions' && <MissionList start={job} resume={() => enter(true)} />}
      {view === 'tour' && <><p>{t('tourIntro')} {t('tripIntro')} {t('realTime')}</p><Goals enter={enter} list={SIGHTS} done="discovered" /></>}
      {view === 'career' && <><label className="h-name">{t('yourName')}<input id="player-name" value={log.name} maxLength={16} placeholder={t('driver')} autoComplete="off" onChange={(e) => rename(e.target.value)} /></label>
        <div className="h-level"><b>{t('lvl')} {r.level}</b><span>{t('xpLeft').replace('#', String(r.left))}</span><i><i style={{ transform: `scaleX(${r.share})` }} /></i><small>{t('xpAll')}: {r.p}. {t('xpHow')}</small></div>
        <div className="h-level"><b><Coins n={coins} /></b><small>{t('earn').replace('#', String(PER_KM))}</small></div></>}
      {view === 'awards' && <ul className="h-awards">{AWARDS.map((a) => { const [n, of] = progress(log, a), ok = n >= of; return <li key={a} data-award={a} data-done={ok}><I k="awards" /><div><b>{t(`a_${a}` as `a_${Award}`)}</b><i><i style={{ transform: `scaleX(${n / of})` }} /></i></div><span>{ok ? '✓' : `${num(n, lang, n % 1 ? 1 : 0)} / ${of}`}</span></li>; })}</ul>}
      {view === 'stats' && <><dl className="h-stats">{([['stKm', `${num(log.m / 1000, lang, 1)} km`], ['stTime', log.s < 30 ? `0 ${t('min')}` : dur(log.s, t)], ['stDrives', log.drives], ['stArr', log.arrivals], ['stTop', `${Math.round(log.top * 3.6)} ${t('kmh')}`], ['stAvg', `${log.s ? Math.round((log.m / log.s) * 3.6) : 0} ${t('kmh')}`], ['stPlaces', `${log.seen.length} / ${GOALS.length}`]] as [Key, string | number][]).map(([k, v]) => <div key={k} data-stat={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl><p>{t('stNote')}</p></>}
      {view === 'settings' && <div className="h-set">{options}{caps?.software && <p className="warn">{t('sw')}</p>}</div>}
      {view === 'help' && <>{touch ? <p>{t('helpTouch')}</p> : <Keys all />}<p>{t('earn').replace('#', String(PER_KM))}</p><p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{t('attr')}</a></p></>}
    </section>}
    <footer className="h-foot"><button id="open-settings" onClick={() => go('settings')}><I k="gear" />Settings</button>{!touch && <button id="open-keys" onClick={() => set({ settings: true })}><I k="pad" />Controls</button>}<button id="open-sounds" onClick={() => g?.board(true)}><I k="sound" />{lang === 'az' ? 'Səslər' : 'Sounds'}</button><button id="open-help" onClick={() => go('help')}><I k="help" />Help</button><p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" title={t('attr')}>© OpenStreetMap</a><span>v{__VERSION__}</span><span>Browser Edition</span><span data-on={online}>WebGL2</span></p></footer>
  </main>;
}
