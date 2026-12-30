import type { Controls } from '../vehicle/physics';
import { type Action, actionOf, type Binds } from './bindings';
export class Input {
  /** keys held now, any number at once */ down = new Set<string>(); /** on-screen controls held now */ held = new Set<Action>(); drag = { x: 0, y: 0, active: false, last: 0, id: -1, px: 0, py: 0 }; zoom = 1; private off: (() => void)[] = [];
  constructor(el: HTMLElement, private action: (a: Action | 'pause') => void, private enabled: () => boolean, private binds: () => Binds) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    on(window, 'keydown', (e) => { const el = e.target as HTMLInputElement; if ((el.tagName === 'INPUT' && (el.type !== 'range' || /^(Arrow|Page|Home|End)/.test(e.code))) || el.tagName === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return; const a = e.code === 'Escape' ? 'pause' : actionOf(this.binds(), e.code); if (a && a !== 'pause' && this.enabled()) e.preventDefault(); if (!e.repeat) { this.down.add(e.code); if (a) this.fire(a); } });
    on(window, 'keyup', (e) => this.down.delete(e.code)); on(window, 'blur', () => this.clear());
    on(el, 'pointerdown', (e) => { if (this.drag.active) return; Object.assign(this.drag, { active: true, id: e.pointerId, px: e.clientX, py: e.clientY }); el.setPointerCapture?.(e.pointerId); }); for (const k of ['pointerup', 'pointercancel'] as const) on(window, k, (e) => { if (e.pointerId === this.drag.id) this.drag.active = false; });
    on(window, 'pointermove', (e) => { const d = this.drag; if (!d.active || e.pointerId !== d.id) return; const mx = e.clientX - d.px, my = e.clientY - d.py; d.px = e.clientX; d.py = e.clientY; this.drag.x += mx * 0.005; this.drag.y = Math.min(0.9, Math.max(-0.15, this.drag.y + my * 0.004)); this.drag.last = performance.now(); });
    on(el, 'wheel', (e) => { this.zoom = Math.min(2.4, Math.max(0.6, this.zoom * (1 + e.deltaY * 0.001))); }, { passive: true });
  }
  private again = false; private fire(a: Action | 'pause') { if (a === 'brake') this.again = true; this.action(a); }
  clear() { this.down.clear(); this.held.clear(); }
  /** Whether an action is held, on any of its keys or on the screen. */
  on(a: Action) { return this.held.has(a) || this.binds()[a].some((c) => this.down.has(c)); }
  /** An on-screen control behaves like its key. */
  press(a: Action) { if (this.held.has(a)) return; this.held.add(a); this.fire(a); }
  controls(): Controls { const again = this.again; this.again = false; const d = (a: Action) => (this.on(a) ? 1 : 0); return { throttle: d('gas'), brake: d('brake'), steer: d('right') - d('left'), hand: !!d('hand'), again }; }
  dispose() { this.off.forEach((f) => f()); }
}
