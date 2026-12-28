import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { tr } from '@/lib/i18n';
import { secureStore } from '@/lib/storage';
import { colors, fonts, radius, themed } from '@/theme';

const QUIET_DAYS = 7;

/**
 * "Not now" on an offer: it stays away from its prominent place for a week.
 * `null` until the stored answer is read, so an offer never flashes up and disappears.
 */
export function useSnooze(name: string): { snoozed: boolean | null; snooze: () => void } {
  const key = `offer.${name}`;
  const [snoozed, setSnoozed] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    secureStore
      .get(key)
      .then((v) => alive && setSnoozed(!!v && Date.now() - Number(v) < QUIET_DAYS * 86_400_000))
      .catch(() => alive && setSnoozed(false));
    return () => {
      alive = false;
    };
  }, [key]);
  return {
    snoozed,
    snooze: () => {
      setSnoozed(true);
      void secureStore.set(key, String(Date.now())).catch(() => {});
    },
  };
}

/**
 * The one look every Pro offer has: outlined green card, lime PRO mark, something from the user's
 * own day as the headline, and what the tap does. Never shown in care mode.
 */
export function ProCard({ kicker, title, text, cta, href, onDismiss, label, testID }: { kicker: string; title: string; text?: string; cta: string; href: Href; onDismiss?: () => void; label: string; testID?: string }) {
  return (
    <View style={styles.card} testID={testID}>
      <Pressable
        onPress={() => router.push(href)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={title}
        style={({ pressed }) => [styles.body, pressed && { opacity: 0.8 }]}>
        <View style={styles.head}>
          <ProBadge />
          <Text style={styles.kicker} numberOfLines={1}>
            {kicker}
          </Text>
        </View>
        <Text style={styles.title}>{title}</Text>
        {text ? <Text style={styles.text}>{text}</Text> : null}
        <View style={styles.cta}>
          <Text style={styles.ctaText}>{cta}</Text>
          <Icon name="arrowRight" color={colors.accentText} size={18} />
        </View>
      </Pressable>
      {onDismiss && (
        <View style={styles.close}>
          <IconButton icon="close" label={tr('Not now', 'Ne tagad')} color={colors.text2} size={18} onPress={onDismiss} />
        </View>
      )}
    </View>
  );
}

export function ProBadge() {
  return <Text style={styles.badge}>PRO</Text>;
}

const styles = themed(() =>
  StyleSheet.create({
    card: { borderRadius: radius.card, backgroundColor: colors.accentSoft, borderWidth: 1.5, borderColor: colors.accent },
    body: { padding: 16, gap: 6 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 36 },
    badge: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.4, color: colors.onLime, backgroundColor: colors.lime, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
    kicker: { flexShrink: 1, fontFamily: fonts.bodySemi, fontSize: 13, color: colors.accentDeep },
    title: { fontFamily: fonts.bodySemi, fontSize: 17, lineHeight: 23, color: colors.ink },
    text: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.text2 },
    cta: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 },
    ctaText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.accentText },
    close: { position: 'absolute', top: 2, right: 2 },
  }),
);
