import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api, ApiError } from '@/api';
import { useMe, useMeMutation } from '@/api/hooks';
import { BottomBar, Button } from '@/components/Button';
import { CheckRow } from '@/components/Controls';
import { BackButton, IconButton, StepHeader } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Loading } from '@/components/States';
import { TraitBars } from '@/components/TraitBars';
import { plural } from '@/lib/format';
import { getLang, loc, tr } from '@/lib/i18n';
import { likertLabels, PERSONALITY_ITEMS } from '@shared/personality';
import { colors, fonts, radius, type, themed } from '@/theme';

const EXAMPLES = themed(() => [
  {
    trait: { en: 'If you like new things', lv: 'Ja tev patīk jaunais' },
    bg: colors.noticeSoft,
    fg: colors.notice,
    say: { en: 'What new thing did you try this week? An idea: lentil soup with pine nuts.', lv: 'Ko jaunu šonedēļ izmēģināji? Ideja: lēcu zupa ar ciedru riekstiem.' },
  },
  {
    trait: { en: 'If you like a plan', lv: 'Ja tev patīk plāns' },
    bg: colors.sleepSoft,
    fg: colors.sleepInk,
    say: { en: 'Protein: 68 g so far, 42 g to go. Plan: cottage cheese at breakfast (+18 g).', lv: 'Olbaltumvielas: 68 g jau ir, vēl 42 g. Plāns: biezpiens brokastīs (+18 g).' },
  },
  {
    trait: { en: 'If you worry easily', lv: 'Ja viegli satraucies' },
    bg: colors.moveSoft,
    fg: colors.moveDeep,
    say: { en: 'Sleep was shorter, and that is normal. Today — no pressure.', lv: 'Miegs bija īsāks, tas ir normāli. Šodien — bez spiediena.' },
  },
]);

/** Hook: finish onboarding and land on Šodiena. */
function useFinishOnboarding() {
  return useMeMutation(() => api.completeOnboarding());
}

/** Onb-TestIntro (5/7). */
export function PersonalityIntro() {
  // Explicit consent for special-category data: the box starts unticked (GDPR art. 9(2)(a), art. 4(11)).
  const [consent, setConsent] = useState(false);
  const finish = useFinishOnboarding();
  const n = PERSONALITY_ITEMS.length;
  const statements = `${n} ${plural(n, tr('statement', 'apgalvojums'), tr('statements', 'apgalvojumi'))}`;
  return (
    <Screen
      gap={18}
      testID="personality-intro"
      footer={
        <BottomBar>
          <Button label={tr('Find out my style', 'Uzzināt savu stilu')} onPress={() => router.push('/personality/test')} disabled={!consent} testID="start-test" />
          <Button label={tr('Skip — I will set it up later', 'Izlaist — pielāgošu vēlāk')} variant="ghost" size="md" onPress={() => finish.mutate()} loading={finish.isPending} testID="skip-test" />
        </BottomBar>
      }>
      <StepHeader step={5} onBack={() => router.back()} />
      <View style={{ gap: 8 }}>
        <Text style={styles.h1} accessibilityRole="header">
          {tr('Goals are easier to reach when you know what you are like', 'Mērķi ir vieglāk sasniegt, ja zini, kāds esi')}
        </Text>
        <Text style={styles.lead}>
          {tr(
            `1 minute, ${statements}. You will find out your style, and we will suggest, remind and ask in just the way that suits you.`,
            `1 minūte, ${statements}. Uzzināsi savu stilu, un mēs ieteiksim, atgādināsim un pajautāsim tieši tā, kā tev der.`,
          )}
        </Text>
      </View>
      <View style={{ gap: 10 }}>
        <Text style={styles.overline}>{tr('For example', 'Piemēram')}</Text>
        {EXAMPLES.map((e) => (
          <View key={e.trait.lv} style={styles.example}>
            <View style={[styles.chip, { backgroundColor: e.bg }]}>
              <Text style={[styles.chipText, { color: e.fg }]}>{loc(e.trait)}</Text>
            </View>
            <Text style={styles.say}>{loc(e.say)}</Text>
          </View>
        ))}
      </View>
      <CheckRow
        checked={consent}
        onChange={setConsent}
        title={tr('I allow my result to be used to tailor my tips', 'Atļauju izmantot rezultātu ieteikumu pielāgošanai')}
        hint={tr('You can change or delete it at any time under “Me”.', 'Vari mainīt vai dzēst jebkurā brīdī sadaļā “Es”.')}
      />
      {!consent && (
        <Text style={type.secondary}>
          {tr(
            'Without your consent we will not save the test result — tips will be in a neutral tone.',
            'Bez piekrišanas testa rezultātu nesaglabāsim — ieteikumi būs neitrālā tonī.',
          )}
        </Text>
      )}
    </Screen>
  );
}

/** Onb-Test (6/7): one statement per screen. `mode="retest"` returns to "Es". */
export function PersonalityTest({ mode }: { mode: 'onboarding' | 'retest' }) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => PERSONALITY_ITEMS.map(() => null));
  const submit = useMeMutation(() => api.submitPersonality({ consent: true, answers: answers as number[] }));
  const n = PERSONALITY_ITEMS.length;
  const cur = answers[i];
  const last = i === n - 1;

  const pick = (v: number) => {
    const a = answers.slice();
    a[i] = v;
    setAnswers(a);
  };

  const finish = () =>
    submit.mutate(undefined, {
      onSuccess: () => router.replace(mode === 'onboarding' ? '/personality/result' : '/me/personality'),
    });

  return (
    <SafeAreaView style={styles.test} testID="personality-test">
      <View style={styles.testTop}>
        {i === 0 ? <BackButton /> : <IconButton icon="back" label={tr('Previous statement', 'Iepriekšējais apgalvojums')} onPress={() => setI(i - 1)} />}
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${((i + 1) / n) * 100}%` }]} />
        </View>
        <Text style={styles.count}>
          {tr(`${i + 1} of ${n}`, `${i + 1} no ${n}`)}
        </Text>
      </View>
      <View style={styles.statement}>
        <Text style={styles.ask}>{tr('How much is this like you?', 'Cik lielā mērā tas par tevi?')}</Text>
        <Text style={styles.stText} accessibilityRole="header" testID="statement">
          {loc(PERSONALITY_ITEMS[i].text)}
        </Text>
      </View>
      <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={tr('Answer', 'Atbilde')}>
        {likertLabels(getLang()).map((label, k) => {
          const v = k + 1;
          const on = cur === v;
          const size = [22, 18, 14, 18, 22][k];
          return (
            <Pressable
              key={label}
              onPress={() => pick(v)}
              accessibilityRole="radio"
              aria-checked={on}
              style={[styles.opt, { backgroundColor: on ? colors.accentSoft : colors.card, borderColor: on ? colors.accent : colors.optionBorder }]}>
              <View style={styles.dotBox}>
                <View
                  style={{
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    borderWidth: 2,
                    borderColor: on ? colors.accent : colors.boxBorder,
                    backgroundColor: on ? colors.accent : colors.card,
                  }}
                />
              </View>
              <Text style={styles.optText}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ height: 56 }}>
        {cur !== null &&
          (last ? (
            <Button label={tr('See my result', 'Skatīt rezultātu')} onPress={finish} loading={submit.isPending} testID="test-finish" />
          ) : (
            <Button label={tr('Next', 'Tālāk')} onPress={() => setI(i + 1)} testID="test-next" />
          ))}
      </View>
      {submit.isError && (
        <Text style={styles.error}>
          {submit.error instanceof ApiError && submit.error.code === 'retest_locked'
            ? tr('You can take the test again later.', 'Testu atkārtot varēs vēlāk.')
            : tr('Could not save. Try again.', 'Neizdevās saglabāt. Mēģini vēlreiz.')}
        </Text>
      )}
    </SafeAreaView>
  );
}

/** Onb-Result (7/7). In "Es" it is shown without the step header and CTA. */
export function PersonalityResult({ mode }: { mode: 'onboarding' | 'view' }) {
  const me = useMe();
  const finish = useFinishOnboarding();
  const p = me.data?.personality;
  if (!me.data) return <Loading />;
  if (!p) {
    return (
      <Screen>
        <BackButton />
        <Text style={type.h2}>{tr('No personality profile yet', 'Personības profila nav')}</Text>
      </Screen>
    );
  }
  return (
    <Screen
      gap={16}
      testID="personality-result"
      footer={
        mode === 'onboarding' ? (
          <BottomBar>
            <Button label={tr('Start using ZestWell', 'Sākt lietot ZestWell')} variant="accent" onPress={() => finish.mutate(undefined, { onSuccess: () => router.replace('/') })} loading={finish.isPending} testID="start-app" />
          </BottomBar>
        ) : undefined
      }>
      {mode === 'onboarding' ? (
        <View style={styles.resultTop}>
          <View style={styles.track}>
            <View style={[styles.fillInk, { width: '100%' }]} />
          </View>
          <Text style={styles.count}>7/7</Text>
        </View>
      ) : (
        <View style={{ marginLeft: -10 }}>
          <BackButton />
        </View>
      )}
      <View style={{ gap: 6 }}>
        <Text style={styles.styleLabel}>{tr('Your style', 'Tavs stils')}</Text>
        <Text style={styles.h1Big} accessibilityRole="header" testID="style-name">
          {p.styleName}
        </Text>
      </View>
      <View style={styles.traits}>
        <TraitBars personality={p} />
      </View>
      <View style={styles.help}>
        <Text style={styles.helpTitle}>{tr('How we will help you', 'Tā mēs tev palīdzēsim')}</Text>
        <Text style={styles.helpBody}>{p.styleDescription}</Text>
      </View>
      <Text style={styles.disclaimer}>
        {tr(
          'This is not a clinical or diagnostic test. You can change the tone or go back to neutral at any time under “Me”.',
          'Šis nav klīnisks vai diagnostisks tests. Toni vari mainīt vai atgriezt neitrālu jebkurā brīdī sadaļā “Es”.',
        )}
      </Text>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  h1Big: { fontFamily: fonts.heading, fontSize: 30, lineHeight: 34, color: colors.ink, letterSpacing: -0.9 },
  lead: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.text2 },
  overline: { fontFamily: fonts.bodyBold, fontSize: 13, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.caption },
  example: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.optionBorder, borderRadius: radius.option, paddingVertical: 12, paddingHorizontal: 14, gap: 6 },
  chip: { alignSelf: 'flex-start', height: 26, paddingHorizontal: 10, borderRadius: 13, justifyContent: 'center' },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 12 },
  say: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
  test: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 20 },
  testTop: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44 },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.track, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: colors.accent },
  fillInk: { height: 6, backgroundColor: colors.ink },
  count: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.caption },
  statement: { flex: 1, justifyContent: 'center', gap: 12, paddingHorizontal: 4 },
  ask: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.caption },
  stText: { fontFamily: fonts.headingSemi, fontSize: 30, lineHeight: 36, color: colors.ink, letterSpacing: -0.9 },
  opt: { height: 56, borderRadius: 18, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1.5 },
  dotBox: { width: 22, alignItems: 'center' },
  optText: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.ink },
  error: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentDeep, textAlign: 'center' },
  resultTop: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44 },
  styleLabel: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentText },
  traits: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.optionBorder, borderRadius: radius.card, padding: 18 },
  help: { backgroundColor: colors.accentSoft, borderRadius: radius.card, padding: 18, gap: 8 },
  helpTitle: { fontFamily: fonts.heading, fontSize: 18, color: colors.ink },
  helpBody: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  disclaimer: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.caption, paddingHorizontal: 4 },
}));
