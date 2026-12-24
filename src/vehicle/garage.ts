/** Cars the player can choose. `file` is the mesh in public/data/cars; engine is m/s² from standstill, top is m/s. */
import type { RealKind } from './carModel';
export interface CarChoice { id: string; name: string; file: RealKind; engine: number; top: number; color: number }
export const GARAGE = [
  { id: 'e60', name: 'BMW E60', file: 'e60', engine: 7.2, top: 55, color: 0xc2c5c7 },
  { id: 'gt63', name: 'Mercedes-AMG GT 63', file: 'gt63', engine: 8.8, top: 62, color: 0x3a3f45 },
  { id: 'eqs', name: 'Mercedes EQS', file: 'eqs', engine: 7.6, top: 54, color: 0x15181c },
  { id: 'modelx', name: 'Tesla Model X', file: 'modelx', engine: 8.4, top: 57, color: 0xe4e6e6 },
  { id: 'veloster', name: 'Hyundai Veloster', file: 'veloster-hi', engine: 5.6, top: 52, color: 0xa3161d },
  { id: 'q3', name: 'Audi Q3 Sportback', file: 'q3-hi', engine: 5.8, top: 53, color: 0x24406b },
  { id: 'lada', name: 'LADA 2107', file: 'lada-hi', engine: 4, top: 42, color: 0xe8e4da },
] as const satisfies readonly CarChoice[];
export type CarId = (typeof GARAGE)[number]['id'];
export const PAINTS = [0xc2c5c7, 0xe8e8e4, 0x15181c, 0x3a3f45, 0xa3161d, 0x24406b, 0x1f4a36, 0x5b2a6e];
/** An id from storage may be unknown after an update; fall back to the first car. */
export const carOf = (id: string | undefined): CarChoice => GARAGE.find((c) => c.id === id) ?? GARAGE[0];
