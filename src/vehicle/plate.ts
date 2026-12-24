/** Azerbaijani registration plates: format, check and drawing, after the state standard AZS 599 (https://azstand.gov.az, figures 5 and 18): two digits of the region, a series of two letters, three digits. Codes live in `regions.ts`. */
import { REGIONS } from './regions';

/** Size of a one-row car plate in metres (AZS 599, type I). */
export const PLATE_W = 0.52, PLATE_H = 0.11;
export const DEFAULT_PLATE = '10-AZ-001';
export type PlateError = 'plateRegion' | 'plateLetters' | 'plateDigits';
export const plateParts = (p: string) => { const [region = '', letters = '', digits = ''] = p.split('-'); return { region, letters, digits }; };
export function plateError(p: unknown): PlateError | null {
  if (typeof p !== 'string') return 'plateRegion'; const { region, letters, digits } = plateParts(p);
  if (!REGIONS.some((r) => r.code === region)) return 'plateRegion'; if (letters.length !== 2 || [...letters].some((q) => !LETTERS.includes(q))) return 'plateLetters';
  return /^\d{3}$/.test(digits) && digits !== '000' && p.split('-').length === 3 ? null : 'plateDigits';
}

/** Characters as pen strokes in the 45 x 77 mm cell of figure 18, so no font file is needed. O and 0 are the same shape, as on the real plate. */
const GLYPH: Record<string, string> = {
  0: 'M5 22.5A17.5 17.5 0 0 1 40 22.5V54.5A17.5 17.5 0 0 1 5 54.5Z', 1: 'M10 20L27 3V77', 2: 'M5 25V22.5A17.5 17.5 0 0 1 40 22.5C40 31 36 36 31 42L6 72H45', 3: 'M6 19A16.5 15.5 0 0 1 39 20.5C39 31 33 36 22 36H16M22 36C33 36 40 43 40 54A17.5 18 0 0 1 5 56',
  4: 'M27 -2L6 56H45M33 36V77', 5: 'M42 5H9L7 38C11 33 16 31 22 31C33 31 40 40 40 51A17.5 20.5 0 0 1 5 57', 6: 'M5 54.5A17.5 17.5 0 1 0 40 54.5A17.5 17.5 0 1 0 5 54.5M31 -2L7.5 45', 7: 'M0 5H39L14 79', 8: 'M8 20.5A14.5 15.5 0 1 0 37 20.5A14.5 15.5 0 1 0 8 20.5M5 54A17.5 18 0 1 0 40 54A17.5 18 0 1 0 5 54', 9: 'M5 22.5A17.5 17.5 0 1 0 40 22.5A17.5 17.5 0 1 0 5 22.5M14 79L37.5 32',
  A: 'M4 79L22.5 -4L41 79M11 56H34', B: 'M5 0V77M5 5H22A16 16 0 0 1 22 37H5M22 37A17.5 17.5 0 0 1 22 72H5', C: 'M40 27V22.5A17.5 17.5 0 0 0 5 22.5V54.5A17.5 17.5 0 0 0 40 54.5V50', D: 'M5 5H21A19 19 0 0 1 40 24V53A19 19 0 0 1 21 72H5Z', E: 'M45 5H5V72H45M5 38H40', F: 'M45 5H5V77M5 38H40', G: 'M40 27V22.5A17.5 17.5 0 0 0 5 22.5V54.5A17.5 17.5 0 0 0 40 54.5V42H23', H: 'M5 0V77M40 0V77M5 38.5H40',
  J: 'M40 0V54.5A17.5 17.5 0 0 1 5 54.5V51', K: 'M5 0V77M42 -2L6 47M18 32L42 79', L: 'M5 0V72H45', M: 'M5 77V0M40 77V0M5 -4L22.5 46L40 -4', N: 'M5 77V0M40 0V77M5 0L40 77', P: 'M5 77V0M5 5H21A18.5 18.5 0 0 1 21 43H5', R: 'M5 77V0M5 5H22A17.5 17.5 0 0 1 22 40H5M23 38L41 79', S: 'M39 21A16.5 16 0 0 0 6 20.5C6 30 11 34 22.5 38C34 42 40 46 40 56A17.5 16.5 0 0 1 5 55',
  T: 'M0 5H45M22.5 5V77', U: 'M5 0V54.5A17.5 17.5 0 0 0 40 54.5V0', V: 'M4 -2L22.5 82L41 -2', X: 'M3 -2L42 79M42 -2L3 79', Y: 'M3 -2L22.5 42L42 -2M22.5 42V77', Z: 'M0 5H39L6 72H45',
};
GLYPH.O = GLYPH[0];
export const LETTERS = Object.keys(GLYPH).filter((k) => /[A-Z]/.test(k)).sort().join('');
/** Draws the one-row white plate over the whole canvas, in millimetres of figure 5. `relief` adds the light and dark edge of stamped metal, for the 3D car. */
export function drawPlate(c: HTMLCanvasElement, plate: string, relief = true) {
  const g = c.getContext('2d')!, { region, letters, digits } = plateParts(plate), INK = '#17181a'; g.setTransform(c.width / 520, 0, 0, c.height / 110, 0, 0);
  g.fillStyle = '#0b0c0d'; g.fillRect(0, 0, 520, 110); g.fillStyle = '#f1f2ef'; g.beginPath(); g.roundRect(4.5, 4.5, 511, 101, 9); g.fill();
  const glyph = (q: string, x: number, y: number, k: number, pen: number) => { const p = new Path2D(GLYPH[q]); g.save(); g.translate(x, y); g.scale(k, k); g.lineWidth = pen; g.miterLimit = 20; const cell = (d: number) => { g.save(); g.translate(d, d); g.beginPath(); g.rect(0, 0, 45, 77); g.clip(); g.stroke(p); g.restore(); }; if (relief && k === 1) { g.strokeStyle = '#ffffff'; cell(-1.5); g.strokeStyle = '#8f9292'; cell(1.5); } g.strokeStyle = INK; cell(0); g.restore(); };
  // faint security marks in the film, 80 mm apart
  g.strokeStyle = '#dcdedb'; g.lineWidth = 1; for (let x = 100; x < 510; x += 80) { g.beginPath(); g.arc(x, 55, 9, 0, 7); g.stroke(); }
  ['#0097c3', '#e0202f', '#4fae5b'].forEach((q, i) => { g.fillStyle = q; g.fillRect(25, 17 + i * 7, 42, 7); });
  g.fillStyle = '#fff'; g.beginPath(); g.arc(45, 27.5, 2.6, 0, 7); g.fill(); g.beginPath(); g.arc(49.2, 27.5, 1.2, 0, 7); g.fill(); g.fillStyle = '#e0202f'; g.beginPath(); g.arc(46, 27.5, 2.1, 0, 7); g.fill();
  g.strokeStyle = '#8b8e8e'; g.lineWidth = 0.9; for (const [d, r] of [[0, 11], [5.5, 6]]) { g.beginPath(); g.roundRect(16 + d, 49 + d, 58 - 2 * d, 44 - 2 * d, r); g.stroke(); }   // radio tag
  glyph('A', 25, 58.5, 25 / 77, 10); glyph('Z', 46.5, 58.5, 25 / 77, 10);
  const word = (s: string, x: number) => [...s].forEach((q, i) => glyph(q, x + i * 52, 17, 1, 10.5)); word(region, 89); word(letters, 217); word(digits, 345);
  for (const x of [194, 322]) { if (relief) { g.fillStyle = '#8f9292'; g.fillRect(x + 1.5, 51.5, 15, 10); } g.fillStyle = INK; g.fillRect(x, 50, 15, 10); }
  g.setTransform(1, 0, 0, 1, 0, 0);
}
