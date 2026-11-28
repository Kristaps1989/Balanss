import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { getLang } from '@/lib/i18n';
import { careCopy } from '@shared/safety';
import { colors, fonts, radius, themed } from '@/theme';

import { Icon } from './Icon';

/** Shown on Šodiena while care mode is active: calm, no numbers, points to support. */
export function CareCard() {
  const copy = careCopy(getLang());
  return (
    <View style={styles.card} testID="care-card" accessibilityRole="summary">
      <View style={styles.title}>
        <Icon name="heart" color={colors.moveDeep} size={18} />
        <Text style={styles.titleText}>{copy.title}</Text>
      </View>
      <Text style={styles.body}>{copy.body}</Text>
      <Pressable onPress={() => Linking.openURL('tel:116123')} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={styles.support}>{copy.support}</Text>
      </Pressable>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  card: { backgroundColor: colors.moveSoft, borderRadius: radius.card, padding: 18, gap: 8 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.moveDeep },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.moveDeep },
  support: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 20, color: colors.moveDeep, textDecorationLine: 'underline' },
}));
