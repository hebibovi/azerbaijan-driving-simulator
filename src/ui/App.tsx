import { LawHud, TicketCard } from './PoliceHud';
import { Logo } from './Logo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { detect, type ProfileId } from '../core/config';
import { type Key, tr } from '../core/i18n';
import { kvGet, kvSet } from '../core/idb';
import { useStore } from '../core/store';
import { Game, type Save } from '../game/Game';
import { hasCar } from '../vehicle/carModel';
import { cleanLooks, defaultLook, type Look, lookOf } from '../vehicle/customization';
import { type VehicleId, VEHICLES, vehicleOf } from '../vehicle/registry';
import { buy, cleanCareer, type Part } from '../vehicle/upgrades';
import { Garage, VehicleLoading } from './Garage';
import { Coins } from './Upgrades';
import { Home, type View } from './Home';
import { cleanMissions, type Mission } from '../game/missions';
import { cleanJobs, type Job } from '../jobs/jobs';
import { JobRun } from '../game/jobRun';
import { Board, JobDone, JobHud } from './Jobs';
import { MissionHud, MissionResult } from './Missions';
import { cleanJournal, type Goal, GOALS } from '../game/journal';
import { toWorld } from '../core/geo';
import { WEATHERS, type WeatherMode } from '../world/weather';
import { cleanClock, type ClockSet, hhmm, HOUR, LENGTHS, PHASES, phaseOf } from '../world/daytime';
import { type Action, type Binds, cleanBinds, keysFor } from '../game/bindings';
import { ControlSettings, Gearbox } from './ControlSettings';
import { say } from '../nav/say';
import { Dash } from './Dash';
import { TurnIcon } from './TurnIcon';
import { cleanFleet } from '../vehicle/service';
import { ServicePanel, Tank } from './Service';
import { Touch, useTouch } from './Touch';
import { FootHud, HeroSet, Wheel } from './Foot';
import type { Hero } from '../foot/figure';
import { cleanYard } from '../foot/yard';
import { MapView, MiniMap } from './MapView';
import { QuitTrip, TripDone, TripHud } from './Trips';
import { cleanTrips, type Trip } from '../trip/trip';
import { TripRun } from '../game/tripRun';
import { LessonHud, Results, School } from './School';
import { Highway, RaceHud, RaceResults } from './Highway';
import { type ChallengeId } from '../highway/challenges';
import { loadRecords } from '../highway/records';
import { UI as RACE } from '../highway/text';
import { type LessonId } from '../school/lessons';
import { follow } from '../audio/play';
import { type AudioPrefs, cleanAudio } from '../audio/settings';
import { AudioSettings, Soundboard } from './Soundboard';
import { loadProgress } from '../school/progress';
import { say as told, UI } from '../school/text';

export const useT = () => { const l = useStore((s) => s.lang); return (k: Key) => tr(l, k); };
interface Prefs { profile?: ProfileId; lang?: 'az' | 'en'; mute?: boolean; audio?: AudioPrefs; auto?: boolean; car?: VehicleId; /** before customization: colour of the chosen car */ paint?: number; /** before the running clock */ time?: string; clock?: ClockSet; weather?: WeatherMode; binds?: Binds; manual?: boolean; /** `hero` of v1.18.0 is not read any more: it was written without a choice */ who?: Hero; hero?: Hero; /** before the audio settings: sounds of the movements */ meme?: unknown; reacts?: boolean }
export function App() {
  const host = useRef<HTMLDivElement>(null), game = useRef<Game | null>(null), data = useRef<Awaited<ReturnType<typeof Game.load>> | null>(null), [g, setG] = useState<Game | null>(null), s = useStore(), t = useT(), [place, setPlace] = useState('bulvar');
  const save = useRef<(p: Prefs) => void>(() => {});
  const make = useCallback((id: ProfileId) => {
    const o = game.current, at = o && (o.pendingSpawn ?? { ...o.car.s, min: 6, out: o.foot.out ? { x: o.foot.w.x, z: o.foot.w.z, yaw: o.foot.w.yaw } : undefined }), dest = o?.ownDest; o?.dispose(); const n = new Game(host.current!, data.current!, id); game.current = n; (window as unknown as { __ads: Game }).__ads = n; if (at) n.spawn(at.x, at.z, at.yaw, at.min, false, at.out); else n.spawnPlace('bulvar'); if (dest) void n.setDestination(dest.x, dest.z, dest.name); n.onTime = (at) => save.current({ clock: { ...useStore.getState().clock, at } }); n.onWeather = (weather) => save.current({ weather }); if (o) { n.weather = o.weather; n.mission = o.mission; n.journey = o.journey && new TripRun(n, o.journey.t); n.gig = o.gig && new JobRun(n, o.gig.w); } n.onCar = (car) => save.current({ car }); n.onManual = (manual) => save.current({ manual }); n.start(); setG(n);
  }, []);
  const boot = useCallback(async () => {
    const st = useStore.getState(); st.set({ phase: 'boot', error: '' }); const p = (await kvGet<Prefs>('prefs')) ?? {}, caps = detect(), lang = p.lang ?? (navigator.language.startsWith('az') ? 'az' : 'en'); document.documentElement.lang = lang;
    const own = vehicleOf(p.car), looks = cleanLooks(await kvGet('looks')); if (p.paint !== undefined) looks[own.id] ??= { ...defaultLook(own), paint: p.paint }; st.set({ learned: await loadProgress(), records: await loadRecords(), svc: cleanFleet(await kvGet('service')), log: cleanJournal(await kvGet('journal')), missions: cleanMissions(await kvGet('missions')), trips: cleanTrips(await kvGet('trips')), jobs: cleanJobs(await kvGet('jobs')), career: cleanCareer(await kvGet('career')), car: own.id, looks, clock: await savedClock(p), weather: p.weather && WEATHERS.includes(p.weather) ? p.weather : 'auto', caps, lang, mute: !!p.mute, audio: cleanAudio(p.audio, p.meme), binds: cleanBinds(p.binds), manual: p.manual === true, hero: p.who === 'human' ? 'human' : 'roach', reacts: p.reacts !== false, yard: cleanYard(await kvGet('yard')).filter((q) => q.id !== own.id), auto: p.auto ?? true, profile: p.profile ?? caps.recommended, hasSave: !!(await kvGet('save')) }); if (!caps.webgl2) return st.set({ phase: 'unsupported' });
    try { data.current ??= await Game.load(own.id); if (!hasCar(own.model)) { const c = VEHICLES.find((q) => hasCar(q.model))!; st.set({ car: c.id }); } make(p.profile ?? caps.recommended); st.set({ phase: 'menu' }); } catch (e) { console.error(e); st.set({ error: String(e) }); }
  }, [make]);
  useEffect(() => follow(), []);
  const began = useRef(false); useEffect(() => { if (!began.current) { began.current = true; void boot(); } }, [boot]);
  const prefs = (p: Prefs) => { const c = useStore.getState(); c.set(p); if (p.clock) void kvSet('hour', p.clock.at); void kvSet('prefs', { profile: c.profile, lang: c.lang, mute: c.mute, audio: c.audio, auto: c.auto, car: c.car, clock: c.clock, weather: c.weather, binds: c.binds, manual: c.manual, who: p.hero ?? c.hero, reacts: c.reacts, ...p }); if (p.lang) document.documentElement.lang = p.lang; if (p.mute === false) game.current?.sound.start(); };
  save.current = prefs;
  const quality = (id: ProfileId) => { if (id !== s.profile) { prefs({ profile: id }); make(id); } };
  const select = async (car: VehicleId) => { const q = game.current; if (!q || !(await q.setCar(car, lookOf(useStore.getState().looks, vehicleOf(car))))) return false; prefs({ car }); return true; };
  // a slider or colour picker changes the look many times a second: draw every step, write once it rests
  const unsaved = useRef(0), flush = useCallback(() => { if (unsaved.current) { clearTimeout(unsaved.current); unsaved.current = 0; void kvSet('looks', useStore.getState().looks); } }, []);
  useEffect(() => { const f = () => { if (document.hidden) flush(); }; addEventListener('pagehide', flush); document.addEventListener('visibilitychange', f); return () => { removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', f); }; }, [flush]);
  const restyle = (car: VehicleId, look: Look) => { const c = useStore.getState(); c.set({ looks: { ...c.looks, [car]: look } }); game.current?.restyle(car, look); clearTimeout(unsaved.current); unsaved.current = window.setTimeout(flush, 250); };
  const upgrade = (car: VehicleId, part: Part) => { const c = useStore.getState(), n = buy(c.career, vehicleOf(car), part); if (!n) return false; c.set({ career: n }); void kvSet('career', n); game.current?.retune(); return true; };
  const garage = (on: boolean) => { const d = game.current?.input; if (!on) flush(); if (d) { d.drag.x = d.drag.y = 0; d.zoom = 1; } s.set({ garage: on }); };
  const goal = useRef<Goal | null>(null), view = useRef<View>('home');
  const enter = async (save?: boolean, to?: Goal, job?: Mission, trip?: Trip, work?: Job) => { const q = game.current!; q.endLesson(); goal.current = to ?? null; view.current = 'home'; q.begin(save, job, trip, work); if (!save) q.clearRoute(); if (!s.mute) q.sound.start(); const c = useStore.getState(), m = vehicleOf(c.car); if (q.room?.ref !== m.model) void q.preview(m.id, lookOf(c.looks, m)); flush(); s.set({ autopilot: false, garage: false, phase: 'loading', progress: 0 }); const v = save ? await kvGet<Save>('save') : undefined; if (v) q.spawn(v.x, v.z, v.yaw, 6, false, v.out); else if (trip) q.spawn(...trip.at, 6, trip.s === 0); else q.spawnPlace(work ? q.startFor(work) : job ? job.from : to ? 'bulvar' : place); };
  const toMenu = (v: View = 'home') => { view.current = v; game.current?.save(); s.set({ phase: 'menu', bench: null, jobDone: null, tripDone: null, workDone: null, board: false }); };
  const learn = (id: LessonId) => prepare((q) => q.startLesson(id)), compete = (id: ChallengeId) => prepare((q) => q.startHighway(id));
  const prepare = (begin: (q: Game) => void) => { const q = game.current!; goal.current = null; flush(); if (!s.mute) q.sound.start(); const c = useStore.getState(), m = vehicleOf(c.car); if (q.room?.ref !== m.model) void q.preview(m.id, lookOf(c.looks, m)); s.set({ autopilot: false, garage: false, school: false, highway: false, map: false, phase: 'loading', progress: 0 }); begin(q); };
  const leave = () => { const race = !!useStore.getState().race; game.current?.endLesson(); s.set({ phase: 'menu', school: !race, highway: race, bench: null }); };
  useEffect(() => { if (s.phase !== 'loading' || s.benching) return; const t0 = performance.now(), i = setInterval(() => { if (performance.now() - t0 > 700 && game.current?.ready()) { const c = useStore.getState(), to = goal.current; goal.current = null; c.set({ phase: 'driving' }); if (to) void game.current.setDestination(...toWorld(to.lon, to.lat), c.lang === 'az' ? to.az : to.en); } }, 120); return () => clearInterval(i); }, [s.phase, s.benching]);
  useEffect(() => { if (s.phase === 'menu') game.current?.spawnPlace(place); }, [place, s.phase]);
  useEffect(() => { if (!s.garage && s.phase !== 'loading') game.current?.closeRoom(); }, [s.garage, s.phase]);
  const touch = useTouch();
  const play = s.phase === 'driving' || s.phase === 'paused';
  const Quality = <fieldset className="seg"><legend>{t('quality')}</legend>{(['low', 'medium', 'high'] as const).map((q) => <button key={q} aria-pressed={s.profile === q} onClick={() => quality(q)}>{t(q)}{s.caps?.recommended === q && <small>{t('rec')}</small>}</button>)}</fieldset>;
  const Time = <TimeSet set={(c) => prefs({ clock: { ...useStore.getState().clock, ...c } })} />;
  const Sky = <><fieldset className="seg six"><legend>{t('weather')}</legend>{WEATHERS.map((q) => <button key={q} data-weather={q} aria-pressed={s.weather === q} onClick={() => prefs({ weather: q })}>{t(q === 'auto' ? 'auto_w' : q)}</button>)}</fieldset>{s.weather === 'snow' && <p className="hint" id="snow-note">{t('snowNote')}</p>}</>;
  const Lang = <fieldset className="seg"><legend>{t('lang')}</legend>{(['az', 'en'] as const).map((q) => <button key={q} aria-pressed={s.lang === q} onClick={() => prefs({ lang: q })}>{q === 'az' ? 'Azərbaycanca' : 'English'}</button>)}</fieldset>;
  const Volume = <AudioSettings set={prefs} open={() => game.current?.board(true)} />;
  return <div className="app" data-phase={s.phase} data-touch={touch} ref={host}>
    {s.phase === 'unsupported' && <section className="wall"><h1>{t('no2')}</h1><p>{t('no2b')}</p></section>}
    {s.phase === 'boot' && <section className="wall">{s.error ? <><h1>{t('fail')}</h1><p>{s.error}</p><button className="go" onClick={() => void boot()}>{t('retry')}</button></> : <><h1 aria-label={t('title')}><Logo /></h1><p>{t('loading')}</p></>}</section>}
    {s.phase === 'menu' && s.garage && <Garage g={g} select={select} restyle={restyle} upgrade={upgrade} close={() => garage(false)} drive={() => void enter()} />}
    {s.phase === 'menu' && !s.garage && s.school && <School start={learn} close={() => s.set({ school: false })} />}
    {s.phase === 'menu' && !s.garage && s.highway && <Highway start={compete} close={() => s.set({ highway: false })} />}
    {s.phase === 'menu' && !s.garage && !s.school && !s.highway && <Home first={view.current} job={(m) => void enter(false, undefined, m)} journey={(q) => void enter(false, undefined, undefined, q)} work={(j) => void enter(false, undefined, undefined, undefined, j)} g={g} place={place} pick={setPlace} enter={(save, to) => void enter(save, to)} garage={() => garage(true)} touch={touch} options={<>{Time}{Sky}{Quality}<Gearbox set={prefs} />{Lang}{Volume}<HeroSet set={prefs} /></>} />}
    {s.phase === 'loading' && !s.benching && <VehicleLoading g={g} cancel={() => (s.lesson || s.race ? leave() : s.set({ phase: 'menu' }))} />}
    {s.phase === 'loading' && s.benching > 0 && <div className="load" role="status"><b>{t('loading')}</b><div><i style={{ width: Math.round(s.progress * 100) + '%' }} /></div></div>}
    {play && g && !s.map && <Hud g={g} touch={touch} />}
    {touch && s.phase === 'driving' && g && !s.map && <Touch g={g} />}
    {s.wheel && s.phase === 'driving' && g && !s.map && <Wheel g={g} />}
    {s.map && g && <MapView g={g} />}
    {s.phase === 'paused' && s.result && <Results again={() => learn(s.result!.id)} start={learn} list={leave} />}
    {s.phase === 'paused' && s.raceResult && <RaceResults again={() => compete(s.raceResult!.id)} start={compete} list={leave} />}
    {s.phase === 'paused' && s.jobDone && <MissionResult r={s.jobDone} again={(m) => void enter(false, undefined, m)} list={() => toMenu('missions')} on={() => game.current?.action('pause')} />}
    {s.phase === 'paused' && s.tripDone && <TripDone r={s.tripDone} list={() => toMenu('trip')} on={() => game.current?.action('pause')} />}
    {s.phase === 'paused' && s.workDone && !s.board && <JobDone r={s.workDone} next={() => s.set({ board: true })} on={() => game.current?.action('pause')} />}
    {s.phase === 'paused' && s.board && g && <Board g={g} take={(j) => g.takeJob(j)} close={() => g.action('pause')} />}
    {s.phase === 'paused' && !s.map && !s.jobDone && !s.tripDone && !s.workDone && !s.board && !s.result && !s.raceResult && <section className="pause" aria-label={t('paused')}><h1>{s.bench ? t('benchDone') : t('paused')}</h1>
      {s.bench && <BenchTable />}
      <div className="row"><button className="go" onClick={() => { s.set({ bench: null }); game.current?.pause(false); }}>{t('resume')}</button>{s.lesson ? <><button className="alt" id="restart-lesson" onClick={() => learn(s.lesson!.id)}>{told(s.lang, UI.again)}</button><button className="alt" id="leave-lesson" onClick={leave}>{told(s.lang, UI.leave)}</button></> : s.race ? <><button className="alt" id="restart-challenge" onClick={() => compete(s.race!.id)}>{told(s.lang, RACE.again)}</button><button className="alt" id="leave-challenge" onClick={leave}>{told(s.lang, RACE.leave)}</button></> : <button className="alt" onClick={() => toMenu()}>{t('menu')}</button>}</div>
      {!s.bench && s.run && g?.mission && <div className="row" id="m-pause"><button className="alt" id="m-restart" onClick={() => void enter(false, undefined, g.mission!.m)}>{t('mRestart')}</button><button className="alt" id="m-quit" onClick={() => { g.endMission('gaveUp'); g.pause(false); }}>{t('mQuit')}</button></div>}
      {!s.bench && g && !g.mission && !g.journey && !g.lesson && <div className="row" id="j-pause">{g.gig ? <button className="alt" id="j-quit" onClick={() => { g.gig!.end('gaveUp'); g.pause(false); }}>{t('jQuit')}</button> : <button className="alt" id="j-find" onClick={() => s.set({ board: true })}>{t('jFind')}</button>}</div>}
      {!s.bench && g?.journey && <QuitTrip quit={() => { g.quitTrip(); g.pause(false); }} />}
      {!s.bench && <><Gearbox set={prefs} />{!s.race && <>{Time}{Sky}</>}{!s.lesson && !s.race && Quality}{Lang}{Volume}{!s.lesson && !s.race && <HeroSet set={prefs} />}
        <fieldset className="seg"><legend>{t('auto')}</legend><button aria-pressed={s.auto} onClick={() => prefs({ auto: true })}>{t('on')}</button><button aria-pressed={!s.auto} onClick={() => prefs({ auto: false })}>{t('off')}</button></fieldset>
        <h2 className="keys-title">{t('keys')}</h2><Keys all />{!touch && <button className="alt" id="open-keys" onClick={() => s.set({ settings: true })}>{t('keySet')}</button>}{!s.lesson && !s.race && <button className="alt" id="bench" onClick={() => void game.current?.benchmark(60)}>{t('bench')} (60 s)</button>}</>}
    </section>}
    {s.sounds && g && <Soundboard set={prefs} close={() => g.board(false)} keys={() => { g.board(false, false); s.set({ settings: true }); }} />}
    {s.settings && (s.phase === 'menu' || s.phase === 'paused') && <ControlSettings set={prefs} close={() => s.set({ settings: false })} />}
    {s.perfOpen && <PerfPanel />}
    {s.ctxLost && <div className="note">{t('ctx')}</div>}{!s.online && !s.ctxLost && <div className="note">{t('net')}</div>}{s.toast && <div className="note ok">{t(s.toast).replace('#', keysFor(s.binds, 'station'))}{s.toast === 'found' && ': ' + (GOALS.find((q) => q.id === s.found)?.[s.lang] ?? '')}{s.toast === 'arrive' && s.bonus > 0 && <> +<Coins n={s.bonus} /></>}</div>}
  </div>;
}
/** The first seconds of a drive show the short list; the pause menu shows all. */
export function Keys({ all = false }: { all?: boolean }) {
  const t = useT(), b = useStore((s) => s.binds), manual = useStore((s) => s.manual), list: [Action[], Key, 1?][] = [[['gas', 'left', 'brake', 'right'], 'kDrive'], ...(manual ? [[['gearUp', 'gearDown'], 'gearbox'] as [Action[], Key]] : [[['brake'], 'kBack'] as [Action[], Key]]), [['hand'], 'kHand'], [['lights'], 'aLights'], [['high'], 'aHigh', 1], [['indL', 'indR'], 'aInd'], [['hazard'], 'aHazard'], [['wipers'], 'aWipers', 1], [['horn'], 'kHorn'], [['neutral'], 'aNeutral', 1], [['gearbox'], 'aGearbox', 1], [['camera'], 'kCam'], [['reset'], 'kReset'], [['map'], 'kMap'], [['time'], 'kTime', 1], [['weather'], 'kWeather', 1], [['use'], 'kUse'], [['run'], 'aRun', 1], [['emote'], 'aEmote', 1], [['station'], 'kFuel'], [['autopilot'], 'kAuto', 1], [['sounds'], 'aBoard'], [['meme1', 'meme2', 'meme3', 'meme4'], 'quickS', 1], [['perf'], 'kPerf', 1]];
  return <dl className="keys">{list.filter((q) => all || !q[2]).map(([a, d]) => <div key={d}><dt>{keysFor(b, ...a)}</dt><dd>{t(d)}</dd></div>)}<div><dt>Esc</dt><dd>{t('kPause')}</dd></div>{all && <div><dt>↔</dt><dd>{t('kLook')}</dd></div>}</dl>;
}
export const dist = (m: number) => (m >= 9950 ? Math.round(m / 1000) + ' km' : m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.max(0, Math.round(m / 10) * 10) + ' m');
export const dur = (s: number, t: (k: Key) => string) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} ${t('min')}` : `${Math.floor(m / 60)} ${t('h')} ${m % 60} ${t('min')}`; };
export const SKY = { wet: 'M12 3v2M5.6 5.6L7 7M18.4 5.6L17 7M7.5 11a4.5 4.5 0 0 1 9 0M3 15h18M5 19h6M14 19h5M9 22h7', sunny: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M19.8 4.2l-2.1 2.1M6.3 17.7l-2.1 2.1', cloudy: 'M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 17 18z', rain: 'M7 14a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 17 14zM8 17l-1 4M12.5 17l-1 4M17 17l-1 4', fog: 'M3 7h18M5 11h14M3 15h18M6 19h12', snow: 'M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5' };
function SkyIcon({ k, label }: { k: keyof typeof SKY; label: string }) { return <svg className="sky" id="sky" data-sky={k} viewBox="0 0 24 24" role="img" aria-label={label}><title>{label}</title><path d={SKY[k]} /></svg>; }
function Purse() { return <Coins n={useStore((s) => s.career.coins)} id="purse" />; }
/** The hour of a running clock is kept apart from the settings, because it changes all the time. */
async function savedClock(p: Prefs) { const c = cleanClock(p.clock, p.time), h = c.len ? await kvGet<number>('hour') : undefined; return cleanClock({ at: h ?? c.at, len: c.len }); }
function TimeSet({ set }: { set: (c: Partial<ClockSet>) => void }) {
  const t = useT(), len = useStore((s) => s.clock.len), h = useStore((s) => Math.floor(s.hud.hour * 12) / 12), now = phaseOf(h), min = (n: number) => (n === 0 ? t('clockOff') : n < 60 ? `${n} ${t('min')}` : `${n / 60} ${t('hoursN')}`);
  return <fieldset className="seg time"><legend>{t('time')}</legend>{PHASES.map((q) => <button key={q} data-time={q} aria-pressed={now === q} onClick={() => set({ at: HOUR[q] })}>{t(q)}</button>)}
    <label><span>{t('hourOf')} <b>{hhmm(h)}</b></span><input id="hour" type="range" min={0} max={23.75} step={0.25} value={h} onChange={(e) => set({ at: +e.target.value })} /></label>
    <p>{t('dayLen')}</p>{LENGTHS.map((n) => <button key={n} data-len={n} aria-pressed={len === n} onClick={() => set({ at: useStore.getState().hud.hour, len: n })}>{min(n)}</button>)}</fieldset>;
}
function Hud({ g, touch }: { g: Game; touch: boolean }) {
  const school = useStore((s) => !!s.lesson), race = useStore((s) => !!s.race), foot = useStore((s) => !!s.foot), lesson = school || race, h = useStore((s) => s.hud), /** close to a parking bay the lines on the ground say more than directions */ bay = useStore((s) => !!s.run?.bay), b = useStore((s) => s.benching), ap = useStore((s) => s.autopilot), t = useT(), v = Math.round(h.speed), over = h.limit > 0 && v > h.limit + 5, lang = useStore((s) => s.lang), binds = useStore((s) => s.binds), [help, setHelp] = useState(true);
  useEffect(() => { const i = setTimeout(() => setHelp(false), 9000); return () => clearTimeout(i); }, []); const C = 2 * Math.PI * 54 * 0.75;
  return <div className="hud">
    {h.hasRoute && !b && !bay && <div className="sign" id="guide">{h.routing || !h.step ? <div><b>{t('rerouting')}</b></div> : <><TurnIcon s={h.step} />
      <div><b>{dist(h.turnIn)}</b><span>{say(lang, h.step)}</span>{h.then && <span className="then">{t('then')} <TurnIcon s={h.then} /></span>}<small>{dist(h.left)}, {dur(h.eta, t)}{ap ? ' · ' + keysFor(binds, 'autopilot') : ''}</small></div></>}</div>}
    {b > 0 && <div className="sign"><div><b>{t('benchRun')}</b><small>{Math.round(b * 100)}%</small></div></div>}
    {!b && <MissionHud />}{!b && <TripHud />}{!b && <JobHud />}{!b && !lesson && <LawHud />}{!b && !lesson && <TicketCard />}<MiniMap g={g} />{!b && <div className="purse"><SkyIcon k={h.sky} label={t(h.sky)} /><Purse /><time id="clock">{hhmm(h.hour)}</time></div>}
    <div className="street">{h.drift ? <b>{t('drift')}</b> : h.street || (h.offroad && !bay ? t('offroad') : '')}</div>
    {!foot && <div className="gauge" role="img" aria-label={`${v} km/h`}><svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="54" strokeDasharray={`${C} 999`} /><circle className={over ? 'v over' : 'v'} cx="64" cy="64" r="54" strokeDasharray={`${Math.min(1, v / 240) * C} 999`} /><circle className="rpm" cx="64" cy="64" r="46" strokeDasharray={`${h.rpm * 2 * Math.PI * 46 * 0.75} 999`} data-red={h.rpm > 0.93} /></svg><strong>{v}</strong><span>km/h <b id="gear" data-n={h.gear === 'N'}>{h.gear}</b></span>{h.limit > 0 && <em>{h.limit}</em>}</div>}{foot && !b && <FootHud g={g} touch={touch} />}
    {school && <LessonHud touch={touch} />}{race && <RaceHud touch={touch} />}
    {!b && !foot && <Dash g={g} touch={touch} />}
    {!b && !lesson && !foot && <Tank g={g} />}{!b && !lesson && !foot && <ServicePanel g={g} />}
    {help && !b && !lesson && !foot && <div className="help"><Keys /></div>}
  </div>;
}
function PerfPanel() { const p = useStore((s) => s.perf), q = useStore((s) => s.profile), c = useStore((s) => s.caps); if (!p) return null; const r: [string, string][] = [['FPS', p.fps.toFixed(0)], ['Frame', p.ms.toFixed(1) + ' ms'], ['95th pct', p.p95.toFixed(1) + ' ms'], ['Draw calls', String(p.calls)], ['Triangles', (p.tris / 1000).toFixed(0) + 'k'], ['Render', `${p.w}x${p.h} (${Math.round(p.scale * 100)}%)`], ['Chunks', `${p.chunks} + ${p.pending}`], ['Packs', `${p.misses} net, ${p.hits} cached`], ['Textures', p.tex.toFixed(1) + ' MB est.'], ['Geometry', p.geo.toFixed(1) + ' MB'], ['JS heap', p.heap ? p.heap.toFixed(0) + ' MB' : 'n/a'], ['Traffic', String(p.traffic)], ['Profile', q]]; return <aside className="perf" id="perf"><dl>{r.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl><small>{c?.renderer}</small></aside>; }
function BenchTable() { const b = useStore((s) => s.bench)!, t = useT(), [ok, setOk] = useState(false); const r: [string, string][] = [['FPS', String(b.fps)], ['1% low', b.low1 + ' FPS'], ['95th / 99th pct', `${b.p95} / ${b.p99} ms`], ['Worst frame', b.worst + ' ms'], ['CPU per frame', `${b.jsAvg} ms, 95th ${b.js95} ms`], ['Distance', b.km + ' km'], ['Draw calls', String(b.calls)], ['Triangles', (b.tris / 1000).toFixed(0) + 'k'], ['JS heap', `${b.heapStart} → ${b.heapEnd} MB`], ['Chunks built', String(b.chunksBuilt)], ['Render', b.res + ', ' + b.profile], ['GPU', b.renderer]]; return <><dl className="bench" id="bench-result">{r.map(([a, c]) => <div key={a}><dt>{a}</dt><dd>{c}</dd></div>)}</dl><button className="alt" onClick={() => void navigator.clipboard.writeText(JSON.stringify(b, null, 1)).then(() => setOk(true)).catch(() => {})}>{t(ok ? 'copied' : 'copy')}</button></>; }
