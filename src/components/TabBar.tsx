import { router, useSegments } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { loc, tr } from '@/lib/i18n';
import { colors, fonts, themed } from '@/theme';

import { Icon, type IconName } from './Icon';

const TABS: Record<string, { label: { en: string; lv: string }; icon: IconName }> = {
  index: { label: { en: 'Today', lv: 'Šodiena' }, icon: 'today' },
  nutrition: { label: { en: 'Food', lv: 'Uzturs' }, icon: 'nutrition' },
  movement: { label: { en: 'Move', lv: 'Kustība' }, icon: 'movement' },
  sleep: { label: { en: 'Sleep', lv: 'Miegs' }, icon: 'sleep' },
};

/** Five equal slots: Today · Food · (+) · Move · Sleep (Šodiena · Uzturs · (+) · Kustība · Miegs). */
const FULL_SCREEN = new Set(['camera', 'analyzing', 'result']);

export function TabBar({ state, navigation, insets }: BottomTabBarProps) {
  const segments = useSegments() as string[];
  if (segments.some((s) => FULL_SCREEN.has(s))) return null;
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const label = loc(tab.label);
        const focused = state.index === index;
        const color = focused ? colors.accentText : colors.caption;

        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };

        return (
          <Fragment key={route.key}>
            {index === 2 && <AddButton />}
            <Pressable
              onPress={onPress}
              accessibilityRole="tab"
              aria-selected={focused}
              accessibilityLabel={label}
              style={styles.slot}>
              <Icon name={tab.icon} color={color} size={24} />
              <Text style={[styles.label, { color }, focused && styles.labelActive]}>{label}</Text>
            </Pressable>
          </Fragment>
        );
      })}
    </View>
  );
}

function AddButton() {
  return (
    <View style={styles.addSlot}>
      <Pressable
        onPress={() => router.push('/add')}
        accessibilityRole="button"
        accessibilityLabel={tr('Add', 'Pievienot')}
        testID="tab-add"
        style={({ pressed }) => [styles.add, pressed && { transform: [{ scale: 0.95 }] }]}>
        <Icon name="plus" color={colors.onLime} size={26} strokeWidth={2.2} />
      </Pressable>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.navBorder,
    paddingTop: 8,
    paddingHorizontal: 8,
  },
  slot: {
    flex: 1,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  addSlot: { flex: 1, alignItems: 'center' },
  label: { fontFamily: fonts.bodySemi, fontSize: 11, lineHeight: 14 },
  labelActive: { fontFamily: fonts.bodyBold },
  add: {
    // Flat lime disc inside the bar: the one bright thing on every screen.
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
