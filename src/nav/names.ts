/** Names: the source mixes "küç." and "küçəsi"; one spelling makes one street in the search and reads better in an instruction. */
const SHORT: [RegExp, string][] = [[/(^|\s)küç\.?(?=\s|$)/gi, '$1küçəsi'], [/(^|\s)pr(?:osp)?\.(?=\s|$)/gi, '$1prospekti'], [/(^|\s)şos\.(?=\s|$)/gi, '$1şossesi'], [/(^|\s)dön\.(?=\s|$)/gi, '$1döngəsi']];
export const fullName = (s: string) => { let q = s.replace(/\s+/g, ' ').trim(); for (const [a, b] of SHORT) q = q.replace(a, b); return q; };
const low = (s: string) => s.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase(), strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9\u0400-\u04ff]+/g, ' ').trim();
/** Search key without Azerbaijani letters: "Qəbələ" is found by "qebele". */
export const fold = (s: string) => strip(low(s).replace(/ə/g, 'e'));
/** The usual English spelling: Gəncə ganja, Qəbələ gabala, Quba guba, Şamaxı shamakhi. */
export const latin = (s: string) => strip(low(s).replace(/ə/g, 'a').replace(/q/g, 'g').replace(/x/g, 'kh').replace(/c/g, 'j').replace(/ç/g, 'ch').replace(/ş/g, 'sh').replace(/ğ/g, 'gh'));
/** English spellings the rule above does not give. */
export const ALIAS: Record<string, string> = { 'Bakı': 'baku', 'Şəki': 'sheki', 'Sumqayıt': 'sumgait', 'Lənkəran': 'lenkoran', 'Xankəndi': 'khankendi stepanakert', 'Naxçıvan': 'nakhichevan', 'Mingəçevir': 'mingechevir mingechaur', 'Gəncə': 'gandja', 'Qəbələ': 'qabala', 'Quba': 'kuba' };
const ORD = ['', 'ci', 'ci', 'cü', 'cü', 'ci', 'cı', 'ci', 'ci', 'cu', 'cu', 'ci', 'ci'];
export const nth = (n: number) => `${n}-${ORD[n] ?? 'ci'}`;
/** Dative, only for endings that are certain ("küçəsi" to "küçəsinə"); anything else is quoted unchanged by the caller. */
export function dative(name: string) {
  if (!/(küçəsi|prospekti|yolu|şossesi|döngəsi|meydanı|bulvarı|xiyabanı|magistralı|avtomagistralı|keçidi|körpüsü)$/i.test(name)) return ''; const v = low(name).match(/[aıouəeiöü]/g)!; return name + (/[aıou]/.test(v[v.length - 1]) ? 'na' : 'nə');
}
