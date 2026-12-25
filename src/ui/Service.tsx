import { useStore } from '../core/store';
import type { Game } from '../game/Game';
import { vehicleOf } from '../vehicle/registry';
import { LOW, PARTS, PRICE, quote, RESCUE, stateOf } from '../vehicle/service';
import { STATIONS } from '../world/stations';
import { useT } from './App';

const pct = (v: number) => Math.round(v * 100);
const useNum = () => { const az = useStore((s) => s.lang) === 'az'; return (n: number) => (az ? n.toFixed(1).replace('.', ',') : n.toFixed(1)); };
const useMoney = () => { const az = useStore((s) => s.lang) === 'az'; return (n: number) => { const q = (Math.floor(n * 100 + 1e-6) / 100).toFixed(2); return az ? q.replace('.', ',') + ' ₼' : '₼' + q; }; };
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
/** Fuel, condition and money. The two gauges are buttons: each one sets a route to the closest station that helps. */
export function Tank({ g }: { g: Game }) {
  const h = useStore((s) => s.hud), v = vehicleOf(useStore((s) => s.car)), t = useT(), money = useMoney(), ev = v.fuel.type === 'electric', low = h.fuel < LOW, bad = h.cond < 0.5;
  return <div className="tank">
    <button id="hud-fuel" data-low={low} aria-label={`${t(ev ? 'charge' : 'fuel')} ${pct(h.fuel)}%. ${t('toFuel')}`} title={t('toFuel')} onClick={() => g.toStation('fuel')}><Icon d={ev ? 'M13 3L5 14h6l-1 7 8-11h-6z' : 'M5 21V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v16M4 21h11M7.5 8h4M14 11h2a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 0 3 0V9l-3-3'} /><i><u style={{ width: pct(h.fuel) + '%' }} /></i><b>{Math.ceil(h.fuelAmt)} {t(ev ? 'kwh' : 'litre')}</b></button>
    <button id="hud-cond" data-low={bad} aria-label={`${t('cond')} ${pct(h.cond)}%. ${t('toRepair')}`} title={t('toRepair')} onClick={() => g.toStation('repair')}><Icon d="M14.5 6.5a4 4 0 0 1 5-3.8l-2.6 2.6 1.8 1.8 2.6-2.6a4 4 0 0 1-5.3 4.7L8 17.2a2 2 0 1 1-2.8-2.8l8-8" /><i><u style={{ width: pct(h.cond) + '%' }} /></i><b>{pct(h.cond)}%</b></button>
    <span id="hud-money" title={t('earn')} aria-label={`${t('money')} ${money(h.money)}`}>{money(h.money)}</span>
  </div>;
}
export function ServicePanel({ g }: { g: Game }) {
  const h = useStore((s) => s.hud), v = vehicleOf(useStore((s) => s.car)), svc = useStore((s) => s.svc), phase = useStore((s) => s.phase), t = useT(), money = useMoney(), one = useNum(), c = stateOf(svc, v), ev = v.fuel.type === 'electric', s = STATIONS[h.station]; if (phase !== 'driving') return null;
  if (!s) return c.fuel <= 0 && h.speed < 3 ? <section className="svc" id="svc" data-kind="empty"><h2>{t('noFuel')}</h2><p>{t('bringNote')}</p><button className="go" id="svc-call" onClick={() => g.callFuel()}>{t('bring')}, {Math.round(v.fuel.capacity * RESCUE.share)} {t(ev ? 'kwh' : 'litre')} <small>{money(Math.min(RESCUE.price, h.money))}<span className="key"> · E</span></small></button></section> : null;
  const head = <><h2>{s.brand || t(s.kind === 'fuel' ? 'fuelStation' : 'repairStation')}<span>{money(svc.money)}</span></h2><p className="svc-src">{t(s.brand ? 'realStation' : 'gameStation')}</p></>;
  if (s.kind === 'fuel') { const p = PRICE[v.fuel.type], room = v.fuel.capacity - c.fuel, can = Math.min(room, svc.money / p), full = room < 0.05;
    return <section className="svc" id="svc" data-kind="fuel">{head}<dl><div><dt>{ev ? t('charge') : { ai92: 'Aİ-92', ai95: 'Aİ-95' }[v.fuel.type as 'ai92']}</dt><dd>{money(p)} {t(ev ? 'perKwh' : 'perL')}</dd></div><div><dt>{t(ev ? 'charge' : 'fuel')}</dt><dd>{one(c.fuel)} / {String(v.fuel.capacity).replace('.', one(0)[1])} {t(ev ? 'kwh' : 'litre')}</dd></div></dl>
      {h.pumping ? <button className="go" id="svc-stop" onClick={() => g.refuel()}>{t('stop')} <small className="key">E</small></button> : full ? <b className="svc-ok">{t(ev ? 'fullBattery' : 'fullTank')}</b> : <div className="row"><button className="go" id="svc-fill" disabled={can < 0.01} onClick={() => g.refuel()}>{can < room - 0.01 ? `${one(can)} ${t(ev ? 'kwh' : 'litre')}` : t(ev ? 'charge2' : 'fill')} <small>{money(can * p)}<span className="key"> · E</span></small></button>{can > 10 && <button className="alt" id="svc-ten" onClick={() => g.refuel(10)}>10 {t(ev ? 'kwh' : 'litre')} <small>{money(10 * p)}</small></button>}</div>}{!full && !h.pumping && can < room - 0.01 && <p>{t('needMore')}. {t('earn')}</p>}</section>; }
  const q = quote(v, c), names = { body: 'pBody', engine: 'pEngine', chassis: 'pChassis' } as const;
  return <section className="svc" id="svc" data-kind="repair">{head}<h3>{t('damage')}</h3><dl>{PARTS.map((k) => <div key={k} data-part={k} data-low={c[k] < 0.5}><dt>{t(names[k])}</dt><i><u style={{ width: pct(c[k]) + '%' }} /></i><dd>{pct(c[k])}%</dd><dd>{q[k] ? money(q[k]) : '-'}</dd></div>)}</dl>
    {q.total ? <button className="go" id="svc-fix" disabled={svc.money < q.total} onClick={() => g.repairCar()}>{t('fix')} <small>{money(q.total)}<span className="key"> · E</span></small></button> : <b className="svc-ok">{t('noDamage')}</b>}{q.total > svc.money && <p>{t('needMore')}. {t('earn')}</p>}</section>;
}
