import type { ReactNode } from 'react';
import type { Key } from '../core/i18n';
import { useStore } from '../core/store';
import type { Action } from '../game/bindings';
import type { Game } from '../game/Game';
import { useT } from './App';

const P = ({ d, fill }: { d: string; fill?: string }) => <svg viewBox="0 0 24 24" aria-hidden="true">{fill && <path d={fill} fill="currentColor" />}<path d={d} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const LENS = 'M13 5c5 0 8 3 8 7s-3 7-8 7c-1.3-4-1.3-10 0-14z';
const ICON = { left: <P d="" fill="M11 4v5h10v6H11v5l-8-8z" />, right: <P d="" fill="M13 4v5H3v6h10v5l8-8z" />, hazard: <P d="M12 3.5l9.5 16.5h-19zM12 9.5l4.2 7.5H7.8z" />, lights: <P d="M10 6L4 8M9.3 10l-6 2M9.3 14l-6 2M10 18l-6 2" fill={LENS} />, high: <P d="M10 6H3M9.3 10H3M9.3 14H3M10 18H3" fill={LENS} />, wipers: <P d="M3 9c5-4 13-4 18 0l-3 8c-3-2-9-2-12 0zM12 18L8 8" />, brake: <P d="M12 5.5a6.5 6.5 0 1 0 .01 0M4.5 5a10 10 0 0 0 0 14M19.5 5a10 10 0 0 1 0 14M12 8.5v4.2M12 15.4v.1" /> };
/** Tell-tales of the car. On a touch screen the same row holds the switches. */
export function Dash({ g, touch }: { g: Game; touch: boolean }) {
  const t = useT(), l = useStore((s) => s.hud.lamps), manual = useStore((s) => s.manual), gear = useStore((s) => s.hud.gear);
  const row: [keyof typeof ICON, Action | null, Key, boolean][] = [['left', 'indL', 'aIndL', l.left], ['right', 'indR', 'aIndR', l.right], ['hazard', 'hazard', 'aHazard', l.hazard], ['lights', 'lights', 'aLights', l.lights], ['high', 'high', 'aHigh', l.high], ['wipers', 'wipers', 'aWipers', l.wipers > 0], ['brake', null, 'brakeLamp', l.brake]];
  const hold = (a: Action, label: string, body: ReactNode) => <button key={a} data-lamp={a} aria-label={label} onContextMenu={(e) => e.preventDefault()} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); g.input.press(a); }} onPointerUp={() => g.input.held.delete(a)} onPointerCancel={() => g.input.held.delete(a)} onLostPointerCapture={() => g.input.held.delete(a)}>{body}</button>;
  return <div className="dash">{row.map(([k, a, name, on]) => { const label = `${t(name)}: ${t(on ? 'on' : 'off')}`, body = <>{ICON[k]}{k === 'wipers' && l.wipers > 0 && <small>{l.wipers}</small>}</>;
    return touch ? a && <button key={k} data-lamp={k} data-on={on} aria-label={label} onClick={() => g.action(a)}>{body}</button> : <span key={k} data-lamp={k} data-on={on} role="img" aria-label={label}>{body}</span>; })}
    {touch && <><button data-lamp="sounds" aria-label={t('aBoard')} onClick={() => g.action('sounds')}><P d="M9 17.5V5l10-2v12.500M9 17.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 15.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z" /></button>{hold('horn', t('kHorn'), <P d="M4 9.5v5h4l7 4.5V5L8 9.5zM18.5 9a4 4 0 0 1 0 6" />)}<button data-lamp="neutral" data-on={gear === 'N'} aria-label={t('aNeutral')} onClick={() => g.action('neutral')}>N</button>{manual && <><button data-lamp="gearDown" aria-label={t('aDown')} onClick={() => g.action('gearDown')}>−</button><button data-lamp="gearUp" aria-label={t('aUp')} onClick={() => g.action('gearUp')}>+</button></>}</>}
  </div>;
}
