export class HttpError extends Error { constructor(public status: number, url: string) { super(`HTTP ${status} for ${url}`); } }
/** fetch with timeout and exponential backoff; 4xx fail immediately. */
export async function getBytes(url: string, tries = 3, timeout = 20000, wait = 400): Promise<ArrayBuffer> {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(timeout) }); if (!r.ok) throw new HttpError(r.status, url); return await r.arrayBuffer(); }
    catch (e) { if (i + 1 >= tries || (e instanceof HttpError && e.status < 500 && e.status !== 429)) throw e; await new Promise((s) => setTimeout(s, wait * 2 ** i)); }
  }
}
