/** The highway challenges. Pure data: real stretches of Azerbaijani highways found with tools/find_highways.ts; tests/highway.test.ts checks every one against the map. */
export const TYPES = ['distance', 'time', 'speed', 'safe', 'endurance'] as const;
export type Type = (typeof TYPES)[number];
export const IDS = ['quba', 'ganja', 'airport', 'shamakhi', 'zigh', 'pirshagi', 'ring', 'bilgah', 'masalli', 'siyazan'] as const;
export type ChallengeId = (typeof IDS)[number];
export interface Challenge {
  id: ChallengeId; type: Type; /** middle of the right-hand lane, and the heading */ start: [number, number, number]; via: [number, number][]; /** length of the way as the game's navigation measures it */ metres: number; /** the highest limit on the way, km/h */ limit: number;
  /** the clock runs out after this many seconds */ sec: number; /** time: seconds for full points */ par?: number; /** distance: metres to cover */ target?: number; /** speed: km/h to keep */ hold?: number; /** endurance: number of checkpoints, the finish is the last */ gates?: number;
  /** the same traffic for everybody, on every graphics setting */ seed: number; traffic: number; /** time of day */ hour: number;
}
export const CHALLENGES: Challenge[] = [
  { id: 'airport', type: 'time', start: [16662.5, -4878.5, -2.175], via: [[7909, -4474]], metres: 9397.9, limit: 100, sec: 600, par: 385, seed: 1, traffic: 6, hour: 10 },
  { id: 'shamakhi', type: 'time', start: [-26110.2, -9814.4, 1.864], via: [[-17375, -7038]], metres: 9228, limit: 90, sec: 640, par: 410, seed: 1, traffic: 6, hour: 11 },
  { id: 'zigh', type: 'speed', start: [19119.5, 813.5, -2.101], via: [[11101, 4550]], metres: 9353.2, limit: 120, sec: 600, hold: 90, seed: 1, traffic: 3, hour: 9.5 },
  { id: 'pirshagi', type: 'speed', start: [4705.7, -7792.2, -0.106], via: [[3415, -16217]], metres: 9620, limit: 90, sec: 700, hold: 70, seed: 1, traffic: 3, hour: 14 },
  { id: 'ring', type: 'safe', start: [-5432.5, 1304.1, 3.102], via: [[-7013, 10359]], metres: 10012.7, limit: 90, sec: 800, seed: 1, traffic: 6, hour: 12 },
  { id: 'bilgah', type: 'safe', start: [6344.6, -18085.4, 1.221], via: [[16536, -20967]], metres: 11337.9, limit: 90, sec: 900, seed: 1, traffic: 6, hour: 15 },
  { id: 'quba', type: 'distance', start: [-21206.8, -17975.6, -1.02], via: [[-29367, -31445]], metres: 16246.3, limit: 90, sec: 600, target: 13500, seed: 1, traffic: 6, hour: 10.5 },
  { id: 'ganja', type: 'distance', start: [-300227.8, -24759.4, 2.629], via: [[-274594, -31213]], metres: 30658.5, limit: 90, sec: 1200, target: 27000, seed: 1, traffic: 6, hour: 13 },
  { id: 'masalli', type: 'endurance', start: [-96388.6, 152273.8, -0.708], via: [[-96690, 119645]], metres: 37913.6, limit: 110, sec: 2400, gates: 8, seed: 1, traffic: 6, hour: 9 },
  { id: 'siyazan', type: 'endurance', start: [-58144, -78107.1, -0.379], via: [[-92209, -115602]], metres: 52730.3, limit: 110, sec: 3300, gates: 10, seed: 1, traffic: 6, hour: 9 },
];
export const challengeOf = (id: ChallengeId) => CHALLENGES.find((c) => c.id === id)!;
/** Seconds by which checkpoint k (from 1) has to be reached: three quarters of the limit on average, and half a minute to get going. */
export const gateTime = (c: Challenge, k: number) => 30 + (c.metres * k) / c.gates! / ((c.limit * 0.75) / 3.6);
