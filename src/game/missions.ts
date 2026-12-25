// City missions: what they ask, how a run is judged, and the history. No drawing and no game objects in here, so every rule can be tested alone.
// The target points lie on roads of the game's own OpenStreetMap network, next to real places; `place` is where that place really is (Wikipedia, GeoNames, Structurae, Sygic).
export type MissionType = 'reach' | 'delivery' | 'parking' | 'nocrash' | 'limit' | 'timed';
/** A point to drive to, in world metres. With `yaw` it is a parking bay, seen from the way in. */
export interface Stop { az: string; en: string; x: number; z: number; yaw?: number; place: { lon: number; lat: number } }
export interface Mission { id: string; type: MissionType; az: string; en: string; /** a start point from places.ts */ from: string; stops: Stop[]; /** by the game's own navigation, start to end */ km: number; min: number; /** for three stars */ coins: number; /** seconds: a hard limit for a timed mission, the time for three stars where time decides the stars */ time: number }
const P = { flame: { lon: 49.8262, lat: 40.3597 }, station: { lon: 49.85333, lat: 40.38306 }, heydar: { lon: 49.8669, lat: 40.3953 }, stadium: { lon: 49.9192, lat: 40.4299 }, carpet: { lon: 49.8353, lat: 40.3605 }, koroglu: { lon: 49.9178, lat: 40.4203 }, airport: { lon: 50.0467, lat: 40.4675 }, bahramov: { lon: 49.8524, lat: 40.3973 }, mosque: { lon: 49.8203, lat: 40.3087 } };
export const MISSIONS: Mission[] = [
  { id: 'flame', type: 'reach', az: 'Alov qüllələrinə qalx', en: 'Up to the Flame Towers', from: 'bulvar', km: 3, min: 4, coins: 600, time: 0, stops: [{ az: 'Alov qüllələri', en: 'Flame Towers', x: -2053, z: 4517, place: P.flame }] },
  { id: 'parcel', type: 'delivery', az: 'Vağzaldan bağlama', en: 'Parcel from the station', from: 'bulvar', km: 5.6, min: 8, coins: 1200, time: 0, stops: [{ az: 'Bakı dəmiryol vağzalı', en: 'Baku railway station', x: 161, z: 1884, place: P.station }, { az: 'Heydər Əliyev Mərkəzi', en: 'Heydar Aliyev Center', x: 1318, z: 447, place: P.heydar }] },
  { id: 'park', type: 'parking', az: 'Stadionda parkinq', en: 'Park at the stadium', from: 'stadium', km: 4.9, min: 7, coins: 1000, time: 0, stops: [{ az: 'Olimpiya stadionunun parkinqi', en: 'Olympic Stadium car park', x: 5707.74, z: -3315.25, yaw: 1.264, place: P.stadium }] },
  { id: 'clean', type: 'nocrash', az: 'Cızıqsız sürüş', en: 'Not a scratch', from: 'xetai', km: 5.1, min: 6, coins: 1300, time: 450, stops: [{ az: 'Xalça muzeyi', en: 'Carpet Museum', x: -1336, z: 4362, place: P.carpet }] },
  { id: 'calm', type: 'limit', az: 'Sürət həddində', en: 'Within the limit', from: 'heydar', km: 7.7, min: 11, coins: 1500, time: 0, stops: [{ az: 'Koroğlu', en: 'Koroglu', x: 5721, z: -2248, place: P.koroglu }] },
  { id: 'match', type: 'timed', az: 'Oyuna çatdır', en: 'Kick-off', from: 'may28', km: 3.5, min: 5, coins: 1000, time: 360, stops: [{ az: 'Tofiq Bəhramov stadionu', en: 'Tofiq Bahramov Stadium', x: 98, z: 414, place: P.bahramov }] },
  { id: 'flight', type: 'timed', az: 'Təyyarəyə çatdır', en: 'Catch the flight', from: 'koroglu', km: 15, min: 10, coins: 2400, time: 780, stops: [{ az: 'Hava limanının girişi', en: 'Airport entrance', x: 17171, z: -6255, place: P.airport }] },
  { id: 'seaside', type: 'reach', az: 'Sahil yolu ilə məscidə', en: 'Along the sea to the mosque', from: 'bulvar', km: 8.8, min: 8, coins: 1200, time: 0, stops: [{ az: 'Bibiheybət məscidi', en: 'Bibiheybat Mosque', x: -2543, z: 10174, place: P.mosque }] },
];
export const missionOf = (id: string | undefined) => MISSIONS.find((m) => m.id === id);

/** Ways a run can end without success. */
export type Fail = 'crash' | 'speeding' | 'late' | 'broken' | 'gaveUp';
/** One run in progress. Plain data: it is stored as it is, so a mission goes on after the page was closed. */
export interface Run { id: string; /** seconds since the car first moved */ t: number; /** which stop is next */ stop: number; m: number; /** knocks that counted */ hits: number; /** speed warnings */ warn: number; /** state of the parcel, 0..1 */ parcel: number; /** seconds the present condition (standing at a stop, driving too fast) has lasted */ hold: number; top: number }
export const newRun = (id: string): Run => ({ id, t: 0, stop: 0, m: 0, hits: 0, warn: 0, parcel: 1, hold: 0, top: 0 });
/** What the car does right now. `limit` in km/h, 0 when it is not known. */
export interface Sample { x: number; z: number; yaw: number; /** m/s */ speed: number; limit: number }
export interface Result { id: string; ok: boolean; why: Fail | ''; stars: number; coins: number; t: number; m: number; hits: number; warn: number; parcel: number; top: number; /** parking: metres from the middle and degrees askew */ off: number; skew: number; /** milliseconds since 1970 */ when: number }

/** R: within this many metres of a stop is there. KNOCK: slower touches (m/s) are not a collision. OVER: km/h above the limit that are let go, GRACE: and for how many seconds. */
export const RULES = { r: 14, knock: 1, over: 5, grace: 4, warnings: 3, hold: 1, /** time to move a little closer to the middle */ holdBay: 2, bay: { along: 0.8, across: 0.65, skew: 12 } };
/** Parking bay in world metres. */
export const BAY = { w: 2.5, l: 5 };
/** How far the car is from the middle of the bay, along and across, and how many degrees askew; forwards and backwards are both fine. */
export function parked(s: Pick<Stop, 'x' | 'z' | 'yaw'>, q: Pick<Sample, 'x' | 'z' | 'yaw'>) {
  const y = s.yaw ?? 0, dx = q.x - s.x, dz = q.z - s.z, e = Math.atan2(Math.sin(2 * (q.yaw - y)), Math.cos(2 * (q.yaw - y))) / 2;
  return { along: Math.abs(dx * Math.sin(y) - dz * Math.cos(y)), across: Math.abs(dx * Math.cos(y) + dz * Math.sin(y)), skew: (Math.abs(e) * 180) / Math.PI };
}
export const inBay = (p: ReturnType<typeof parked>) => p.along <= RULES.bay.along && p.across <= RULES.bay.across && p.skew <= RULES.bay.skew;
/** Has the player to stand still at this stop? */
export const mustStop = (m: Mission) => m.type === 'delivery' || m.type === 'parking';

/** Counts a knock; `v` in m/s. Several within a moment are one collision: the caller passes the seconds since the last one. */
export function knock(r: Run, m: Mission, v: number, since: number): Fail | '' {
  if (v < RULES.knock) return ''; if (m.type === 'delivery' && r.stop > 0) r.parcel = Math.max(0, r.parcel - Math.min(0.6, v * 0.03)); if (since > 0.8) r.hits++;
  return m.type === 'nocrash' ? 'crash' : r.parcel <= 0 ? 'broken' : '';
}
/** One step of the rules. 'stop' means that a stop on the way is done. */
export function step(r: Run, m: Mission, q: Sample, dt: number): 'go' | 'warn' | 'stop' | 'done' | Fail {
  const v = Math.abs(q.speed); if (r.t === 0 && v < 0.5) return 'go';   // the clock waits for the driver
  r.t += dt; r.m += v * dt; r.top = Math.max(r.top, v); if (m.type === 'timed' && r.t > m.time) return 'late';
  if (m.type === 'limit') { if (q.limit > 0 && v * 3.6 > q.limit + RULES.over) { r.hold += dt; if (r.hold >= RULES.grace) { r.hold = -2; r.warn++; return r.warn >= RULES.warnings ? 'speeding' : 'warn'; } } else r.hold = 0; }
  const s = m.stops[r.stop], there = s.yaw === undefined ? Math.hypot(q.x - s.x, q.z - s.z) < RULES.r : inBay(parked(s, q));
  if (mustStop(m)) { r.hold = there && v < 0.4 ? r.hold + dt : 0; if (r.hold < (s.yaw === undefined ? RULES.hold : RULES.holdBay)) return 'go'; r.hold = 0; } else if (!there) return 'go';
  if (r.stop < m.stops.length - 1) { r.stop++; return 'stop'; } return 'done';
}
/** One to three stars for a run that was finished. */
export function stars(r: Run, m: Mission, off = 0, skew = 0): number {
  const by = (a: boolean, b: boolean) => (a ? 3 : b ? 2 : 1);
  switch (m.type) {
    case 'reach': return Math.max(1, 3 - r.hits);
    case 'delivery': return by(r.parcel >= 0.95, r.parcel >= 0.7);
    case 'parking': return Math.max(1, by(off <= 0.35 && skew <= 4, off <= 0.6 && skew <= 8) - r.hits);
    case 'nocrash': return by(r.t <= m.time, r.t <= m.time * 1.4);
    case 'limit': return Math.max(1, 3 - r.warn);
    case 'timed': return by(r.t <= m.time * 0.8, r.t <= m.time * 0.92);
  }
}
/** Coins: 60, 80 or 100 percent by stars, and half of that when the mission was done before. */
export const reward = (m: Mission, n: number, again: boolean) => (n < 1 ? 0 : Math.round((m.coins * (0.4 + 0.2 * n) * (again ? 0.5 : 1)) / 10) * 10);

/** `best` holds stars and time of the best run, `n` how often it was finished. `now`: the run to carry on with, if there is one. */
export interface Missions { log: Result[]; best: Record<string, { stars: number; t: number; n: number }>; now: Run | null }
export const LOG = 40;
export const newMissions = (): Missions => ({ log: [], best: {}, now: null });
export function finish(all: Missions, r: Run, m: Mission, why: Fail | '', when: number, off = 0, skew = 0): { all: Missions; result: Result } {
  const ok = !why, n = ok ? stars(r, m, off, skew) : 0, b = all.best[m.id], result: Result = { id: m.id, ok, why, stars: n, coins: reward(m, n, !!b), t: r.t, m: r.m, hits: r.hits, warn: r.warn, parcel: r.parcel, top: r.top, off, skew, when };
  const best = !ok ? all.best : { ...all.best, [m.id]: !b ? { stars: n, t: r.t, n: 1 } : { ...(n > b.stars || (n === b.stars && r.t < b.t) ? { stars: n, t: r.t } : { stars: b.stars, t: b.t }), n: b.n + 1 } };
  return { all: { log: [result, ...all.log].slice(0, LOG), best, now: null }, result };
}
const num = (v: unknown, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(hi, v) : 0), FAILS: string[] = ['crash', 'speeding', 'late', 'broken', 'gaveUp'] satisfies Fail[];
/** Whatever storage gave back, made safe. */
export function cleanMissions(raw: unknown): Missions {
  const o = newMissions(); if (!raw || typeof raw !== 'object') return o; const q = raw as Record<string, unknown>, obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null);
  if (Array.isArray(q.log)) for (const e of q.log.slice(0, LOG)) { const l = obj(e); if (!l || !missionOf(l.id as string)) continue; const why = FAILS.includes(l.why as string) ? (l.why as Fail) : '', ok = l.ok === true && !why; if (!ok && !why) continue; o.log.push({ id: l.id as string, ok, why, stars: ok ? Math.max(1, Math.round(num(l.stars, 3))) : 0, coins: num(l.coins), t: num(l.t), m: num(l.m), hits: num(l.hits), warn: num(l.warn), parcel: num(l.parcel, 1), top: num(l.top), off: num(l.off), skew: num(l.skew), when: num(l.when) }); }
  const B = obj(q.best) ?? {}; for (const m of MISSIONS) { const b = obj(B[m.id]); if (b && num(b.stars) >= 1) o.best[m.id] = { stars: Math.round(num(b.stars, 3)), t: num(b.t), n: Math.max(1, Math.floor(num(b.n))) }; }
  const r = obj(q.now), m = r && missionOf(r.id as string); if (r && m) o.now = { id: m.id, t: num(r.t), stop: Math.floor(num(r.stop, m.stops.length - 1)), m: num(r.m), hits: Math.floor(num(r.hits)), warn: Math.floor(num(r.warn, RULES.warnings - 1)), parcel: r.parcel === undefined ? 1 : num(r.parcel, 1), hold: 0, top: num(r.top) };
  return o;
}
