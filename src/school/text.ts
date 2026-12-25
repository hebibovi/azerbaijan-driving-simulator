/** Everything the driving school says, Azerbaijani and English. */
import type { Lang } from '../core/i18n';
import type { LessonId } from './lessons';
import type { Deed, Fault } from './marks';
import type { ParkState } from './parking';
import type { Why } from './session';

type T = readonly [string, string];
/** title, what is practised, how to do it */
export const LESSON: Record<LessonId, { title: T; about: T; rules: T[] }> = {
  signs: { title: ['Yol nişanları', 'Traffic signs'], about: ['Köhnə məhəllənin dar küçələri. STOP və «Yol verin» nişanlarının yerləri xəritədəndir.', 'Narrow streets of the old quarter, with STOP and give-way signs where the map has them.'], rules: [['STOP nişanında tam dayanın, yol boş olsa da.', 'Stop completely at a STOP sign, even if the road is clear.'], ['«Yol verin» nişanında yavaşlayın və keçən maşını buraxın.', 'Slow down at a give-way sign and let crossing cars pass.'], ['Giriş qadağan olan küçəyə dönməyin.', 'Do not turn into a no-entry street.']] },
  lights: { title: ['İşıqforlar', 'Traffic lights'], about: ['Mərkəzdə ardıcıl işıqforlar. Birinci işıqfor sizi mütləq gözlədəcək.', 'A row of lights in the centre. The first one will always make you wait.'], rules: [['Qırmızıda xəttdən əvvəl dayanın.', 'Stop before the line on red.'], ['Sarıda rahat dayana bilirsinizsə, dayanın.', 'On yellow, stop if you can do so comfortably.'], ['Yaşıl yananda sakit tərpənin.', 'Move off calmly on green.']] },
  turning: { title: ['Dönmələr', 'Turning'], about: ['Yaşayış məhəlləsində sağa və sola dönmələr.', 'Right and left turns in a residential area.'], rules: [['Dönmə işığını döngədən əvvəl yandırın.', 'Indicate before the corner.'], ['Döngəyə 30 km/saatdan yavaş girin.', 'Enter the corner below 30 km/h.'], ['Sağa sağ, sola sol zolaqdan dönün.', 'Turn right from the right lane, left from the left lane.']] },
  parking: { title: ['Parkinq', 'Parking'], about: ['Real parkinq meydançasında üç yerə irəli gedişlə girin. Üçüncüsü iki maşının arasındadır.', 'Drive forwards into three bays of a real car park. The third is between two cars.'], rules: [['İşarələnmiş yerə ön tərəflə girin.', 'Go into the marked bay nose first.'], ['Yerdən bir az əvvəl keçidin uzaq tərəfinə çəkilin, sonra sükanı tam burun.', 'Keep to the far side of the lane, then turn at full lock.'], ['Xətlərin arasında düz dayanın və gözləyin.', 'Stand straight between the lines and wait.']] },
  reverse: { title: ['Arxaya parkinq', 'Reverse parking'], about: ['Üç yerə arxa gedişlə girin. Kameranı mausla arxaya çevirə bilərsiniz.', 'Reverse into three bays. You can turn the camera back by dragging.'], rules: [['Yeri bir maşın boyu keçib dayanın.', 'Drive one car length past the bay and stop.'], ['Arxa gediş: dayandıqdan sonra əyləcə yenidən basın.', 'Reverse: once stopped, press the brake again.'], ['Yavaş gedin. Düzəltmək üçün irəli çıxmaq olar.', 'Go slowly. You may pull forward to correct.']] },
  lanes: { title: ['Zolaq intizamı', 'Lane discipline'], about: ['Çoxzolaqlı Atatürk prospekti. Tapşırıqlar ardıcıl gəlir.', 'The multi-lane Atatürk Avenue. The tasks come one after another.'], rules: [['Zolağın ortasında gedin.', 'Drive in the middle of your lane.'], ['Əvvəl dönmə işığı, sonra zolaq dəyişmə.', 'Signal first, then change lane.'], ['Arxadan gələn maşının qabağını kəsməyin.', 'Do not cut in front of a car behind you.']] },
  limits: { title: ['Sürət həddi', 'Speed limits'], about: ['Sürət həddi yolda bir neçə dəfə dəyişir.', 'The speed limit changes several times on the way.'], rules: [['Hədd spidometrin yanındadır.', 'The limit is shown next to the speedometer.'], ['Hədd azalanda yavaşlamağa 4 saniyəniz var.', 'When it drops you have 4 seconds to slow down.'], ['Sürəti qazı buraxmaqla tənzimləyin.', 'Control your speed by easing off the gas.']] },
  junctions: { title: ['Yolayrıcları', 'Intersections'], about: ['İşıqforlu və işıqforsuz yolayrıcları bir marşrutda.', 'Junctions with and without lights on one route.'], rules: [['Dönmə işığını vaxtında yandırın.', 'Indicate in time.'], ['Əsas yola çıxanda gələnə yol verin.', 'Give way when you join a main road.'], ['Qırmızıda sağa da dönmək olmaz.', 'No right turn on red either.']] },
  safe: { title: ['Təhlükəsiz sürüş', 'Safe driving'], about: ['Yekun sürüş: 2,4 km şəhər trafiki, bütün qaydalar və yumşaq əyləc.', 'The final drive: 2.4 km of city traffic, every rule, and gentle braking.'], rules: [['Qabaqdakı maşından ən azı 1 saniyə, yaxşısı 2 saniyə aralı gedin.', 'Stay at least 1 second, better 2, behind the car in front.'], ['Əyləcə əvvəlcədən, hissə-hissə basın.', 'Brake early and in short presses.'], ['Keçmək üçün 80 bal lazımdır.', 'You need 80 points to pass.']] },
};
/** name of the mistake, advice */
export const FAULT: Record<Fault, readonly [T, T]> = {
  crash: [['Qəza', 'Crash'], ['Sürəti azaldın və qabağa daha uzaqdan baxın.', 'Slow down and look further ahead.']],
  red: [['Qırmızıda keçdiniz', 'Ran a red light'], ['İşıqfora yaxınlaşanda ayağınızı əyləcdə hazır saxlayın.', 'Be ready to brake whenever you approach lights.']],
  water: [['Suya düşdünüz', 'Drove into water'], ['Yoldan çıxmayın.', 'Stay on the road.']],
  bump: [['Toxunma', 'Touched something'], ['Dar yerdə piyada sürəti ilə gedin.', 'Go at walking pace where space is tight.']],
  post: [['Dirəyə dəydiniz', 'Hit a post'], ['Döngəni daha geniş götürün, səkidən aralı gedin.', 'Take the corner wider and keep off the kerb.']],
  nostop: [['STOP-da dayanmadınız', 'Did not stop at STOP'], ['STOP-da təkərlər tam dayanmalıdır, yavaşlamaq kifayət deyil.', 'The wheels must stop at a STOP sign; slowing down is not enough.']],
  noyield: [['Yol vermədiniz', 'Did not give way'], ['Tərpənməzdən əvvəl keçən maşının uzaqlaşmasını gözləyin.', 'Wait for the crossing car to pass before you go.']],
  speeding: [['Həddi 20 km/saatdan çox aşdınız', 'More than 20 km/h too fast'], ['Spidometrə tez-tez baxın, qazı tam basmayın.', 'Check the speedometer often and do not hold the gas down.']],
  wrongside: [['Qarşı tərəfə keçdiniz', 'On the wrong side'], ['Yolun sağ tərəfində qalın, döngədən sonra da.', 'Keep to the right, also after a corner.']],
  oneway: [['Birtərəfli yolda əks istiqamət', 'Wrong way on a one-way road'], ['Giriş qadağandır nişanına və xətt üzərindəki oxlara baxın.', 'Watch for no-entry signs and the arrows on the road.']],
  offroad: [['Yoldan çıxdınız', 'Left the road'], ['Döngədən əvvəl yavaşlayın.', 'Slow down before the corner.']],
  drift: [['Maşın sürüşdü', 'The car slid'], ['Yolda əl əyləcindən istifadə etməyin.', 'Do not use the handbrake while driving.']],
  reset: [['Maşın yola qaytarıldı', 'Car put back on the road'], ['Yavaş getsəniz, qaytarmağa ehtiyac qalmaz.', 'Drive slower and you will not need it.']],
  speed: [['Sürət həddini aşdınız', 'Over the speed limit'], ['Həddə çatanda qazı buraxın.', 'Ease off the gas when you reach the limit.']],
  yellow: [['Sarıda keçdiniz', 'Went through on yellow'], ['Sarı yananda dayanmağa məsafə var idi.', 'There was room to stop when it turned yellow.']],
  nosignal: [['Dönmə işığı yandırmadınız', 'No signal before the turn'], ['Döngədən təxminən 30 metr əvvəl işığı yandırın.', 'Indicate about 30 metres before the corner.']],
  laneSignal: [['Zolağı işıqsız dəyişdiniz', 'Changed lane without a signal'], ['Əvvəl işıq, bir saniyə sonra manevr.', 'Signal first, move a second later.']],
  turnLane: [['Yanlış zolaqdan döndünüz', 'Turned from the wrong lane'], ['Döngədən əvvəl lazım olan zolağa keçin.', 'Move to the right lane well before the corner.']],
  fastTurn: [['Döngəyə sürətli girdiniz', 'Too fast in the corner'], ['Əyləci döngədən əvvəl basın, içində yox.', 'Brake before the corner, not in it.']],
  fastGive: [['«Yol verin» nişanına sürətli yaxınlaşdınız', 'Too fast at a give-way sign'], ['Dayana biləcəyiniz sürətlə yaxınlaşın.', 'Approach at a speed that lets you stop.']],
  straddle: [['İki zolağın arasında getdiniz', 'Drove between two lanes'], ['Bir zolaq seçin və ortasında qalın.', 'Choose one lane and stay in the middle.']],
  close: [['Məsafə saxlamadınız', 'Too close to the car in front'], ['Qabaqdakı maşından 2 saniyə geridə qalın.', 'Stay 2 seconds behind the car in front.']],
  harsh: [['Kəskin əyləc', 'Harsh braking'], ['Tez başlayın və əyləcə qısa-qısa basın.', 'Start early and press the brake in short steps.']],
  dark: [['Qaranlıqda işıqsız', 'No lights in the dark'], ['Qaranlıqda faraları söndürməyin.', 'Keep the headlights on in the dark.']],
  crooked: [['Əyri dayandınız', 'Parked at an angle'], ['Dayanmazdan əvvəl maşını xətlərə paralel edin.', 'Bring the car parallel to the lines before you stop.']],
  overline: [['Xəttin üstündə dayandınız', 'Parked on the line'], ['Hər iki tərəfdə eyni boşluq saxlayın.', 'Leave the same space on both sides.']],
  shuffle: [['Çox düzəliş etdiniz', 'Too many corrections'], ['Manevrə daha uzaqdan başlayın.', 'Start the manoeuvre from further away.']],
};
/** the goal, praise when it counts */
export const DEED: Record<Deed, readonly [T, T]> = {
  light: [['İşıqforları düzgün keçin', 'Pass lights correctly'], ['İşıqfor düzgün keçildi', 'Lights passed correctly']], waited: [['Qırmızıda dayanıb gözləyin', 'Stop and wait at red'], ['Yaxşı gözlədiniz', 'Well waited']],
  stop: [['STOP-da tam dayanın', 'Stop fully at STOP signs'], ['STOP düzgün', 'Correct stop']], give: [['«Yol verin» nişanına əməl edin', 'Obey give-way signs'], ['Yolayrıcı düzgün', 'Junction done right']],
  right: [['Sağa dönün', 'Turn right'], ['Sağa dönmə düzgün', 'Good right turn']], left: [['Sola dönün', 'Turn left'], ['Sola dönmə düzgün', 'Good left turn']],
  laneL: [['Sol zolağa keçin', 'Move to the left lane'], ['Zolaq düzgün dəyişdi', 'Good lane change']], laneR: [['Sağ zolağa keçin', 'Move to the right lane'], ['Zolaq düzgün dəyişdi', 'Good lane change']], keep: [['Zolağın ortasında gedin', 'Stay in the middle of the lane'], ['Zolağı yaxşı saxladınız', 'Lane kept well']],
  zone: [['Hədd dəyişən hissələr', 'Stretches within the limit'], ['Hədd gözlənildi', 'Limit kept']], clean: [['Səhvsiz sürün', 'Drive without a mistake'], ['Uzun məsafə səhvsiz', 'A long way without a mistake']],
  bay: [['Yerlərə parklayın', 'Park in the bays'], ['Yaxşı park etdiniz', 'Well parked']], finish: [['Finişə çatın', 'Reach the finish'], ['Finiş', 'Finish']],
};
export const PARK: Record<ParkState, readonly [T, T]> = {   // forwards, reverse
  drive: [['Sarı yerə ön tərəflə girin', 'Drive nose first into the yellow bay'], ['Sarı yerə arxa ilə girin', 'Reverse into the yellow bay']], inside: [['Dayanın və gözləyin', 'Stop and wait'], ['Dayanın və gözləyin', 'Stop and wait']],
  turned: [['Tərsinədir: ön tərəflə girin', 'Wrong way round: go in nose first'], ['Tərsinədir: arxa ilə girin', 'Wrong way round: reverse in']], done: [['Yaxşı. Növbəti yerə keçin', 'Good. On to the next bay'], ['Yaxşı. Növbəti yerə keçin', 'Good. On to the next bay']],
};
export const WHY: Record<Why, T> = { done: ['Bütün tapşırıqlar yerinə yetirildi.', 'All goals reached.'], critical: ['Kobud səhv dərsi dayandırdı.', 'A serious mistake ended the lesson.'], score: ['Ballar bitdi.', 'No points left.'], missed: ['Finişə çatdınız, amma bütün tapşırıqlar sayılmadı.', 'You reached the finish, but not every goal counted.'], low: ['Tapşırıqlar yerinə yetirildi, amma bal azdır.', 'Goals reached, but not enough points.'] };
export const UI = {
  school: ['Sürücülük məktəbi', 'Driving school'], intro: ['Doqquz məşq, hamısı Bakının real küçələrində və real trafikdə.', 'Nine exercises on the real streets of Baku, in traffic.'], done: ['keçilib', 'passed'], start: ['Dərsə başla', 'Start lesson'], back: ['Geri', 'Back'], goals: ['Tapşırıqlar', 'Goals'], how: ['Necə etməli', 'How to do it'], best: ['Ən yaxşı nəticə', 'Best result'], tries: ['cəhd', 'attempts'], pass: ['Keçid balı', 'To pass'],
  points: ['bal', 'points'], passed: ['Dərs keçildi', 'Lesson passed'], failed: ['Dərs keçilmədi', 'Not passed yet'], mistakes: ['Səhvlər', 'Mistakes'], none: ['Səhv yoxdur.', 'No mistakes.'], advice: ['Müəllimin rəyi', 'Instructor’s feedback'], again: ['Yenidən', 'Try again'], next: ['Növbəti dərs', 'Next lesson'], list: ['Dərslər', 'Lessons'], leave: ['Dərsdən çıx', 'Leave lesson'],
  time: ['Vaxt', 'Time'], way: ['Məsafə', 'Distance'], signal: ['Dönmə işığı', 'Indicator'], perfect: ['Əla sürüş. Müəllimin iradı yoxdur.', 'Excellent. Your instructor has nothing to add.'], good: ['Yaxşı nəticə. Növbəti dəfə bunlara diqqət edin:', 'A good result. Next time, watch for this:'], work: ['Bunların üzərində işləyin:', 'Work on this:'], retry: ['Səhv etmədiniz, amma tapşırıqların hamısını yığmaq lazımdır. Marşrutu izləyin və nişanlara fikir verin.', 'You made no mistake, but every goal has to count. Follow the route and watch the signs.'], all: ['Bütün dərslər keçildi. Təbrik edirik!', 'All lessons passed. Congratulations!'],
} satisfies Record<string, T>;
export const say = (l: Lang, t: T) => t[l === 'az' ? 0 : 1];
