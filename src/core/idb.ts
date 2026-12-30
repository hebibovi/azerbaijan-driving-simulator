// Small promise wrapper; every call degrades to a no-op when IndexedDB is unavailable (private mode, sandboxed frames).
const DB = 'ads', V = 1;
let db: Promise<IDBDatabase | null> | null = null;
function open() {
  return (db ??= new Promise((res) => {
    try {
      const r = indexedDB.open(DB, V);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('packs').createIndex('used', 'used'); };
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); }; r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch { res(null); }
  }));
}
async function run<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await open(); if (!d) return undefined;
  return new Promise((res) => { try { const t = d.transaction(store, mode), q = f(t.objectStore(store)); t.oncomplete = () => res(q ? q.result : undefined); t.onerror = t.onabort = () => res(undefined); } catch { res(undefined); } });
}
export const kvGet = <T>(k: string) => run<T>('kv', 'readonly', (s) => s.get(k) as IDBRequest<T>);
/** Committed at once: otherwise a slow page that is closed right after a change loses it. */
export const kvSet = (k: string, v: unknown) => run('kv', 'readwrite', (s) => { const q = s.put(v, k); s.transaction.commit?.(); return q; });
export const kvKeys = () => run('kv', 'readonly', (s) => s.getAllKeys()) as Promise<IDBValidKey[] | undefined>;
export const kvDel = (k: string) => run('kv', 'readwrite', (s) => { const q = s.delete(k); s.transaction.commit?.(); return q; });

interface Cached { v: string; data: ArrayBuffer; used: number }
export async function packGet(name: string, version: string) {
  const c = await run<Cached>('packs', 'readonly', (s) => s.get(name) as IDBRequest<Cached>);
  return c && c.v === version ? c.data : undefined;      // other version = stale
}
let puts = 0;
export async function packPut(name: string, version: string, data: ArrayBuffer, maxPacks = 400) {
  await run('packs', 'readwrite', (s) => s.put({ v: version, data, used: Date.now() } satisfies Cached, name));
  if (++puts % 20 === 0) { // evict the oldest beyond the budget (~60-100 MB)
    const n = (await run<number>('packs', 'readonly', (s) => s.count())) ?? 0;
    if (n > maxPacks) await run('packs', 'readwrite', (s) => { let k = n - maxPacks; s.index('used').openCursor().onsuccess = (e) => { const c = (e.target as IDBRequest<IDBCursorWithValue | null>).result; if (c && k-- > 0) { c.delete(); c.continue(); } }; });
  }
}
