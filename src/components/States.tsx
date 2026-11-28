import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { tr } from '@/lib/i18n';
import { colors, space, type, themed } from '@/theme';

import { Button } from './Button';

export function Loading({ label = tr('Loading…', 'Ielādē…') }: { label?: string }) {
  return (
    <View style={styles.center} accessibilityLabel={label}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

/** Friendly error with retry; message in the app language, never shows raw errors. */
export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  return (
    <View style={styles.center}>
      <Text style={[type.bodySemi, { textAlign: 'center' }]}>{message ?? tr('Could not load the data.', 'Neizdevās ielādēt datus.')}</Text>
      <Text style={[type.secondary, { textAlign: 'center' }]}>{tr('Check your internet connection and try again.', 'Pārbaudi interneta savienojumu un mēģini vēlreiz.')}</Text>
      {onRetry && <Button label={tr('Try again', 'Mēģināt vēlreiz')} onPress={onRetry} size="md" variant="light" />}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xxl, backgroundColor: colors.bg },
}));
