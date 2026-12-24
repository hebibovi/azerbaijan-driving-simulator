/** Every vehicle the player can own. Adding one here is all it takes: the garage, the loader and the physics read this list. */
import type { ModelRef } from './carModel';
import { SPEC, type Tune } from './physics';

export const CATEGORIES = ['sedan', 'suv', 'hatchback', 'sports', 'offroad'] as const;
export type Category = (typeof CATEGORIES)[number];
export interface Vehicle {
  id: string; name: string; category: Category;
  /** km/h, what the car reaches in this game on a level road; a unit test keeps it equal to what `handling` gives */ maxSpeed: number;
  /** seconds from 0 to 100 km/h, in this game, tested the same way */ zeroTo100: number;
  /** kerb weight, kg */ mass: number;
  /** tank or battery size */ fuel: { capacity: number; unit: 'L' | 'kWh' };
  /** what the physics uses */ handling: Tune;
  /** a mesh in public/data/cars, or a body the game builds itself */ model: ModelRef;
  /** default paint */ color: number;
}
export const VEHICLES = [
  { id: 'e60', name: 'BMW E60', category: 'sedan', maxSpeed: 157, zeroTo100: 4.9, mass: 1505, fuel: { capacity: 70, unit: 'L' }, handling: SPEC, model: 'e60', color: 0xc2c5c7 },
  { id: 'gt63', name: 'Mercedes-AMG GT 63', category: 'sports', maxSpeed: 176, zeroTo100: 3.8, mass: 2025, fuel: { capacity: 80, unit: 'L' }, handling: { engine: 8.8, top: 62, brake: 11.6, grip: 10.6, maxSteer: 0.6, offroad: 0 }, model: 'gt63', color: 0x3a3f45 },
  { id: 'eqs', name: 'Mercedes EQS', category: 'sedan', maxSpeed: 156, zeroTo100: 4.7, mass: 2480, fuel: { capacity: 107.8, unit: 'kWh' }, handling: { engine: 7.6, top: 54, brake: 10.3, grip: 9.4, maxSteer: 0.66, offroad: 0 }, model: 'eqs', color: 0x15181c },
  { id: 'modelx', name: 'Tesla Model X', category: 'suv', maxSpeed: 165, zeroTo100: 4.1, mass: 2352, fuel: { capacity: 100, unit: 'kWh' }, handling: { engine: 8.4, top: 57, brake: 10.3, grip: 9.2, maxSteer: 0.58, offroad: 0.3 }, model: 'modelx', color: 0xe4e6e6 },
  { id: 'veloster', name: 'Hyundai Veloster', category: 'hatchback', maxSpeed: 144, zeroTo100: 6.7, mass: 1215, fuel: { capacity: 50, unit: 'L' }, handling: { engine: 5.6, top: 52, brake: 10, grip: 9.5, maxSteer: 0.63, offroad: 0 }, model: 'veloster-hi', color: 0xa3161d },
  { id: 'q3', name: 'Audi Q3 Sportback', category: 'suv', maxSpeed: 147, zeroTo100: 6.4, mass: 1460, fuel: { capacity: 58, unit: 'L' }, handling: { engine: 5.8, top: 53, brake: 10.2, grip: 9.2, maxSteer: 0.6, offroad: 0.4 }, model: 'q3-hi', color: 0x24406b },
  { id: 'lada', name: 'LADA 2107', category: 'sedan', maxSpeed: 117, zeroTo100: 11.6, mass: 1030, fuel: { capacity: 39, unit: 'L' }, handling: { engine: 4, top: 42, brake: 8.4, grip: 8.2, maxSteer: 0.6, offroad: 0.15 }, model: 'lada-hi', color: 0xe8e4da },
  { id: 'shahdag', name: 'Şahdağ 4x4', category: 'offroad', maxSpeed: 126, zeroTo100: 8.4, mass: 1850, fuel: { capacity: 80, unit: 'L' }, handling: { engine: 5, top: 44, brake: 9.4, grip: 8.6, maxSteer: 0.64, offroad: 1 }, model: 'offroad', color: 0x5d6a4a },
] as const satisfies readonly Vehicle[];
export type VehicleId = (typeof VEHICLES)[number]['id'];
export const PAINTS = [0xc2c5c7, 0xe8e8e4, 0x15181c, 0x3a3f45, 0xa3161d, 0x24406b, 0x5d6a4a, 0x5b2a6e];
/** An id from storage may be unknown after an update; fall back to the first vehicle. */
export const vehicleOf = (id: string | undefined): Vehicle & { id: VehicleId } => VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];

/** Handling as 0..1 bars, scaled over the range the registry covers. */
export const HANDLING = { grip: [7, 11], brake: [7, 12], maxSteer: [0.5, 0.68], offroad: [0, 1] } as const satisfies Partial<Record<keyof Tune, readonly [number, number]>>;
export const rating = (v: Vehicle, k: keyof typeof HANDLING) => Math.min(1, Math.max(0.04, (v.handling[k] - HANDLING[k][0]) / (HANDLING[k][1] - HANDLING[k][0])));
