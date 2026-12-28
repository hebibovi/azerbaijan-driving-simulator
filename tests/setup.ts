import { afterEach } from 'vitest';
/** Long tests that never wait keep the worker from hearing the runner; after 60 s without an answer the whole run counts as failed. One short breath after each test is enough. */
afterEach(() => new Promise<void>((done) => { setTimeout(done, 0); }));
