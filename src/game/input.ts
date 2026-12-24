import type { Controls } from '../vehicle/physics';
export class Input {
  down = new Set<string>(); drag = { x: 0, y: 0, active: false, last: 0 }; zoom = 1; private off: (() => void)[] = [];
  constructor(el: HTMLElement, private action: (code: string) => void, private enabled: () => boolean) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o)); };
    on(window, 'keydown', (e) => { if ((e.target as HTMLElement).tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F3'].includes(e.code) && this.enabled()) e.preventDefault(); if (!e.repeat) { this.down.add(e.code); this.action(e.code); } });
    on(window, 'keyup', (e) => this.down.delete(e.code)); on(window, 'blur', () => this.down.clear());
    on(el, 'pointerdown', (e) => { this.drag.active = true; el.setPointerCapture?.(e.pointerId); }); for (const k of ['pointerup', 'pointercancel'] as const) on(window, k, () => (this.drag.active = false));
    on(window, 'pointermove', (e) => { if (!this.drag.active) return; this.drag.x += e.movementX * 0.005; this.drag.y = Math.min(0.9, Math.max(-0.15, this.drag.y + e.movementY * 0.004)); this.drag.last = performance.now(); });
    on(el, 'wheel', (e) => { this.zoom = Math.min(2.4, Math.max(0.6, this.zoom * (1 + e.deltaY * 0.001))); }, { passive: true });
  }
  controls(): Controls { const d = (...c: string[]) => (c.some((k) => this.down.has(k)) ? 1 : 0); return { throttle: d('KeyW', 'ArrowUp'), brake: d('KeyS', 'ArrowDown'), steer: d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'), hand: !!d('Space') }; }
  dispose() { this.off.forEach((f) => f()); }
}
