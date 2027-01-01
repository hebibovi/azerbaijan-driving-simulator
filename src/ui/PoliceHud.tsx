import { useStore } from '../core/store';
import { useT } from './App';
import { Coins } from './Upgrades';
import type { Offence } from '../police/law';

const WHAT = { light: 'pLight', speed: 'pSpeed', person: 'pPerson', crash: 'pCrash', police: 'pRam' } as const satisfies Record<Offence, string>;
const Star = ({ on }: { on: boolean }) => <svg viewBox="0 0 24 24" data-on={on} aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z" /></svg>;
/** Speed camera ahead, and the police behind. */
export function LawHud() {
  const p = useStore((s) => s.police), r = useStore((s) => s.radar), t = useT(); if (!p && !r) return null;
  return <div className="law">
    {r && <div className="radar" id="radar" data-over={r.over}><em>{r.limit}</em><b>{t('pRadar')}</b><span>{Math.max(10, Math.round(r.d / 10) * 10)} m</span></div>}
    {p && <div className="wanted" id="wanted" data-mood={p.mood} role="status"><div className="stars" aria-label={`${p.stars}/3`}>{[1, 2, 3].map((i) => <Star key={i} on={i <= p.stars} />)}</div><span>{p.held > 0 ? t('pHeld') : p.mood === 'search' ? <>{t('pHide')} <b>{p.hide} {t('pSec')}</b></> : t(p.mood === 'called' ? 'pCalled' : 'pChase')}</span>{p.held > 0 && <i style={{ transform: `scaleX(${p.held})` }} />}</div>}
  </div>;
}
/** The last fine, for a few seconds. */
export function TicketCard() {
  const k = useStore((s) => s.ticket), t = useT(); if (!k) return null;
  return <>{k.by === 'camera' && <div className="flash" key={k.n} />}<div className="ticket" id="ticket" data-by={k.by} role="status" key={'t' + k.n}>
    {k.by === 'camera' ? <><h3>{t(k.c.what === 'light' ? 'pLight' : 'pSpeed')}</h3>{k.c.what === 'speed' && <p>{t('pWas').replace('#', String(k.c.v)).replace('@', String(k.c.limit))}</p>}</> : <><h3>{t('pCaught')}</h3><ul>{k.b.list.map((q) => <li key={q.what}>{t(WHAT[q.what])}{q.n > 1 && ` × ${q.n}`}</li>)}</ul></>}
    <p className="fine"><span>{t('pBill')}</span> <Coins n={k.paid} /></p>{k.paid < (k.by === 'camera' ? k.c.fine : k.b.fine) && <small>{t('pBroke')}</small>}
  </div></>;
}
