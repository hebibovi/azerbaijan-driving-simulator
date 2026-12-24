/** Cars the player can choose. `file` is the mesh in public/data/cars; engine is m/s² from standstill, top is m/s. */
import type { RealKind } from './carModel';
export interface CarChoice { id: string; name: string; file: RealKind; engine: number; top: number; color: number }
export const GARAGE = [
  { id: 'e60', name: 'BMW E60', file: 'e60', engine: 7.2, top: 55, color: 0xc2c5c7 },
  { id: 'gt63', name: 'Mercedes-AMG GT 63', file: 'gt63', engine: 8.8, top: 62, color: 0x3a3f45 },
  { id: 'm4', name: 'BMW M4 Competition', file: 'm4', engine: 8.9, top: 69, color: 0x1f4a36 },
  { id: 'm340', name: 'BMW M340i', file: 'm340', engine: 8, top: 62, color: 0x24406b },
  { id: 'e30', name: 'BMW E30', file: 'e30', engine: 5.6, top: 54, color: 0xa3161d },
  { id: 'sls', name: 'Mercedes SLS AMG', file: 'sls', engine: 9, top: 76, color: 0xc2c5c7 },
  { id: 'rs6', name: 'Audi RS6 Avant', file: 'rs6', engine: 9, top: 69, color: 0x3a3f45 },
  { id: 'supra', name: 'Toyota Supra', file: 'supra', engine: 8.2, top: 69, color: 0xc7a11e },
  { id: 'r34', name: 'Nissan GT-R R34', file: 'r34', engine: 8, top: 69, color: 0x24406b },
  { id: 'lfa', name: 'Lexus LFA', file: 'lfa', engine: 9.1, top: 78, color: 0xe8e8e4 },
  { id: 'lc200', name: 'Toyota Land Cruiser 200', file: 'lc200-hi', engine: 5.2, top: 57, color: 0xe8e8e4 },
  { id: 'macan', name: 'Porsche Macan', file: 'macan-hi', engine: 7.4, top: 61, color: 0x5b2a6e },
  { id: 'eqs', name: 'Mercedes EQS', file: 'eqs', engine: 7.6, top: 54, color: 0x15181c },
  { id: 'modelx', name: 'Tesla Model X', file: 'modelx', engine: 8.4, top: 57, color: 0xe4e6e6 },
  { id: 'veloster', name: 'Hyundai Veloster', file: 'veloster-hi', engine: 5.6, top: 52, color: 0xa3161d },
  { id: 'q3', name: 'Audi Q3 Sportback', file: 'q3-hi', engine: 5.8, top: 53, color: 0x24406b },
  { id: 'lada', name: 'LADA 2107', file: 'lada-hi', engine: 4, top: 42, color: 0xe8e4da },
] as const satisfies readonly CarChoice[];
export type CarId = (typeof GARAGE)[number]['id'];
export const PAINTS = [0xc2c5c7, 0xe8e8e4, 0x15181c, 0x3a3f45, 0xa3161d, 0x24406b, 0x1f4a36, 0x5b2a6e, 0xc7a11e];
/** An id from storage may be unknown after an update; fall back to the first car. */
export const carOf = (id: string | undefined): CarChoice => GARAGE.find((c) => c.id === id) ?? GARAGE[0];
