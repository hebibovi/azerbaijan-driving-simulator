import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { type Action, actionOf } from '../game/bindings';
import type { Game } from '../game/Game';
import { useT } from './App';

/** True on phones and tablets, and after a touch on other devices; a key press hands control back to the keyboard. */
export function useTouch() {
  const [on, set] = useState(() => matchMedia('(pointer: coarse)').matches);
  useEffect(() => {
    const p = (e: globalThis.PointerEvent) => { if (e.pointerType === 'touch') set(true); }, k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName !== 'INPUT' && ['gas', 'brake', 'left', 'right'].includes(actionOf(useStore.getState().binds, e.code) ?? '')) set(false); };
    addEventListener('pointerdown', p, true); addEventListener('keydown', k); return () => { removeEventListener('pointerdown', p, true); removeEventListener('keydown', k); };
  }, []);
  return on;
}
/** Keys side by side. A finger may slide from one to the other, and each finger counts on its own. */
function Pad({ g, codes, names, name, children }: { g: Game; codes: Action[]; names: string[]; name: string; children: ReactNode[] }) {
  const held = useRef(new Map<number, Action>()), [down, setDown] = useState<Action[]>([]);
  const sync = () => { const now = new Set(held.current.values()); for (const c of codes) if (now.has(c)) g.input.press(c); else g.input.held.delete(c); setDown([...now]); };
  useEffect(() => { const h = held.current; return () => { h.clear(); for (const c of codes) g.input.held.delete(c); }; }, [g]); // eslint-disable-line
  const at = (e: PointerEvent<HTMLDivElement>) => { const b = e.currentTarget.getBoundingClientRect(); return codes[Math.min(codes.length - 1, Math.max(0, Math.floor(((e.clientX - b.left) / b.width) * codes.length)))]; };
  const off = (e: PointerEvent) => { e.stopPropagation(); if (held.current.delete(e.pointerId)) sync(); };
  return <div className="pad" role="group" aria-label={name} onContextMenu={(e) => e.preventDefault()}
    onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); held.current.set(e.pointerId, at(e)); sync(); }}
    onPointerMove={(e) => { e.stopPropagation(); const c = at(e); if (held.current.has(e.pointerId) && held.current.get(e.pointerId) !== c) { held.current.set(e.pointerId, c); sync(); } }}
    onPointerUp={off} onPointerCancel={off} onLostPointerCapture={off}>
    {codes.map((c, i) => <span key={c} data-code={c} data-on={down.includes(c)} role="img" aria-label={names[i]}>{children[i]}</span>)}
  </div>;
}
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
export function Touch({ g }: { g: Game }) {
  const t = useT(), route = useStore((s) => s.hud.hasRoute && !s.lesson), auto = useStore((s) => s.autopilot), foot = useStore((s) => !!s.foot), lesson = useStore((s) => !!s.lesson || !!s.race), [run, setRun] = useState(false); useEffect(() => { if (!foot) { g.input.held.delete('run'); setRun(false); } }, [foot, g]);
  return <div className="touch">
    <div className="touch-top">
      {!lesson && <button id="touch-use" aria-label={t('kUse')} onClick={() => g.action('use')}><Icon d="M5 21V6l8-3v18zM13 21h6M10 12.5v.5M16 7h5M18.5 4.5L21 7l-2.5 2.5" /></button>}
      {foot && <button id="touch-run" aria-label={t('aRun')} aria-pressed={run} onClick={() => { if (run) g.input.held.delete('run'); else g.input.held.add('run'); setRun(!run); }}><Icon d="M4 6l6 6-6 6M12 6l6 6-6 6" /></button>}
      {route && !foot && <button aria-label={t('kAuto')} aria-pressed={auto} onClick={() => g.action('autopilot')}>A</button>}
      <button aria-label={t('kCam')} onClick={() => g.action('camera')}><Icon d="M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.2 3.2 0 1 0 .01 0" /></button>
      <button id="touch-time" aria-label={t('kTime')} onClick={() => g.action('time')}><Icon d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" /></button>
      <button aria-label={t('kReset')} onClick={() => g.action('reset')}><Icon d="M4 5v5h5M4.6 10a8 8 0 1 1-.4 4" /></button>
      <button aria-label={t('kPause')} onClick={() => g.action('pause')}><Icon d="M8 5v14M16 5v14" /></button>
    </div>
    <Pad g={g} codes={['left', 'right']} names={[t('steerL'), t('steerR')]} name={t('steer')}><Icon d="M15 5l-7 7 7 7" /><Icon d="M9 5l7 7-7 7" /></Pad>
    <Pad g={g} codes={['hand', 'brake', 'gas']} names={foot ? [t('eJump'), t('fBack'), t('fOn')] : [t('kHand'), t('brake'), t('gas')]} name={t('pedals')}><b>{t(foot ? 'eJump' : 'drift')}</b><b>{t(foot ? 'fBack' : 'brake')}</b><b>{t(foot ? 'fOn' : 'gas')}</b></Pad>
  </div>;
}
