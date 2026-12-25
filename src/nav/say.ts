import type { Lang } from '../core/i18n';
import type { Step } from './graph';
import { dative, nth } from './names';
/** One instruction as a sentence. */
export function say(l: Lang, s: Pick<Step, 'kind' | 'dir' | 'name' | 'exit'>): string {
  const r = s.dir > 0, a = Math.abs(s.dir), n = s.name, az = l === 'az', to = dative(n);
  if (!az) { const side = r ? 'right' : 'left', on = n ? ` onto ${n}` : '', th = s.exit % 10 === 1 && s.exit !== 11 ? 'st' : s.exit % 10 === 2 && s.exit !== 12 ? 'nd' : s.exit % 10 === 3 && s.exit !== 13 ? 'rd' : 'th';
    switch (s.kind) { case 'start': return n ? `Start on ${n}` : 'Start driving'; case 'uturn': return 'Make a U-turn' + on; case 'keep': return `Keep ${side}` + on; case 'exit': return `Take the exit on the ${side}` + on; case 'merge': return n ? `Join ${n}` : 'Join the road'; case 'ring': return `At the roundabout take the ${s.exit}${th} exit` + on; case 'end': return s.dir ? `Your destination is on the ${side}` : 'You reach your destination'; default: return `${a < 50 ? 'Turn slightly' : a > 125 ? 'Turn sharply' : 'Turn'} ${side}` + on; } }
  const side = r ? 'sağa' : 'sola', Side = r ? 'Sağa' : 'Sola', tail = n ? `: ${n}` : '';
  switch (s.kind) {
    case 'start': return n ? `${n} ilə hərəkətə başlayın` : 'Hərəkətə başlayın';
    case 'uturn': return 'Geri dönün' + tail;
    case 'keep': return `${r ? 'Sağ' : 'Sol'} tərəflə davam edin` + tail;
    case 'exit': return `${r ? 'Sağdakı' : 'Soldakı'} çıxışdan çıxın` + tail;
    case 'merge': return to ? `${to} qoşulun` : 'Yola qoşulun' + tail;
    case 'ring': return `Dairədə ${nth(s.exit)} çıxışdan çıxın` + tail;
    case 'end': return s.dir ? `Təyinat ${r ? 'sağ' : 'sol'} tərəfdədir` : 'Təyinata çatırsınız';
    default: { const how = a < 50 ? `Azca ${side}` : a > 125 ? `Kəskin ${side}` : Side; return to ? `${how}, ${to} dönün` : `${how} dönün` + tail; }
  }
}
