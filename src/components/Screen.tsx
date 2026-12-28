import { useSegments } from 'expo-router';
import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, space, themed } from '@/theme';

/** Scrollable screen body with the prototype's paddings (56 top incl. status bar, 20 sides, gap 14). */
export function Screen({
  children,
  footer,
  refreshing,
  onRefresh,
  gap = space.stack,
  contentStyle,
  testID,
}: {
  children: ReactNode;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  gap?: number;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const inTabs = (useSegments() as string[])[0] === '(tabs)';
  // The tab bar and a footer keep clear of the system buttons themselves; otherwise the last lines must.
  const bottom = inTabs || footer ? 0 : insets.bottom;
  return (
    <SafeAreaView style={styles.screen} edges={['top']} testID={testID}>
      <ScrollView
        contentContainerStyle={[styles.content, { gap, paddingBottom: 28 + bottom }, contentStyle]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.accent} /> : undefined}>
        {children}
      </ScrollView>
      {footer ? <View>{footer}</View> : null}
    </SafeAreaView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.screen, paddingTop: space.lg, paddingBottom: 28 },
}));
