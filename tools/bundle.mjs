// Optional deploy variant for hosts that limit the number of files: dist/ -> dist-bundled/ with grouped packs.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const O = 'dist-bundled', N = { a: 2, c: 4 }, man = JSON.parse(readFileSync('dist/data/manifest.json', 'utf8')), g = new Map();
rmSync(O, { recursive: true, force: true }); cpSync('dist', O, { recursive: true, filter: (s) => !/data\/packs\/.|sw\.js$|cyrillic|vietnamese/.test(s) }); mkdirSync(O + '/data/packs', { recursive: true });
for (const n of Object.keys(man.packs)) { const [i, j] = n.slice(1).split('_').map(Number), k = N[n[0]], b = `b-${n[0]}${Math.floor(i / k)}_${Math.floor(j / k)}`; (g.get(b) ?? g.set(b, []).get(b)).push(n); }
let max = 0; for (const [b, ns] of g) { const h = {}, parts = []; let o = 0; for (const n of ns) { const d = readFileSync(`dist/data/packs/${n}.bin`); h[n] = [o, d.length]; o += d.length; parts.push(d); } const H = Buffer.from(JSON.stringify(h)), L = Buffer.alloc(4); L.writeUInt32LE(H.length); const out = Buffer.concat([L, H, ...parts]); max = Math.max(max, out.length); writeFileSync(`${O}/data/packs/${b}.bin`, out); }
writeFileSync(O + '/data/manifest.json', JSON.stringify({ ...man, bundle: N })); console.log(g.size, 'bundles, largest', (max / 1e6).toFixed(2), 'MB');
