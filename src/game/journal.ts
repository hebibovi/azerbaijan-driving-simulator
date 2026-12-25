// What the player has done so far. Everything the menu shows about progress is worked out from this; only driving by hand counts.
export interface Goal { id: string; az: string; en: string; lon: number; lat: number; /** metres around it that count as being there */ r: number; /** by road from Baku Boulevard, measured on the game's own road network */ km: number; min: number }
/** City to city, all from Baku. */
export const TRIPS: Goal[] = [
  { id: 'qabala', az: 'Qəbələ', en: 'Gabala', lon: 47.8402, lat: 40.9753, r: 1500, km: 213, min: 179 },
  { id: 'shamakhi', az: 'Şamaxı', en: 'Shamakhi', lon: 48.6383, lat: 40.6341, r: 1500, km: 124, min: 101 },
  { id: 'quba', az: 'Quba', en: 'Guba', lon: 48.5142, lat: 41.3615, r: 1500, km: 175, min: 140 },
  { id: 'lankaran', az: 'Lənkəran', en: 'Lankaran', lon: 48.8539, lat: 38.7537, r: 1500, km: 241, min: 150 },
  { id: 'sheki', az: 'Şəki', en: 'Sheki', lon: 47.1803, lat: 41.2032, r: 1500, km: 295, min: 241 },
  { id: 'ganja', az: 'Gəncə', en: 'Ganja', lon: 46.3597, lat: 40.6798, r: 2000, km: 355, min: 276 },
];
export const SIGHTS: Goal[] = [
  { id: 'maiden', az: 'Qız qalası', en: 'Maiden Tower', lon: 49.8372, lat: 40.3661, r: 250, km: 0.8, min: 1 },
  { id: 'flame', az: 'Alov qüllələri', en: 'Flame Towers', lon: 49.8285, lat: 40.3578, r: 350, km: 2.5, min: 4 },
  { id: 'heydar', az: 'Heydər Əliyev Mərkəzi', en: 'Heydar Aliyev Center', lon: 49.8703, lat: 40.3938, r: 350, km: 5.4, min: 7 },
  { id: 'bibiheybat', az: 'Bibiheybət məscidi', en: 'Bibiheybat Mosque', lon: 49.8203, lat: 40.3087, r: 350, km: 8.9, min: 8 },
  { id: 'ramana', az: 'Ramana qalası', en: 'Ramana Tower', lon: 49.9811, lat: 40.4431, r: 350, km: 17.6, min: 18 },
  { id: 'yanardag', az: 'Yanardağ', en: 'Yanardag', lon: 49.8914, lat: 40.5019, r: 350, km: 19.9, min: 23 },
  { id: 'ateshgah', az: 'Atəşgah', en: 'Ateshgah', lon: 50.0085, lat: 40.4154, r: 350, km: 20.1, min: 20 },
  { id: 'mardakan', az: 'Mərdəkan qalası', en: 'Mardakan Castle', lon: 50.1405, lat: 40.4925, r: 350, km: 32.3, min: 26 },
  { id: 'gobustan', az: 'Qobustan qoruğu', en: 'Gobustan Reserve', lon: 49.3753, lat: 40.1114, r: 500, km: 61.5, min: 49 },
  { id: 'khan', az: 'Şəki Xan sarayı', en: 'Palace of Sheki Khans', lon: 47.1975, lat: 41.2045, r: 350, km: 297, min: 245 },
];
export const GOALS = [...TRIPS, ...SIGHTS];

/** `last`: where the latest drive ended, its metres and seconds. `top` in m/s. */
export interface Journal { name: string; m: number; s: number; top: number; drives: number; arrivals: number; seen: string[]; last: { x: number; z: number; m: number; s: number } | null }
export const newJournal = (): Journal => ({ name: '', m: 0, s: 0, top: 0, drives: 0, arrivals: 0, seen: [], last: null });
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
export const cleanName = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trimStart().slice(0, 16) : '');
export function cleanJournal(raw: unknown): Journal {
  if (!raw || typeof raw !== 'object') return newJournal(); const r = raw as Record<string, unknown>, l = r.last as Record<string, unknown> | null;
  return { name: cleanName(r.name), m: num(r.m), s: num(r.s), top: num(r.top), drives: Math.floor(num(r.drives)), arrivals: Math.floor(num(r.arrivals)), seen: Array.isArray(r.seen) ? [...new Set(r.seen as string[])].filter((id) => GOALS.some((g) => g.id === id)) : [],
    last: l && Number.isFinite(l.x) && Number.isFinite(l.z) ? { x: l.x as number, z: l.z as number, m: num(l.m), s: num(l.s) } : null };
}
/** Points: 10 a kilometre, 50 a destination reached, 100 a new place. */
export const XP = { km: 10, arrival: 50, place: 100 };
export const points = (j: Journal) => Math.floor((j.m / 1000) * XP.km) + j.arrivals * XP.arrival + j.seen.length * XP.place;
/** Points needed for level n: each level asks 100 more than the one before. */
export const need = (n: number) => 50 * n * (n - 1);
export function rank(j: Journal) { const p = points(j); let level = 1; while (p >= need(level + 1)) level++; const a = need(level), b = need(level + 1); return { level, p, left: b - p, share: (p - a) / (b - a) }; }
export const AWARDS = ['km1', 'km10', 'km100', 'km500', 'first', 'ten', 'trip', 'trips', 'five', 'sights'] as const;
export type Award = (typeof AWARDS)[number];
/** Done so far and how much is asked. */
export function progress(j: Journal, a: Award): [number, number] {
  const km = Math.floor(j.m / 100) / 10, of = (l: Goal[]) => l.filter((g) => j.seen.includes(g.id)).length, q: Record<Award, [number, number]> = { km1: [km, 1], km10: [km, 10], km100: [km, 100], km500: [km, 500], first: [j.arrivals, 1], ten: [j.arrivals, 10], trip: [of(TRIPS), 1], trips: [of(TRIPS), TRIPS.length], five: [of(SIGHTS), 5], sights: [of(SIGHTS), SIGHTS.length] };
  return [Math.min(...q[a]), q[a][1]];
}
