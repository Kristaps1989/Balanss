import { Pressable, StyleSheet, Text, View } from 'react-native';

import { api, type TonePreference } from '@/api';
import { useMe, useMeMutation } from '@/api/hooks';
import { BackButton } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { Loading } from '@/components/States';
import { loc, tr } from '@/lib/i18n';
import type { Loc } from '@shared/i18n';
import { selectTone } from '@shared/personality';
import { colors, fonts, radius, type, themed } from '@/theme';

/** Reference copy from prototype/Tone-Compare.dc.html. */
const TONES: { value: Exclude<TonePreference, 'auto'>; title: Loc; chip: [string, string]; tip: Loc; water: Loc }[] = themed(() => [
  {
    value: 'plan',
    title: { en: 'Plan and numbers', lv: 'Plāns un skaitļi' },
    chip: [colors.sleepSoft, colors.sleepInk],
    tip: {
      en: 'Protein: 68 g so far, 42 g to go. Plan: cottage cheese at breakfast (+18 g), chicken at lunch (+30 g).',
      lv: 'Olbaltumvielas: 68 g jau ir, vēl 42 g. Plāns: biezpiens brokastīs (+18 g), vista pusdienās (+30 g).',
    },
    water: {
      en: 'Water: 1.2 of 2.3 l. One glass now — and by 16:00 you will be at 1.7 l.',
      lv: 'Ūdens: 1,2 no 2,3 l. Viena glāze tagad — un līdz 16:00 būsi pie 1,7 l.',
    },
  },
  {
    value: 'novelty',
    title: { en: 'Variety and new things', lv: 'Dažādība un jaunais' },
    chip: [colors.noticeSoft, colors.notice],
    tip: {
      en: 'An idea for today: try a new recipe — lentil soup with pine nuts.',
      lv: 'Ideja šodienai: izmēģini jaunu recepti — lēcu zupu ar ciedru riekstiem.',
    },
    water: {
      en: 'Try water with cucumber and mint — same glass, different taste.',
      lv: 'Pamēģini ūdeni ar gurķi un piparmētru — tā pati glāze, cita garša.',
    },
  },
  {
    value: 'gentle',
    title: { en: 'Gentle, no pressure', lv: 'Maigi, bez spiediena' },
    chip: [colors.moveSoft, colors.moveDeep],
    tip: {
      en: 'Sleep was shorter, and that is normal. Today — no pressure.',
      lv: 'Miegs bija īsāks, tas ir normāli. Šodien — bez spiediena.',
    },
    water: {
      en: 'If it suits you, have a sip of water. You are not behind on anything.',
      lv: 'Ja ērti, iedzer malku ūdens. Nekas nav nokavēts.',
    },
  },
  {
    value: 'neutral',
    title: { en: 'Neutral', lv: 'Neitrāli' },
    chip: [colors.chip, colors.ink],
    tip: {
      en: 'Protein today: 42 g to go. Yoghurt, cottage cheese or pulses would do it.',
      lv: 'Olbaltumvielām šodien vēl 42 g. Der jogurts, biezpiens vai pākšaugi.',
    },
    water: { en: 'Water: 1.2 of 2.3 l.', lv: 'Ūdens: 1,2 no 2,3 l.' },
  },
]);

/** "Tie paši dati, cits tonis": choose how tips are written. */
export default function TonePicker() {
  const me = useMe();
  const setTone = useMeMutation(api.setTone);
  if (!me.data) return <Loading />;
  const pref = me.data.tonePreference;
  const auto = selectTone(me.data.personality?.levels ?? null);
  const autoTone = TONES.find((t) => t.value === auto);
  const autoTitle = autoTone ? loc(autoTone.title) : undefined;
  const choose = (v: TonePreference) => setTone.mutate(v);
  return (
    <Screen testID="tone">
      <View style={{ marginLeft: -10 }}>
        <BackButton />
      </View>
      <View style={{ gap: 6 }}>
        <Text style={styles.h1} accessibilityRole="header">
          {tr('Same data, different tone', 'Tie paši dati, cits tonis')}
        </Text>
        <Text style={[type.secondary, { fontSize: 16, lineHeight: 22 }]}>
          {tr(
            'One day: 1,480 kcal, 68 g of protein, 1.2 l of water. Choose how we talk to you.',
            'Viena diena: 1 480 kcal, 68 g olbaltumvielu, 1,2 l ūdens. Izvēlies, kā ar tevi runāt.',
          )}
        </Text>
      </View>
      {me.data.personality && (
        <Option
          selected={pref === 'auto'}
          onPress={() => choose('auto')}
          title={tr('By my profile', 'Pēc mana profila')}
          hint={tr(`Now: ${autoTitle}`, `Tagad: ${autoTitle}`)}
        />
      )}
      {TONES.map((t) => (
        <Pressable
          key={t.value}
          onPress={() => choose(t.value)}
          accessibilityRole="radio"
          aria-checked={pref === t.value}
          style={[styles.card, { borderColor: pref === t.value ? colors.accent : colors.border, borderWidth: pref === t.value ? 1.5 : 1 }]}>
          <View style={styles.cardHead}>
            <View style={[styles.chip, { backgroundColor: t.chip[0] }]}>
              <Text style={[styles.chipText, { color: t.chip[1] }]}>{loc(t.title)}</Text>
            </View>
            {pref === t.value && <Icon name="check" color={colors.accent} size={20} strokeWidth={2.6} />}
          </View>
          <Text style={styles.label}>{tr('Tip of the day', 'Dienas ieteikums')}</Text>
          <Text style={styles.body}>{loc(t.tip)}</Text>
          <Text style={styles.label}>{tr('Water reminder', 'Ūdens atgādinājums')}</Text>
          <Text style={styles.body}>{loc(t.water)}</Text>
        </Pressable>
      ))}
    </Screen>
  );
}

function Option({ selected, onPress, title, hint }: { selected: boolean; onPress: () => void; title: string; hint: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      aria-checked={selected}
      style={[styles.card, { flexDirection: 'row', alignItems: 'center', borderColor: selected ? colors.accent : colors.border, borderWidth: selected ? 1.5 : 1 }]}>
      <View style={{ flex: 1 }}>
        <Text style={type.bodySemi}>{title}</Text>
        <Text style={type.secondary}>{hint}</Text>
      </View>
      {selected && <Icon name="check" color={colors.accent} size={20} strokeWidth={2.6} />}
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  card: { backgroundColor: colors.card, borderRadius: radius.card, padding: 18, gap: 6 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  chip: { height: 28, paddingHorizontal: 12, borderRadius: 14, justifyContent: 'center' },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 13 },
  label: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.caption, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 4 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
}));
