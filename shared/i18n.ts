/**
 * Languages of the app. English is the default; Latvian is the second language.
 * Text lives next to the code that shows it, as an English/Latvian pair:
 * `pick(lang, 'Steps today', 'Soļi šodien')`. The app has `tr(en, lv)` for the
 * current language (src/lib/i18n.ts); the backend passes the user's `lang`.
 */
export type Lang = 'en' | 'lv';

export const LANGS: Lang[] = ['en', 'lv'];
export const DEFAULT_LANG: Lang = 'en';

/** Name of each language in that language (for the switch). */
export const LANG_NAME: Record<Lang, string> = { en: 'English', lv: 'Latviešu' };

export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'lv';

/** One text in both languages, for data tables (questions, labels). */
export interface Loc {
  en: string;
  lv: string;
}

export const pick = (lang: Lang, en: string, lv: string): string => (lang === 'lv' ? lv : en);

/** "lv", "lv-LV,lv;q=0.9,en;q=0.8" → 'lv'; anything else that names English → 'en'; otherwise null. */
export function langFromHeader(header: string | undefined | null): Lang | null {
  const first = header?.split(',')[0]?.trim().toLowerCase() ?? '';
  if (first.startsWith('lv')) return 'lv';
  if (first.startsWith('en')) return 'en';
  return null;
}

/** English plural: 1 step, 2 steps. Latvian: 1, 21, 31… take the singular (not 11). */
export function pluralFor(lang: Lang, n: number, one: string, many: string): string {
  if (lang === 'en') return n === 1 ? one : many;
  return n % 10 === 1 && n % 100 !== 11 ? one : many;
}

const NBSP = ' ';

/** 1480 → "1,480" (en) / "1 480" (lv); 1.2 → "1.2" / "1,2". Hand-rolled so it does not depend on the engine's Intl data. */
export function formatNumberFor(lang: Lang, value: number, decimals = 0): string {
  const fixed = Math.abs(value).toFixed(decimals);
  const [int, frac] = fixed.split('.');
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'lv' ? NBSP : ',');
  const sign = value < 0 ? '−' : '';
  return frac ? `${sign}${grouped}${lang === 'lv' ? ',' : '.'}${frac}` : `${sign}${grouped}`;
}
