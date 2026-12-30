import type { Lang } from '../core/i18n';

/** What people say. Short, friendly, no names. */
const W = {
  roach: [['Vay dədə, tarakan!', 'Aman, bu boyda?!', 'Slipperim hanı?!', 'Bu nədir belə?', 'Doktor, kömək!', 'Bığlarına bax!'], ['Yikes, a cockroach!', 'That big?!', 'Where is my slipper?!', 'What is that?', 'Doctor, help!', 'Look at those feelers!']],
  out: [['Yaxşı, düşürəm!', 'Götür, qardaş, götür!', 'Ehmalca sür ha!', 'Bircə çantamı götürüm!'], ['All right, I am getting out!', 'Take it, my friend!', 'Drive it gently!', 'Just let me get my bag!']],
  outRoach: [['Vay! Tarakan maşın sürür?!', 'Götür, təki mənə dəymə!', 'Aaa! Düşürəm, düşürəm!'], ['Yikes! A cockroach that drives?!', 'Take it, just stay away!', 'Aaah! I am getting out!']],
  mine: [['O mənim maşınımdır!', 'Hey, dəymə!', 'Sahibi buradadır!'], ['That is my car!', 'Hey, do not touch!', 'The owner is right here!']],
  road: [['Yoldan çəkil!', 'Səki o tərəfdədir!', 'Yol verin də!'], ['Off the road!', 'The pavement is over there!', 'Let me through!']],
  hello: [['Salam!', 'Hər vaxtınız xeyir!', 'Hava da yaxşıdır'], ['Hello!', 'Good day!', 'Nice weather']],
} as const;
export type Topic = keyof typeof W;
export function words(l: Lang, k: Topic, r = Math.random()) { const q = W[k][l === 'az' ? 0 : 1]; return q[Math.min(q.length - 1, Math.floor(r * q.length))]; }
