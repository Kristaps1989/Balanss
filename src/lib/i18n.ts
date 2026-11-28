import { useEffect } from 'react';
import { create } from 'zustand';

import { DEFAULT_LANG, isLang, type Lang } from '@shared/i18n';

import { setCurrentLang } from './lang';
import { secureStore } from './storage';

/**
 * App language: English by default, Latvian as the second language. Chosen on the
 * welcome screen and changed any time under Me → Language.
 *
 * Text is written where it is shown, as a pair: `tr('Steps today', 'Soļi šodien')`.
 * Like the theme (see lib/theme.ts), the current language is a module-level value set
 * before children render, and a switch remounts the app tree, so `tr()` needs no hook.
 * Because of that, never call `tr()` at module level (a constant would keep the language
 * of the first import): wrap such tables in a function, or store `{ en, lv }` and resolve
 * with `loc()` when rendering.
 */
export type { Lang } from '@shared/i18n';
export { LANGS, LANG_NAME } from '@shared/i18n';

const KEY = 'zestwell.lang';

export { getLang, loc, tr } from './lang';

interface LangState {
  lang: Lang;
  loaded: boolean;
  /** Where to go after the app tree remounts for a switch (the screen the switch was made on). */
  returnTo: string | null;
  setLang: (lang: Lang, returnTo?: string) => void;
  clearReturn: () => void;
}

export const useLangStore = create<LangState>((set) => ({
  lang: DEFAULT_LANG,
  loaded: false,
  returnTo: null,
  setLang: (lang, returnTo) => {
    setCurrentLang(lang);
    set({ lang, returnTo: returnTo ?? null });
    secureStore.set(KEY, lang).catch(() => undefined);
  },
  clearReturn: () => set({ returnTo: null }),
}));

/**
 * Loads the saved language once and returns the active one, or null until it is known.
 * The module-level value is set before children render.
 */
export function useActiveLang(): Lang | null {
  const { lang, loaded } = useLangStore();
  useEffect(() => {
    if (loaded) return;
    secureStore
      .get(KEY)
      .catch(() => null)
      .then((v) => useLangStore.setState({ loaded: true, ...(isLang(v) ? { lang: v } : {}) }));
  }, [loaded]);
  if (!loaded) return null;
  setCurrentLang(lang);
  return lang;
}
