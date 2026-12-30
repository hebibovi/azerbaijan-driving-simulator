/** Every vehicle the player can own. Adding one here is all it takes: the garage, the loader and the physics read this list. */
import type { ModelRef } from './carModel';
import { SPEC, type Tune } from './physics';

export const CATEGORIES = ['sedan', 'suv', 'hatchback', 'sports', 'offroad'] as const;
export type Category = (typeof CATEGORIES)[number];
export type FuelType = 'ai92' | 'ai95' | 'electric';
export interface Vehicle {
  id: string; name: string; category: Category;
  /** km/h, what the car reaches in this game on a level road; a unit test keeps it equal to what `handling` gives */ maxSpeed: number;
  /** seconds from 0 to 100 km/h, in this game, tested the same way */ zeroTo100: number;
  /** kerb weight, kg */ mass: number;
  /** tank or battery size */ fuel: { capacity: number; unit: 'L' | 'kWh'; type: FuelType };
  /** what the physics uses */ handling: Tune;
  /** a mesh in public/data/cars, or a body the game builds itself */ model: ModelRef;
  /** default paint */ color: number;
}
export const VEHICLES = [
  { id: 'e60', name: 'BMW E60', category: 'sedan', maxSpeed: 157, zeroTo100: 5, mass: 1505, fuel: { capacity: 70, unit: 'L', type: 'ai95' }, handling: SPEC, model: 'e60', color: 0xc2c5c7 },
  { id: 'gt63', name: 'Mercedes-AMG GT 63', category: 'sports', maxSpeed: 176, zeroTo100: 3.9, mass: 2025, fuel: { capacity: 80, unit: 'L', type: 'ai95' }, handling: { engine: 8.8, top: 62, brake: 13.3, grip: 10.6, maxSteer: 0.6, offroad: 0 }, model: 'gt63', color: 0x3a3f45 },
  { id: 'm4', name: 'BMW M4 Competition', category: 'sports', maxSpeed: 189, zeroTo100: 3.8, mass: 1725, fuel: { capacity: 59, unit: 'L', type: 'ai95' }, handling: { engine: 8.9, top: 69, brake: 13.4, grip: 10.6, maxSteer: 0.6, offroad: 0 }, model: 'm4', color: 0x1f4a36 },
  { id: 'm340', name: 'BMW M340i', category: 'sedan', maxSpeed: 173, zeroTo100: 4.3, mass: 1670, fuel: { capacity: 59, unit: 'L', type: 'ai95' }, handling: { engine: 8, top: 62, brake: 12.6, grip: 10, maxSteer: 0.6, offroad: 0 }, model: 'm340', color: 0x24406b },
  { id: 'e30', name: 'BMW E30', category: 'sedan', maxSpeed: 147, zeroTo100: 6.7, mass: 1200, fuel: { capacity: 55, unit: 'L', type: 'ai92' }, handling: { engine: 5.6, top: 54, brake: 10.8, grip: 9, maxSteer: 0.62, offroad: 0.1 }, model: 'e30', color: 0xa3161d },
  { id: 'sls', name: 'Mercedes SLS AMG', category: 'sports', maxSpeed: 200, zeroTo100: 3.7, mass: 1620, fuel: { capacity: 85, unit: 'L', type: 'ai95' }, handling: { engine: 9, top: 76, brake: 13.4, grip: 10.7, maxSteer: 0.58, offroad: 0 }, model: 'sls', color: 0xc2c5c7 },
  { id: 'rs6', name: 'Audi RS6 Avant', category: 'sports', maxSpeed: 189, zeroTo100: 3.7, mass: 2075, fuel: { capacity: 73, unit: 'L', type: 'ai95' }, handling: { engine: 9, top: 69, brake: 13.2, grip: 10.5, maxSteer: 0.6, offroad: 0.15 }, model: 'rs6', color: 0x3a3f45 },
  { id: 'supra', name: 'Toyota Supra', category: 'sports', maxSpeed: 185, zeroTo100: 4.1, mass: 1495, fuel: { capacity: 52, unit: 'L', type: 'ai95' }, handling: { engine: 8.2, top: 69, brake: 13.1, grip: 10.4, maxSteer: 0.61, offroad: 0 }, model: 'supra', color: 0xd3a91e },
  { id: 'r34', name: 'Nissan GT-R R34', category: 'sports', maxSpeed: 184, zeroTo100: 4.2, mass: 1560, fuel: { capacity: 65, unit: 'L', type: 'ai95' }, handling: { engine: 8, top: 69, brake: 12.6, grip: 10.4, maxSteer: 0.6, offroad: 0 }, model: 'r34', color: 0x24406b },
  { id: 'lfa', name: 'Lexus LFA', category: 'sports', maxSpeed: 203, zeroTo100: 3.6, mass: 1480, fuel: { capacity: 73, unit: 'L', type: 'ai95' }, handling: { engine: 9.1, top: 78, brake: 13.4, grip: 10.8, maxSteer: 0.58, offroad: 0 }, model: 'lfa', color: 0xe8e8e4 },
  { id: 'lc200', name: 'Toyota Land Cruiser 200', category: 'offroad', maxSpeed: 150, zeroTo100: 7.1, mass: 2640, fuel: { capacity: 93, unit: 'L', type: 'ai95' }, handling: { engine: 5.2, top: 57, brake: 10.6, grip: 8.5, maxSteer: 0.62, offroad: 0.9 }, model: 'lc200-hi', color: 0xe8e8e4 },
  { id: 'macan', name: 'Porsche Macan', category: 'suv', maxSpeed: 168, zeroTo100: 4.7, mass: 1845, fuel: { capacity: 65, unit: 'L', type: 'ai95' }, handling: { engine: 7.4, top: 61, brake: 12.4, grip: 9.8, maxSteer: 0.6, offroad: 0.35 }, model: 'macan-hi', color: 0x5b2a6e },
  { id: 'eqs', name: 'Mercedes EQS', category: 'sedan', maxSpeed: 156, zeroTo100: 4.8, mass: 2480, fuel: { capacity: 107.8, unit: 'kWh', type: 'electric' }, handling: { engine: 7.6, top: 54, brake: 11.8, grip: 9.4, maxSteer: 0.66, offroad: 0 }, model: 'eqs', color: 0x15181c },
  { id: 'modelx', name: 'Tesla Model X', category: 'suv', maxSpeed: 165, zeroTo100: 4.2, mass: 2352, fuel: { capacity: 100, unit: 'kWh', type: 'electric' }, handling: { engine: 8.4, top: 57, brake: 11.8, grip: 9.2, maxSteer: 0.58, offroad: 0.3 }, model: 'modelx', color: 0xe4e6e6 },
  { id: 'veloster', name: 'Hyundai Veloster', category: 'hatchback', maxSpeed: 144, zeroTo100: 6.8, mass: 1215, fuel: { capacity: 50, unit: 'L', type: 'ai92' }, handling: { engine: 5.6, top: 52, brake: 11.4, grip: 9.5, maxSteer: 0.63, offroad: 0 }, model: 'veloster-hi', color: 0xa3161d },
  { id: 'q3', name: 'Audi Q3 Sportback', category: 'suv', maxSpeed: 147, zeroTo100: 6.5, mass: 1460, fuel: { capacity: 58, unit: 'L', type: 'ai95' }, handling: { engine: 5.8, top: 53, brake: 11.7, grip: 9.2, maxSteer: 0.6, offroad: 0.4 }, model: 'q3-hi', color: 0x24406b },
  { id: 'lada', name: 'LADA 2107', category: 'sedan', maxSpeed: 117, zeroTo100: 11.7, mass: 1030, fuel: { capacity: 39, unit: 'L', type: 'ai92' }, handling: { engine: 4, top: 42, brake: 9.6, grip: 8.2, maxSteer: 0.6, offroad: 0.15 }, model: 'lada-hi', color: 0xe8e4da },
  { id: 'camry', name: 'Toyota Camry', category: 'sedan', maxSpeed: 152, zeroTo100: 6, mass: 1590, fuel: { capacity: 60, unit: 'L', type: 'ai92' }, handling: { engine: 6.1, top: 55, brake: 11.6, grip: 9.2, maxSteer: 0.61, offroad: 0.05 }, model: 'camry', color: 0xe8e8e4 },
  { id: 'shahdag', name: 'Şahdağ 4x4', category: 'offroad', maxSpeed: 126, zeroTo100: 8.5, mass: 1850, fuel: { capacity: 80, unit: 'L', type: 'ai92' }, handling: { engine: 5, top: 44, brake: 10.7, grip: 8.6, maxSteer: 0.64, offroad: 1 }, model: 'offroad', color: 0x5d6a4a },
] as const satisfies readonly Vehicle[];
export type VehicleId = (typeof VEHICLES)[number]['id'];
/** An id from storage may be unknown after an update; fall back to the first vehicle. */
export const vehicleOf = (id: string | undefined): Vehicle & { id: VehicleId } => VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];

/** Handling as 0..1 bars, scaled over the range from the weakest stock car to the best upgraded one. */
export const HANDLING = { grip: [7, 12.6], brake: [8, 17.6], maxSteer: [0.5, 0.72], offroad: [0, 1] } as const satisfies Partial<Record<keyof Tune, readonly [number, number]>>;
export const rating = (h: Tune, k: keyof typeof HANDLING) => Math.min(1, Math.max(0.04, (h[k] - HANDLING[k][0]) / (HANDLING[k][1] - HANDLING[k][0])));
