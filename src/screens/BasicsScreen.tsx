import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { ActivityLevel, Sex } from '@/api';
import { api } from '@/api';
import { useMe, useMeMutation } from '@/api/hooks';
import { BottomBar, Button } from '@/components/Button';
import { OptionCard, PillChoice, StepperCard } from '@/components/Controls';
import { BackButton, StepHeader } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Loading } from '@/components/States';
import { loc, tr } from '@/lib/i18n';
import type { Loc } from '@shared/i18n';
import { MIN_AGE } from '@shared/safety';
import { colors, fonts, type, themed } from '@/theme';

export const ACTS: { value: ActivityLevel; label: Loc; hint: Loc }[] = [
  { value: 'sit', label: { en: 'Mostly sitting', lv: 'Pārsvarā sēžu' }, hint: { en: 'Office work, little movement', lv: 'Birojs, maz kustību' } },
  { value: 'light', label: { en: 'Lightly active', lv: 'Nedaudz kustos' }, hint: { en: 'Walks, some sport now and then', lv: 'Pastaigas, dažreiz sports' } },
  { value: 'active', label: { en: 'Active', lv: 'Aktīvi' }, hint: { en: 'Workouts 3–4 times a week', lv: 'Treniņi 3–4 reizes nedēļā' } },
  { value: 'very', label: { en: 'Very active', lv: 'Ļoti aktīvi' }, hint: { en: 'Physical work or sport every day', lv: 'Fizisks darbs vai ikdienas sports' } },
];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Pastāsti par sevi (prototype: Onb-Basics.dc.html). Also used from "Es" to edit. */
export function BasicsScreen({ mode }: { mode: 'onboarding' | 'edit' }) {
  const me = useMe();
  if (!me.data) return <Loading />;
  return <BasicsForm mode={mode} initial={me.data.profile} />;
}

function BasicsForm({ mode, initial }: { mode: 'onboarding' | 'edit'; initial: NonNullable<ReturnType<typeof useMe>['data']>['profile'] }) {
  const [name, setName] = useState(initial.firstName);
  const [age, setAge] = useState(Math.max(MIN_AGE, initial.age));
  const [h, setH] = useState(initial.heightCm);
  const [w, setW] = useState(Math.round(initial.weightKg));
  const [sex, setSex] = useState<Sex>(initial.sex);
  const [act, setAct] = useState<ActivityLevel>(initial.activity);
  const save = useMeMutation(() => api.updateProfile({ firstName: name.trim(), age, heightCm: h, weightKg: w, sex, activity: act }));

  const next = () =>
    save.mutate(undefined, {
      onSuccess: () => (mode === 'onboarding' ? router.push('/devices') : router.back()),
    });

  return (
    <Screen
      gap={18}
      testID="basics"
      footer={
        <BottomBar>
          {save.isError && <Text style={styles.error}>{tr('Could not save. Try again.', 'Neizdevās saglabāt. Mēģini vēlreiz.')}</Text>}
          <Button label={mode === 'onboarding' ? tr('Next', 'Tālāk') : tr('Save', 'Saglabāt')} onPress={next} loading={save.isPending} disabled={!name.trim()} testID="basics-next" />
        </BottomBar>
      }>
      {mode === 'onboarding' ? (
        <StepHeader step={2} onBack={() => router.back()} />
      ) : (
        <View style={{ marginLeft: -10 }}>
          <BackButton />
        </View>
      )}
      <View style={{ gap: 6 }}>
        <Text style={styles.h1} accessibilityRole="header">
          {tr('Tell us about yourself', 'Pastāsti par sevi')}
        </Text>
        <Text style={styles.lead}>{tr('So your targets fit you, not just anyone.', 'Lai mērķi būtu reāli, nevis vispārīgi.')}</Text>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={styles.label} nativeID="name-label">
          {tr('What should we call you?', 'Kā tevi uzrunāt?')}
        </Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={tr('First name', 'Vārds')}
          placeholderTextColor={colors.muted}
          autoCapitalize="words"
          autoComplete="given-name"
          accessibilityLabelledBy="name-label"
          accessibilityLabel={tr('First name', 'Vārds')}
          style={styles.input}
          testID="name-input"
          maxLength={40}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <StepperCard label={tr('Age', 'Vecums')} value={String(age)} unit={tr('years', 'gadi')} onDec={() => setAge((v) => clamp(v - 1, MIN_AGE, 100))} onInc={() => setAge((v) => clamp(v + 1, MIN_AGE, 100))} />
        <StepperCard label={tr('Height', 'Augums')} value={String(h)} unit="cm" onDec={() => setH((v) => clamp(v - 1, 120, 230))} onInc={() => setH((v) => clamp(v + 1, 120, 230))} />
        <StepperCard label={tr('Weight', 'Svars')} value={String(w)} unit="kg" onDec={() => setW((v) => clamp(v - 1, 35, 250))} onInc={() => setW((v) => clamp(v + 1, 35, 250))} />
      </View>
      <Text style={type.secondary}>{tr('ZestWell is for people aged 18 and over.', 'ZestWell ir paredzēts cilvēkiem no 18 gadu vecuma.')}</Text>
      <View style={{ gap: 10 }}>
        <Text style={styles.label}>{tr('Sex', 'Dzimums')}</Text>
        <PillChoice<Sex>
          value={sex}
          onChange={setSex}
          options={[
            { value: 'f', label: tr('Female', 'Sieviete') },
            { value: 'm', label: tr('Male', 'Vīrietis') },
            { value: 'x', label: tr('Rather not say', 'Nenorādīt') },
          ]}
        />
      </View>
      <View style={{ gap: 10 }}>
        <Text style={styles.label}>{tr('How much do you move day to day?', 'Cik daudz kustos ikdienā?')}</Text>
        <View style={styles.grid}>
          {ACTS.map((a) => (
            <OptionCard key={a.value} selected={act === a.value} onPress={() => setAct(a.value)} style={styles.act} accessibilityLabel={`${loc(a.label)}. ${loc(a.hint)}`}>
              <Text style={styles.actLabel}>{loc(a.label)}</Text>
              <Text style={styles.actHint}>{loc(a.hint)}</Text>
            </OptionCard>
          ))}
        </View>
      </View>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  lead: { ...type.body, color: colors.text2 },
  label: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  input: {
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.optionBorder,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  act: { width: '48%', flexGrow: 1, minHeight: 84, gap: 4 },
  actLabel: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  actHint: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.text2 },
  error: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentDeep, textAlign: 'center' },
}));
