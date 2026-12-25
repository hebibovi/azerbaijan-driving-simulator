// Constrained-hardware benchmark. Usage: node tools/bench.mjs [profile] [seconds] [cpuThrottle] [mbps] [label]
// Needs `npm run preview`. Appends to benchmarks/results.jsonl. In a machine without a GPU, FPS is software-rendered.
import { chromium } from '@playwright/test'; import { appendFileSync, mkdirSync } from 'node:fs';
const [, , profile = 'low', secs = '45', cpu = '1', mbps = '0', label = 'run'] = process.argv;
const b = await chromium.launch({ args: process.env.GPU ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }), c = await p.context().newCDPSession(p);
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
if (+mbps) { await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: (+mbps * 1e6) / 8, uploadThroughput: 1e6 / 8 }); }
if (+cpu > 1) await c.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
const t0 = Date.now(); await p.goto('http://localhost:4173/'); await p.waitForSelector('#free-drive', { timeout: 120000 }); const menu = Date.now() - t0; await p.click('#open-settings'); await p.click(`.seg button:has-text("${profile[0].toUpperCase() + profile.slice(1)}")`); await p.waitForTimeout(500); const t1 = Date.now(); await p.click('#go-home'); await p.click('#free-drive'); await p.click('#start-drive'); await p.waitForSelector('.gauge', { timeout: 120000 }); const drive = Date.now() - t1;
const run = p.evaluate((s) => __ads.benchmark(s), +secs); if (process.env.SHOT) { await p.waitForTimeout(+secs * 600); await p.screenshot({ path: process.env.SHOT }); }
const r = await run, out = { label, cpuThrottle: +cpu, mbps: +mbps, menuMs: menu, driveMs: drive, ...r }; mkdirSync('benchmarks', { recursive: true }); appendFileSync('benchmarks/results.jsonl', JSON.stringify(out) + '\n'); console.log(JSON.stringify(out)); await b.close();
