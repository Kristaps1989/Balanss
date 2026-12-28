import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { dayShort } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { addDays } from '@shared/dates';
import { colors, fonts, themed } from '@/theme';

/** How far back the day chips go: today and the six days before. */
export const DAYS_BACK = 6;

/** Which day an entry is for. `extra`: an older day the sheet was opened for, shown first. */
export function DayChips({ today, value, onChange, extra, testID }: { today: string; value: string; onChange: (d: string) => void; extra?: string | null; testID: string }) {
  const days = Array.from({ length: DAYS_BACK + 1 }, (_, n) => addDays(today, -n));
  if (extra && extra < days[DAYS_BACK]!) days.unshift(extra);
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days} accessibilityRole="radiogroup" accessibilityLabel={tr('Day', 'Diena')} testID={`${testID}-days`}>
      {days.map((d) => {
        const on = d === value;
        return (
          <Pressable key={d} onPress={() => !on && onChange(d)} accessibilityRole="radio" aria-checked={on} style={[styles.day, on && styles.dayOn]} testID={`${testID}-day-${d}`}>
            <Text style={[styles.dayText, on && styles.dayTextOn]}>{dayShort(d, today)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  days: { gap: 8, paddingRight: 8 },
  day: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  dayOn: { backgroundColor: colors.ink },
  dayText: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  dayTextOn: { color: colors.onInk },
}));
