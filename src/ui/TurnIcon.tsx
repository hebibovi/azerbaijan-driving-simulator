import type { Step } from '../nav/graph';
/** Arrow for one manoeuvre: it leaves the stem at the real angle; a roundabout gets its ring. */
export function TurnIcon({ s }: { s: Pick<Step, 'kind' | 'dir'> }) {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  if (s.kind === 'end') return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 44S10 29 10 18a14 14 0 0 1 28 0c0 11-14 26-14 26z" fill="currentColor" /><circle cx="24" cy="18" r="5" fill="var(--pin, #0c3f86)" /></svg>;
  if (s.kind === 'uturn') return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M34 44V20a10 10 0 0 0-20 0v10" {...line} /><path d="M4 28h20L14 41z" fill="currentColor" /></svg>;
  const straight = s.kind === 'start' || s.kind === 'merge', lim = (a: number) => Math.max(-150, Math.min(150, a)), a = ((straight ? 0 : lim(Math.abs(s.dir) < 25 && s.kind !== 'ring' ? Math.sign(s.dir) * 30 : s.dir)) * Math.PI) / 180, ring = s.kind === 'ring', cy = ring ? 22 : 27, r0 = ring ? 9 : 0, sx = Math.sin(a), sy = -Math.cos(a), ox = ring ? 24 : 24 - sx * 8, p = (r: number, q = 0) => `${(ox + sx * r - sy * q).toFixed(1)} ${(cy + sy * r + sx * q).toFixed(1)}`;
  return <svg viewBox="0 0 48 48" aria-hidden="true">{ring && <circle cx="24" cy={cy} r="8.5" {...line} strokeWidth={4.5} />}<path d={ring ? `M24 45V${cy + r0}` : `M${ox} 45V${cy}`} {...line} /><path d={`M${p(r0)}L${p(ring ? 12 : 13)}`} {...line} /><path d={`M${p(ring ? 22 : 25)}L${p(12, 9)}L${p(12, -9)}z`} fill="currentColor" /></svg>;
}
