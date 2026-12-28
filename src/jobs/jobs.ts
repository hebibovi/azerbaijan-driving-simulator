// Everyday jobs around Baku: fetch this, bring it there, drive someone, repair something. Offers never run out; every rule here is pure and tested alone.
import SITES, { KM, SEC } from './siteData';

export type TradeId = 'courier' | 'food' | 'cargo' | 'taxi' | 'repair' | 'round' | 'med';
type Kind = 'depot' | 'market' | 'build' | 'food' | 'site' | 'hospital' | 'school' | 'uni' | 'base' | 'city';
export interface Site { id: string; kind: Kind; az: string; en: string; /** on the road */ x: number; z: number; /** the verge beside it */ px: number; pz: number }
export const PLACES: Site[] = SITES.map(([id, kind, az, en, x, z, px, pz]) => ({ id, kind: kind as Kind, az, en, x, z, px, pz }));
const AT = new Map(PLACES.map((p, i) => [p.id, i])), N = PLACES.length, cell = (s: string, a: string, b: string) => parseInt(s.substr((AT.get(a)! * N + AT.get(b)!) * 2, 2), 36);
export const siteOf = (id: string) => PLACES[AT.get(id) ?? -1] as Site | undefined;
/** Metres and seconds by the game's own navigation between two places. */
export const way = (a: string, b: string) => ({ m: cell(KM, a, b) * 100, s: cell(SEC, a, b) * 10 });

/** take: load goods, drop: hand them over, board and leave: a passenger, work: get out and do it, back: return what was taken along. */
export type Act = 'take' | 'drop' | 'board' | 'leave' | 'work' | 'back';
export interface Stop { at: string; act: Act }
interface Item { az: string; en: string; /** how much a knock hurts; 1 is a normal parcel */ soft: number; /** places that have it; without a list all of the trade do */ only?: string[] }
interface Trade { id: TradeId; az: string; en: string; /** pay per kilometre against a parcel */ pay: number; /** time allowed against the planned time */ ease: number; /** share of the pay a late job loses at most */ late: number; from: Kind[]; to: Kind[]; stops: number; items: Item[] }
const I = (az: string, en: string, soft = 1, ...only: string[]): Item => ({ az, en, soft, ...(only.length && { only }) });
const MARKETS = ['sadarak', 'bina', 'buzovna', 'mardakanm'], DEPOTS = ['logbaku', 'logabs', 'bilrail', 'customs'];
export const TRADES: Trade[] = [
  { id: 'courier', az: 'Kuryer', en: 'Courier', pay: 1, ease: 1.7, late: 0.3, from: ['city', 'uni', 'depot', 'base'], to: ['city', 'uni', 'base', 'hospital', 'school'], stops: 1, items: [I('Sənəd zərfi', 'Envelope of documents', 0.3), I('Bağlama', 'Parcel'), I('Noutbuk', 'Laptop', 1.5), I('Kitab qutusu', 'Box of books', 0.5), I('Çini qab dəsti', 'China dinner set', 2)] },
  { id: 'food', az: 'Yemək və ərzaq', en: 'Food delivery', pay: 1.1, ease: 1.45, late: 0.6, from: ['market', 'food'], to: ['school', 'hospital', 'uni', 'city'], stops: 1, items: [I('İsti nahar', 'Hot lunches', 1, ...MARKETS), I('Un kisələri', 'Bags of flour', 0.5, 'flour'), I('Tort', 'Cake', 2.2, ...MARKETS), I('Meyvə qutuları', 'Crates of fruit', 1.2, ...MARKETS, 'agro'), I('Yumurta', 'Eggs', 2, 'poultry')] },
  { id: 'cargo', az: 'Yük daşıma', en: 'Haulage', pay: 1.35, ease: 1.9, late: 0.25, from: ['build', 'depot'], to: ['site'], stops: 1, items: [I('Kərpic', 'Bricks', 0.6, 'brick', 'qobubrick'), I('Beton bloklar', 'Concrete blocks', 0.5, 'concrete'), I('Pəncərə şüşəsi', 'Window glass', 2.2, 'dernegul', 'stone', 'customs'), I('Kafel', 'Tiles', 1.6, 'dernegul', 'stone', 'customs'), I('Boya', 'Paint', 1, 'dernegul', 'stone'), I('Taxta', 'Timber', 0.5, 'timber', 'stone'), I('Alət qutuları', 'Tool boxes', 0.6, ...DEPOTS)] },
  { id: 'taxi', az: 'Sərnişin daşıma', en: 'Passengers', pay: 1.15, ease: 1.6, late: 0.4, from: ['city', 'uni', 'hospital', 'market'], to: ['city', 'uni', 'hospital'], stops: 1, items: [I('Sərnişin', 'Passenger', 1.3), I('Tələbə', 'Student'), I('Turist', 'Tourist', 1.2), I('Yaşlı sərnişin', 'Elderly passenger', 1.8)] },
  { id: 'repair', az: 'Usta', en: 'Repairs', pay: 1.2, ease: 1.8, late: 0.3, from: ['base'], to: ['school', 'hospital', 'uni', 'market', 'city'], stops: 1, items: [I('Kondisioneri quraşdır', 'Fit an air conditioner', 1.4), I('Generatoru təmir et', 'Repair a generator'), I('Lifti yoxla', 'Check a lift', 0.6), I('İşıqları dəyiş', 'Replace the lights', 1.4)] },
  { id: 'round', az: 'Çox ünvanlı', en: 'Delivery round', pay: 1.2, ease: 1.8, late: 0.3, from: ['depot', 'market'], to: ['school', 'uni'], stops: 3, items: [I('Dərsliklər', 'School books', 0.5, ...DEPOTS), I('Yeməkxana üçün ərzaq', 'Canteen supplies', 1, ...MARKETS), I('Su balonları', 'Water bottles', 0.8), I('Poçt', 'Post', 0.4, ...DEPOTS)] },
  { id: 'med', az: 'Tibbi çatdırılma', en: 'Medical courier', pay: 1.5, ease: 1.25, late: 0.8, from: ['hospital'], to: ['hospital'], stops: 1, items: [I('Dərman', 'Medicine'), I('Qan nümunələri', 'Blood samples', 1.8), I('Tibbi avadanlıq', 'Medical equipment', 1.6)] },
];
export const tradeOf = (id: string) => TRADES.find((t) => t.id === id);
/** An order as it is offered. `m` and `time`: metres and seconds allowed from the first stop to the last. */
export interface Job { id: number; trade: TradeId; item: number; stops: Stop[]; m: number; time: number; pay: number }
export const itemOf = (j: Pick<Job, 'trade' | 'item'>) => tradeOf(j.trade)!.items[j.item];
/** Seconds of standing still that each act takes. */
export const HOLD: Record<Act, number> = { take: 3, drop: 3, board: 4, leave: 4, work: 12, back: 3 };
/** ends of a job: metres between stops */ const NEAR = 1500, FAR = 15000;
const BASE = 200, PER_KM = 130, STOP = 80;

/** Small seeded generator: the same number always gives the same order. */
const rng = (n: number) => { let a = (n * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** The order with this number, or null when the draw fits nowhere. `x`, `z`: orders begin near the driver when there are any. */
export function make(id: number, trade: TradeId, x: number, z: number): Job | null {
  const T = tradeOf(trade)!, r = rng(id * 8 + TRADES.indexOf(T)), pick = <V>(a: V[]) => a[Math.floor(r() * a.length)];
  const near = PLACES.filter((p) => T.from.includes(p.kind)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 5), from = pick(near), item = T.items.indexOf(pick(T.items.filter((q) => !q.only || q.only.includes(from.id))));
  const ok = (a: string, q: Site, used: string[]) => { if (!T.to.includes(q.kind) || used.includes(q.id)) return false; const w = way(a, q.id).m; return w >= NEAR && w <= (trade === 'repair' ? FAR / 2 : FAR); };
  const stops: Stop[] = [{ at: from.id, act: trade === 'taxi' ? 'board' : 'take' }]; let at = from.id, m = 0, s = 0, hold = 0;
  const on = (q: string, act: Act) => { const w = way(at, q); m += w.m; s += w.s; hold += HOLD[act]; stops.push({ at: q, act }); at = q; };
  for (let k = 0; k < T.stops; k++) { let all = PLACES.filter((q) => ok(at, q, stops.map((v) => v.at))); if (!all.length) return null; if (T.stops > 1) all = all.sort((a, b) => way(at, a.id).m - way(at, b.id).m).slice(0, 5); on(pick(all).id, trade === 'taxi' ? 'leave' : trade === 'repair' ? 'work' : 'drop'); }
  if (trade === 'repair') on(from.id, 'back');
  return { id, trade, item, stops, m, time: Math.ceil((s * T.ease + 40 * (stops.length - 1) + hold) / 10) * 10, pay: Math.round((BASE + (m / 1000) * PER_KM * T.pay + STOP * (stops.length - 2)) / 10) * 10 };
}
/** What is on the board: one order of every trade, those that begin nearest first. */
export const offers = (n: number, x: number, z: number): Job[] => TRADES.map((t) => make(n, t.id, x, z)).filter((j): j is Job => !!j).sort((a, b) => away(a, x, z) - away(b, x, z));
export const away = (j: Job, x: number, z: number) => { const s = siteOf(j.stops[0].at)!; return Math.hypot(s.x - x, s.z - z); };

/** The order being worked on. Plain data, stored as it is. `t` runs from the first load on: the way there is free. */
export interface Work { job: Job; stop: number; t: number; m: number; /** state of the goods, or how the passenger feels, 0..1 */ state: number; hits: number; /** seconds stood at this stop */ hold: number }
export const newWork = (job: Job): Work => ({ job, stop: 0, t: 0, m: 0, state: 1, hits: 0, hold: 0 });
/** Within this many metres of the stop, and slower than this (m/s), one is there. */
export const HERE = 14, STILL = 0.4, /** m/s: softer touches do no harm */ KNOCK = 1, /** m/s²: more than this shakes a passenger or something fragile */ ROUGH = 5.5;
/** Something is in the car now that can come to harm. */
export const loaded = (w: Work) => w.stop > 0 && w.job.stops[w.stop].act !== 'back';
export const isThere = (w: Work, x: number, z: number) => { const s = siteOf(w.job.stops[w.stop].at)!; return Math.hypot(s.x - x, s.z - z) < HERE; };
/** One step. `pull`: how hard the car brakes, speeds up or corners, m/s². 'stop': one stop is done; 'done': the last one is. */
export function step(w: Work, q: { x: number; z: number; speed: number; pull: number }, dt: number): 'go' | 'stop' | 'done' {
  const v = Math.abs(q.speed); if (w.stop > 0) { w.t += dt; w.m += v * dt; }
  if (loaded(w) && q.pull > ROUGH && v > 2) w.state = Math.max(0.3, w.state - Math.min(10, q.pull - ROUGH) * 0.02 * itemOf(w.job).soft * dt);
  if (!isThere(w, q.x, q.z) || v >= STILL) { w.hold = 0; return 'go'; }
  w.hold += dt; if (w.hold < HOLD[w.job.stops[w.stop].act]) return 'go';
  w.hold = 0; if (w.stop === w.job.stops.length - 1) return 'done'; w.stop++; return 'stop';
}
/** A knock of `v` m/s, `since` seconds after the last one. True when nothing is left to deliver. */
export function knock(w: Work, v: number, since: number) { if (v < KNOCK) return false; if (since > 0.8 && w.stop > 0) w.hits++; if (loaded(w)) w.state = Math.max(0, w.state - Math.min(0.6, v * 0.03 * itemOf(w.job).soft)); return w.state <= 0; }

/** Jobs done in a trade raise its grade, and the grade raises the pay: 5% a step. */
export const GRADES = [0, 2, 5, 10, 18, 30];
export const grade = (n: number) => { let g = 0; while (g < GRADES.length - 1 && n >= GRADES[g + 1]) g++; return g; };
export const paid = (j: Job, n: number) => Math.round((j.pay * (1 + 0.05 * grade(n))) / 10) * 10;
/** 0..1 of the time: 1 in time, falling to 0 when it took twice as long. */
export const punctual = (w: Work) => Math.max(0, Math.min(1, 2 - w.t / w.job.time));
export function stars(w: Work) { const p = punctual(w); return w.state >= 0.9 && p >= 1 ? 3 : w.state >= 0.65 && p >= 0.7 ? 2 : 1; }
/** Pay for a finished order: damage and lateness cost, a perfect one gets a tenth on top. */
export const wage = (w: Work, n: number) => { const s = stars(w); return Math.round((paid(w.job, n) * (0.4 + 0.6 * w.state) * (1 - tradeOf(w.job.trade)!.late * (1 - punctual(w))) * (s === 3 ? 1.1 : 1)) / 10) * 10; };

export interface Done { trade: TradeId; item: number; to: string; ok: boolean; why: '' | 'broken' | 'gaveUp'; stars: number; coins: number; t: number; time: number; m: number; hits: number; state: number; /** the grade that was reached with it, or 0 */ up: number; when: number }
/** `n`: number of the orders on the board; it moves on with every order. */
export interface Jobs { n: number; done: Partial<Record<TradeId, number>>; log: Done[]; now: Work | null; earned: number }
export const newJobs = (): Jobs => ({ n: 1, done: {}, log: [], now: null, earned: 0 });
export const LOG = 40;
export function finish(all: Jobs, w: Work, why: Done['why'], when: number): { all: Jobs; result: Done } {
  const { job } = w, n = all.done[job.trade] ?? 0, ok = !why, coins = ok ? wage(w, n) : 0, up = ok && grade(n + 1) > grade(n) ? grade(n + 1) : 0;
  const result: Done = { trade: job.trade, item: job.item, to: job.stops[job.stops.length - (job.trade === 'repair' ? 2 : 1)].at, ok, why, stars: ok ? stars(w) : 0, coins, t: w.t, time: job.time, m: w.m, hits: w.hits, state: w.state, up, when };
  return { all: { n: all.n + 1, done: ok ? { ...all.done, [job.trade]: n + 1 } : all.done, log: [result, ...all.log].slice(0, LOG), now: null, earned: all.earned + coins }, result };
}
const num = (v: unknown, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(hi, v) : 0), obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null);
/** Whatever storage gave back, made safe. The order itself is checked stop by stop and its pay worked out anew. */
export function cleanJobs(raw: unknown): Jobs {
  const o = newJobs(), q = obj(raw); if (!q) return o; o.n = Math.max(1, Math.floor(num(q.n, 1e9))); o.earned = num(q.earned); const D = obj(q.done) ?? {}; for (const t of TRADES) { const k = Math.floor(num(D[t.id], 1e6)); if (k) o.done[t.id] = k; }
  if (Array.isArray(q.log)) for (const e of q.log.slice(0, LOG)) { const l = obj(e), T = l && tradeOf(l.trade as string); if (!l || !T || !siteOf(l.to as string)) continue; const why = l.why === 'broken' || l.why === 'gaveUp' ? l.why : '', ok = l.ok === true && !why; if (!ok && !why) continue; o.log.push({ trade: T.id, item: Math.floor(num(l.item, T.items.length - 1)), to: l.to as string, ok, why, stars: ok ? Math.max(1, Math.round(num(l.stars, 3))) : 0, coins: num(l.coins), t: num(l.t), time: num(l.time), m: num(l.m), hits: num(l.hits), state: num(l.state, 1), up: num(l.up, 5), when: num(l.when) }); }
  const w = obj(q.now), j = w && obj(w.job), T = j && tradeOf(j.trade as string), S = j && Array.isArray(j.stops) ? j.stops.map(obj) : [];
  if (w && j && T && S.length === (T.id === 'repair' ? 3 : T.stops + 1) && S.every((s) => s && siteOf(s.at as string) && typeof s.act === 'string' && s.act in HOLD) && num(j.time) && num(j.m)) {
    const m = num(j.m, 1e5); o.now = { job: { id: Math.floor(num(j.id, 1e9)), trade: T.id, item: Math.floor(num(j.item, T.items.length - 1)), stops: S.map((s) => ({ at: s!.at as string, act: s!.act as Act })), m, time: num(j.time), pay: Math.min(num(j.pay), Math.round((BASE + (m / 1000) * PER_KM * T.pay + STOP * (S.length - 2)) / 10) * 10) }, stop: Math.floor(num(w.stop, S.length - 1)), t: num(w.t), m: num(w.m), state: w.state === undefined ? 1 : num(w.state, 1), hits: Math.floor(num(w.hits)), hold: 0 };
  }
  return o;
}
