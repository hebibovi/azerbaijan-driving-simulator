// World frame: metres, x east, z south, y up. Must match tools/gis/common.py.
const R = 6378137, LAT0 = 40.4, LON0 = 49.85, D = Math.PI / 180;
const K = Math.cos(LAT0 * D), M0 = Math.log(Math.tan(Math.PI / 4 + (LAT0 * D) / 2));
export const CHUNK = 500;
export const SEA = -28;
export function toWorld(lon: number, lat: number): [number, number] {
  return [(lon - LON0) * D * R * K, -(Math.log(Math.tan(Math.PI / 4 + (lat * D) / 2)) - M0) * R * K];
}
export function toLonLat(x: number, z: number): [number, number] {
  return [x / (R * K) / D + LON0, (2 * Math.atan(Math.exp(-z / (R * K) + M0)) - Math.PI / 2) / D];
}
export const chunkKey = (cx: number, cz: number) => cx + ',' + cz;

// Road classes: motorway..service. Must match ROAD / ROAD_W in tools/gis/common.py.
export const ROAD_W: [number, number][] = [[14, 11], [14, 10.5], [13, 10], [10.5, 8], [8.5, 7], [7, 6], [6.5, 5.5], [5.5, 5], [4.5, 4]];
export const roadWidth = (cls: number, oneway: boolean, link: boolean) => (link ? 5.5 : ROAD_W[cls][oneway ? 1 : 0]);
/** total painted lanes */
export const roadLanes = (cls: number, oneway: boolean, link: boolean) =>
  link || cls > 6 ? 1 : oneway ? (cls <= 2 ? 3 : cls <= 4 ? 2 : 1) : cls <= 2 ? 4 : 2;
/** Offset to the right of travel (Azerbaijan drives on the right) for lane k (0 = kerb side). */
export function laneOffset(cls: number, oneway: boolean, link: boolean, k = 0) {
  const w = roadWidth(cls, oneway, link), n = roadLanes(cls, oneway, link);
  if (n === 1) return oneway ? 0 : w * 0.22;
  const lw = w / n;
  return w / 2 - lw * (k + 0.5);
}
