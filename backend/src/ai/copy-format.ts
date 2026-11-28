import { formatNumberFor, type Lang } from '../../../shared/i18n';
import { fmtDec, fmtDuration, fmtInt, fmtLitres } from '../lib/format';

/**
 * Numbers inside generated copy, in the user's language.
 * Latvian keeps the reviewed formatting of lib/format ("1 480", "1,2 l");
 * English uses `formatNumberFor` ("1,480", "1.2 l"). Durations ("6 h 40 min")
 * and clock times ("23:00") are the same in both.
 */
export interface CopyFormat {
  int(n: number): string;
  /** At most `digits` decimals, trailing zeros dropped: 1.2 → "1.2", 2 → "2". */
  dec(n: number, digits?: number): string;
  /** Millilitres as litres: 1200 → "1.2 l". */
  litres(ml: number): string;
  duration(min: number): string;
}

function decEn(n: number, digits = 1): string {
  const fixed = n.toFixed(digits);
  const trimmed = fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  const decimals = trimmed.includes('.') ? trimmed.split('.')[1]!.length : 0;
  return formatNumberFor('en', Number(trimmed), decimals);
}

const LV: CopyFormat = { int: fmtInt, dec: fmtDec, litres: fmtLitres, duration: fmtDuration };
const EN: CopyFormat = {
  int: (n) => formatNumberFor('en', Math.round(n)),
  dec: decEn,
  litres: (ml) => `${decEn(ml / 1000, 1)} l`,
  duration: fmtDuration,
};

export const copyFormat = (lang: Lang): CopyFormat => (lang === 'lv' ? LV : EN);
