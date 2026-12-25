import * as THREE from 'three';
import { SUN } from './mesher';
import { SNOW_LINE } from './weather';

/** Time of day. `cycle` runs a whole day in CYCLE seconds. */
export const TIMES = ['day', 'sunset', 'night', 'cycle'] as const;
export type TimeMode = (typeof TIMES)[number];
export const HOUR: Record<Exclude<TimeMode, 'cycle'>, number> = { day: 13, sunset: 19, night: 23 };
export const CYCLE = 720;

type RGB = [number, number, number];
interface Key { h: number; fog: number; top: RGB; sun: number; power: number; sky: number; ground: number; fill: number; el: number; night: number; warm: number; exposure: number }
const NIGHT = { fog: 0x141a28, top: [0.004, 0.008, 0.022] as RGB, sun: 0x8fa6d6, power: 0.55, sky: 0x3d5078, ground: 0x24242b, fill: 0.85, el: 0.8, night: 1, warm: 0, exposure: 1.15 };
const DAY = { fog: 0xc3d3de, top: [0.13, 0.32, 0.62] as RGB, sun: 0xffedcf, power: 3.7, sky: 0xcfe0f0, ground: 0x8d7f68, fill: 1.75, el: SUN[1], night: 0, warm: 0, exposure: 1.02 };
const KEYS: Key[] = [
  { h: 0, ...NIGHT }, { h: 5, ...NIGHT },
  { h: 6.3, fog: 0xc99a86, top: [0.07, 0.13, 0.3], sun: 0xffa36b, power: 1.7, sky: 0x9aa3c4, ground: 0x6a5a52, fill: 1.15, el: 0.13, night: 0.4, warm: 1, exposure: 1.08 },
  { h: 8, ...DAY, sun: 0xffdcae, power: 3.3, el: 0.42, warm: 0.15 }, { h: 10, ...DAY }, { h: 16.5, ...DAY },
  { h: 18.2, ...DAY, fog: 0xd9c0a4, sun: 0xffc987, power: 3.3, fill: 1.5, el: 0.3, warm: 0.5 },
  { h: 19, fog: 0xd08a62, top: [0.075, 0.13, 0.32], sun: 0xff8a45, power: 2.7, sky: 0xb79fb0, ground: 0x7a5d4c, fill: 1.12, el: 0.13, night: 0.42, warm: 1, exposure: 1.08 },
  { h: 20, fog: 0x3a3550, top: [0.016, 0.026, 0.075], sun: 0x9a7fa0, power: 0.55, sky: 0x4d5078, ground: 0x2a2530, fill: 0.8, el: 0.13, night: 0.95, warm: 0.35, exposure: 1.12 },
  { h: 21, ...NIGHT }, { h: 24, ...NIGHT },
];
const c1v = new THREE.Vector3(), c0 = new THREE.Color(), c1 = new THREE.Color(), mix = (out: THREE.Color, a: number, b: number, t: number) => out.copy(c0.setHex(a)).lerp(c1.setHex(b), t);

/** Colour of haze and horizon; shared by reference with the scene fog and every shader. */
export const FOG = new THREE.Color(DAY.fog);
/** Uniform objects shared by all world shaders, so a change of time costs nothing per material. */
export const ENV = {
  uTop: { value: new THREE.Vector3(...DAY.top) }, uSunD: { value: new THREE.Vector3(...SUN).normalize() }, uSunC: { value: new THREE.Color(DAY.sun) }, uNight: { value: 0 }, uWarm: { value: 0 }, uTime: { value: 0 },
  /** weather: water and snow on the ground, clouds, and how far the haze climbs up the sky */ uWet: { value: 0 }, uCover: { value: 0 }, uCloud: { value: 0 }, uHaze: { value: 0 },
  /** headlights of the player: position and strength (1 low, 2 high beam), direction */ uHL: { value: new THREE.Vector4() }, uHD: { value: new THREE.Vector2(0, -1) },
};
export const light = { sun: new THREE.Color(DAY.sun), power: DAY.power, sky: new THREE.Color(DAY.sky), ground: new THREE.Color(DAY.ground), fill: DAY.fill, exposure: DAY.exposure, dir: new THREE.Vector3(...SUN) };
/** Below this the street and car lamps are off. */
export const lampsOn = () => ENV.uNight.value > 0.12;

const LUM = (c: THREE.Color) => c.r * 0.3 + c.g * 0.5 + c.b * 0.2;
/** Light and colours for an hour under `cloud` and `fog`, 0..1 each. */
export function setHour(hour: number, cloud = 0, fog = 0) {
  const h = ((hour % 24) + 24) % 24; let i = 1; while (KEYS[i].h < h) i++; const a = KEYS[i - 1], b = KEYS[i], k = (h - a.h) / (b.h - a.h), t = k * k * (3 - 2 * k), m = (x: number, y: number) => x + (y - x) * t;
  mix(FOG, a.fog, b.fog, t); ENV.uTop.value.set(m(a.top[0], b.top[0]), m(a.top[1], b.top[1]), m(a.top[2], b.top[2])); mix(ENV.uSunC.value, a.sun, b.sun, t); ENV.uNight.value = m(a.night, b.night); ENV.uWarm.value = m(a.warm, b.warm);
  light.sun.copy(ENV.uSunC.value); light.power = m(a.power, b.power); mix(light.sky, a.sky, b.sky, t); mix(light.ground, a.ground, b.ground, t); light.fill = m(a.fill, b.fill); light.exposure = m(a.exposure, b.exposure);
  light.dir.set(SUN[0], m(a.el, b.el), SUN[2]); ENV.uSunD.value.copy(light.dir).normalize(); ENV.uCloud.value = cloud; if (!cloud && !fog) return;
  // clouds take the colour out of the light and leave it soft
  const g = Math.max(cloud * 0.8, fog * 0.9), day = 1 - ENV.uNight.value, l = LUM(FOG) * (1 - 0.2 * cloud * day), T = ENV.uTop.value; c0.setRGB(l * 0.97, l, l * 1.04); FOG.lerp(c0, g); T.lerp(c1v.set(FOG.r, FOG.g, FOG.b).multiplyScalar(0.72), g); ENV.uWarm.value *= 1 - g;
  const s = LUM(light.sun); light.sun.lerp(c0.setRGB(s, s, s), g); light.power *= (1 - 0.82 * cloud) * (1 - 0.6 * fog); ENV.uSunC.value.multiplyScalar(1 - Math.min(1, cloud * 1.15)); const q = LUM(light.sky); light.sky.lerp(c0.setRGB(q, q, q * 1.03), g); light.fill *= 1 + 0.22 * cloud * day;
}

/** Snow lying at height `y`: the same line as snowShare() in weather.ts. */
export const SNOW_GLSL = `uniform float uWet,uCover;const vec3 SNOW=vec3(.74,.78,.84);float snowAt(float y){return uCover*smoothstep(${SNOW_LINE[0]}.,${SNOW_LINE[1]}.,y);}\n`;
/** Lamp light added on top of the normal lighting. `w` is the position in scene space, `n` how much the surface faces a car. */
export const NIGHT_GLSL = `uniform float uNight;uniform vec4 uHL;uniform vec2 uHD;
vec3 beam(vec3 w){vec2 d=w.xz-uHL.xy;float f=dot(d,uHD),s=dot(d,vec2(-uHD.y,uHD.x)),k=1.2+f*.2,hi=step(1.5,uHL.w);
 float b=smoothstep(1.2,6.,f)*(1.-smoothstep(mix(16.,45.,hi),mix(62.,170.,hi),f))*(exp(-pow((s-.65)/k,2.))+exp(-pow((s+.65)/k,2.)));
 return vec3(1.,.94,.82)*min(uHL.w,1.)*b*(1.-smoothstep(1.+hi*2.,5.+hi*8.,w.y-uHL.z))*(3.2+hi*1.3);}`;
