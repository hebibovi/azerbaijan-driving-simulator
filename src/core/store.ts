import { type AudioPrefs, newAudio } from '../audio/settings';
import { create } from 'zustand';
import type { Caps, ProfileId } from './config';
import type { Lang } from './i18n';
import type { Looks } from '../vehicle/customization';
import type { VehicleId } from '../vehicle/registry';
import type { Fleet } from '../vehicle/service';
import { type Career, newCareer } from '../vehicle/upgrades';
import { type Binds, DEFAULTS } from '../game/bindings';
import type { Step } from '../nav/graph';
import { type Journal, newJournal } from '../game/journal';
import { type Done, type Jobs, newJobs, type Work } from '../jobs/jobs';
import { type Missions, newMissions, type Result as JobResult, type Run } from '../game/missions';
import { newTrips, type Trip, type TripResult, type Trips } from '../trip/trip';
import type { LessonId } from '../school/lessons';
import type { ParkState } from '../school/parking';
import type { Progress } from '../school/progress';
import type { Goal, Note, Result } from '../school/session';
import type { ClockSet } from '../world/daytime';
import type { Kind as Sky, WeatherMode } from '../world/weather';
import type { Outcome, Remark } from '../highway/attempt';
import type { ChallengeId } from '../highway/challenges';
import type { Records } from '../highway/records';
import type { Stage } from '../foot/board';
import type { Hero } from '../foot/figure';
import type { Emote } from '../foot/rig';
import type { Parked } from '../foot/yard';
import type { Bill, Caught } from '../police/law';
import type { PoliceView } from '../police/police';
/** The last fine: from a camera, or from the police who caught the player. */
export type Ticket = { n: number; paid: number } & ({ by: 'camera'; c: Caught } | { by: 'police'; b: Bill });
/** The player outside the car: what the E key would do here, with which car. */
export interface FootView { stage: Stage; prompt: '' | 'own' | 'load' | 'ask' | 'stop'; name: string; emote: Emote | null; speed: number }
/** The challenge being driven. count: seconds to the start; score: the most that can still be reached; gate: the next checkpoint, gateIn seconds are left for it. */
export interface RaceState { id: ChallengeId; count: number; seconds: number; metres: number; credit: number; score: number; kept: number; gate: number; gates: number; gateIn: number; mistakes: number; lost: boolean; note: Remark | null }
export type RaceResult = Outcome & { place: number; best: boolean; coins: number };
export type Toast = 'arrive' | 'water' | 'lowFuel' | 'noFuel' | 'repaired' | 'poor' | 'neutral' | 'noLesson' | 'found' | 'mWarn' | 'mLoaded' | 'mLeft' | 'byHand' | 'tripHand' | JobToast | 'jLeft' | 'sMissing' | 'sMuted' | 'sOff' | 'sLocked' | 'fNoCar' | 'fLoad' | 'fFail' | 'fTask' | 'fHalt' | 'fNoRoom' | 'fOutFirst' | 'pAway';
export type JobToast = 'jLoaded' | 'jHanded' | 'jBoarded' | 'jWorked';
/** How the order stands; `left` in metres, `doing` 0..1 of what has to be done at this stop. */
export interface WorkView extends Work { left: number; here: boolean; doing: number }
/** How the running mission stands; `left` in metres, `bay` only close to a parking bay. */
export interface RunView extends Run { left: number; bay: { off: number; skew: number; ok: boolean } | null }
export type Phase = 'boot' | 'unsupported' | 'menu' | 'loading' | 'driving' | 'paused';
export interface Hud { speed: number; /** time of day, 0..24 */ hour: number; gear: string; /** 0..1 */ rpm: number; lamps: { lights: boolean; high: boolean; left: boolean; right: boolean; hazard: boolean; wipers: number; brake: boolean }; street: string; limit: number; offroad: boolean; /** the next manoeuvre, metres to it, and the one after if it follows at once */ step: Step | null; turnIn: number; then: Step | null; /** a new route is being worked out */ routing: boolean; left: number; eta: number; hasRoute: boolean; drift: boolean; /** what is left in the tank, 0..1 and in litres or kWh */ fuel: number; fuelAmt: number; /** 0..1 */ cond: number; /** the station the car is stopped at, or -1 */ station: number; pumping: boolean; /** what the weather is here */ sky: Sky }
/** The lesson being driven; step is the only goal that counts now, or -1. */
export interface LessonState { id: LessonId; score: number; goals: Goal[]; step: number; park: { state: ParkState; reverse: boolean } | null; note: Note | null }
export interface Perf { fps: number; ms: number; p95: number; calls: number; tris: number; scale: number; w: number; h: number; chunks: number; pending: number; heap: number; tex: number; geo: number; hits: number; misses: number; traffic: number }
export interface Bench { when: string; profile: ProfileId; renderer: string; seconds: number; km: number; fps: number; p95: number; jsAvg: number; js95: number; texMB: number; geoMB: number; p99: number; worst: number; low1: number; calls: number; tris: number; heapStart: number; heapEnd: number; chunksBuilt: number; res: string }
interface S {
  phase: Phase; caps: Caps | null; profile: ProfileId; auto: boolean; lang: Lang; progress: number; error: string; map: boolean; settings: boolean; perfOpen: boolean; mute: boolean; audio: AudioPrefs; /** the sound board is open */ sounds: boolean; online: boolean; ctxLost: boolean; hud: Hud; perf: Perf | null; bench: Bench | null; benching: number; navStage: number; hasSave: boolean; autopilot: boolean; toast: '' | Toast; /** fuel and wear of every car driven so far */ svc: Fleet; binds: Binds; /** manual gearbox */ manual: boolean; clock: ClockSet; weather: WeatherMode; car: VehicleId; looks: Looks; career: Career; /** coins of the last arrival bonus */ bonus: number; garage: boolean; log: Journal; /** the place found last */ found: string; trips: Trips; /** the road trip on the way */ trip: Trip | null; /** arrived: what the results screen shows */ tripDone: TripResult | null; missions: Missions; run: RunView | null; /** what the results screen shows */ jobDone: JobResult | null; jobs: Jobs; work: WorkView | null; /** what the results screen of a job shows */ workDone: Done | null; /** the job board is open on the road */ board: boolean;
  /** the list of lessons is open */ school: boolean; lesson: LessonState | null; result: Result | null; /** best results per lesson */ learned: Progress;
  /** the list of highway challenges is open */ highway: boolean; race: RaceState | null; raceResult: RaceResult | null; records: Records;
  /** null in the driver's seat */ foot: FootView | null; /** the wheel of movements is open */ wheel: boolean; hero: Hero; /** people react to the player */ reacts: boolean; /** the player's cars that stand somewhere, without the one in use */ yard: Parked[];
  /** the police after the player */ police: PoliceView | null; /** the speed camera ahead: metres, and whether the car is too fast for it */ radar: { d: number; limit: number; over: boolean } | null; ticket: Ticket | null;
  set: (p: Partial<S>) => void;
}
export const useStore = create<S>((set) => ({
  phase: 'boot', caps: null, profile: 'low', auto: true, lang: 'en', progress: 0, error: '', map: false, settings: false, perfOpen: false, mute: false, audio: newAudio(), sounds: false, online: true, ctxLost: false,
  hud: { speed: 0, gear: 'D1', rpm: 0, lamps: { lights: false, high: false, left: false, right: false, hazard: false, wipers: 0, brake: false }, street: '', limit: 0, offroad: false, step: null, turnIn: 0, then: null, routing: false, left: 0, eta: 0, hasRoute: false, drift: false, fuel: 1, fuelAmt: 0, cond: 1, station: -1, pumping: false, hour: 9, sky: 'sunny' }, perf: null, bench: null, benching: 0, navStage: 0, hasSave: false, autopilot: false, toast: '', binds: DEFAULTS, manual: false, clock: { at: 9, len: 24 }, weather: 'auto', car: 'e60', looks: {}, career: newCareer(), bonus: 0, garage: false, svc: {}, school: false, lesson: null, result: null, learned: {}, highway: false, race: null, raceResult: null, records: {}, foot: null, wheel: false, hero: 'roach', reacts: true, yard: [], log: newJournal(), found: '', trips: newTrips(), trip: null, tripDone: null, missions: newMissions(), run: null, jobDone: null, jobs: newJobs(), work: null, workDone: null, board: false, police: null, radar: null, ticket: null,
  set: (p) => set(p),
}));
