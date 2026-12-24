import { useEffect, useRef } from 'react';
import { useStore } from '../core/store';
import type { Game } from '../game/Game';
import { type CarId, carOf, GARAGE, PAINTS } from '../vehicle/garage';
import { useT } from './App';

/** Car choice: the car stands in the street behind this bar and can be turned by dragging. */
export function Garage({ g: game, pick, paint, close, drive }: { pick: (id: CarId) => void; paint: (c: number) => void; close: () => void; drive: () => void; g: Game | null }) {
  const t = useT(), id = useStore((s) => s.car), color = useStore((s) => s.paint), busy = useStore((s) => s.carBusy), c = carOf(id), i = GARAGE.findIndex((g) => g.id === c.id), step = (d: number) => pick(GARAGE[(i + d + GARAGE.length) % GARAGE.length].id);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'Escape') close(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); });
  const bar = useRef<HTMLDivElement>(null); useEffect(() => { const o = new ResizeObserver(() => { if (game) game.inset = bar.current?.offsetHeight ?? 0; }); o.observe(bar.current!); return () => o.disconnect(); }, [game]);
  return <main className="garage" aria-label={t('carPick')}>
    <div className="garage-top"><button className="alt" onClick={close}>{t('back')}</button><span>{t('turn')}</span></div>
    <div className="garage-bar" ref={bar}>
      <div className="garage-head"><button className="alt step" aria-label={t('prev')} onClick={() => step(-1)}>‹</button><div aria-live="polite"><h1 id="car-name">{c.name}</h1><p>{busy ? t('carLoad') : `${t('top')} ${Math.round(c.top * 3.6)} km/h`}</p></div><button className="alt step" aria-label={t('next')} onClick={() => step(1)}>›</button></div>
      <div className="garage-cars">{GARAGE.map((g) => <button key={g.id} data-car={g.id} aria-pressed={g.id === c.id} onClick={() => pick(g.id)}>{g.name}</button>)}</div>
      <div className="garage-foot"><div className="paints" role="group" aria-label={t('colour')}>{PAINTS.map((p, k) => <button key={p} aria-label={`${t('colour')} ${k + 1}`} aria-pressed={p === color} style={{ background: '#' + p.toString(16).padStart(6, '0') }} onClick={() => paint(p)} />)}</div><button className="go" id="drive-car" disabled={busy} onClick={drive}>{t('driveCar')}</button></div>
    </div>
  </main>;
}
