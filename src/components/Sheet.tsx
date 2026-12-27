import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tr } from '@/lib/i18n';
import { colors, radius, space, type, themed } from '@/theme';

import { IconButton } from './Header';

/** Whether the on-screen keyboard is up. */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

/** Bottom sheet used by transparent-modal routes (prototype: Add-Sheet, Food-Add). */
/** `footer` stays pinned under the scrolling body, so the main action is visible above the keyboard. */
export function Sheet({ title, children, onClose, scroll, footer }: { title: string; children: ReactNode; onClose?: () => void; scroll?: boolean; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  // With the keyboard up the sheet sits on top of it: the room kept for the gesture bar is not needed.
  const keyboard = useKeyboardOpen();
  const close = onClose ?? (() => router.back());
  const body = <View style={{ gap: space.lg }}>{children}</View>;
  return (
    // Padding on Android too: the app draws edge to edge, so adjustResize no longer shrinks the
    // window and the keyboard would cover the lower half of the sheet.
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={tr('Close', 'Aizvērt')} />
      <View style={[styles.sheet, { paddingBottom: keyboard ? 12 : Math.max(insets.bottom, 16) + 24 }]} accessibilityViewIsModal>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={type.h2} accessibilityRole="header">
            {title}
          </Text>
          <IconButton icon="close" label={tr('Close', 'Aizvērt')} onPress={close} bg={colors.chip} size={20} />
        </View>
        {scroll ? (
          <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            {body}
          </ScrollView>
        ) : (
          body
        )}
        {footer}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: space.screen,
    paddingTop: 10,
    gap: space.lg,
    maxHeight: '92%',
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.handle },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
}));
