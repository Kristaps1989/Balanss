import { Pressable, StyleSheet, Text, View } from 'react-native';

import { queryClient } from '@/api/hooks';
import { LANG_NAME, LANGS, useLangStore, type Lang } from '@/lib/i18n';
import { colors, fonts, themed } from '@/theme';

/**
 * Switch the app language. Texts written by the server (tips, questions, recipes) are
 * fetched again in the new language, so the cached answers are dropped.
 */
export function changeLang(lang: Lang, returnTo?: string) {
  if (useLangStore.getState().lang === lang) return;
  useLangStore.getState().setLang(lang, returnTo);
  queryClient.clear();
}

/**
 * Two-way language switch. `compact` (welcome screen header) shows "EN · LV";
 * otherwise each language is named in full, in that language.
 */
export function LangSwitch({ compact = true, returnTo, testID }: { compact?: boolean; returnTo?: string; testID?: string }) {
  const lang = useLangStore((s) => s.lang);
  return (
    <View style={[styles.root, !compact && styles.wide]} accessibilityRole="radiogroup" testID={testID}>
      {LANGS.map((l) => {
        const on = l === lang;
        return (
          <Pressable
            key={l}
            onPress={() => changeLang(l, returnTo)}
            accessibilityRole="radio"
            accessibilityLabel={LANG_NAME[l]}
            aria-checked={on}
            testID={testID ? `${testID}-${l}` : undefined}
            style={[styles.item, !compact && styles.itemWide, on && styles.on]}>
            <Text style={[styles.text, on && styles.textOn]}>{compact ? l.toUpperCase() : LANG_NAME[l]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    root: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: 22, padding: 3, gap: 2 },
    wide: { alignSelf: 'stretch' },
    item: { minWidth: 48, height: 44, paddingHorizontal: 12, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    itemWide: { flex: 1 },
    on: { backgroundColor: colors.card },
    text: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.text2 },
    textOn: { color: colors.ink },
  }),
);
