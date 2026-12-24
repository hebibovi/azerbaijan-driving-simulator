import type { Controls } from '../vehicle/physics';
export class Input {
  down = new Set<string>(); drag = { x: 0, y: 0, active: false, last: 0, id: -1, px: 0, py: 0 }; zoom = 1; private off: (() => void)[] = [];
  constructor(el: HTMLElement, private action: (code: string) => void, private enabled: () => boolean) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    on(window, 'keydown', (e) => { if ((e.target as HTMLElement).tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F3'].includes(e.code) && this.enabled()) e.preventDefault(); if (!e.repeat) { this.down.add(e.code); this.note(e.code); this.action(e.code); } });
    on(window, 'keyup', (e) => this.down.delete(e.code)); on(window, 'blur', () => this.down.clear());
    on(el, 'pointerdown', (e) => { if (this.drag.active) return; Object.assign(this.drag, { active: true, id: e.pointerId, px: e.clientX, py: e.clientY }); el.setPointerCapture?.(e.pointerId); }); for (const k of ['pointerup', 'pointercancel'] as const) on(window, k, (e) => { if (e.pointerId === this.drag.id) this.drag.active = false; });
    on(window, 'pointermove', (e) => { const d = this.drag; if (!d.active || e.pointerId !== d.id) return; const mx = e.clientX - d.px, my = e.clientY - d.py; d.px = e.clientX; d.py = e.clientY; this.drag.x += mx * 0.005; this.drag.y = Math.min(0.9, Math.max(-0.15, this.drag.y + my * 0.004)); this.drag.last = performance.now(); });
    on(el, 'wheel', (e) => { this.zoom = Math.min(2.4, Math.max(0.6, this.zoom * (1 + e.deltaY * 0.001))); }, { passive: true });
  }
  private again = false; private note(code: string) { if (code === 'KeyS' || code === 'ArrowDown') this.again = true; }
  /** An on-screen control behaves like its key. */
  press(code: string) { if (this.down.has(code)) return; this.down.add(code); this.note(code); this.action(code); }
  controls(): Controls { const again = this.again; this.again = false; const d = (...c: string[]) => (c.some((k) => this.down.has(k)) ? 1 : 0); return { throttle: d('KeyW', 'ArrowUp'), brake: d('KeyS', 'ArrowDown'), steer: d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'), hand: !!d('Space'), again }; }
  dispose() { this.off.forEach((f) => f()); }
}
