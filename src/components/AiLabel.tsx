import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import type { AiReportKind } from '@/api';
import { tr } from '@/lib/i18n';
import { colors, fonts } from '@/theme';

/** Transparency label under AI-written content. */
export function AiLabel({ ai, color = colors.caption }: { ai: boolean; color?: string }) {
  return (
    <Text style={[styles.label, { color }]}>
      {ai
        ? tr('Written by AI from your data · a suggestion, not medical advice', 'Sagatavojis AI pēc taviem datiem · ieteikums, nevis medicīnisks padoms')
        : tr('A ZestWell suggestion · not medical advice', 'ZestWell ieteikums · nevis medicīnisks padoms')}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16 },
  link: { textDecorationLine: 'underline' },
  report: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
});

/** "Report" for AI-written content, without leaving the app (the daily tip has its own). */
export function AiReport({ kind }: { kind: AiReportKind }) {
  return (
    <Pressable onPress={() => router.push({ pathname: '/tip-report', params: { kind } })} accessibilityRole="button" accessibilityLabel={tr('Report AI content', 'Ziņot par AI saturu')} hitSlop={8} style={styles.report} testID={`ai-report-${kind}`}>
      <Text style={[styles.label, styles.link, { color: colors.caption }]}>{tr('Report', 'Ziņot')}</Text>
    </Pressable>
  );
}
