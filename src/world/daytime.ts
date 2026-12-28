import * as THREE from 'three';
import { SUN } from './mesher';
import { SNOW_LINE } from './weather';

// ---------------------------------------------------------------- the clock (pure)
export const PHASES = ['sunrise', 'morning', 'afternoon', 'sunset', 'night'] as const;
export type Phase = (typeof PHASES)[number];
/** The hour a phase button goes to. */
export const HOUR: Record<Phase, number> = { sunrise: 6.6, morning: 9, afternoon: 14.5, sunset: 18.75, night: 23 };
/** Hour at which each phase begins. */
const FROM: [number, Phase][] = [[5.4, 'sunrise'], [7.6, 'morning'], [12, 'afternoon'], [17.7, 'sunset'], [20, 'night']];
export const phaseOf = (h: number): Phase => { let p: Phase = 'night'; for (const [a, q] of FROM) if (h >= a) p = q; return p; };
/** Real minutes that a whole day may take; 0 stops the clock. */
export const LENGTHS = [0, 12, 24, 60, 1440] as const;
export interface ClockSet { /** hour to start from or to stay at */ at: number; /** minutes per day, one of LENGTHS */ len: number }
export const wrap = (h: number) => ((h % 24) + 24) % 24;
/** The hour after `sec` real seconds. Depends on elapsed time only, so any number of frames in between gives the same result. */
export const advance = (h: number, sec: number, len: number) => (len > 0 ? wrap(h + (sec * 24) / (len * 60)) : h);
/** One step of the quick change to another hour, the short way round. */
export function glide(h: number, to: number, sec: number) { const d = wrap(to - h + 12) - 12, m = sec * 7; return Math.abs(d) <= m ? to : wrap(h + Math.sign(d) * m); }
export const hhmm = (h: number) => { const m = Math.floor(wrap(h) * 60 + 1e-6) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
/** Saved settings; `old` is the setting of earlier versions (day, sunset, night, cycle). */
export function cleanClock(c: unknown, old?: unknown): ClockSet {
  const q = (c ?? {}) as Partial<ClockSet>; if (typeof q.at === 'number' && Number.isFinite(q.at) && (LENGTHS as readonly number[]).includes(q.len as number)) return { at: wrap(q.at), len: q.len! };
  return old === 'day' ? { at: HOUR.afternoon, len: 0 } : old === 'sunset' || old === 'night' ? { at: HOUR[old], len: 0 } : { at: HOUR.morning, len: 24 };
}

// ---------------------------------------------------------------- sun and moon
const RAD = Math.PI / 180, LAT = 40.4 * RAD, DEC = 8 * RAD, NOON = 12.7;
/** Unit vector to the sun over Baku on a day in spring: x east, y up, z south. Rises in the east about 6:15, highest 58 degrees, sets in the west about 19:10. */
export function sunAt(h: number): [number, number, number] { const a = (h - NOON) * 15 * RAD, c = Math.cos(DEC), s = Math.sin(DEC); return [-c * Math.sin(a), Math.sin(LAT) * s + Math.cos(LAT) * c * Math.cos(a), Math.sin(LAT) * c * Math.cos(a) - Math.cos(LAT) * s]; }
/** The moon keeps opposite the sun: up while it is dark. */
export const moonAt = (h: number) => sunAt(h + 12);

type RGB = [number, number, number];
interface Key { h: number; fog: number; top: RGB; sun: number; power: number; sky: number; ground: number; fill: number; night: number; warm: number; exposure: number }
const NIGHT = { fog: 0x141a28, top: [0.004, 0.008, 0.022] as RGB, sun: 0x8fa6d6, power: 0.55, sky: 0x465a84, ground: 0x3a342f, fill: 2.1, night: 1, warm: 0, exposure: 1.15 };
const DAY = { fog: 0xc6d3da, top: [0.085, 0.25, 0.58] as RGB, sun: 0xffe6bd, power: 4.1, sky: 0xc6daf2, ground: 0xa09078, fill: 1.95, night: 0, warm: 0, exposure: 1.02 };
const KEYS: Key[] = [
  { h: 0, ...NIGHT }, { h: 4.8, ...NIGHT },
  { h: 5.6, fog: 0x565c7c, top: [0.02, 0.036, 0.1], sun: 0xa88fae, power: 0.4, sky: 0x6b769f, ground: 0x37353f, fill: 1.7, night: 0.86, warm: 0.55, exposure: 1.13 },
  { h: 6.2, fog: 0xad8a90, top: [0.05, 0.09, 0.23], sun: 0xff9560, power: 1.5, sky: 0x8f98be, ground: 0x574d4e, fill: 1.95, night: 0.5, warm: 1, exposure: 1.1 },
  { h: 6.8, fog: 0xd3aa95, top: [0.085, 0.17, 0.38], sun: 0xffab6c, power: 2.6, sky: 0xa8b2d0, ground: 0x75655b, fill: 2.05, night: 0.18, warm: 0.9, exposure: 1.06 },
  { h: 7.8, ...DAY, fog: 0xccd2d6, top: [0.115, 0.27, 0.54], sun: 0xffdcb0, power: 3.3, fill: 1.62, warm: 0.2 }, { h: 9.5, ...DAY, sun: 0xfff0da }, { h: 11, ...DAY }, { h: 15.5, ...DAY },
  { h: 17, ...DAY, fog: 0xd0cabb, sun: 0xffdca6, power: 3.5, fill: 1.62, warm: 0.2 },
  { h: 18, ...DAY, fog: 0xd9bd9e, top: [0.11, 0.24, 0.5], sun: 0xffc27d, power: 3.2, fill: 1.8, warm: 0.6 },
  { h: 18.75, fog: 0xd59a74, top: [0.075, 0.13, 0.32], sun: 0xff9f62, power: 2.6, sky: 0xb79fb0, ground: 0x7a5d4c, fill: 2.1, night: 0.32, warm: 1, exposure: 1.08 },
  { h: 19.2, fog: 0x9f7070, top: [0.042, 0.07, 0.19], sun: 0xff8a58, power: 1.3, sky: 0x8a81a3, ground: 0x54454a, fill: 1.95, night: 0.64, warm: 1, exposure: 1.1 },
  { h: 19.8, fog: 0x484062, top: [0.018, 0.03, 0.088], sun: 0x9a7fa0, power: 0.4, sky: 0x585c88, ground: 0x302b36, fill: 1.68, night: 0.9, warm: 0.5, exposure: 1.13 },
  { h: 20.8, ...NIGHT }, { h: 24, ...NIGHT },
];
const c1v = new THREE.Vector3(), c0 = new THREE.Color(), c1 = new THREE.Color(), mix = (out: THREE.Color, a: number, b: number, t: number) => out.copy(c0.setHex(a)).lerp(c1.setHex(b), t), step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Colour of haze and horizon; shared by reference with the scene fog and every shader. */
export const FOG = new THREE.Color(DAY.fog);
/** Uniform objects shared by all world shaders, so a change of time costs nothing per material. */
export const ENV = {
  uTop: { value: new THREE.Vector3(...DAY.top) }, /** where the light comes from: the sun, or the moon after dusk */ uSunD: { value: new THREE.Vector3(...SUN).normalize() }, uSunC: { value: new THREE.Color(DAY.sun) }, uNight: { value: 0 }, uWarm: { value: 0 }, uTime: { value: 0 },
  /** weather: water and snow on the ground, clouds, and how far the haze climbs up the sky */ uWet: { value: 0 }, uCover: { value: 0 }, uCloud: { value: 0 }, uHaze: { value: 0 }, /** rain falling now, 0..1 */ uRain: { value: 0 }, /** the four nearest street lamps, scene space, and how bright they are */ uLampAt: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -999, 0, 0)) },
  /** the sun and the moon in the sky */ uSunR: { value: new THREE.Vector3(...SUN).normalize() }, uMoon: { value: new THREE.Vector3(0, -1, 0) }, /** share of uSunC that reaches the ground, 0 while neither is up */ uGlint: { value: 1 },
  /** street lamps, signs and windows: 0 off, 1 full. They come on at dusk, well before it is dark */ uLamp: { value: 0 },
  /** strength of the two baked sets of building shadows: afternoon (falling east), morning (falling west) */ uShade: { value: new THREE.Vector2(1, 0) },
  /** headlights of the player: position and strength (1 low, 2 high beam), direction */ uHL: { value: new THREE.Vector4() }, uHD: { value: new THREE.Vector2(0, -1) },
};
export const light = { sun: new THREE.Color(DAY.sun), power: DAY.power, sky: new THREE.Color(DAY.sky), ground: new THREE.Color(DAY.ground), fill: DAY.fill, exposure: DAY.exposure, dir: new THREE.Vector3(...SUN) };
/** Share of the people that are out at an hour: few at night, most from morning to evening. */
export const crowd = (h: number) => 0.12 + 0.88 * step(6, 8.5, h) * (1 - step(20, 23.5, h));
/** Dark enough for headlights and street lamps. */
export const lampsOn = () => ENV.uNight.value > 0.12;

const LUM = (c: THREE.Color) => c.r * 0.3 + c.g * 0.5 + c.b * 0.2;
/** Light and colours for an hour under `cloud` and `fog`, 0..1 each. */
export function setHour(hour: number, cloud = 0, fog = 0) {
  const h = wrap(hour); let i = 1; while (KEYS[i].h < h) i++; const a = KEYS[i - 1], b = KEYS[i], k = (h - a.h) / (b.h - a.h), t = k * k * (3 - 2 * k), m = (x: number, y: number) => x + (y - x) * t;
  mix(FOG, a.fog, b.fog, t); ENV.uTop.value.set(m(a.top[0], b.top[0]), m(a.top[1], b.top[1]), m(a.top[2], b.top[2])); mix(ENV.uSunC.value, a.sun, b.sun, t); const night = (ENV.uNight.value = m(a.night, b.night)); ENV.uWarm.value = m(a.warm, b.warm); ENV.uLamp.value = step(0.1, 0.42, night);
  // one lamp plays both: it changes from sun to moon at the moment in twilight when neither gives light
  const S = sunAt(h), M = moonAt(h), day = step(-0.045, 0.03, S[1]), moon = 1 - step(-0.22, -0.06, S[1]), up = S[1] > -0.05, D = up ? S : M; ENV.uSunR.value.set(...S); ENV.uMoon.value.set(...M); const lit = (ENV.uGlint.value = up ? day : moon);
  light.sun.copy(ENV.uSunC.value); light.power = m(a.power, b.power) * lit; mix(light.sky, a.sky, b.sky, t); mix(light.ground, a.ground, b.ground, t); light.fill = m(a.fill, b.fill); light.exposure = m(a.exposure, b.exposure);
  light.dir.set(D[0], Math.max(0.2, D[1]), D[2]).normalize(); ENV.uSunD.value.copy(light.dir);   // never quite level: shadows stay of a sane length
  const pm = 0.5 + (step(-0.4, 0.4, -D[0]) - 0.5) * lit, s = up ? 0.4 + 0.6 * step(0.3, 3, light.power) : 0.4 + 0.2 * moon; ENV.uShade.value.set(Math.max(0.3, pm * s), (1 - pm) * s);   // the first also holds the soft shade under trees
  ENV.uCloud.value = cloud; if (!cloud && !fog) return;
  // clouds take the colour out of the light and leave it soft, with hardly a shadow
  const g = Math.max(cloud * 0.8, fog * 0.9), dl = 1 - night, l = LUM(FOG) * (1 - 0.2 * cloud * dl), T = ENV.uTop.value; c0.setRGB(l * 0.97, l, l * 1.04); FOG.lerp(c0, g); T.lerp(c1v.set(FOG.r, FOG.g, FOG.b).multiplyScalar(0.72), g); ENV.uWarm.value *= 1 - g;
  const n = LUM(light.sun); light.sun.lerp(c0.setRGB(n, n, n), g); light.power *= (1 - 0.82 * cloud) * (1 - 0.6 * fog); ENV.uSunC.value.multiplyScalar(1 - Math.min(1, cloud * 1.15)); const q = LUM(light.sky); light.sky.lerp(c0.setRGB(q, q, q * 1.03), g); light.fill *= 1 + 0.22 * cloud * dl; ENV.uShade.value.multiplyScalar(1 - 0.6 * Math.max(cloud, fog));
}

/** Snow lying at height `y`: the same line as snowShare() in weather.ts. */
export const SNOW_GLSL = `uniform float uWet,uCover;const vec3 SNOW=vec3(.74,.78,.84);float snowAt(float y){return uCover*smoothstep(${SNOW_LINE[0]}.,${SNOW_LINE[1]}.,y);}\n`;
/** Lamp light added on top of the normal lighting. `w` is the position in scene space, `n` how much the surface faces a car. */
/** Light of the four nearest street lamps on something in the air. */
export const LAMP_GLSL = 'uniform vec4 uLampAt[4];vec3 lampLight(vec3 w){float k=0.;for(int i=0;i<4;i++){vec3 d=w-uLampAt[i].xyz;float y=max(-d.y,0.),r=length(d.xz);k+=uLampAt[i].w*step(.05,y)*smoothstep(1.,.2,r/(y*.75+.3))/(1.+y*y*.05);}return vec3(1.,.68,.36)*k;}\n';
export const NIGHT_GLSL = `uniform float uNight,uLamp;uniform vec4 uHL;uniform vec2 uHD;
vec3 beam(vec3 w){vec2 d=w.xz-uHL.xy;float f=dot(d,uHD),s=dot(d,vec2(-uHD.y,uHD.x)),k=1.2+f*.2,hi=step(1.5,uHL.w);
 float b=smoothstep(1.2,6.,f)*(1.-smoothstep(mix(16.,45.,hi),mix(62.,170.,hi),f))*(exp(-pow((s-.65)/k,2.))+exp(-pow((s+.65)/k,2.)));
 return vec3(1.,.94,.82)*min(uHL.w,1.)*b*(1.-smoothstep(1.+hi*2.,5.+hi*8.,w.y-uHL.z))*(3.2+hi*1.3);}`;
