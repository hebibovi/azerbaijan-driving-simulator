import type { Lang } from '../core/i18n';

/** What people say. Short, friendly, no names. */
const W = {
  roach: [['Vay dədə, tarakan!', 'Aman, bu boyda?!', 'Slipperim hanı?!', 'Bu nədir belə?', 'Doktor, kömək!', 'Yeleyi də var!'], ['Yikes, a cockroach!', 'That big?!', 'Where is my slipper?!', 'What is that?', 'Doctor, help!', 'It even has a vest!']],
  busy: [['Məşğuldur, qardaş!', 'Əlini çək qapıdan!', 'Taksi deyil bu!', 'İçəridə adam var!'], ['Taken, my friend!', 'Hands off the door!', 'This is not a taxi!', 'There is someone in here!']],
  busyRoach: [['Tarakana yer yoxdur!', 'Aaa! Qapını bağla!', 'Çıx get, tarakan!'], ['No seat for cockroaches!', 'Aaah! Lock the door!', 'Shoo, cockroach!']],
  mine: [['O mənim maşınımdır!', 'Hey, dəymə!', 'Sahibi buradadır!'], ['That is my car!', 'Hey, do not touch!', 'The owner is right here!']],
  road: [['Yoldan çəkil!', 'Səki o tərəfdədir!', 'Yol verin də!'], ['Off the road!', 'The pavement is over there!', 'Let me through!']],
  hello: [['Salam!', 'Hər vaxtınız xeyir!', 'Hava da yaxşıdır'], ['Hello!', 'Good day!', 'Nice weather']],
} as const;
export type Topic = keyof typeof W;
export function words(l: Lang, k: Topic, r = Math.random()) { const q = W[k][l === 'az' ? 0 : 1]; return q[Math.min(q.length - 1, Math.floor(r * q.length))]; }
