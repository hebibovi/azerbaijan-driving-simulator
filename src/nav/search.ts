import { toWorld } from '../core/geo';
import { PLACES } from '../game/places';
import type { NavGraph } from './graph';
import { ALIAS, fold, latin } from './names';

export type Place = [string, number, number, number, number];
/** name, 0 district | 1 city | 2 republic, centre x, z, centre name, outline rings */
export type Region = [string, number, number, number, string, number[][]];
export interface RegionFile { n: number; kinds: string; regions: Region[] }
export type Kind = 'city' | 'region' | 'spot' | 'town' | 'street' | 'village' | 'area';
/** town and region say where it is; for a region, town is the centre the route goes to. */
export interface Found { name: string; x: number; z: number; kind: Kind; town: string; region: string }
interface Doc extends Found { f: string; g: string; ctx: string; pop: number }
const BASE: Record<Kind, number> = { city: 9e5, region: 8.6e5, spot: 8e5, town: 7e5, street: 6e5, village: 5e5, area: 4.5e5 };
/** Words that only say what kind of thing is meant. */
const HINT: Record<string, Kind> = { rayonu: 'region', rayon: 'region', district: 'region', region: 'region', seheri: 'city', seher: 'city', city: 'city', kucesi: 'street', kuce: 'street', kuc: 'street', street: 'street', prospekti: 'street', prospekt: 'street', avenue: 'street', yolu: 'street', road: 'street', qesebesi: 'town', kendi: 'village', kend: 'village', village: 'village' };
/** A street without the word for street: "nizami" is an exact match for Nizami küçəsi. */
const plain = (k: string) => k.replace(/ (kucesi|kuce|prospekti|yolu)$/, '');
const inRing = (P: number[], x: number, z: number) => { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if (P[i + 1] > z !== P[j + 1] > z && x < ((P[j] - P[i]) * (z - P[i + 1])) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; };

export class Gazetteer {
  private docs: Doc[] = []; private streets: Doc[] = []; private boxes: { r: Region; k: number[]; area: number }[] = []; private towns: { p: Place; r: number; region: string }[] = []; private near = new Map<number, { p: Place; region: string }[]>();
  constructor(places: Place[], file: RegionFile) {
    if (file.n !== places.length) throw new Error('regions.json does not belong to map.json');
    for (const r of file.regions) { let area = 0; const k = [Infinity, -Infinity, Infinity, -Infinity]; for (const P of r[5]) { let s = 0; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) { s += P[j] * P[i + 1] - P[i] * P[j + 1]; k[0] = Math.min(k[0], P[i]); k[1] = Math.max(k[1], P[i]); k[2] = Math.min(k[2], P[i + 1]); k[3] = Math.max(k[3], P[i + 1]); } area += Math.abs(s) / 2; } this.boxes.push({ r, k, area }); }
    this.boxes.sort((a, b) => a.area - b.area);   // the smallest that contains a point wins: a city inside its district
    const seen: Doc[] = [];
    places.forEach((p, i) => { const c = file.kinds[i]; if (c === 'x') return; const region = this.region(p[1], p[2]), kind: Kind = c === 'c' || (c === 't' && file.regions.some((r) => r[4] === p[0])) ? 'city' : c === 't' ? 'town' : c === 'n' ? 'area' : p[3] > 8000 ? 'town' : 'village';
      const o = { p, region }; if (c !== 'n') { const q = this.cell(p[1], p[2]); (this.near.get(q) ?? this.near.set(q, []).get(q)!).push(o); if (kind === 'city' || c === 't') this.towns.push({ p, r: 800 + Math.sqrt(p[3]) * 6, region }); }
      seen.push(this.doc({ name: p[0], x: p[1], z: p[2], kind, town: '', region }, p[3])); });
    // a settlement and the quarter of the same name next to it are one result
    const by = new Map<string, Doc[]>(); for (const d of seen) (by.get(d.f) ?? by.set(d.f, []).get(d.f)!).push(d); for (const q of by.values()) { const keep: Doc[] = []; for (const d of q.sort((a, b) => BASE[b.kind] - BASE[a.kind])) if (!keep.some((k) => Math.hypot(k.x - d.x, k.z - d.z) < 3000)) keep.push(d); this.docs.push(...keep); }
    for (const r of file.regions) if (r[1] !== 1) this.docs.push(this.doc({ name: r[0], x: r[2], z: r[3], kind: 'region', town: r[4], region: '' }, 0));
    for (const q of PLACES) { const [x, z] = toWorld(q.lon, q.lat), d = this.doc({ name: q.az, x, z, kind: 'spot', town: '', region: this.region(x, z) }, 0); d.g += ' ' + fold(q.en); if (!this.docs.some((o) => (o.kind === 'city' || o.kind === 'town') && o.f === d.f && Math.hypot(o.x - x, o.z - z) < 6000)) this.docs.push(d); }
  }
  private cell(x: number, z: number) { return (Math.floor(x / 5000) + 500) * 1000 + Math.floor(z / 5000) + 500; }
  private doc(f: Found, pop: number): Doc { const bare = f.kind === 'region' ? f.name.replace(/ (rayonu|Muxtar Respublikası)$/, '') : f.name; return { ...f, pop, f: f.kind === 'street' ? plain(fold(bare)) : fold(bare), g: latin(bare) + (ALIAS[bare] ? ' ' + ALIAS[bare] : ''), ctx: fold(f.town + ' ' + f.region) + ' ' + latin(f.town + ' ' + f.region) }; }
  /** The source has outlines for all districts but those of Baku east of Qaradağ; land there that no outline covers is Baku. */
  region(x: number, z: number) { for (const { r, k } of this.boxes) if (x >= k[0] && x <= k[1] && z >= k[2] && z <= k[3] && r[5].some((P) => inRing(P, x, z))) return r[0]; return x > -26000 && x < 60000 && z > -26000 && z < 26000 ? 'Bakı' : ''; }
  /** The town a point belongs to, else the closest village. */
  town(x: number, z: number): { name: string; region: string } | null {
    let b: { p: Place; region: string } | null = null, d = 1.3; for (const t of this.towns) { const q = Math.hypot(t.p[1] - x, t.p[2] - z) / t.r; if (q < d) { d = q; b = t; } } if (b) return { name: b.p[0], region: b.region };
    d = 12000; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const o of this.near.get(this.cell(x + i * 5000, z + j * 5000)) ?? []) { const q = Math.hypot(o.p[1] - x, o.p[2] - z); if (q < d) { d = q; b = o; } } return b && { name: (b as { p: Place }).p[0], region: this.region(x, z) };
  }
  /** One entry per street and town, placed on its longest piece. Call again when the graph has grown. */
  index(g: NavGraph) {
    const cells = new Map<number, { name: string; region: string } | null>(), best = new Map<string, { x: number; z: number; w: number; name: string; t: { name: string; region: string } | null }>();
    for (let e = 0; e < g.edges; e++) { const name = g.names[g.name[e]]; if (!name) continue; const mid = ((g.start[e] + g.start[e + 1]) >> 1) * 2, x = g.pts[mid], z = g.pts[mid + 1], c = NavCell(x, z); let t = cells.get(c); if (t === undefined) cells.set(c, (t = this.town(x, z)));
      const w = g.len[e] * (10 - g.cls[e]), key = fold(name) + '|' + (t ? t.name + t.region : ''), b = best.get(key); if (!b || w > b.w) best.set(key, { x, z, w, name, t }); }
    this.streets = [...best.values()].map((v) => this.doc({ name: v.name, x: v.x, z: v.z, kind: 'street', town: v.t?.name ?? '', region: v.t?.region ?? '' }, 0));
  }
  search(text: string, x: number, z: number, max = 14): Found[] {
    let q = fold(text).split(' ').filter(Boolean), hint: Kind | undefined; const rest = q.filter((w) => !HINT[w]); if (rest.length && rest.length < q.length) { hint = HINT[q.find((w) => HINT[w])!]; q = rest; } if (q.join('').length < 2) return [];
    const all = q.join(' '), hits: { d: Doc; s: number }[] = [];
    const one = (k: string, w: string) => (k.startsWith(w) || k.includes(' ' + w) ? 2 : w.length > 2 && k.includes(w) ? 1 : 0);
    const look = (d: Doc) => { let s: number; const lat = ' ' + d.g + ' '; if (d.f === all || lat.includes(' ' + all + ' ') && (d.g === all || ALIAS[d.name])) s = 4e6; else if (d.f.startsWith(all) || d.g.startsWith(all)) s = 3e6; else { let inName = 0, weak = 0; for (const w of q) { const n = Math.max(one(d.f, w), one(d.g, w)); if (n) { inName++; if (n === 1) weak = 1; } else if (!one(d.ctx, w)) return; } if (!inName) return; s = inName === q.length ? (weak ? 1e6 : 2e6) : d.f.split(' ').every((w) => q.includes(w)) ? 3.6e6 : 1.8e6; }
      if (hint) s += d.kind === hint || (hint === 'city' && d.kind === 'town') ? 5e6 : 0; hits.push({ d, s: s + BASE[d.kind] + Math.min(9e4, d.pop / 4) - Math.min(8e4, Math.hypot(d.x - x, d.z - z) / 6) }); };
    this.docs.forEach(look); this.streets.forEach(look); hits.sort((a, b) => b.s - a.s); const roads = new Set<string>(); let out: Doc[] = [];
    for (const { d } of hits) { if (d.kind === 'street' && /(yolu|şossesi|şosesi)$/i.test(d.name)) { const k = d.f + '|' + d.region; if (roads.has(k)) continue; roads.add(k); } /* a country road passes many villages: once per district */ out.push(d); if (out.length >= max) break; }
    // a district by name: its main places follow it
    const top = out.find((d) => d.kind === 'region'); if (top && (hint === 'region' || out[0] === top) && (top.f === all || top.f.startsWith(all) || top.g.startsWith(all))) { const inside = this.docs.filter((d) => d.region === top.name && d.kind !== 'region').sort((a, b) => b.pop - a.pop).slice(0, 8), exact = hint ? [] : out.filter((d) => d !== top && !inside.includes(d) && d.f === all && d.kind !== 'village').slice(0, 3); out = [...new Set([top, ...exact, ...inside, ...out])].slice(0, max); }
    return out.map(({ name, x, z, kind, town, region }) => ({ name, x, z, kind, town, region }));
  }
}
const NavCell = (x: number, z: number) => (Math.floor(x / 1000) + 2000) * 4096 + Math.floor(z / 1000) + 2000;
