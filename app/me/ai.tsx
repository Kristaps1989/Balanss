import { StyleSheet, Text, View } from 'react-native';

import { api } from '@/api';
import { useMe, useMeMutation } from '@/api/hooks';
import { Card } from '@/components/Card';
import { Toggle } from '@/components/Controls';
import { BackButton } from '@/components/Header';
import { Icon, type IconName } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { Loading } from '@/components/States';
import { loc, tr } from '@/lib/i18n';
import { colors, fonts, type, themed } from '@/theme';
import type { Loc } from '@shared/i18n';

const SECTIONS: { icon: IconName; title: Loc; body: Loc }[] = [
  {
    icon: 'trend',
    title: { en: 'What the AI does', lv: 'Ko AI dara' },
    body: {
      en: 'It looks at your numbers from the last few weeks (food, water, steps, sleep), finds habits and writes a tip, a weekly question and a summary in your tone. We work out the habits ourselves — the AI only puts them into words.',
      lv: 'Analizē tavas pēdējās nedēļas skaitļus (uzturs, ūdens, soļi, miegs), atrod paradumus un uzraksta ieteikumu, nedēļas jautājumu un kopsavilkumu tavā tonī. Paradumus aprēķinām paši — AI tos tikai noformulē.',
    },
  },
  {
    icon: 'lock',
    title: { en: 'What the AI never gets', lv: 'Ko AI nesaņem' },
    body: {
      en: 'Your name, email, personality test answers and results. The AI gets the numbers, the chosen tone, which tips worked for you, the foods you log most often and — if you have written one — your habit sentence from Eating habits. Your data is not used to train AI models.',
      lv: 'Tavu vārdu, e-pastu, personības testa atbildes un rezultātus. AI saņem skaitļus, izvēlēto toni, to, kuri ieteikumi tev derēja, produktus, ko ieraksti visbiežāk, un — ja esi to uzrakstījis — savu ieradumu teikumu no Ēšanas paradumiem. Dati netiek izmantoti AI modeļu apmācībai.',
    },
  },
  {
    icon: 'heart',
    title: { en: 'Safety rules', lv: 'Drošības noteikumi' },
    body: {
      en: 'No diagnoses, medicines or supplements, no weight promises, no guilt or shame, no skipping meals or "working off" food with exercise. We check every text before it is shown; if it does not pass, we show a text we have checked ourselves. If your data suggests you are getting too little food or rest, tips about eating less are switched off.',
      lv: 'Nekādu diagnožu, zāļu vai uztura bagātinātāju, svara solījumu, vainas vai kauna, maltīšu izlaišanas vai "atstrādāšanas" ar sportu. Katru tekstu pirms parādīšanas pārbaudām; ja tas neatbilst, rādām pārbaudītu tekstu. Ja dati liecina, ka ēdiena vai atpūtas ir par maz, ieteikumi par mazāk ēšanu tiek izslēgti.',
    },
  },
  {
    icon: 'check',
    title: { en: 'You decide', lv: 'Tu izlem' },
    body: {
      en: 'Tips are optional. You can ask for another one, report one that does not fit, or switch AI personalisation off completely — then tips come from texts checked in advance and your data is not sent to the AI.',
      lv: 'Ieteikumi ir neobligāti. Vari prasīt citu, ziņot par nepiemērotu vai izslēgt AI personalizāciju pavisam — tad ieteikumi būs no iepriekš pārbaudītiem tekstiem un tavi dati AI netiks sūtīti.',
    },
  },
  {
    icon: 'camera',
    title: { en: 'Photos and text', lv: 'Foto un teksts' },
    body: {
      en: 'When you take a photo of a meal or type it in, we send the image or text to the AI so it can recognise the foods. We keep photos for 30 days on a server in the EU, then delete them.',
      lv: 'Kad pats nofotografē vai uzraksti maltīti, attēlu vai tekstu nosūtām AI, lai atpazītu produktus. Foto glabājam 30 dienas ES serverī, tad izdzēšam.',
    },
  },
];

/** Kā darbojas AI — transparency, privacy and the on/off switch. */
export default function AiInfo() {
  const me = useMe();
  const set = useMeMutation(api.setAiPersonalization);
  if (!me.data) return <Loading />;
  return (
    <Screen testID="ai-info">
      <View style={{ marginLeft: -10 }}>
        <BackButton />
      </View>
      <Text style={styles.h1} accessibilityRole="header">
        {tr('How the AI works', 'Kā darbojas AI')}
      </Text>
      <Card style={styles.toggleCard}>
        <View style={{ flex: 1 }}>
          <Text style={type.bodySemi}>{tr('AI personalisation', 'AI personalizācija')}</Text>
          <Text style={type.secondary}>
            {me.data.aiPersonalization
              ? tr('On — the AI looks at your data.', 'Ieslēgta — AI analizē tavus datus.')
              : tr('Off — tips come from checked texts.', 'Izslēgta — ieteikumi no pārbaudītiem tekstiem.')}
          </Text>
        </View>
        <Toggle value={me.data.aiPersonalization} onChange={(v) => set.mutate(v)} label={tr('AI personalisation', 'AI personalizācija')} testID="ai-toggle" />
      </Card>
      {SECTIONS.map((s) => (
        <View key={s.icon} style={styles.section}>
          <Icon name={s.icon} color={colors.accentText} size={22} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={type.section}>{loc(s.title)}</Text>
            <Text style={styles.body}>{loc(s.body)}</Text>
          </View>
        </View>
      ))}
      <Text style={type.caption}>
        {tr(
          'ZestWell is not a medical device. If you have a health condition, talk your goals and diet over with your doctor.',
          'ZestWell nav medicīniska ierīce. Ja tev ir veselības stāvoklis, mērķus un uzturu pārrunā ar ārstu.',
        )}
      </Text>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  toggleCard: { padding: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  section: { flexDirection: 'row', gap: 14, paddingHorizontal: 4 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
}));
