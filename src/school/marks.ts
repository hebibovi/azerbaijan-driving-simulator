/** What the examiner can notice. Pure data: a new rule needs a line here, its text in text.ts and a check in examiner.ts or parking.ts. */
export type Weight = 'minor' | 'major' | 'critical';
export const FAULTS = {
  crash: 'critical', red: 'critical', water: 'critical',
  bump: 'major', post: 'major', nostop: 'major', noyield: 'major', speeding: 'major', wrongside: 'major', oneway: 'major', offroad: 'major', drift: 'major', reset: 'major',
  speed: 'minor', yellow: 'minor', nosignal: 'minor', laneSignal: 'minor', turnLane: 'minor', fastTurn: 'minor', fastGive: 'minor', straddle: 'minor', close: 'minor', harsh: 'minor', dark: 'minor', crooked: 'minor', overline: 'minor', shuffle: 'minor',
} as const satisfies Record<string, Weight>;
export type Fault = keyof typeof FAULTS;
/** Points taken off. A critical mistake also ends the lesson, as in a real driving test. */
export const COST: Record<Weight, number> = { minor: 5, major: 15, critical: 40 };
/** Things done right; the goals of a lesson count them. `keep` and `clean` are metres. */
export const DEEDS = ['light', 'waited', 'stop', 'give', 'right', 'left', 'laneL', 'laneR', 'keep', 'zone', 'clean', 'bay', 'finish'] as const;
export type Deed = (typeof DEEDS)[number];
export interface Judge { fault(id: Fault): void; deed(id: Deed, n: number): void }
