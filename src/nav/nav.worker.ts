import { getBytes } from '../core/net';
import { gunzip } from '../world/pack';
import { fold, NavGraph } from './graph';

interface MapData { water: number[][]; islands: number[][]; places: [string, number, number, number, number][]; border: number[][] }
const g = new NavGraph(); let map: MapData | null = null, loaded = 0;
let streets: { f: string; name: string; x: number; z: number; w: number }[] = [];
export type NavReq = { t: 'init'; base: string; v: string } | { t: 'more'; base: string; v: string } | { t: 'route'; id: number; a: number[]; b: number[] } | { t: 'search'; id: number; q: string; x: number; z: number } | { t: 'tile'; id: string; mpp: number; tx: number; tz: number };
export interface Found { name: string; x: number; z: number; kind: 'street' | 'place' }
const COL = ['#e8b64c', '#e8b64c', '#f0cf82', '#ffffff', '#ffffff', '#e9eef2', '#e2e8ed', '#d9e0e6', '#d2dae1'], W = [16, 15, 13, 10, 8, 7, 6.5, 5.5, 4];
/** 256 px raster tile of the road map, drawn off the main thread. */
function tile(mpp: number, tx: number, tz: number) {
  const S = 256, c = new OffscreenCanvas(S, S), k = c.getContext('2d')!, size = S * mpp, X = tx * size, Z = tz * size; k.fillStyle = '#c3ccd3'; k.fillRect(0, 0, S, S);
  const poly = (P: number[], col: string) => { let a = Infinity, b = -Infinity, d = Infinity, e = -Infinity; for (let i = 0; i < P.length; i += 2) { a = Math.min(a, P[i]); b = Math.max(b, P[i]); d = Math.min(d, P[i + 1]); e = Math.max(e, P[i + 1]); } if (b < X || a > X + size || e < Z || d > Z + size) return; k.beginPath(); for (let i = 0; i < P.length; i += 2) k.lineTo((P[i] - X) / mpp, (P[i + 1] - Z) / mpp); k.closePath(); k.fillStyle = col; k.fill(); };
  if (map) { map.water.forEach((p) => poly(p, '#7fb0c4')); map.islands.forEach((p) => poly(p, '#c3ccd3')); k.strokeStyle = '#5d6b78'; k.lineWidth = 1.5; if (mpp >= 64) for (const p of map.border) { k.beginPath(); for (let i = 0; i < p.length; i += 2) k.lineTo((p[i] - X) / mpp, (p[i + 1] - Z) / mpp); k.stroke(); } }
  const max = mpp <= 3 ? 8 : mpp <= 8 ? 7 : mpp <= 16 ? 5 : mpp <= 32 ? 4 : mpp <= 96 ? 3 : mpp <= 200 ? 2 : 1, by: number[][] = Array.from({ length: 9 }, () => []), seen = new Set<number>();
  const m = 30 * mpp; for (let i = Math.floor((X - m) / 1000); i <= Math.floor((X + size + m) / 1000); i++) for (let j = Math.floor((Z - m) / 1000); j <= Math.floor((Z + size + m) / 1000); j++) for (const e of g.grid.get(NavGraph.cell(i * 1000 + 1, j * 1000 + 1)) ?? []) if (g.cls[e] <= max && !seen.has(e)) { seen.add(e); by[g.cls[e]].push(e); }
  k.lineCap = k.lineJoin = 'round';
  for (let q = 8; q >= 0; q--) if (by[q].length) { k.beginPath(); for (const e of by[q]) for (let i = g.start[e]; i < g.start[e + 1]; i++) { const x = (g.pts[i * 2] - X) / mpp, y = (g.pts[i * 2 + 1] - Z) / mpp; i === g.start[e] ? k.moveTo(x, y) : k.lineTo(x, y); }
    const w = Math.max(q <= 2 ? 1.6 : 0.8, W[q] / mpp); if (q <= 4 && mpp < 40) { k.lineWidth = w + 1.6; k.strokeStyle = '#8a96a1'; k.stroke(); } k.lineWidth = w; k.strokeStyle = COL[q]; k.stroke(); }
  return c.transferToImageBitmap();
}
function index() {
  const best = new Map<string, { x: number; z: number; w: number }>();
  for (let e = 0; e < g.edges; e++) { const n = g.names[g.name[e]]; if (!n) continue; const mid = ((g.start[e] + g.start[e + 1]) >> 1) * 2, w = g.len[e] * (10 - g.cls[e]), key = n + '|' + Math.round(g.pts[mid] / 15000) + '|' + Math.round(g.pts[mid + 1] / 15000), b = best.get(key); if (!b || w > b.w) best.set(key, { x: g.pts[mid], z: g.pts[mid + 1], w }); }
  streets = [...best].map(([k, v]) => { const name = k.split('|')[0]; return { f: fold(name), name, ...v }; });
}
self.onmessage = async (ev: MessageEvent<NavReq>) => {
  const m = ev.data;
  try {
    if (m.t === 'init' || m.t === 'more') {
      if (m.t === 'init') { const [a, b] = await Promise.all([getBytes(`${m.base}map.json?v=${m.v}`), getBytes(`${m.base}nav-a.bin?v=${m.v}`)]); map = JSON.parse(new TextDecoder().decode(a)); g.add(await gunzip(b)); }
      else if (loaded === 1) g.add(await gunzip(await getBytes(`${m.base}nav-c.bin?v=${m.v}`)));
      loaded++; index(); self.postMessage({ t: 'ready', stage: loaded, places: m.t === 'init' ? map!.places : undefined });
    } else if (m.t === 'route') { const r = g.route(m.a[0], m.a[1], m.b[0], m.b[1], m.a[2], m.a[3]); self.postMessage({ t: 'route', id: m.id, route: r }); }
    else if (m.t === 'tile') { const b = tile(m.mpp, m.tx, m.tz); self.postMessage({ t: 'tile', id: m.id, stage: loaded, bitmap: b }, { transfer: [b] }); }
    else if (m.t === 'search') { const q = fold(m.q.trim()), sc = (f: string, w: number) => (f.startsWith(q) ? 3 : f.includes(' ' + q) ? 2 : f.includes(q) ? 1 : 0) * 1e6 + w; const out: (Found & { s: number })[] = [];
      if (q.length > 1) { for (const p of map?.places ?? []) if (fold(p[0]).includes(q)) out.push({ name: p[0], x: p[1], z: p[2], kind: 'place', s: sc(fold(p[0]), 4e5 + p[3]) }); for (const s of streets) if (s.f.includes(q)) out.push({ name: s.name, x: s.x, z: s.z, kind: 'street', s: sc(s.f, 3e5 - Math.hypot(s.x - m.x, s.z - m.z)) }); }
      out.sort((a, b) => b.s - a.s); self.postMessage({ t: 'search', id: m.id, found: out.slice(0, 12).map(({ s: _s, ...o }) => o) }); }
  } catch (e) { self.postMessage({ t: 'error', of: m.t, id: (m as { id?: number }).id, error: String(e) }); }
};
