import { useStore } from '../core/store';
import { keysFor } from '../game/bindings';
import type { Game } from '../game/Game';
import { vehicleOf } from '../vehicle/registry';
import { type CarState, LOW, PARTS, PRICE, quote, RESCUE, stateOf } from '../vehicle/service';
import { STATIONS } from '../world/stations';
import { PER_KM } from '../vehicle/upgrades';
import { useT } from './App';
import { Coins, num } from './Upgrades';

const pct = (v: number) => Math.round(v * 100);
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
/** The car from above, nose up; each zone takes the colour of its damage. */
const SHAPES: Record<(typeof PARTS)[number], string> = { front: 'M4 9V6q0-5 6-5t6 5v3z', rear: 'M4 23v3q0 5 6 5t6-5v-3z', left: 'M4 10h3v12H4z', right: 'M13 10h3v12h-3z', wheels: 'M1 5h2v5H1zM17 5h2v5h-2zM1 22h2v5H1zM17 22h2v5h-2z' };
const Zones = ({ c }: { c: CarState }) => <svg className="zones" viewBox="0 0 20 32" aria-hidden="true">{PARTS.map((k) => <path key={k} data-zone={k} data-state={c[k] < 0.5 ? 'bad' : c[k] < 0.85 ? 'worn' : 'ok'} d={SHAPES[k]} />)}</svg>;
/** Fuel and condition. The two gauges are buttons: each one sets a route to the closest station that helps. */
export function Tank({ g }: { g: Game }) {
  const h = useStore((s) => s.hud), v = vehicleOf(useStore((s) => s.car)), svc = useStore((s) => s.svc), t = useT(), ev = v.fuel.type === 'electric', low = h.fuel < LOW, bad = h.cond < 0.5;
  return <div className="tank">
    <button id="hud-fuel" data-low={low} aria-label={`${t(ev ? 'charge' : 'fuel')} ${pct(h.fuel)}%. ${t('toFuel')}`} title={t('toFuel')} onClick={() => g.toStation('fuel')}><Icon d={ev ? 'M13 3L5 14h6l-1 7 8-11h-6z' : 'M5 21V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v16M4 21h11M7.5 8h4M14 11h2a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 0 3 0V9l-3-3'} /><i><u style={{ width: pct(h.fuel) + '%' }} /></i><b>{Math.ceil(h.fuelAmt)} {t(ev ? 'kwh' : 'litre')}</b></button>
    <button id="hud-cond" data-low={bad} aria-label={`${t('cond')} ${pct(h.cond)}%. ${t('toRepair')}`} title={t('toRepair')} onClick={() => g.toStation('repair')}><Zones c={stateOf(svc, v)} /><i><u style={{ width: pct(h.cond) + '%' }} /></i><b>{pct(h.cond)}%</b></button>
  </div>;
}
export function ServicePanel({ g }: { g: Game }) {
  const use = keysFor(useStore((s) => s.binds), 'use'), h = useStore((s) => s.hud), v = vehicleOf(useStore((s) => s.car)), svc = useStore((s) => s.svc), phase = useStore((s) => s.phase), t = useT(), lang = useStore((s) => s.lang), coins = useStore((s) => s.career.coins), one = (n: number) => num(n, lang, 1), earn = t('earn').replace('#', String(PER_KM)), c = stateOf(svc, v), ev = v.fuel.type === 'electric', s = STATIONS[h.station]; if (phase !== 'driving') return null;
  if (!s) return c.fuel <= 0 && h.speed < 3 ? <section className="svc" id="svc" data-kind="empty"><h2>{t('noFuel')}</h2><p>{t('bringNote')}</p><button className="go" id="svc-call" onClick={() => g.callFuel()}>{t('bring')}, {Math.round(v.fuel.capacity * RESCUE.share)} {t(ev ? 'kwh' : 'litre')} <small><Coins n={Math.min(RESCUE.price, coins)} /><span className="key"> · {use}</span></small></button></section> : null;
  const head = <><h2>{s.brand || t(s.kind === 'fuel' ? 'fuelStation' : 'repairStation')}<Coins n={coins} /></h2><p className="svc-src">{t(s.brand ? 'realStation' : 'gameStation')}</p></>;
  if (s.kind === 'fuel') { const p = PRICE[v.fuel.type], room = v.fuel.capacity - c.fuel, can = Math.min(room, coins / p), full = room < 0.05;
    return <section className="svc" id="svc" data-kind="fuel">{head}<dl><div><dt>{ev ? t('charge') : { ai92: 'Aİ-92', ai95: 'Aİ-95' }[v.fuel.type as 'ai92']}</dt><dd>{t(ev ? 'perKwh' : 'perL').replace('#', num(p, lang, p % 1 ? 1 : 0))}</dd></div><div><dt>{t(ev ? 'charge' : 'fuel')}</dt><dd>{one(c.fuel)} / {num(v.fuel.capacity, lang, v.fuel.capacity % 1 ? 1 : 0)} {t(ev ? 'kwh' : 'litre')}</dd></div></dl>
      {h.pumping ? <button className="go" id="svc-stop" onClick={() => g.refuel()}>{t('stop')} <small className="key">{use}</small></button> : full ? <b className="svc-ok">{t(ev ? 'fullBattery' : 'fullTank')}</b> : <div className="row"><button className="go" id="svc-fill" disabled={can < 0.01} onClick={() => g.refuel()}>{can < room - 0.01 ? `${one(can)} ${t(ev ? 'kwh' : 'litre')}` : t(ev ? 'charge2' : 'fill')} <small><Coins n={Math.ceil(can * p - 1e-3)} /><span className="key"> · {use}</span></small></button>{can > 10 && <button className="alt" id="svc-ten" onClick={() => g.refuel(10)}>10 {t(ev ? 'kwh' : 'litre')} <small><Coins n={Math.ceil(10 * p)} /></small></button>}</div>}{!full && !h.pumping && can < room - 0.01 && <p>{t('needMore')}. {earn}</p>}</section>; }
  const q = quote(v, c), names = { front: 'pFront', rear: 'pRear', left: 'pLeft', right: 'pRight', wheels: 'pWheels' } as const;
  return <section className="svc" id="svc" data-kind="repair">{head}<h3>{t('damage')}</h3><div className="svc-dmg"><Zones c={c} /><dl>{PARTS.map((k) => <div key={k} data-part={k} data-low={c[k] < 0.5}><dt>{t(names[k])}</dt><i><u style={{ width: pct(c[k]) + '%' }} /></i><dd>{pct(c[k])}%</dd><dd>{q[k] ? <Coins n={q[k]} /> : '-'}</dd></div>)}</dl></div>
    {q.total ? <button className="go" id="svc-fix" disabled={coins < q.total} onClick={() => g.repairCar()}>{t('fix')} <small><Coins n={q.total} /><span className="key"> · {use}</span></small></button> : <b className="svc-ok">{t('noDamage')}</b>}{q.total > coins && <p>{t('needMore')}. {earn}</p>}</section>;
}
