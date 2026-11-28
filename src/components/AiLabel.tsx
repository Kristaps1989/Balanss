import { StyleSheet, Text } from 'react-native';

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
});
