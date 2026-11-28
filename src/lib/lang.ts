import { DEFAULT_LANG, pick, type Lang } from '@shared/i18n';

/**
 * The current app language as a plain module value (no React, no storage), so
 * formatting helpers and tests can use it. The store that loads, saves and
 * switches it is in ./i18n.ts — import from there in screens.
 */
let current: Lang = DEFAULT_LANG;

export const getLang = (): Lang => current;

export function setCurrentLang(lang: Lang) {
  current = lang;
}

/** The text in the current language: `tr('Steps today', 'Soļi šodien')`. */
export const tr = (en: string, lv: string): string => pick(current, en, lv);

/** Resolve a `{ en, lv }` pair from a data table. */
export const loc = (text: { en: string; lv: string }): string => text[current];
