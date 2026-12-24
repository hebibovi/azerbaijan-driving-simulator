/** What a player can change on a car. The lists drive the garage, the 3D model and the check of saved data; a new option is one line here. */
import { DEFAULT_PLATE, plateError } from './plate';
import { type Vehicle, type VehicleId, VEHICLES } from './registry';

type Name = readonly [az: string, en: string];
export interface Option { id: string; name: Name }
/** `color` null keeps what the model came with; `shine` is how much it mirrors, 0..1. */
export interface Swatch extends Option { color: number | null; shine: number }

export const PAINTS: readonly { color: number; name: Name }[] = [
  { color: 0xc2c5c7, name: ['Gümüşü', 'Silver'] }, { color: 0xe8e8e4, name: ['Ağ', 'White'] }, { color: 0x15181c, name: ['Qara', 'Black'] }, { color: 0x3a3f45, name: ['Qrafit', 'Graphite'] }, { color: 0xa3161d, name: ['Qırmızı', 'Red'] }, { color: 0x24406b, name: ['Tünd göy', 'Dark blue'] },
  { color: 0x1f4a36, name: ['Tünd yaşıl', 'Dark green'] }, { color: 0x5d6a4a, name: ['Zeytuni', 'Olive'] }, { color: 0x5b2a6e, name: ['Bənövşəyi', 'Purple'] }, { color: 0xc9691c, name: ['Narıncı', 'Orange'] }, { color: 0xd3a91e, name: ['Sarı', 'Yellow'] }, { color: 0x1c6f78, name: ['Firuzəyi', 'Teal'] },
];
/** `original` is the wheel of the car's own model; the others are generated once and shared. */
export const WHEELS = [
  { id: 'original', name: ['Orijinal', 'Original'] }, { id: 'five', name: ['5 dişli', '5-spoke'] }, { id: 'multi', name: ['Çox dişli', 'Multi-spoke'] }, { id: 'aero', name: ['Aero', 'Aero'] }, { id: 'steel', name: ['Polad', 'Steel'] },
] as const satisfies readonly Option[];
export type WheelStyle = (typeof WHEELS)[number]['id'];
export const RIMS = [
  { id: 'original', name: ['Orijinal', 'Original'], color: null, shine: 0 }, { id: 'silver', name: ['Gümüşü', 'Silver'], color: 0xc9ced3, shine: 0.6 }, { id: 'graphite', name: ['Qrafit', 'Graphite'], color: 0x3a3e43, shine: 0.5 }, { id: 'black', name: ['Qara', 'Black'], color: 0x0c0d0f, shine: 0.6 },
  { id: 'bronze', name: ['Bürünc', 'Bronze'], color: 0x8a6238, shine: 0.45 }, { id: 'white', name: ['Ağ', 'White'], color: 0xe8e9e7, shine: 0.25 }, { id: 'red', name: ['Qırmızı', 'Red'], color: 0xa3161d, shine: 0.35 },
] as const satisfies readonly Swatch[];
export const INTERIORS = [
  { id: 'black', name: ['Qara', 'Black'], color: 0x1d1f22, shine: 0 }, { id: 'grey', name: ['Boz', 'Grey'], color: 0x7b8085, shine: 0 }, { id: 'beige', name: ['Bej', 'Beige'], color: 0xc2a67f, shine: 0 }, { id: 'brown', name: ['Qəhvəyi', 'Brown'], color: 0x6b3d24, shine: 0 }, { id: 'red', name: ['Qırmızı', 'Red'], color: 0x96202a, shine: 0 }, { id: 'white', name: ['Ağ', 'White'], color: 0xe0ddd6, shine: 0 },
] as const satisfies readonly Swatch[];
/** `glow` is how bright the lamp shines by itself. */
export const LIGHTS = [
  { id: 'original', name: ['Orijinal', 'Original'], color: null, glow: 0 }, { id: 'white', name: ['Ağ LED', 'White LED'], color: 0xf3f8ff, glow: 1.5 }, { id: 'warm', name: ['Sarı halogen', 'Warm halogen'], color: 0xffb54a, glow: 1.3 }, { id: 'blue', name: ['Mavi ksenon', 'Blue xenon'], color: 0x6ea6ff, glow: 1.5 }, { id: 'smoked', name: ['Tünd', 'Smoked'], color: 0x15181b, glow: 0 },
] as const satisfies readonly (Option & { color: number | null; glow: number })[];

export interface Look { paint: number; wheels: WheelStyle; rim: (typeof RIMS)[number]['id']; /** window tint, 0 clear .. 1 black */ tint: number; interior: (typeof INTERIORS)[number]['id']; lights: (typeof LIGHTS)[number]['id']; /** registration, like 10-AZ-001 */ plate: string }
export type Looks = Partial<Record<VehicleId, Look>>;
export const defaultLook = (v: Pick<Vehicle, 'color'>): Look => ({ paint: v.color, wheels: 'original', rim: 'original', tint: 0.5, interior: 'black', lights: 'original', plate: DEFAULT_PLATE });
export const sameLook = (a: Look, b: Look) => (Object.keys(a) as (keyof Look)[]).every((k) => a[k] === b[k]);
/** Saved data may be old or damaged: every field that is not valid falls back on its own. */
export function cleanLook(v: Pick<Vehicle, 'color'>, raw: unknown): Look {
  const d = defaultLook(v), r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, pick = <T extends string>(list: readonly { id: T }[], x: unknown, or: T): T => list.find((o) => o.id === x)?.id ?? or;
  return { paint: Number.isInteger(r.paint) && (r.paint as number) >= 0 && (r.paint as number) <= 0xffffff ? (r.paint as number) : d.paint, wheels: pick(WHEELS, r.wheels, d.wheels), rim: pick(RIMS, r.rim, d.rim), tint: typeof r.tint === 'number' && r.tint >= 0 && r.tint <= 1 ? r.tint : d.tint, interior: pick(INTERIORS, r.interior, d.interior), lights: pick(LIGHTS, r.lights, d.lights), plate: plateError(r.plate) ? d.plate : (r.plate as string) };
}
/** The stored table for all cars; unknown cars are dropped. */
export const cleanLooks = (raw: unknown): Looks => { const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, out: Looks = {}; for (const v of VEHICLES) if (r[v.id]) out[v.id] = cleanLook(v, r[v.id]); return out; };
export const lookOf = (looks: Looks, v: Vehicle & { id: VehicleId }): Look => looks[v.id] ?? defaultLook(v);
