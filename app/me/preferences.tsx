import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, HABITS_MAX, type AvoidFood, type Diet } from '@/api';
import { useMe, useMeMutation } from '@/api/hooks';
import { OptionCard } from '@/components/Controls';
import { BackButton } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { Loading } from '@/components/States';
import { loc, tr } from '@/lib/i18n';
import { colors, fonts, type, themed } from '@/theme';
import type { Loc } from '@shared/i18n';

const DIETS: { value: Diet; label: Loc; hint: Loc }[] = [
  { value: 'any', label: { en: 'I eat everything', lv: 'Ēdu visu' }, hint: { en: 'No restrictions', lv: 'Bez ierobežojumiem' } },
  { value: 'vegetarian', label: { en: 'Vegetarian', lv: 'Veģetārs' }, hint: { en: 'No meat or fish', lv: 'Bez gaļas un zivīm' } },
  { value: 'pescatarian', label: { en: 'Pescatarian', lv: 'Peskatārs' }, hint: { en: 'No meat, fish is fine', lv: 'Bez gaļas, zivis der' } },
  { value: 'vegan', label: { en: 'Vegan', lv: 'Vegāns' }, hint: { en: 'No animal products', lv: 'Bez dzīvnieku produktiem' } },
];

const AVOID: { value: AvoidFood; label: Loc }[] = [
  { value: 'lactose', label: { en: 'Lactose', lv: 'Laktoze' } },
  { value: 'gluten', label: { en: 'Gluten', lv: 'Glutēns' } },
  { value: 'nuts', label: { en: 'Nuts', lv: 'Rieksti' } },
  { value: 'fish', label: { en: 'Fish', lv: 'Zivis' } },
  { value: 'eggs', label: { en: 'Eggs', lv: 'Olas' } },
  { value: 'pork', label: { en: 'Pork', lv: 'Cūkgaļa' } },
];

/** Ēšanas paradumi: used by recipes and meal ideas. */
export default function Preferences() {
  const me = useMe();
  const save = useMeMutation(api.updatePreferences);
  const [habits, setHabits] = useState<string | null>(null); // null = not edited since the last save
  const saved = me.data?.preferences.habits ?? '';
  if (!me.data) return <Loading />;
  const p = me.data.preferences;
  const draft = habits ?? saved;
  const dirty = draft.trim() !== saved;
  const toggle = (a: AvoidFood) => save.mutate({ avoid: p.avoid.includes(a) ? p.avoid.filter((x) => x !== a) : [...p.avoid, a] });
  return (
    <Screen testID="preferences">
      <View style={{ marginLeft: -10 }}>
        <BackButton />
      </View>
      <View style={{ gap: 6 }}>
        <Text style={styles.h1} accessibilityRole="header">
          {tr('Eating habits', 'Ēšanas paradumi')}
        </Text>
        <Text style={type.secondary}>
          {tr('Recipes and ideas will take this into account. It is not a medical diet plan.', 'Receptes un idejas ņems to vērā. Tas nav medicīnisks uztura plāns.')}
        </Text>
      </View>
      <Text style={styles.label}>{tr('How do you eat?', 'Kā tu ēd?')}</Text>
      <View style={styles.grid}>
        {DIETS.map((d) => (
          <OptionCard key={d.value} selected={p.diet === d.value} onPress={() => save.mutate({ diet: d.value })} style={styles.opt} accessibilityLabel={`${loc(d.label)}. ${loc(d.hint)}`}>
            <Text style={styles.optLabel}>{loc(d.label)}</Text>
            <Text style={type.caption}>{loc(d.hint)}</Text>
          </OptionCard>
        ))}
      </View>
      <Text style={styles.label}>{tr('I avoid', 'Izvairos no')}</Text>
      <View style={styles.chips}>
        {AVOID.map((a) => {
          const on = p.avoid.includes(a.value);
          return (
            <Pressable
              key={a.value}
              onPress={() => toggle(a.value)}
              accessibilityRole="checkbox"
              aria-checked={on}
              style={[styles.chip, { backgroundColor: on ? colors.ink : colors.chip }]}>
              {on && <Icon name="check" color={colors.onInk} size={16} strokeWidth={2.6} />}
              <Text style={[styles.chipText, { color: on ? colors.onInk : colors.ink }]}>{loc(a.label)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={type.caption}>
        {tr(
          'If you have an allergy, always check the ingredients — recipes are no substitute for that.',
          'Ja tev ir alerģija, vienmēr pārbaudi produktu sastāvu — receptes to neaizstāj.',
        )}
      </Text>

      <Text style={styles.label}>{tr('My habits', 'Mani ieradumi')}</Text>
      <Text style={type.secondary}>
        {tr(
          'One sentence the AI will keep in mind in its tips — for example, “I eat vegetables before every meal”. It is the only text of yours the AI gets, and only if you write it.',
          'Viens teikums, ko AI ņems vērā ieteikumos — piemēram, „Pirms katras maltītes apēdu dārzeņus”. Tas ir vienīgais tavs teksts, ko AI saņem, un tikai tad, ja to uzraksti.',
        )}
      </Text>
      <TextInput
        value={draft}
        onChangeText={setHabits}
        placeholder={tr('For example: I eat vegetables before every meal', 'Piemēram: pirms katras maltītes apēdu dārzeņus')}
        placeholderTextColor={colors.muted}
        multiline
        maxLength={HABITS_MAX}
        accessibilityLabel={tr('My habits', 'Mani ieradumi')}
        style={styles.input}
        testID="habits-input"
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={type.caption}>
          {draft.length} / {HABITS_MAX}
        </Text>
        <Pressable
          onPress={() => save.mutateAsync({ habits: draft.trim() }).then(() => setHabits(null), () => undefined)}
          disabled={!dirty || save.isPending}
          accessibilityRole="button"
          style={[styles.saveBtn, (!dirty || save.isPending) && { opacity: 0.5 }]}
          testID="habits-save">
          <Text style={styles.saveText}>{save.isPending ? tr('Saving…', 'Saglabāju…') : tr('Save', 'Saglabāt')}</Text>
        </Pressable>
      </View>
      {!dirty && saved ? (
        <Text style={type.caption}>
          {tr('Saved. The AI will treat it as a habit, not as a medical plan.', 'Saglabāts. AI to ievēros kā ieradumu, nevis kā medicīnisku plānu.')}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  label: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  opt: { width: '47%', flexGrow: 1, gap: 2 },
  optLabel: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 44, paddingHorizontal: 16, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontFamily: fonts.bodySemi, fontSize: 14 },
  input: {
    minHeight: 72,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.card,
    textAlignVertical: 'top',
  },
  saveBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.onInk },
}));
