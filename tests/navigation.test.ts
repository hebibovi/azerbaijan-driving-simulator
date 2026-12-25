import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { toWorld } from '../src/core/geo';
import { Follower } from '../src/game/autopilot';
import { NavGraph, type Route, type Step } from '../src/nav/graph';
import { dative, fold, fullName, latin, nth } from '../src/nav/names';
import { say } from '../src/nav/say';
import { Gazetteer } from '../src/nav/search';

const D = 'public/data/', json = (f: string) => JSON.parse(readFileSync(D + f, 'utf8')), g = new NavGraph(); for (const f of ['nav-a', 'nav-c']) g.add(gunzipSync(readFileSync(`${D}${f}.bin`)));
const G = new Gazetteer(json('map.json').places, json('regions.json')); G.index(g); const find = (q: string) => G.search(q, 0, 2000), CITIES = ['Bakı', 'Gəncə', 'Qəbələ', 'Quba', 'Şamaxı'];
const start = (h: number) => (h & 1 ? g.b[h >> 1] : g.a[h >> 1]), end = (h: number) => (h & 1 ? g.a[h >> 1] : g.b[h >> 1]), step = (o: Partial<Step>): Step => ({ at: 0, kind: 'turn', dir: 90, name: '', exit: 0, ...o });
/** Every edge starts at the junction where the last one ended, and none is driven against a one-way sign. */
function connected(r: Route) { for (let i = 0; i < r.path.length; i++) { const h = r.path[i]; if (i && start(h) !== end(r.path[i - 1])) return `gap before edge ${i}`; if (h & 1 && g.one[h >> 1]) return `against one-way at edge ${i}`; } return ''; }

describe('routes between cities', () => {
  // shortest and longest believable distance by road, km
  const KM: Record<string, [number, number]> = { 'Bakı-Gəncə': [330, 390], 'Bakı-Qəbələ': [195, 235], 'Bakı-Quba': [155, 190], 'Bakı-Şamaxı': [105, 135], 'Gəncə-Qəbələ': [125, 185], 'Gəncə-Quba': [430, 530], 'Gəncə-Şamaxı': [205, 260], 'Qəbələ-Quba': [300, 370], 'Qəbələ-Şamaxı': [80, 105], 'Quba-Şamaxı': [220, 280] };
  for (const a of CITIES) for (const b of CITIES) if (a !== b) it(`${a} to ${b}`, () => {
    const p = find(a)[0], q = find(b)[0], r = g.route(p.x, p.z, q.x, q.z)!; expect(r).not.toBeNull(); expect(connected(r)).toBe(''); const [lo, hi] = KM[`${a}-${b}`] ?? KM[`${b}-${a}`], km = r.length / 1000; expect(km).toBeGreaterThan(lo); expect(km).toBeLessThan(hi);
    const v = km / (r.time / 3600); expect(v).toBeGreaterThan(50); expect(v).toBeLessThan(105); expect(r.gap).toBeLessThan(150); expect(r.when.length * 2).toBe(r.pts.length); expect(r.when[r.when.length - 1]).toBeCloseTo(r.time, 0); let sum = 0; for (let i = 2; i < r.pts.length; i += 2) sum += Math.hypot(r.pts[i] - r.pts[i - 2], r.pts[i + 1] - r.pts[i - 1]); expect(Math.abs(sum / r.length - 1)).toBeLessThan(1e-3);
    expect(r.turns[0].kind).toBe('start'); expect(r.turns[r.turns.length - 1].kind).toBe('end'); for (let i = 1; i < r.turns.length; i++) expect(r.turns[i].at).toBeGreaterThanOrEqual(r.turns[i - 1].at); for (const s of r.turns) for (const l of ['az', 'en'] as const) expect(say(l, s)).not.toMatch(/undefined|NaN|^\s*$/);
  }, 20000);
  it('has no way to Nakhchivan, and says that the networks are apart', () => { const a = find('Bakı')[0], b = find('Naxçıvan')[0]; expect(g.route(a.x, a.z, b.x, b.z)).toBeNull(); expect(g.why).toBe('split'); });
  it('leaves an isolated piece of road for the closest connected one', () => { let e = 0; while (!(g.part(e) >= 0 && g.size[g.part(e)] < 5 && g.len[e] > 60 && !g.one[e] && Math.abs(g.nx[g.a[e]]) < 20000)) e++; const i = (g.start[e] + g.start[e + 1]) >> 1, a = find('Bakı')[0], r = g.route(a.x, a.z, g.pts[i * 2], g.pts[i * 2 + 1])!; expect(r).not.toBeNull(); expect(connected(r)).toBe(''); expect(r.gap).toBeGreaterThan(0); });
  it('starts the way the car is facing if that costs little, else asks for a U-turn', () => { const p = toWorld(49.8437, 40.3706), q = toWorld(49.8703, 40.3938); for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = g.route(...p, ...q, x, z)!, dx = r.pts[2] - r.pts[0], dz = r.pts[3] - r.pts[1], along = dx * x + dz * z; if (Math.abs(along) / Math.hypot(dx, dz) > 0.5) expect(r.turns[0].kind).toBe(along > 0 ? 'start' : 'uturn'); } });
});
describe('manoeuvres', () => {
  const net = (edges: { p: number[][]; one?: boolean; name?: string; cls?: number }[]) => {   // a small graph in the file format; nodes are shared by position
    const v: number[] = [], zz = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n), u = (n: number) => { while (n > 127) { v.push((n & 127) | 128); n = Math.floor(n / 128); } v.push(n); }, ids = new Map<string, number>(), id = (q: number[]) => ids.get(q.join()) ?? (ids.set(q.join(), ids.size), ids.size - 1), names = ['', ...new Set(edges.map((e) => e.name ?? '').filter(Boolean))]; let last = 0;
    for (const e of edges) { const a = id(e.p[0]), b = id(e.p[e.p.length - 1]); u((e.cls ?? 4) | (e.one ? 16 : 0)); u(50); u(names.indexOf(e.name ?? '')); u(zz(a - last)); u(zz(b - a)); last = a; u(e.p.length); let x = 0, z = 0; for (const [X, Z] of e.p) { u(zz(X - x)); u(zz(Z - z)); x = X; z = Z; } }
    const h = new TextEncoder().encode(JSON.stringify({ n: edges.length, s: names })), out = new Uint8Array(4 + h.length + v.length); new DataView(out.buffer).setUint32(0, h.length, true); out.set(h, 4); out.set(v, 4 + h.length); const n = new NavGraph(); n.add(out); return n; };
  const kinds = (r: Route | null) => r!.turns.slice(1, -1).map((s) => [s.kind, s.name, Math.sign(s.dir), s.exit]);
  it('names a right turn at a crossing and is silent where the road only bends', () => { const n = net([{ p: [[0, 0], [0, -300]] }, { p: [[0, -300], [300, -300]], name: 'Nizami küç.' }, { p: [[0, -300], [0, -600]] }, { p: [[300, -300], [300, -600]], name: 'Nizami küç.' }]); expect(kinds(n.route(0, -10, 300, -590))).toEqual([['turn', 'Nizami küçəsi', 1, 0]]); });
  it('counts roundabout exits against the clock', () => {
    const c = (a: number) => [Math.round(30 * Math.sin((a * Math.PI) / 180)), Math.round(-30 * Math.cos((a * Math.PI) / 180))], arc = (a: number, b: number) => Array.from({ length: 5 }, (_, i) => c(a + ((b - a) * i) / 4)), far = (a: number) => c(a).map((v) => v * 10);   // angles clockwise from north
    const n = net([{ p: [far(180), c(180)] }, { p: [c(90), far(90)], name: 'Şərq' }, { p: [c(0), far(0)], name: 'Şimal' }, { p: [c(270), far(270)], name: 'Qərb' }, ...[[180, 90], [90, 0], [0, -90], [-90, -180]].map(([a, b]) => ({ p: arc(a, b), one: true }))]);
    const go = (a: number) => kinds(n.route(...(far(180) as [number, number]), ...(far(a) as [number, number]))); expect(go(90)).toEqual([['ring', 'Şərq', 1, 1]]); expect(go(0).map((q) => [q[0], q[1], q[3]])).toEqual([['ring', 'Şimal', 2]]); expect(go(270)).toEqual([['ring', 'Qərb', -1, 3]]); });
  it('does not take a square block of one-way streets for a roundabout', () => { const n = net([[[0, 0], [100, 0]], [[100, 0], [100, -100]], [[100, -100], [0, -100]], [[0, -100], [0, 0]]].map((p) => ({ p, one: true }))); expect(n.ring(0)).toBeNull(); });
});
describe('instructions in Azerbaijani', () => {
  it.each([[step({}), 'Sağa dönün'], [step({ dir: -90, name: 'Nizami küçəsi' }), 'Sola, Nizami küçəsinə dönün'], [step({ dir: 35, name: 'Bakı-Quba yolu' }), 'Azca sağa, Bakı-Quba yoluna dönün'], [step({ dir: -140 }), 'Kəskin sola dönün'], [step({ name: 'Əttarlar' }), 'Sağa dönün: Əttarlar'], [step({ kind: 'ring', exit: 3 }), 'Dairədə 3-cü çıxışdan çıxın'], [step({ kind: 'uturn' }), 'Geri dönün'], [step({ kind: 'keep', dir: -25 }), 'Sol tərəflə davam edin'], [step({ kind: 'exit' }), 'Sağdakı çıxışdan çıxın'], [step({ kind: 'end', dir: -80 }), 'Təyinat sol tərəfdədir'], [step({ kind: 'end', dir: 0 }), 'Təyinata çatırsınız']])('%#', (s, text) => expect(say('az', s)).toBe(text));
  it('ordinals and dative follow vowel harmony', () => { expect([1, 3, 6, 9, 10].map(nth)).toEqual(['1-ci', '3-cü', '6-cı', '9-cu', '10-cu']); expect([dative('Heydər Əliyev prospekti'), dative('Fəvvarələr meydanı'), dative('Nizami')]).toEqual(['Heydər Əliyev prospektinə', 'Fəvvarələr meydanına', '']); expect(fullName('Heydər Əliyev pr.')).toBe('Heydər Əliyev prospekti'); });
});
describe('search', () => {
  it('finds the cities with and without Azerbaijani letters, and by the English spelling', () => { for (const [name, ...q] of [['Bakı', 'bakı', 'baki', 'BAKU'], ['Gəncə', 'gəncə', 'gence', 'Ganja'], ['Qəbələ', 'QƏBƏLƏ', 'qebele', 'Gabala'], ['Quba', 'quba', 'Guba'], ['Şamaxı', 'şamaxı', 'samaxi', 'Shamakhi'], ['Şəki', 'sheki'], ['İmişli', 'imisli', 'İMİŞLİ']]) for (const w of q) expect(find(w)[0], w).toMatchObject({ name, kind: 'city' }); expect(fold('Şəki')).toBe('seki'); expect(latin('Naxçıvan')).toBe('nakhchivan'); });
  it('finds a district, routes to its centre and lists its places', () => { const r = find('Qəbələ rayonu'); expect(r[0]).toMatchObject({ kind: 'region', name: 'Qəbələ rayonu', town: 'Qəbələ' }); expect(r.slice(1, 5).every((f) => f.region === 'Qəbələ rayonu')).toBe(true); expect(find('abşeron')[0]).toMatchObject({ kind: 'region', town: 'Xırdalan' }); });
  it('every district is found by name and its centre is on a road', () => { for (const q of json('regions.json').regions) if (q[1] === 0) { expect(find(q[0])[0]?.name, q[0]).toBe(q[0]); expect(g.snap(q[2], q[3], 1000), q[0]).not.toBeNull(); } });
  it('finds streets, also with the town', () => { expect(find('nizami küçəsi').filter((f) => f.kind === 'street').length).toBeGreaterThan(3); expect(find('nizami gəncə').slice(0, 3)).toContainEqual(expect.objectContaining({ kind: 'street', town: 'Gəncə' })); const s = find('Neftçilər prospekti')[0]; expect(s).toMatchObject({ kind: 'street', town: 'Bakı' }); expect(g.snap(s.x, s.z, 20)).not.toBeNull(); });
  it('gives nothing for nonsense or one letter', () => { expect(find('zzqqww')).toEqual([]); expect(find('b')).toEqual([]); expect(find('rayonu')).not.toBeNull(); });
  it('knows where a point is', () => { expect(G.town(-1458, 2716)?.name).toBe('Bakı'); expect(G.region(-113237, -107815)).toBe('Quba rayonu'); expect(G.region(-295885, -31213)).toBe('Gəncə'); expect(G.region(25393, -10425)).toBe('Bakı'); });
});
it('time left falls with the road still to drive', () => { const a = find('Bakı')[0], b = find('Gəncə')[0], r = g.route(a.x, a.z, b.x, b.z)!, f = new Follower(r.pts); expect(f.length).toBeCloseTo(r.length, -2); expect(r.when.every((v, i) => !i || v >= r.when[i - 1])).toBe(true); });
