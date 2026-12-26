import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useDay, useMe } from '@/api/hooks';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { Loading } from '@/components/States';
import { formatNumber } from '@/lib/format';
import { getLang, loc, tr } from '@/lib/i18n';
import { useToday } from '@/lib/today';
import { ACTS } from '@/screens/BasicsScreen';
import { energyBreakdown, targetSources } from '@shared/targets';
import { colors, fonts, type, themed } from '@/theme';

/**
 * "How is my target worked out?", opened from the kcal ring on Today: the energy target step by
 * step (resting energy from age, height, weight and sex → usual movement → goal), what it holds,
 * and how movement and sleep fit in. Habit-level guidance only; targets are changed under Goals.
 */
export default function TargetsSheet() {
  const date = useToday();
  const me = useMe();
  const day = useDay(date);
  if (!me.data) {
    return (
      <Sheet title={tr('Your daily target', 'Tavs dienas mērķis')}>
        <Loading />
      </Sheet>
    );
  }
  const { profile: p, targets: t, care } = me.data;
  const b = energyBreakdown(p);
  const src = targetSources(p, getLang());
  const act = ACTS.find((a) => a.value === p.activity);
  const step = b.kcal - b.maintenanceKcal;
  const own = t.kcal !== b.kcal;
  const movement = day.data?.movement;

  return (
    <Sheet title={tr('Your daily target', 'Tavs dienas mērķis')} scroll>
      <View style={{ gap: 2 }}>
        <Text style={type.big} testID="targets-kcal">
          {formatNumber(t.kcal)} <Text style={styles.unit}>kcal</Text>
        </Text>
        <Text style={type.secondary}>{tr('How much to eat in a day, worked out from you:', 'Cik ēst dienā — aprēķināts no tevis:')}</Text>
      </View>

      <View>
        <Row
          n="1"
          title={tr('Resting energy', 'Miera patēriņš')}
          value={`~${formatNumber(b.restingKcal)} kcal`}
          hint={tr(
            `From your age (${p.age}), height (${formatNumber(p.heightCm)} cm), weight (${formatNumber(p.weightKg, 1)} kg) and sex`,
            `No tava vecuma (${p.age}), auguma (${formatNumber(p.heightCm)} cm), svara (${formatNumber(p.weightKg, 1)} kg) un dzimuma`,
          )}
        />
        <Row
          n="2"
          title={tr('With your usual movement', 'Ar ierastajām kustībām')}
          value={`~${formatNumber(b.maintenanceKcal)} kcal`}
          hint={act ? `${loc(act.label)}: ${loc(act.hint).toLowerCase()}. ${tr('This keeps your weight steady.', 'Tā svars paliek nemainīgs.')}` : undefined}
        />
        {!care.active && (
          <Row
            n="3"
            title={
              b.goal !== 'keep' && p.goalWeightKg
                ? tr(`Your goal: ${formatNumber(p.goalWeightKg, 1)} kg`, `Tavs mērķis: ${formatNumber(p.goalWeightKg, 1)} kg`)
                : tr('Your goal: keep your weight', 'Tavs mērķis: saglabāt svaru')
            }
            value={step === 0 ? '±0' : `${step > 0 ? '+' : '−'}${formatNumber(Math.abs(step))} kcal`}
            hint={
              b.goal === 'lose'
                ? tr('A gentle step down, about 0.25–0.5 kg a week', 'Maigs solis uz leju — ap 0,25–0,5 kg nedēļā')
                : b.goal === 'gain'
                  ? tr('A small step up', 'Neliels solis uz augšu')
                  : undefined
            }
            last
          />
        )}
      </View>
      {own && (
        <Text style={type.secondary} testID="targets-own">
          {tr(
            `You set the target to ${formatNumber(t.kcal)} kcal yourself; the formula gives ${formatNumber(b.kcal)} kcal.`,
            `Mērķis ${formatNumber(t.kcal)} kcal ir tavā izvēlē; formula dod ${formatNumber(b.kcal)} kcal.`,
          )}
        </Text>
      )}

      <View style={styles.block}>
        <Text style={type.section}>{tr('What it is made of', 'No kā tas sastāv')}</Text>
        <Macro label={tr('Protein', 'Olbaltumvielas')} value={`${t.proteinG} g`} hint={src.protein} />
        <Macro label={tr('Fat', 'Tauki')} value={`${t.fatG} g`} hint={tr('About 30% of the energy', 'Ap 30 % no enerģijas')} />
        <Macro label={tr('Carbs', 'Ogļhidrāti')} value={`${t.carbsG} g`} hint={tr('The rest of the energy', 'Pārējā enerģija')} />
        <Macro label={tr('Fibre', 'Šķiedrvielas')} value={`${t.fibreG} g`} hint={tr('14 g for every 1,000 kcal', '14 g uz katriem 1 000 kcal')} />
      </View>

      {!care.active && (
        <View style={styles.block}>
          <Text style={type.section}>{tr('Movement and sleep', 'Kustības un miegs')}</Text>
          <Text style={type.secondary}>
            {tr(
              `Your target already counts on about ${formatNumber(t.activeKcal)} kcal of active energy a day — what a watch shows as active calories.`,
              `Mērķis jau rēķinās ar ap ${formatNumber(t.activeKcal)} kcal aktīvās enerģijas dienā — to, ko pulkstenis rāda kā aktīvās kalorijas.`,
            )}
            {movement?.source && movement.activeKcal > 0
              ? tr(` Today so far: ${formatNumber(movement.activeKcal)} kcal.`, ` Šodien līdz šim: ${formatNumber(movement.activeKcal)} kcal.`)
              : ''}
          </Text>
          <Text style={type.secondary}>
            {tr(
              'The target stays the same every day, so it is easy to follow. A short night does not change what you need — on those days the tips go easier on you.',
              'Mērķis katru dienu ir vienāds, lai tam būtu viegli sekot. Īsa nakts nemaina to, cik tev vajag, — tādās dienās ieteikumi ir saudzīgāki.',
            )}
          </Text>
        </View>
      )}

      <Button
        label={tr('Change targets', 'Mainīt mērķus')}
        variant="light"
        size="md"
        onPress={() => {
          router.back();
          router.push('/me/goals');
        }}
        testID="targets-edit"
      />
      <Text style={type.caption}>
        {tr(
          'General guidance for healthy adults, not medical advice. If you have a health condition, talk your targets through with your doctor.',
          'Vispārīgas vadlīnijas veseliem pieaugušajiem, nevis medicīnisks padoms. Ja tev ir veselības problēmas, pārrunā mērķus ar ārstu.',
        )}
      </Text>
    </Sheet>
  );
}

function Row({ n, title, value, hint, last }: { n: string; title: string; value: string; hint?: string; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <View style={styles.num}>
        <Text style={styles.numText}>{n}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.rowHead}>
          <Text style={[type.bodySemi, { flex: 1 }]}>{title}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
        {hint && <Text style={type.secondary}>{hint}</Text>}
      </View>
    </View>
  );
}

function Macro({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <View style={{ gap: 1 }}>
      <View style={styles.rowHead}>
        <Text style={[type.bodySemi, { flex: 1 }]}>{label}</Text>
        <Text style={styles.value}>{value}</Text>
      </View>
      <Text style={type.caption}>{hint}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  unit: { fontFamily: fonts.body, fontSize: 18, color: colors.text2, letterSpacing: 0 },
  block: { gap: 10 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
  numText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.accentText },
  value: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
}));
