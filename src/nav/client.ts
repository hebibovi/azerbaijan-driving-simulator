import type { Route } from './graph';
import type { Found, NavReq, Where } from './nav.worker';
import type { Place, Region } from './search';
/** Main-thread side of the navigation worker, including a raster tile cache for map and minimap. */
export class Nav {
  private w = new Worker(new URL('./nav.worker.ts', import.meta.url), { type: 'module' }); private seq = 0; private wait = new Map<number, (v: never) => void>(); private tiles = new Map<string, { b: ImageBitmap | null; stage: number; req: number }>();
  places: Place[] = []; regions: Region[] = []; /** why the last route failed */ why: '' | 'far' | 'split' = ''; stage = 0; onStage: (n: number) => void = () => {}; onTile: () => void = () => {}; onError: (of: string) => void = () => {}; private asked = false;
  constructor(private base: string, private v: string) {
    this.w.onmessage = (e) => { const m = e.data;
      if (m.t === 'ready') { this.stage = m.stage; if (m.places) this.places = m.places; if (m.regions) this.regions = m.regions; this.onStage(m.stage); } else if (m.t === 'tile') { const t = this.tiles.get(m.id); if (t) { t.b?.close(); t.b = m.bitmap; t.stage = m.stage; } else m.bitmap.close(); this.onTile(); }
      else if (m.t === 'error') { console.warn('nav', m.of, m.error); if (m.of === 'more') this.asked = false; if (m.id) { this.wait.get(m.id)?.(null as never); this.wait.delete(m.id); } this.onError(m.of); } else { if (m.t === 'route') this.why = m.why; this.wait.get(m.id)?.((m.t === 'route' ? m.route : m.t === 'where' ? m.where : m.found) as never); this.wait.delete(m.id); } };
    this.init();
  }
  private post(m: NavReq) { this.w.postMessage(m); }
  init() { this.post({ t: 'init', base: this.base, v: this.v }); }
  more() { if (this.asked || !this.stage) return; this.asked = true; this.post({ t: 'more', base: this.base, v: this.v }); }
  route(a: number[], b: number[]) { return new Promise<Route | null>((r) => { const id = ++this.seq; this.wait.set(id, r as never); this.post({ t: 'route', id, a, b }); }); }
  search(q: string, x: number, z: number) { return new Promise<Found[] | null>((r) => { const id = ++this.seq; this.wait.set(id, r as never); this.post({ t: 'search', id, q, x, z }); }); }
  where(x: number, z: number) { return new Promise<Where | null>((r) => { const id = ++this.seq; this.wait.set(id, r as never); this.post({ t: 'where', id, x, z }); }); }
  tile(mpp: number, tx: number, tz: number): ImageBitmap | null {
    if (!this.stage) return null; const id = mpp + '/' + tx + '/' + tz; let t = this.tiles.get(id); if (t) { this.tiles.delete(id); this.tiles.set(id, t); } else { t = { b: null, stage: 0, req: 0 }; this.tiles.set(id, t); if (this.tiles.size > 140) { const [k, o] = this.tiles.entries().next().value!; o.b?.close(); this.tiles.delete(k); } }
    if (t.req < this.stage) { t.req = this.stage; this.post({ t: 'tile', id, mpp, tx, tz }); } return t.b;
  }
  /** Paint tiles for a north-up view centred on x,z; the caller sets any rotation. */
  paint(k: CanvasRenderingContext2D, x: number, z: number, mpp: number, half: number) {
    const lv = 2 ** Math.max(0, Math.min(11, Math.round(Math.log2(mpp)))), size = 256 * lv, r = half * mpp; for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) { const b = this.tile(lv, i, j); if (b) k.drawImage(b, (i * size - x) / mpp, (j * size - z) / mpp, size / mpp + 0.6, size / mpp + 0.6); }
  }
  dispose() { this.w.terminate(); for (const t of this.tiles.values()) t.b?.close(); }
}
