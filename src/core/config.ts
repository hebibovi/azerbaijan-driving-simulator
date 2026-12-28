export type ProfileId = 'low' | 'medium' | 'high';
export interface Profile {
  id: ProfileId; /** pixels at full sharpness, and the fewest while the game is playable */ maxPx: number; minPx: number; targetFps: number;
  /** metres */ view: number; near: number; farPlane: number;
  trees: number; lamps: boolean; texN: number; facade: number; aniso: number; shadows: 0 | 1024 | 2048; traffic: number; /** on the pavements at the busiest hour */ people: number; antialias: boolean; farCells: number; /** falling drops or flakes at the heaviest: Low only hints at them */ drops: number; /** best step of the effects ladder (game/tiers.ts) */ tier: number; /** samples per pixel for smooth edges */ samples: number;
}
export const PROFILES: Record<ProfileId, Profile> = {
  low: { id: 'low', maxPx: 1600 * 900, minPx: 1280 * 720, targetFps: 56, view: 950, near: 320, farPlane: 14000, trees: 0.6, lamps: true, texN: 256, facade: 512, aniso: 8, shadows: 1024, traffic: 7, people: 20, antialias: true, farCells: 48, drops: 420, tier: 2, samples: 2 },
  medium: { id: 'medium', maxPx: 1920 * 1080, minPx: 1440 * 810, targetFps: 56, view: 1150, near: 420, farPlane: 20000, trees: 0.7, lamps: true, texN: 256, facade: 512, aniso: 8, shadows: 1024, traffic: 12, people: 30, antialias: true, farCells: 64, drops: 1200, tier: 3, samples: 4 },
  high: { id: 'high', maxPx: 2560 * 1440, minPx: 1600 * 900, targetFps: 56, view: 1340, near: 500, farPlane: 28000, trees: 0.65, lamps: true, texN: 256, facade: 512, aniso: 16, shadows: 2048, traffic: 22, people: 48, antialias: true, farCells: 80, drops: 2400, tier: 4, samples: 4 },
};
export interface Caps { webgl2: boolean; renderer: string; software: boolean; memory: number | null; cores: number; maxTex: number; recommended: ProfileId; reason: string }

/** Pure so it can be unit-tested. */
/** no real graphics card: the processor draws */
export const SOFT = /swiftshader|llvmpipe|softpipe|basic render|software/;
export function recommend(renderer: string, memory: number | null, cores: number): { id: ProfileId; software: boolean; reason: string } {
  const r = renderer.toLowerCase();
  if (SOFT.test(r)) return { id: 'low', software: true, reason: 'software renderer' };
  const dedicated = /nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|arc.{0,6} a\d{3}|apple m\d/.test(r);
  if (dedicated && cores >= 6 && (memory === null || memory >= 8)) return { id: 'high', software: false, reason: 'dedicated-class GPU' };
  if (dedicated || (/iris.{0,5} xe|radeon.{0,8}(680m|780m|880m|890m)|intel.{0,6} arc/.test(r) && cores >= 8)) return { id: 'medium', software: false, reason: 'capable GPU' };
  return { id: 'low', software: false, reason: 'integrated graphics' };
}
export function detect(): Caps {
  const c = document.createElement('canvas'), gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? null, cores = navigator.hardwareConcurrency || 4;
  if (!gl) return { webgl2: false, renderer: 'none', software: false, memory, cores, maxTex: 0, recommended: 'low', reason: 'no WebGL 2' };
  const e = gl.getExtension('WEBGL_debug_renderer_info'), renderer = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const k = recommend(renderer, memory, cores);
  return { webgl2: true, renderer, software: k.software, memory, cores, maxTex, recommended: k.id, reason: k.reason };
}
