/** What the player can do, and the keys for it. Keys are physical positions (KeyboardEvent.code), so they do not move with the keyboard language. */
export const ACTIONS = ['gas', 'brake', 'left', 'right', 'hand', 'gearbox', 'gearUp', 'gearDown', 'neutral', 'lights', 'high', 'indL', 'indR', 'hazard', 'wipers', 'horn', 'use', 'station', 'camera', 'reset', 'map', 'time', 'weather', 'autopilot', 'perf', 'sounds', 'meme1', 'meme2', 'meme3', 'meme4', 'hush', 'run', 'emote'] as const;
export type Action = (typeof ACTIONS)[number];
/** Two keys per action; '' is an empty place. */
export type Binds = Record<Action, [string, string]>;
export const DEFAULTS: Binds = {
  gas: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], hand: ['Space', ''], gearbox: ['KeyZ', ''], gearUp: ['KeyF', ''], gearDown: ['KeyQ', ''], neutral: ['KeyX', ''],
  lights: ['KeyH', ''], high: ['KeyI', ''], indL: ['KeyL', ''], indR: ['KeyK', ''], hazard: ['KeyJ', ''], wipers: ['KeyV', ''], horn: ['KeyB', ''], use: ['KeyE', ''], station: ['KeyG', ''], camera: ['KeyC', ''], reset: ['KeyR', ''], map: ['KeyM', ''], time: ['KeyN', ''], weather: ['KeyU', ''], autopilot: ['KeyT', ''], perf: ['KeyP', 'F3'], sounds: ['Digit0', ''], meme1: ['Digit1', ''], meme2: ['Digit2', ''], meme3: ['Digit3', ''], meme4: ['Digit4', ''], hush: ['Digit9', ''], run: ['ShiftLeft', 'ShiftRight'], emote: ['KeyY', ''],
};
/** Taking the wheel back from the autopilot. */
export const DRIVING: ReadonlySet<Action> = new Set<Action>(['gas', 'brake', 'left', 'right', 'hand', 'gearUp', 'gearDown', 'neutral']);
/** Escape always pauses. The rest belongs to the browser or system: Ctrl with W would close the tab. */
export const allowed = (code: string) => /^[A-Z][A-Za-z0-9]{1,24}$/.test(code) && !/^(Escape|Tab|Enter|F5|F6|F11|F12|Control|Alt|Meta|OS|ContextMenu|CapsLock|PrintScreen|Unidentified)/.test(code);
export const actionOf = (b: Binds, code: string) => ACTIONS.find((a) => b[a].includes(code));
/** Put a key in one place. If another action had it, that action gets the key it replaces, so nothing is doubled. */
export function bind(b: Binds, a: Action, slot: 0 | 1, code: string): Binds {
  if (!allowed(code)) return b; const old = b[a][slot], n = Object.fromEntries(ACTIONS.map((k) => [k, b[k].map((c) => (c === code ? old : c))])) as Binds; n[a][slot] = code; return n;
}
/** Saved keys may be old or damaged: unknown entries go, a key counts once, and an action left without any key gets its default back if that is free. */
export function cleanBinds(raw: unknown): Binds {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, used = new Set<string>(), out = {} as Binds;
  for (const a of ACTIONS) { const q = Array.isArray(r[a]) ? (r[a] as unknown[]) : null; out[a] = [0, 1].map((i) => { const c = q?.[i]; if (typeof c !== 'string' || !allowed(c) || used.has(c)) return ''; used.add(c); return c; }) as [string, string]; }
  for (const a of ACTIONS) if (!out[a][0] && !out[a][1]) out[a] = DEFAULTS[a].map((c) => { if (!c || used.has(c)) return ''; used.add(c); return c; }) as [string, string];
  return out;
}
const NAMES: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Shift', ShiftRight: 'Shift →', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`' };
export const keyName = (code: string) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
/** All keys of some actions, first places only, for the help list. */
export const keysFor = (b: Binds, ...a: Action[]) => a.map((k) => keyName(b[k][0] || b[k][1]) || '–').join(' ');
