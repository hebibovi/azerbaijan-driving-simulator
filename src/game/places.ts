// Start points (lon, lat); the car is snapped to the nearest real road.
export const PLACES: { id: string; az: string; en: string; lon: number; lat: number; min: number }[] = [
  { id: 'bulvar', az: 'Dənizkənarı bulvar', en: 'Baku Boulevard', lon: 49.8437, lat: 40.3706, min: 3 },
  { id: 'flame', az: 'Alov qüllələri', en: 'Flame Towers', lon: 49.8285, lat: 40.3578, min: 5 },
  { id: 'heydar', az: 'Heydər Əliyev Mərkəzi', en: 'Heydar Aliyev Center', lon: 49.8703, lat: 40.3938, min: 3 },
  { id: 'ganjlik', az: 'Gənclik', en: 'Ganjlik', lon: 49.8515, lat: 40.4005, min: 4 },
  { id: 'airport', az: 'Hava limanı', en: 'Baku Airport', lon: 50.0532, lat: 40.4537, min: 2 },
  { id: 'sumqayit', az: 'Sumqayıt', en: 'Sumqayit', lon: 49.6686, lat: 40.5897, min: 4 },
  { id: 'ganja', az: 'Gəncə', en: 'Ganja', lon: 46.3606, lat: 40.6828, min: 4 },
  { id: 'sheki', az: 'Şəki', en: 'Sheki', lon: 47.1706, lat: 41.1975, min: 5 },
];
