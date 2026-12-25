import { useCallback, useEffect, useRef, useState } from 'react';
import type { Key } from '../core/i18n';
import { useStore } from '../core/store';
import type { Game } from '../game/Game';
import { canLoad } from '../vehicle/carModel';
import { CATEGORIES, type Category, HANDLING, rating, type Vehicle, type VehicleId, VEHICLES, vehicleOf } from '../vehicle/registry';
import { type Look, lookOf } from '../vehicle/customization';
import { useT } from './App';
import { levelsOf, measure, type Part, PARTS, tuned } from '../vehicle/upgrades';
import { Customize, PlateForm } from './Customize';
import { num, Upgrades } from './Upgrades';

const CAT: Record<Category, Key> = { sedan: 'cSedan', suv: 'cSuv', hatchback: 'cHatch', sports: 'cSports', offroad: 'cOff' };
const BARS: [keyof typeof HANDLING, Key][] = [['grip', 'hGrip'], ['brake', 'hBrake'], ['maxSteer', 'hSteer'], ['offroad', 'hOff']];
/** The free part of the screen; the car is centred in it. */
function Stage({ g }: { g: Game | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!g) return; const el = ref.current!, f = () => { const b = el.getBoundingClientRect(), a = g.canvas.getBoundingClientRect(); g.stage = { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height }; }, o = new ResizeObserver(f);
    f(); o.observe(el); o.observe(g.canvas); return () => { o.disconnect(); g.stage = null; };
  }, [g]);
  return <div className="stage" ref={ref} />;
}

export function Garage({ g, select, restyle, upgrade, close, drive }: { g: Game | null; select: (id: VehicleId) => Promise<boolean>; restyle: (id: VehicleId, look: Look) => void; upgrade: (id: VehicleId, part: Part) => boolean; close: () => void; drive: () => void }) {
  const t = useT(), lang = useStore((s) => s.lang), own = useStore((s) => s.car), looks = useStore((s) => s.looks);
  const [id, setId] = useState<VehicleId>(own), [tab, setTab] = useState<'specs' | 'upgrades' | 'look' | 'plate'>('specs'), [cat, setCat] = useState<Category | null>(null), [able, setAble] = useState<Record<string, boolean>>({ [own]: true }), [busy, setBusy] = useState(true), [fail, setFail] = useState('');
  const v = vehicleOf(id), chosen = id === own, levels = levelsOf(useStore((s) => s.career), id), tune = tuned(v, levels), now = measure(tune), list: readonly (Vehicle & { id: VehicleId })[] = VEHICLES.filter((c) => !cat || c.category === cat), shown = useRef(id);
  const view = useCallback(async (to: VehicleId) => {
    if (!g) return; setId(to); setBusy(true); setFail(''); const r = await g.preview(to, lookOf(useStore.getState().looks, vehicleOf(to))); if (r === 'late') return; setBusy(false);
    if (r === 'ok') shown.current = to; else { setAble((a) => ({ ...a, [to]: false })); setFail(vehicleOf(to).name); setId(shown.current); }   // stay on the car that is on the turntable
  }, [g]);
  useEffect(() => { void view(own); }, [view]); // eslint-disable-line
  // a car is only offered once its file is known to be there
  useEffect(() => { let on = true; for (const c of VEHICLES) void canLoad(import.meta.env.BASE_URL, c.model).then((ok) => on && setAble((a) => ({ ...a, [c.id]: ok }))); return () => { on = false; }; }, []);
  const look = (c: VehicleId) => { if (c !== id && able[c]) void view(c); };
  const step = (d: number) => { const ok = list.filter((c) => able[c.id]); if (!ok.length) return; const i = ok.findIndex((c) => c.id === id); look(ok[i < 0 ? 0 : (i + d + ok.length) % ok.length].id); };
  const filter = (c: Category | null) => { setCat(c); if (c && v.category !== c) { const f = VEHICLES.find((q) => q.category === c && able[q.id]); if (f) look(f.id); } };
  const take = async (go: boolean) => { if (busy) return; if (chosen || (await select(id))) { if (go) drive(); } else setFail(v.name); };
  useEffect(() => { const f = (e: KeyboardEvent) => { if (document.querySelector('dialog[open]')) return; if ((e.target as HTMLElement).tagName === 'INPUT' && e.key !== 'Escape') return; if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'Escape') close(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); });
  const cards = useRef<HTMLDivElement>(null); useEffect(() => { cards.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [id, cat]);
  return <main className="garage" data-tab={tab === 'specs' ? tab : 'look'} aria-label={t('garage')}>
    <header className="g-top"><button className="ghost" id="garage-menu" onClick={close}>{t('menu')}</button><h1>{t('garage')}</h1><span className="g-hint">{t('turn')}</span></header>
    <Stage g={g} />
    <div className="g-wait" data-on={busy} role="status">{busy && <><i />{t('carLoad')}</>}</div>
    {fail && <p className="g-fail" role="alert">{fail}: {t('carFail')}</p>}
    <section className="g-spec" aria-label={t('specs')}>
      <div className="g-name" aria-live="polite"><p>{t(CAT[v.category])}</p><h2 id="car-name">{v.name}</h2>{chosen && <span id="is-selected">✓ {t('selected')}</span>}</div>
      <div className="g-tabs" role="group" aria-label={t('garage')}>{(['specs', 'upgrades', 'look', 'plate'] as const).map((k) => <button key={k} data-tab={k} aria-pressed={tab === k} onClick={() => { setTab(k); if (k === 'plate') g?.room?.showRear(g.input); }}>{t(k)}</button>)}</div>
      {tab === 'upgrades' ? <Upgrades key={id} v={v} busy={busy} upgrade={upgrade} /> : tab === 'plate' ? <PlateForm key={id} plate={lookOf(looks, v).plate} busy={busy} change={(plate) => restyle(id, { ...lookOf(looks, v), plate })} /> : tab === 'look' ? <Customize v={v} look={lookOf(looks, v)} busy={busy} change={(l) => restyle(id, l)} /> : <><dl className="g-nums" key={id}>
        <div data-spec="speed"><dt>{t('top')}</dt><dd>{Math.round(now.top)} <small>{t('kmh')}</small></dd></div>
        <div data-spec="accel"><dt>0–100 {t('kmh')}</dt><dd>{num(now.sprint, lang, 1)} <small>{t('sec')}</small></dd></div>
        <div data-spec="mass"><dt>{t('mass')}</dt><dd>{v.mass} <small>{t('kg')}</small></dd></div>
        <div data-spec="fuel"><dt>{t(v.fuel.unit === 'L' ? 'tank' : 'battery')}</dt><dd>{num(v.fuel.capacity, lang, v.fuel.capacity % 1 ? 1 : 0)} <small>{t(v.fuel.unit === 'L' ? 'litre' : 'kwh')}</small></dd></div>
      </dl>
      <dl className="g-bars">{BARS.map(([k, n]) => <div key={k}><dt>{t(n)}</dt><dd role="img" aria-label={Math.round(rating(tune, k) * 100) + '%'}><i style={{ transform: `scaleX(${rating(tune, k)})` }} /></dd></div>)}</dl>
      <p className="g-note">{t('specNote')}{PARTS.some((p) => levels[p]) && ' ' + t('withUp')}</p></>}
      <div className="g-go"><button className="go" id="drive-car" disabled={busy} onClick={() => void take(true)}>{t(chosen ? 'driveOwn' : 'driveCar')}</button>{!chosen && <button className="ghost" id="select-car" disabled={busy} onClick={() => void take(false)}>{t('select')}</button>}</div>
    </section>
    <nav className="g-list" aria-label={t('carPick')}>
      <div className="g-cats" role="group" aria-label={t('category')}><button data-cat="all" aria-pressed={!cat} onClick={() => filter(null)}>{t('all')}</button>{CATEGORIES.map((c) => <button key={c} data-cat={c} aria-pressed={cat === c} onClick={() => filter(c)}>{t(CAT[c])}</button>)}</div>
      <div className="g-cards" ref={cards}>{list.map((c) => <button key={c.id} data-car={c.id} aria-pressed={c.id === id} disabled={!able[c.id]} onClick={() => look(c.id)}><b>{c.name}</b><span>{able[c.id] === false ? t('noCar') : c.id === own ? `✓ ${t('selected')}` : t(CAT[c.category])}</span></button>)}</div>
    </nav>
  </main>;
}
/** Shown from the moment a drive is chosen until the streets around the car are ready. */
export function VehicleLoading({ g, cancel }: { g: Game | null; cancel: () => void }) {
  const t = useT(), v = vehicleOf(useStore((s) => s.car)), p = Math.round(useStore((s) => s.progress) * 100);
  return <main className="v-load" aria-label={t('loading')}>
    <header className="g-top"><button className="ghost" onClick={cancel}>{t('menu')}</button></header><Stage g={g} />
    <div className="v-info" role="status"><p>{t(CAT[v.category])}</p><h1>{v.name}</h1><div className="v-bar"><i style={{ transform: `scaleX(${p / 100})` }} /></div><p>{t('loading')} <b>{p}%</b></p></div>
  </main>;
}
