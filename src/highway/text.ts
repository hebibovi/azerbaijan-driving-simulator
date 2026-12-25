import type { ChallengeId, Type } from './challenges';
import type { Why } from './attempt';

type T = readonly [string, string];
export const NAME: Record<ChallengeId, { road: string; way: T }> = {
  airport: { road: 'Heydər Əliyev prospekti', way: ['Binə – Bakıxanov', 'Bina – Bakikhanov'] }, shamakhi: { road: 'M4 Bakı – Şamaxı', way: ['Pirəkəşkül – 28 May', 'Pirekeshkul – 28 May'] },
  zigh: { road: 'Zığ – Aeroport yolu', way: ['Hövsan – Zığ', 'Hovsan – Zigh'] }, pirshagi: { road: 'Böyükşor – Pirşağı yolu', way: ['Balaxanı – Pirşağı', 'Balakhani – Pirshagi'] },
  ring: { road: 'Bakı Dairəvi Avtomobil Yolu', way: ['Yasamal – Şıxov', 'Yasamal – Shikhov'] }, bilgah: { road: 'Pirşağı – Bilgəh şossesi', way: ['Kürdəxanı – Bilgəh', 'Kurdakhani – Bilgah'] },
  quba: { road: 'M1 Bakı – Quba', way: ['Sumqayıt – Yaşma', 'Sumgait – Yashma'] }, ganja: { road: 'M2 Bakı – Qazax', way: ['Gəncə ətrafı', 'Around Ganja'] },
  masalli: { road: 'M3 Ələt – Astara', way: ['Masallı – Qırmızıkənd', 'Masalli – Qirmizikend'] }, siyazan: { road: 'M1 Bakı – Quba', way: ['Siyəzən – Xaçmaz', 'Siyazan – Khachmaz'] },
};
export const TYPE: Record<Type, { title: T; task: T; score: T }> = {
  distance: { title: ['Məsafə', 'Distance'], task: ['# dəqiqəyə @ km gedin', 'Cover @ km in # minutes'], score: ['Hədəfin yarısından sonrakı hər kilometr bal verir. Həddən artıq sürətlə gedilən metrlər sayılmır.', 'Every kilometre past half of the target scores. Metres gained above the speed limit do not count.'] },
  time: { title: ['Vaxt', 'Time'], task: ['@ km-i # ərzində keçin', 'Drive @ km in #'], score: ['Bu vaxta çatsanız, tam baldır. Daha tez gəlmək əlavə bal vermir: vaxt sürət həddinə görə hesablanıb.', 'Full points for this time. Being faster gives nothing more: the time is worked out from the speed limits.'] },
  speed: { title: ['Sabit sürət', 'Steady speed'], task: ['@ km boyu # km/saat saxlayın', 'Keep # km/h for @ km'], score: ['4 km/saata qədər fərq tam baldır, 18 km/saatdan sonra bal yoxdur.', 'Up to 4 km/h off is full points, from 18 km/h on there are none.'] },
  safe: { title: ['Təhlükəsiz sürüş', 'Safe driving'], task: ['@ km-i səhvsiz keçin', 'Drive @ km without a mistake'], score: ['Balın çoxu səhvsiz sürüşə görədir. Hər səhv üçqat sayılır, kəskin əyləc də səhvdir.', 'Most points are for driving without mistakes. Each mistake counts three times, and harsh braking is one.'] },
  endurance: { title: ['Uzun yol', 'Endurance'], task: ['@ km, # nəzarət nöqtəsi', '@ km, # checkpoints'], score: ['Vaxtında keçilən hər nəzarət nöqtəsi bal verir. Orta sürət həddin dörddə üçü kifayətdir.', 'Every checkpoint passed in time scores. Three quarters of the speed limit on average is enough.'] },
};
export const WHY: Record<Why, T> = { done: ['Finişə çatdınız.', 'You made it.'], low: ['Bal medal üçün kifayət etmədi.', 'Not enough points for a medal.'], unsafe: ['Təhlükəli sürüş sınağı bitirdi. Belə cəhdə bal və mükafat verilmir.', 'Dangerous driving ended the attempt. It earns no points and no coins.'], time: ['Vaxt bitdi.', 'Time is up.'] };
export const MEDAL: readonly T[] = [['Medal yoxdur', 'No medal'], ['Bürünc', 'Bronze'], ['Gümüş', 'Silver'], ['Qızıl', 'Gold']];
export const UI = {
  title: ['Magistral sınağı', 'Highway Challenge'], intro: ['Azərbaycanın real magistrallarında on sınaq. Hamı üçün eyni şərt: eyni saat, quru yol, təkmilləşdirməsiz sağlam maşın.', 'Ten challenges on real Azerbaijani highways. The same for everybody: hour, dry road, a sound car without upgrades.'], back: ['Geri', 'Back'], start: ['Sınağa başla', 'Start challenge'],
  goal: ['Tapşırıq', 'Objective'], points: ['Bal', 'Points'], rules: ['Toqquşma, qırmızı işıq, əks istiqamət və həddi 20 km/saatdan çox aşmaq sınağı dərhal bitirir. Başqa səhvlər 20–80 bal aparır.', 'A collision, a red light, the wrong way and going more than 20 km/h too fast end the attempt at once. Other mistakes cost 20–80 points.'],
  reward: ['Mükafat', 'Reward'], once: ['Hər medalın mükafatı bir dəfə verilir.', 'Each medal is paid once.'], records: ['Rekordlar', 'Records'], none: ['Hələ rekord yoxdur.', 'No records yet.'], here: ['Rekordlar yalnız bu cihazda saxlanır.', 'Records are kept on this device only.'], tries: ['cəhd', 'attempts'], medals: ['medal', 'medals'],
  max: ['Mümkün maksimum bal', 'Highest score still possible'], left: ['Qalıb', 'To go'], done: ['Keçilib', 'Driven'], timeLeft: ['Qalan vaxt', 'Time left'], par: ['Tam bal', 'Full points'], time: ['Vaxt', 'Time'], keep: ['Dəqiqlik', 'Accuracy'], target: ['Hədəf', 'Target'], gate: ['Nəzarət nöqtəsi', 'Checkpoint'], mistakes: ['Səhvlər', 'Mistakes'], go: ['Başla!', 'Go!'], lost: ['Marşrutdan çıxmısınız. Yola qayıtmaq:', 'You have left the route. Back to the road:'],
  gateOk: ['Nəzarət nöqtəsi vaxtında', 'Checkpoint in time'], gateLate: ['Nəzarət nöqtəsi gec', 'Checkpoint late'], ended: ['Sınaq bitdi', 'Attempt over'],
  passed: ['Sınaq keçildi', 'Challenge passed'], failed: ['Sınaq keçilmədi', 'Not passed'], best: ['Yeni rekord', 'New record'], place: ['Rekordlar siyahısında yer:', 'Place among your records:'], again: ['Yenidən', 'Try again'], next: ['Növbəti sınaq', 'Next challenge'], list: ['Sınaqlar', 'Challenges'], leave: ['Sınaqdan çıx', 'Leave challenge'],
  taskPts: ['Tapşırıq', 'Task'], safePts: ['Səhvsiz sürüş', 'Driving without mistakes'], sum: ['Cəmi', 'Total'], way: ['Məsafə', 'Distance'], counted: ['Hədd daxilində məsafə', 'Distance within the limit'], avg: ['Orta sürət', 'Average speed'], dev: ['Orta fərq', 'Average deviation'], earned: ['Qazandınız', 'You earned'], paid: ['Bu medalın mükafatı artıq verilib.', 'This medal has been paid already.'], car: ['Maşın', 'Car'],
} satisfies Record<string, T>;
