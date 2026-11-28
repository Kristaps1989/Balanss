import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { api, type TipReportReason } from '@/api';
import { keys } from '@/api/hooks';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { loc, tr } from '@/lib/i18n';
import { colors, fonts, radius, type, themed } from '@/theme';

type Loc = { en: string; lv: string };

const REASONS: { value: TipReportReason; label: Loc; hint: Loc | null }[] = [
  {
    value: 'not_relevant',
    label: { en: "Doesn't suit me", lv: 'Man neder' },
    hint: { en: "It doesn't fit my day or my habits", lv: 'Neatbilst manai dienai vai paradumiem' },
  },
  {
    value: 'wrong_data',
    label: { en: "The data isn't right", lv: 'Dati nav pareizi' },
    hint: { en: "The numbers don't match what I logged", lv: 'Skaitļi neatbilst tam, ko ierakstīju' },
  },
  {
    value: 'inappropriate',
    label: { en: 'Inappropriate or unpleasant', lv: 'Nepiemērots vai nepatīkams' },
    hint: { en: "The tone or content doesn't make me feel good", lv: 'Tonis vai saturs mani neliek justies labi' },
  },
  { value: 'other', label: { en: 'Another reason', lv: 'Cits iemesls' }, hint: null },
];

/** "Ziņot par ieteikumu": hides the tip, stores the reason for review and teaches the AI to avoid it. */
export default function TipReport() {
  const { id, date } = useLocalSearchParams<{ id: string; date: string }>();
  const qc = useQueryClient();
  const report = useMutation({
    mutationFn: (reason: TipReportReason) => api.reportTip(id, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.tip(date) });
      qc.invalidateQueries({ queryKey: keys.day(date) });
      router.back();
    },
  });
  return (
    <Sheet title={tr('Report this tip', 'Ziņot par ieteikumu')}>
      <Text style={type.secondary}>
        {tr(
          "Thank you — we'll hide this tip, and the next ones will take it into account. Your answers help make tips safer.",
          'Paldies — šo ieteikumu paslēpsim, un nākamie ņems to vērā. Atbildes palīdz padarīt ieteikumus drošākus.',
        )}
      </Text>
      <View style={{ gap: 8 }}>
        {REASONS.map((r) => (
          <Pressable
            key={r.value}
            onPress={() => report.mutate(r.value)}
            disabled={report.isPending}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.bg }]}>
            <View style={{ flex: 1 }}>
              <Text style={type.bodySemi}>{loc(r.label)}</Text>
              {r.hint ? <Text style={type.caption}>{loc(r.hint)}</Text> : null}
            </View>
            <Icon name="chevron" color={colors.caption} size={18} />
          </Pressable>
        ))}
      </View>
      {report.isError && <Text style={styles.error}>{tr("Couldn't send. Please try again.", 'Neizdevās nosūtīt. Mēģini vēlreiz.')}</Text>}
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { minHeight: 60, borderRadius: radius.option, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  error: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentDeep },
}));
