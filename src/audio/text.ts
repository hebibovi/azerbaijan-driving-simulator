import type { Lang } from '../core/i18n';
import type { Cat } from './manifest';
const T = {
  title: ['Səs lövhəsi', 'Soundboard'], close: ['Bağla', 'Close'], settings: ['Səs ayarları', 'Audio settings'], open: ['Səs lövhəsini aç', 'Open the soundboard'],
  master: ['Ümumi səs', 'Master volume'], muteAll: ['Bütün səsləri bağla', 'Mute all'], memes: ['Mem səsləri işləsin', 'Enable meme sounds'], chars: ['Personaj səsləri işləsin', 'Enable character sounds'], on: ['Açıq', 'On'], off: ['Bağlı', 'Off'],
  music: ['Musiqi', 'Music volume'], vehicle: ['Maşın səsləri', 'Vehicle sounds'], character: ['Personaj səsləri', 'Character sounds'], meme: ['Mem səsləri', 'Meme sounds'], ui: ['Menyu səsləri', 'Interface sounds'],
  volOf: ['Səs gücü', 'Volume'], play: ['Oxut', 'Play'], stop: ['Dayandır', 'Stop'], pause: ['Fasilə', 'Pause'], resume: ['Davam et', 'Resume'], stopAll: ['Hamısını dayandır', 'Stop all'], dance: ['Rəqs et', 'Dance'],
  now: ['İndi oxunur', 'Now playing'], none: ['Heç nə oxunmur', 'Nothing is playing'], loading: ['Yüklənir', 'Loading'], playing: ['Oxunur', 'Playing'], paused: ['Fasilədə', 'Paused'], ready: ['Hazırdır', 'Ready'], missing: ['Fayl yoxdur', 'No file'], yours: ['Sizin faylınız', 'Your file'], original: ['ADS-in öz səsi', 'Original ADS sound'],
  needs: ['Orijinal viral yazı oyuna daxil deyil, çünki yayımlamaq icazəsi yoxdur. İcazəniz olan fayl varsa, bura əlavə edin.', 'The viral recording is not part of the game, because there is no permission to share it. If you have a file you may use, add it here.'],
  add: ['Öz faylınızı seçin', 'Use my own file'], remove: ['Öz faylınızı silin', 'Remove my file'], local: ['Fayl yalnız bu brauzerdə qalır, heç yerə göndərilmir.', 'The file stays in this browser and is not sent anywhere.'], big: ['Fayl 5 MB-dan böyükdür', 'The file is larger than 5 MB'], long: ['Səs 60 saniyədən uzundur', 'The sound is longer than 60 seconds'], bad: ['Brauzer bu faylı aça bilmir. MP3, OGG və ya WAV seçin.', 'The browser cannot open this file. Choose MP3, OGG or WAV.'],
  isOff: ['Bu səslər bağlıdır', 'These sounds are off'], isMuted: ['Bütün səslər bağlıdır', 'All sounds are muted'], turnOn: ['Aç', 'Turn on'], quick: ['Sürətli düymələr', 'Quick keys'], change: ['Düymələri dəyiş', 'Change the keys'], slot: ['Düymə', 'Key'],
  mode: ['Mem rejimi', 'Meme Mode'], modeHint: ['Qəzada, suda, finişdə və siqnala oyun özü gülməli səs çıxarır.', 'The game reacts with funny sounds to crashes, water, the finish and your horn.'], enter: ['Maşına minəndə mem səsi', 'Meme sound on getting into the car'], start: ['Məzəli mühərrik səsi', 'Funny engine start'], horn: ['Korna', 'Horn'], own: ['Maşının öz kornası', "The car's own horn"], failed: ['Səs siyahısı yüklənmədi', 'The list of sounds could not be loaded'], retry: ['Yenidən cəhd et', 'Try again'], licence: ['Fayl və lisenziya', 'File and licence'], sec: ['san', 's'],
} satisfies Record<string, [string, string]>;
export type SoundText = keyof typeof T;
export const word = (l: Lang, k: SoundText) => T[k][l === 'az' ? 0 : 1];
export const CAT: Record<Cat, SoundText> = { meme: 'meme', character: 'character', vehicle: 'vehicle', ui: 'ui', music: 'music' };
