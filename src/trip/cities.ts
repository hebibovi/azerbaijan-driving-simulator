// The cities of the Road Trip. Each point lies on a main street in the centre; distances are never written down here, they come from the road network.
export const CITY_IDS = ['baku', 'sumqayit', 'ganja', 'qabala', 'shamakhi', 'quba', 'sheki', 'lankaran', 'qusar', 'ismayilli'] as const;
export type CityId = (typeof CITY_IDS)[number];
export interface City { id: CityId; az: string; en: string; lon: number; lat: number; /** metres around it that count as being in the city */ r: number }
export const CITIES: readonly City[] = [
  { id: 'baku', az: 'Bakı', en: 'Baku', lon: 49.8437, lat: 40.3706, r: 6000 },
  { id: 'sumqayit', az: 'Sumqayıt', en: 'Sumqayit', lon: 49.66841, lat: 40.58941, r: 2000 },
  { id: 'ganja', az: 'Gəncə', en: 'Ganja', lon: 46.3608, lat: 40.68166, r: 2000 },
  { id: 'qabala', az: 'Qəbələ', en: 'Gabala', lon: 47.84387, lat: 40.97537, r: 1500 },
  { id: 'shamakhi', az: 'Şamaxı', en: 'Shamakhi', lon: 48.63814, lat: 40.63449, r: 1500 },
  { id: 'quba', az: 'Quba', en: 'Guba', lon: 48.51468, lat: 41.36153, r: 1500 },
  { id: 'sheki', az: 'Şəki', en: 'Shaki', lon: 47.18116, lat: 41.2041, r: 1500 },
  { id: 'lankaran', az: 'Lənkəran', en: 'Lankaran', lon: 48.85478, lat: 38.75341, r: 1500 },
  { id: 'qusar', az: 'Qusar', en: 'Gusar', lon: 48.43327, lat: 41.42827, r: 1500 },
  { id: 'ismayilli', az: 'İsmayıllı', en: 'Ismayilli', lon: 48.1516, lat: 40.788, r: 1500 },
];
export const cityOf = (id: unknown) => CITIES.find((c) => c.id === id);
