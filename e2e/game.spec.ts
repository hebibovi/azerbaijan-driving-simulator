import { expect, type Page, test } from '@playwright/test';
import type { Game } from '../src/game/Game';
import { PLACES as ALL } from '../src/game/places';
const PLACES = ALL.map((p) => p.id);
declare const __ads: Game;
const boot = async (p: Page) => { const errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errs.push(m.text()); }); await p.goto('/'); await p.waitForSelector('#free-drive', { timeout: 60000 }); return errs; };
const start = async (p: Page) => { await p.click('#free-drive'); await p.waitForSelector('.gauge', { timeout: 60000 }); };
const st = (p: Page) => p.evaluate(() => { const s = __ads.car.s; return { x: s.x, y: s.y, z: s.z, v: __ads.car.speed, yaw: s.yaw, road: s.onRoad }; });

test('opens, stays small at startup, and drives with the keyboard', async ({ page }) => {
  let bytes = 0, packs = 0; page.on('response', async (r) => { if (r.url().includes('/packs/')) packs++; bytes += (await r.body().catch(() => Buffer.alloc(0))).length; });
  const errs = await boot(page); await start(page); await page.waitForTimeout(800);
  expect(packs).toBeGreaterThan(0); expect(packs).toBeLessThan(14); expect(bytes / 1e6).toBeLessThan(15); console.log('startup MB', (bytes / 1e6).toFixed(2), 'packs', packs);
  const a = await st(page); expect(a.road).toBe(true); await page.keyboard.down('KeyW'); await page.waitForTimeout(4000); const b = await st(page); expect(b.v).toBeGreaterThan(5); expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(8);
  await page.keyboard.down('KeyD'); await page.waitForFunction((y) => __ads.car.s.yaw > y + 0.05, b.yaw, { timeout: 6000 }); await page.keyboard.up('KeyD'); await page.keyboard.up('KeyW'); await page.keyboard.down('KeyS'); await page.waitForTimeout(2500); expect((await st(page)).v).toBeLessThan(b.v); await page.keyboard.up('KeyS');
  await page.keyboard.press('KeyR'); await page.waitForTimeout(500); expect((await st(page)).road).toBe(true); for (let i = 0; i < 3; i++) { await page.keyboard.press('KeyC'); await page.waitForTimeout(200); }
  await page.keyboard.press('KeyP'); await expect(page.locator('#perf')).toContainText('Draw calls'); await page.keyboard.press('Escape'); await expect(page.locator('.pause')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('.gauge')).toBeVisible(); expect(errs).toEqual([]);
});
test('minimap draws roads; map search, route and click destination work', async ({ page }) => {
  const errs = await boot(page); await start(page); await page.waitForFunction(() => __ads.nav.stage > 0); await page.waitForTimeout(1500);
  const colours = await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('#minimap')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, s = new Set<number>(); for (let i = 0; i < d.length; i += 4) s.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); return s.size; }); expect(colours).toBeGreaterThan(20);
  await page.keyboard.press('KeyM'); await page.waitForFunction(() => __ads.nav.stage > 1, null, { timeout: 60000 }); await page.fill('#search', 'nizami'); await expect(page.locator('.find li').first()).toBeVisible(); await page.keyboard.press('Enter'); await expect(page.locator('.trip b')).toContainText(/km| m/, { timeout: 20000 }); expect(await page.evaluate(() => __ads.route!.length)).toBeGreaterThan(50);
  await page.mouse.click(700, 160); await page.waitForTimeout(1500); await expect(page.locator('.trip')).toBeVisible(); await page.click('.trip .go'); await expect(page.locator('.sign')).toBeVisible(); expect(errs).toEqual([]);
});
test('recovers from WebGL context loss', async ({ page }) => {
  await boot(page); await start(page); await page.evaluate(() => { const e = __ads.renderer.getContext().getExtension('WEBGL_lose_context')!; e.loseContext(); setTimeout(() => e.restoreContext(), 700); }); await expect(page.locator('.note')).toBeVisible(); await expect(page.locator('.note')).toBeHidden({ timeout: 20000 }); await page.waitForTimeout(2500);
  const lum = await page.evaluate(() => { const g = __ads; g.renderer.render(g.scene, g.cam); const gl = g.renderer.getContext(), a = new Uint8Array(4 * 400), s = new Set<string>(); for (let i = 1; i < 10; i++) { gl.readPixels(0, Math.floor((g.canvas.height * i) / 10), 400, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); for (let k = 0; k < 1600; k += 40) s.add([a[k] >> 3, a[k + 1] >> 3, a[k + 2] >> 3].join()); } return s.size; }); expect(lum).toBeGreaterThan(12);
});
test('survives a network interruption and retries failed packs', async ({ page }) => {
  await boot(page); await start(page); await page.route('**/packs/**', (r) => r.abort()); await page.evaluate(() => __ads.spawnPlace('sumqayit')); await expect(page.locator('.note')).toBeVisible({ timeout: 30000 }); await page.unroute('**/packs/**'); await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.waitForFunction(() => __ads.ready(300), null, { timeout: 45000 }); await expect(page.locator('.note')).toBeHidden({ timeout: 20000 });
});
test('a refresh reuses cached packs and offers Continue', async ({ page }) => {
  await boot(page); await start(page); await page.waitForFunction(() => __ads.stream.stats.pending === 0 && __ads.stream.stats.misses > 0); await page.evaluate(() => __ads.save()); await page.waitForTimeout(700); let packs = 0; page.on('request', (r) => { if (r.url().includes('/packs/')) packs++; });
  await page.reload(); await page.waitForSelector('#free-drive'); await page.click('.alt:has-text("Continue")'); await page.waitForSelector('.gauge', { timeout: 60000 }); expect(packs).toBe(0); expect(await page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
});
test('streams across the city without leaking GPU resources', async ({ page }) => {
  await boot(page); await start(page); const mem = () => page.evaluate(() => ({ g: __ads.renderer.info.memory.geometries, t: __ads.renderer.info.memory.textures, c: __ads.stream.stats.chunks })); await page.waitForFunction(() => __ads.ready(700) && !__ads.stream.stats.pending, null, { timeout: 60000 }); const a = await mem();
  for (const id of ['flame', 'heydar', 'ganjlik', 'sumqayit', 'ganja', 'bulvar']) { await page.evaluate((q) => __ads.spawnPlace(q), id); await page.waitForFunction(() => __ads.ready(700) && !__ads.stream.stats.pending, null, { timeout: 60000 }); expect((await mem()).c).toBeLessThan(36); } await page.waitForTimeout(2500); const b = await mem(); console.log('resources', JSON.stringify(a), JSON.stringify(b)); expect(b.g).toBeLessThan(a.g * 1.35 + 12); expect(b.t).toBeLessThan(a.t * 1.35 + 8);
});
for (const [n, LIST] of [PLACES.slice(0, 8), PLACES.slice(8)].entries()) test(`every start point places the car on a real road, part ${n + 1}`, async ({ page }) => {
  await boot(page); await start(page); for (const id of LIST) { await page.evaluate((q) => __ads.spawnPlace(q), id); await page.waitForFunction(() => __ads.ready(200), null, { timeout: 60000 }); await page.waitForTimeout(400); const s = await st(page); expect(s.road, id).toBe(true); expect(s.y, id).toBeGreaterThan(-29); }
});
test('shows a clear message without WebGL 2', async ({ page }) => {
  await page.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, ...a: unknown[]) { return t === 'webgl2' ? null : (o as Function).call(this, t, ...a); } as never; }); await page.goto('/'); await expect(page.locator('h1')).toContainText('WebGL 2');
});
test('car choice changes the car, survives a refresh and drives', async ({ page }) => {
  const errs = await boot(page); await page.click('#open-garage'); await expect(page.locator('#car-name')).toHaveText('BMW E60'); const first = await page.evaluate(() => __ads.model.root.uuid);
  await page.click('[data-car=gt63]'); await expect(page.locator('#car-name')).toHaveText('Mercedes-AMG GT 63'); await expect(page.locator('#drive-car')).toBeEnabled({ timeout: 20000 }); expect(await page.evaluate(() => __ads.model.root.uuid)).not.toBe(first);
  await page.keyboard.press('ArrowRight'); await expect(page.locator('#car-name')).toHaveText('BMW M4 Competition'); await page.keyboard.press('ArrowLeft'); await page.click('.paints button >> nth=4'); await page.waitForTimeout(600);
  await page.reload(); await page.waitForSelector('#free-drive', { timeout: 60000 }); await expect(page.locator('.car-row b')).toHaveText('Mercedes-AMG GT 63'); expect(await page.evaluate(() => [__ads.model.paint.color.getHex(), __ads.car.power.top])).toEqual([0xa3161d, 62]);
  await page.click('#open-garage'); await page.click('#drive-car'); await page.waitForSelector('.gauge', { timeout: 60000 }); await page.keyboard.down('KeyW'); await page.waitForTimeout(3000); expect((await st(page)).v).toBeGreaterThan(4); expect(errs).toEqual([]);
});
test('changing graphics in the menu does not touch the saved place; a new drive starts without the old route', async ({ page }) => {
  const errs = await boot(page), saved = () => page.evaluate(() => new Promise((r) => { const q = indexedDB.open('ads', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('save'); g.onsuccess = () => { q.result.close(); r(g.result ?? null); }; }; }));
  await page.waitForFunction(() => __ads.ready(), null, { timeout: 60000 }); await page.click('.seg button:has-text("Medium")'); await page.waitForTimeout(700); expect(await saved()).toBeNull();
  await start(page); await page.waitForFunction(() => __ads.nav.stage > 0); await page.evaluate(async () => { const s = __ads.car.s; await __ads.setDestination(s.x + 1200, s.z - 600, 'x'); }); await page.keyboard.press('KeyT'); await page.waitForTimeout(300); expect((await page.evaluate(() => __ads.follow !== null))).toBe(true);
  await page.keyboard.press('Escape'); await page.click('.pause .row .alt'); expect(await saved()).not.toBeNull(); await start(page); await page.waitForTimeout(1500); expect(await page.evaluate(() => [__ads.route, __ads.car.speed])).toEqual([null, 0]); expect(errs).toEqual([]);
});
test('leaving a performance test returns the car and the game still starts', async ({ page }) => {
  const errs = await boot(page); await page.click('.places button >> nth=3'); await start(page); const a = await st(page); await page.evaluate(() => void __ads.benchmark(30)); await page.waitForFunction(() => __ads.follow && document.querySelector('.gauge'), null, { timeout: 60000 }); await page.waitForTimeout(1500);
  await page.keyboard.press('Escape'); await expect(page.locator('.pause')).toBeVisible(); await page.waitForFunction(() => __ads.ready(), null, { timeout: 60000 }); const b = await st(page); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(3);
  await page.click('.pause .row .alt'); await start(page); expect(errs).toEqual([]);
});
test('a phone can be driven with the on-screen controls', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 800, height: 360 }, hasTouch: true, isMobile: true }), page = await c.newPage(), errs = await boot(page); await page.tap('#free-drive'); await page.waitForSelector('.touch', { timeout: 60000 });
  const cdp = await c.newCDPSession(page), mid = async (k: string) => { const b = (await page.locator(`[data-code=${k}]`).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, W = { ...(await mid('KeyW')), id: 1 }, D = { ...(await mid('KeyD')), id: 2 }, A = { ...(await mid('KeyA')), id: 2 }, S = { ...(await mid('KeyS')), id: 1 };
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints }), keys = () => page.evaluate(() => [...__ads.input.down].sort().join());
  const a = await st(page); await touch('touchStart', [W]); await page.waitForTimeout(3000); expect((await st(page)).v).toBeGreaterThan(4); await touch('touchStart', [W, D]); expect(await keys()).toBe('KeyD,KeyW'); await page.waitForTimeout(700); expect((await st(page)).yaw).toBeGreaterThan(a.yaw);
  await touch('touchMove', [W, A]); expect(await keys()).toBe('KeyA,KeyW'); await touch('touchEnd', []); expect(await keys()).toBe(''); const v = (await st(page)).v; await touch('touchStart', [S]); await page.waitForTimeout(1200); expect((await st(page)).v).toBeLessThan(v); await touch('touchEnd', []);
  await page.tap('.touch-top button:last-child'); await expect(page.locator('.pause')).toBeVisible(); expect(errs).toEqual([]); await c.close();
});
test('the brake stops the car and holds it, a second press reverses', async ({ page }) => {
  await boot(page); await start(page); await page.evaluate(() => { __ads.traffic.max = 0; __ads.traffic.clear(); }); await page.keyboard.down('KeyW'); await page.waitForTimeout(3000); await page.keyboard.up('KeyW'); await page.keyboard.down('KeyS'); await page.waitForTimeout(5000); expect(Math.abs((await st(page)).v)).toBeLessThan(0.05);
  await page.keyboard.up('KeyS'); await page.waitForTimeout(300); await page.keyboard.down('KeyS'); await page.waitForFunction(() => __ads.car.speed < -1, null, { timeout: 6000 });
});
test('driving into the sea puts the car back on the road', async ({ page }) => {
  await boot(page); await start(page); await page.waitForTimeout(800); const a = await st(page); expect(await page.evaluate(() => { const G = __ads.stream.ground, s = __ads.car.s; for (let r = 40; r < 700; r += 20) for (let q = 0; q < 6.3; q += 0.2) { const x = s.x + Math.sin(q) * r, z = s.z - Math.cos(q) * r; if (G.get(Math.floor(x / 500), Math.floor(z / 500)) && G.water(x, z, G.terrain(x, z))) { Object.assign(s, { x, z, y: G.terrain(x, z) }); return true; } } return false; })).toBe(true);
  await expect(page.locator('.note.ok')).toBeVisible({ timeout: 5000 }); const b = await st(page); expect(b.road).toBe(true); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(5);
});
test('time of day can be chosen, is remembered, and N steps through it', async ({ page }) => {
  const errs = await boot(page); await page.click('[data-time=night]'); await start(page); await page.waitForTimeout(3500); const sun = () => page.evaluate(() => [__ads.hour, __ads.sun.intensity]); expect(await sun()).toEqual([23, 0.55]);
  await page.keyboard.press('KeyN'); await page.waitForTimeout(800); expect((await sun())[0]).not.toBe(23); await page.keyboard.press('KeyN'); await page.waitForTimeout(4500); expect((await sun())[0]).toBe(13); expect((await sun())[1]).toBeGreaterThan(3); await page.keyboard.press('KeyN'); await page.waitForTimeout(500);
  await page.reload(); await page.waitForSelector('#free-drive', { timeout: 60000 }); await expect(page.locator('[data-time=sunset]')).toHaveAttribute('aria-pressed', 'true'); expect(errs).toEqual([]);
});
test('traffic fills the street around the player and stays within the draw budget', async ({ page }) => {
  const errs = await boot(page); await start(page); await page.waitForFunction(() => __ads.traffic.agents.filter((a) => a.on).length >= 10, null, { timeout: 20000 }); await page.waitForTimeout(2000);
  const r = await page.evaluate(() => { const s = __ads.car.s, i = __ads.renderer.info.render; return { near: __ads.traffic.agents.filter((a) => a.on && Math.hypot(a.x - s.x, a.z - s.z) < 370).length, calls: i.calls, tris: i.triangles }; }); expect(r.near).toBeGreaterThan(8); expect(r.calls).toBeLessThan(150); expect(r.tris).toBeLessThan(300000); expect(errs).toEqual([]);
});
