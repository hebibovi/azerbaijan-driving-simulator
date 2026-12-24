import { expect, type Page, test } from '@playwright/test';
import type { Game } from '../src/game/Game';
declare const __ads: Game;
const boot = async (p: Page) => { const errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errs.push(m.text()); }); await p.goto('/'); await p.waitForSelector('#free-drive', { timeout: 60000 }); return errs; };
const start = async (p: Page) => { await p.click('#free-drive'); await p.waitForSelector('.gauge', { timeout: 60000 }); };
const st = (p: Page) => p.evaluate(() => { const s = __ads.car.s; return { x: s.x, y: s.y, z: s.z, v: __ads.car.speed, yaw: s.yaw, road: s.onRoad }; });

test('opens, stays small at startup, and drives with the keyboard', async ({ page }) => {
  let bytes = 0, packs = 0; page.on('response', async (r) => { if (r.url().includes('/packs/')) packs++; bytes += (await r.body().catch(() => Buffer.alloc(0))).length; });
  const errs = await boot(page); await start(page); await page.waitForTimeout(800);
  expect(packs).toBeGreaterThan(0); expect(packs).toBeLessThan(14); expect(bytes / 1e6).toBeLessThan(15); console.log('startup MB', (bytes / 1e6).toFixed(2), 'packs', packs);
  const a = await st(page); expect(a.road).toBe(true); await page.keyboard.down('KeyW'); await page.waitForTimeout(4000); const b = await st(page); expect(b.v).toBeGreaterThan(5); expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(8);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(700); await page.keyboard.up('KeyD'); expect((await st(page)).yaw).toBeGreaterThan(b.yaw); await page.keyboard.up('KeyW'); await page.keyboard.down('KeyS'); await page.waitForTimeout(2500); expect((await st(page)).v).toBeLessThan(b.v); await page.keyboard.up('KeyS');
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
test('every start point places the car on a real road', async ({ page }) => {
  await boot(page); await start(page); for (const id of ['bulvar', 'flame', 'heydar', 'ganjlik', 'airport', 'sumqayit', 'ganja', 'sheki']) { await page.evaluate((q) => __ads.spawnPlace(q), id); await page.waitForFunction(() => __ads.ready(200), null, { timeout: 60000 }); await page.waitForTimeout(400); const s = await st(page); expect(s.road, id).toBe(true); expect(s.y, id).toBeGreaterThan(-29); }
});
test('shows a clear message without WebGL 2', async ({ page }) => {
  await page.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, ...a: unknown[]) { return t === 'webgl2' ? null : (o as Function).call(this, t, ...a); } as never; }); await page.goto('/'); await expect(page.locator('h1')).toContainText('WebGL 2');
});
const garage = async (p: Page) => { await p.click('#open-garage'); await expect(p.locator('#drive-car')).toBeEnabled({ timeout: 20000 }); };
const look = async (p: Page, id: string, name: string) => { await p.click(`[data-car=${id}]`); await expect(p.locator('#car-name')).toHaveText(name); await expect(p.locator('#drive-car')).toBeEnabled({ timeout: 20000 }); };
test('garage: preview is separate from the choice; select and drive puts that car on the road', async ({ page }) => {
  const errs = await boot(page), player = () => page.evaluate(() => ({ id: __ads.model.root.uuid, top: __ads.car.power.top, paint: __ads.model.paint.color.getHex() })); const first = await player(); await garage(page);
  await expect(page.locator('#car-name')).toHaveText('BMW E60'); await expect(page.locator('#is-selected')).toBeVisible(); expect(await page.evaluate(() => __ads.room!.ref)).toBe('e60');
  await look(page, 'gt63', 'Mercedes-AMG GT 63'); await expect(page.locator('#is-selected')).toHaveCount(0); expect(await page.evaluate(() => __ads.room!.ref)).toBe('gt63'); expect(await player()).toEqual(first); await expect(page.locator('[data-spec=speed] dd')).toHaveText('176 km/h'); await expect(page.locator('[data-spec=mass] dd')).toHaveText('2025 kg');
  await page.keyboard.press('ArrowRight'); await expect(page.locator('#car-name')).toHaveText('Mercedes EQS'); await expect(page.locator('[data-spec=fuel] dd')).toHaveText('107.8 kWh'); await expect(page.locator('#drive-car')).toBeEnabled({ timeout: 20000 }); await page.keyboard.press('ArrowLeft'); await expect(page.locator('#car-name')).toHaveText('Mercedes-AMG GT 63'); await expect(page.locator('#drive-car')).toBeEnabled({ timeout: 20000 });
  await page.click('.paints button >> nth=4'); await page.click('#select-car'); await expect(page.locator('#is-selected')).toBeVisible(); await expect(page.locator('[data-car=gt63]')).toContainText('Selected'); expect(await player()).toMatchObject({ top: 62, paint: 0xa3161d });
  await page.click('#garage-menu'); await expect(page.locator('.car-row b')).toHaveText('Mercedes-AMG GT 63'); await page.waitForTimeout(500); await page.reload(); await page.waitForSelector('#free-drive', { timeout: 60000 }); await expect(page.locator('.car-row b')).toHaveText('Mercedes-AMG GT 63'); expect(await player()).toMatchObject({ top: 62, paint: 0xa3161d });
  await garage(page); await look(page, 'shahdag', 'Şahdağ 4x4'); await page.click('#drive-car'); await expect(page.locator('.v-load h1')).toHaveText('Şahdağ 4x4'); await page.waitForSelector('.gauge', { timeout: 60000 }); expect((await player()).top).toBe(44); expect(await page.evaluate(() => __ads.room)).toBeNull();
  await page.keyboard.down('KeyW'); await page.waitForTimeout(3000); expect((await st(page)).v).toBeGreaterThan(4); await page.keyboard.up('KeyW'); expect(errs).toEqual([]);
});
test('garage: categories filter the list', async ({ page }) => {
  await boot(page); await garage(page); await expect(page.locator('[data-car]')).toHaveCount(8); for (const [c, n] of [['sedan', 3], ['suv', 2], ['hatchback', 1], ['sports', 1], ['offroad', 1]] as const) { await page.click(`[data-cat=${c}]`); await expect(page.locator('[data-car]')).toHaveCount(n); await expect(page.locator('[data-car][aria-pressed=true]')).toHaveCount(1); await expect(page.locator('#drive-car')).toBeEnabled({ timeout: 20000 }); }
  await page.click('[data-cat=all]'); await expect(page.locator('[data-car]')).toHaveCount(8); await page.keyboard.press('Escape'); await expect(page.locator('#free-drive')).toBeVisible(); await page.waitForTimeout(300); expect(await page.evaluate(() => [__ads.room, __ads.car.power.top])).toEqual([null, 55]);
});
test('garage: browsing every car keeps only one preview in memory', async ({ page }) => {
  const seen = new Set<string>(); page.on('request', (r) => { const m = /cars\/(.+)\.bin/.exec(r.url()); if (m && r.method() === 'GET') seen.add(m[1]); }); await boot(page); expect([...seen].sort()).toEqual(['e60', 'lada', 'q3', 'veloster']); await garage(page); await page.waitForFunction(() => !__ads.stream.stats.pending, null, { timeout: 60000 }); const mem = () => page.evaluate(() => __ads.renderer.info.memory.geometries); const a = await mem(); expect(seen.size).toBe(4);
  const all = await page.locator('[data-car]').evaluateAll((e) => e.map((x) => x.getAttribute('data-car')!)); for (const id of [...all, ...all, 'gt63']) { await page.click(`[data-car=${id}]`); await expect(page.locator('#drive-car')).toBeEnabled({ timeout: 20000 }); await page.waitForTimeout(150); } expect(await mem()).toBeLessThan(a + 14);
  for (const id of ['eqs', 'modelx', 'lada', 'q3']) await page.click(`[data-car=${id}]`); await expect(page.locator('#drive-car')).toBeEnabled({ timeout: 20000 }); expect(await page.evaluate(() => __ads.room!.ref)).toBe('q3-hi');
});
test('garage: a car whose file is missing or broken cannot be chosen', async ({ browser }) => {
  const c = await browser.newContext({ serviceWorkers: 'block' }), page = await c.newPage(); /* the worker would fetch past these routes */ await page.route('**/cars/eqs.bin*', (r) => r.fulfill({ status: 404 })); await page.route('**/cars/modelx.bin*', (r) => (r.request().method() === 'HEAD' ? r.fulfill({ status: 200, contentType: 'application/octet-stream' }) : r.fulfill({ status: 500 }))); await boot(page); await garage(page);
  await expect(page.locator('[data-car=eqs]')).toBeDisabled(); await expect(page.locator('[data-car=eqs]')).toContainText('Not available'); await expect(page.locator('[data-car=modelx]')).toBeEnabled(); await page.click('[data-car=modelx]'); await expect(page.locator('.g-fail')).toContainText('Tesla Model X'); await expect(page.locator('#car-name')).toHaveText('BMW E60'); await expect(page.locator('[data-car=modelx]')).toBeDisabled(); await expect(page.locator('#drive-car')).toBeEnabled(); await c.close();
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
