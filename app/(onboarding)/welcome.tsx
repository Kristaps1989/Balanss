import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DayIllustration, Wordmark } from '@/components/Brand';
import { Button } from '@/components/Button';
import { LangSwitch } from '@/components/LangSwitch';
import { tr } from '@/lib/i18n';
import { colors, fonts, themed } from '@/theme';

/** Welcome: one screen, one promise, one button — and the language, which is chosen here first. */
export default function Welcome() {
  return (
    <SafeAreaView style={styles.root} testID="welcome">
      <View style={styles.top}>
        <Wordmark />
        <LangSwitch testID="welcome-lang" />
      </View>
      <View style={styles.art}>
        <DayIllustration />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title} accessibilityRole="header">
          {tr('Your whole day — in one view', 'Visa tava diena — vienā skatā')}
        </Text>
        <Text style={styles.body}>
          {tr(
            'Take a photo of your meal, and we put it together with the steps and sleep from your watch — no tables, no stress.',
            'Nofotografē maltīti, un mēs to saliksim kopā ar soļiem un miegu no tava pulksteņa — bez tabulām un stresa.',
          )}
        </Text>
        <Text style={styles.small}>
          {tr(
            'Your data stays yours: we do not sell it, and you can delete everything with one tap.',
            'Tavi dati paliek tavi: mēs tos nepārdodam, un visu vari izdzēst ar vienu pieskārienu.',
          )}
        </Text>
      </View>
      <View style={styles.bottom}>
        <Button label={tr('Get started', 'Sākam')} variant="accent" onPress={() => router.push('/login')} testID="welcome-start" />
      </View>
    </SafeAreaView>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { height: 44, marginTop: 12, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    art: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 280 },
    copy: { gap: 12, paddingHorizontal: 24, paddingBottom: 28 },
    title: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 36, color: colors.ink, letterSpacing: -1.0 },
    body: { fontFamily: fonts.body, fontSize: 17, lineHeight: 25, color: colors.text2 },
    small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.caption },
    bottom: { paddingHorizontal: 24, paddingBottom: 24 },
  }),
);
