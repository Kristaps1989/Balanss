import { formatNumberFor, pluralFor } from '@shared/i18n';

import { getLang, tr } from './lang';

/**
 * Number and date formatting in the app language. Hand-rolled so output does not
 * depend on the Intl locale data shipped with the JS engine.
 * English: 1480 -> "1,480", 1.2 -> "1.2". Latvian: "1 480", "1,2".
 */
const NBSP = ' ';

export function formatNumber(value: number, decimals = 0): string {
  return formatNumberFor(getLang(), value, decimals);
}

/** 1480 -> "1 480 kcal" */
export function kcal(value: number): string {
  return `${formatNumber(value)}${NBSP}kcal`;
}

/** Millilitres -> "1,2 l", "1,45 l", "2 l" */
export function litres(ml: number): string {
  const s = formatNumber(ml / 1000, 2).replace(/[.,]?0+$/, '');
  return `${s}${NBSP}l`;
}

/** Minutes -> "6 h 40 min" */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}${NBSP}min`;
  if (m === 0) return `${h}${NBSP}h`;
  return `${h}${NBSP}h ${m}${NBSP}min`;
}

/** Minutes -> "1h05" (compact, for sleep stages) */
export function durationCompact(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h}h${String(m).padStart(2, '0')}`;
}

const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_LV = ['Svētdiena', 'Pirmdiena', 'Otrdiena', 'Trešdiena', 'Ceturtdiena', 'Piektdiena', 'Sestdiena'];

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_LV = ['janvāris', 'februāris', 'marts', 'aprīlis', 'maijs', 'jūnijs', 'jūlijs', 'augusts', 'septembris', 'oktobris', 'novembris', 'decembris'];

/** "Monday, 28 September" / "Pirmdiena, 28. septembris" */
export function longDate(date: Date): string {
  return getLang() === 'lv'
    ? `${WEEKDAYS_LV[date.getDay()]}, ${date.getDate()}. ${MONTHS_LV[date.getMonth()]}`
    : `${WEEKDAYS_EN[date.getDay()]}, ${date.getDate()} ${MONTHS_EN[date.getMonth()]}`;
}

export function greeting(date: Date): string {
  const h = date.getHours();
  if (h >= 4 && h < 11) return tr('Good morning', 'Labrīt');
  if (h >= 11 && h < 18) return tr('Good afternoon', 'Labdien');
  return tr('Good evening', 'Labvakar');
}

/**
 * Singular or plural form for a count, by the rule of the app language
 * (English: only 1; Latvian: 1, 21, 31… but not 11). Pass the forms through `tr()`:
 * `plural(n, tr('product', 'produkts'), tr('products', 'produkti'))`.
 */
export function plural(n: number, one: string, many: string): string {
  return pluralFor(getLang(), n, one, many);
}

/** ISO timestamp → local "HH:MM". */
export function timeOf(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Grams with one decimal only when needed: 68 → "68", 5.4 → "5.4" (lv: "5,4"). */
export function grams(g: number): string {
  return formatNumber(g, Number.isInteger(Math.round(g * 10) / 10) ? 0 : 1);
}

const WEEKDAYS_LOC = ['svētdien', 'pirmdien', 'otrdien', 'trešdien', 'ceturtdien', 'piektdien', 'sestdien'];

/** Relative day label: "Today", "Yesterday", "Friday, 25.09." / "Šodien", "Vakar", "Piektdien, 25.09." */
export function dayLabel(date: string, today: string): string {
  if (date === today) return tr('Today', 'Šodien');
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const [ty, tm, td] = today.split('-').map(Number);
  const diff = Math.round((new Date(ty, tm - 1, td).getTime() - dt.getTime()) / 86400000);
  if (diff === 1) return tr('Yesterday', 'Vakar');
  const wd = WEEKDAYS_LOC[dt.getDay()];
  const name = getLang() === 'lv' ? `${wd[0].toUpperCase()}${wd.slice(1)}` : WEEKDAYS_EN[dt.getDay()];
  return `${name}, ${d}.${String(m).padStart(2, '0')}.`;
}

const WEEKDAYS_SHORT_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_SHORT_LV = ['Sv', 'Pr', 'Ot', 'Tr', 'Ce', 'Pk', 'Se'];

/** Short day for a chip: "Today", "Yesterday", "Wed 23" / "Šodien", "Vakar", "Tr 23". */
export function dayShort(date: string, today: string): string {
  if (date === today) return tr('Today', 'Šodien');
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const [ty, tm, td] = today.split('-').map(Number);
  if (Math.round((new Date(ty, tm - 1, td).getTime() - dt.getTime()) / 86400000) === 1) return tr('Yesterday', 'Vakar');
  return `${(getLang() === 'lv' ? WEEKDAYS_SHORT_LV : WEEKDAYS_SHORT_EN)[dt.getDay()]} ${d}`;
}

/** Workout day label: "Today 09:30", "Friday" / "Šodien 09:30", "Piektdien" */
export function workoutWhen(iso: string, today: string): string {
  const d = new Date(iso);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (date === today) return `${tr('Today', 'Šodien')} ${timeOf(iso)}`;
  const label = dayLabel(date, today);
  return label.split(',')[0];
}

/** Start of a screening or event: "Šodien 20:40", "Sestdien 18:00". */
export function startsWhen(iso: string, today: string): string {
  const d = new Date(iso);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${dayLabel(date, today).split(',')[0]} ${timeOf(iso)}`;
}

const MONTHS_GEN = ['janvāra', 'februāra', 'marta', 'aprīļa', 'maija', 'jūnija', 'jūlija', 'augusta', 'septembra', 'oktobra', 'novembra', 'decembra'];

/** "March 2027" / "2027. gada marta" (Latvian genitive, used after "kopš"). */
export function monthYear(iso: string): string {
  const d = new Date(iso);
  return getLang() === 'lv' ? `${d.getFullYear()}. gada ${MONTHS_GEN[d.getMonth()]}` : `${MONTHS_EN[d.getMonth()]} ${d.getFullYear()}`;
}

/** "just now", "5 min ago", "3 h ago", else the date: when device data last synced. */
export function syncedAgo(iso: string, now: Date = new Date()): string {
  const min = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (min < 1) return tr('just now', 'tikko');
  if (min < 60) return tr(`${min} min ago`, `pirms ${min} min`);
  if (min < 24 * 60) return tr(`${Math.round(min / 60)} h ago`, `pirms ${Math.round(min / 60)} h`);
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`;
}

/** Same item names as a sentence: "Auzu putra, ogas un kafija ar pienu" (keeps acronyms). */
export function itemList(names: string[]): string {
  const lower = (s: string) => (/^[A-ZĀČĒĢĪĶĻŅŠŪŽ][a-zāčēģīķļņšūž]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  return names.map((n, i) => (i === 0 ? n : lower(n))).join(', ');
}
