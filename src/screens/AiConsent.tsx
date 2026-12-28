import { useEffect } from 'react';
import { BackHandler, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api';
import { useMeMutation } from '@/api/hooks';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { tr } from '@/lib/i18n';
import { privacyUrl } from '@/lib/links';
import { colors, fonts, type, themed } from '@/theme';

/**
 * Asked once, before any of the user's numbers go to the AI (Google Play health data rules,
 * GDPR art. 9(2)(a)): who gets them, what exactly, and why. Both answers are equally easy, and
 * the app works the same way with "Not now" (tips from checked texts). Can be changed under Me.
 */
export function AiConsent() {
  const insets = useSafeAreaInsets();
  const set = useMeMutation(api.setAiPersonalization);
  // Nothing behind this screen should react to Back while the question is open.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);
  return (
    <View style={[StyleSheet.absoluteFill, styles.root, { paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 16) + 16 }]} accessibilityViewIsModal testID="ai-consent">
      <ScrollView contentContainerStyle={{ gap: 18, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        <Icon name="chat" color={colors.accentText} size={32} />
        <Text style={styles.h1} accessibilityRole="header">
          {tr('May an AI write your tips?', 'Vai AI drīkst rakstīt tavus padomus?')}
        </Text>
        <Text style={styles.body}>
          {tr(
            'If you agree, our server sends your numbers to the AI company Anthropic (USA), which puts your tips, weekly question, summary and recipes into words.',
            'Ja piekrīti, mūsu serveris nosūta tavus skaitļus AI uzņēmumam Anthropic (ASV), kas noformulē padomus, nedēļas jautājumu, kopsavilkumu un receptes.',
          )}
        </Text>
        <Point
          title={tr('What is sent', 'Ko nosūtām')}
          text={tr(
            'Food, water, steps and sleep, also from Health Connect, with averages of the last weeks. Foods you log often or have at home, eating habits, answers to weekly questions, your sex and the tone you use.',
            'Uzturu, ūdeni, soļus un miegu, arī no Health Connect, un pēdējo nedēļu vidējos rādītājus. Produktus, ko bieži ieraksti vai kas ir mājās, ēšanas paradumus, atbildes uz nedēļas jautājumiem, dzimumu un izvēlēto toni.',
          )}
        />
        <Point
          title={tr('What is never sent', 'Ko nekad nesūtām')}
          text={tr(
            'Your name, e-mail, personality test answers and activities you add yourself. Nothing is used to train AI models.',
            'Vārdu, e-pastu, personības testa atbildes un aktivitātes, ko pievieno pats. Dati netiek izmantoti AI modeļu apmācībai.',
          )}
        />
        <Point
          title={tr('If you say no', 'Ja atsakies')}
          text={tr(
            'Everything works. Tips then come from texts we wrote and checked. You can change your mind any time under Me.',
            'Viss darbojas. Padomi nāks no mūsu rakstītiem un pārbaudītiem tekstiem. Vari pārdomāt jebkurā brīdī sadaļā Es.',
          )}
        />
        <Text style={type.link} accessibilityRole="link" onPress={() => void Linking.openURL(privacyUrl())}>
          {tr('Privacy policy', 'Privātuma politika')}
        </Text>
      </ScrollView>
      {set.isError && <Text style={type.secondary}>{tr("Couldn't save. Please try again.", 'Neizdevās saglabāt. Mēģini vēlreiz.')}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label={tr('Not now', 'Ne tagad')} variant="light" onPress={() => set.mutate(false)} disabled={set.isPending} style={{ flex: 1 }} testID="ai-consent-no" />
        <Button label={tr('I agree', 'Piekrītu')} variant="light" onPress={() => set.mutate(true)} disabled={set.isPending} style={{ flex: 1 }} testID="ai-consent-yes" />
      </View>
    </View>
  );
}

function Point({ title, text }: { title: string; text: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={type.section}>{title}</Text>
      <Text style={styles.body}>{text}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { backgroundColor: colors.bg, paddingHorizontal: 24, gap: 12 },
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 33, color: colors.ink, letterSpacing: -0.8 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
}));
