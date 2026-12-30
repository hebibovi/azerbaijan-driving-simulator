/** The player's choice for the sounds of the movements. */
export interface MemeSet { on: boolean; /** 0..1 */ vol: number }
export const MEME: MemeSet = { on: true, vol: 0.6 };
export function cleanMeme(raw: unknown): MemeSet { const r = (raw ?? {}) as Partial<MemeSet>; return { on: r.on !== false, vol: typeof r.vol === 'number' && Number.isFinite(r.vol) ? Math.min(1, Math.max(0, r.vol)) : MEME.vol }; }
