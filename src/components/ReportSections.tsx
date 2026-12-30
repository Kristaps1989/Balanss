import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { HelpNutrient, Report, ReportMetric } from '@/api';
import { Card } from '@/components/Card';
import { Icon } from '@/components/Icon';
import { ProgressBar } from '@/components/ProgressBar';
import { formatNumber } from '@/lib/format';
import { getLang, loc, tr } from '@/lib/i18n';
import { adds, change, GROUP, METRIC, metricValue } from '@/lib/report';
import { colors, fonts, radius, themed, type } from '@/theme';
import { mealLabel } from '@shared/nutrition';

/** The parts of the Pro report that come from the user's own entries (no AI). */

const COLOR: Record<ReportMetric, { bar: string; track: string }> = themed(() => ({
  kcal: { bar: colors.kcal, track: colors.kcalTrack },
  proteinG: { bar: colors.protein, track: colors.proteinTrack },
  carbsG: { bar: colors.carbs, track: colors.carbsTrack },
  fatG: { bar: colors.fat, track: colors.fatTrack },
  fibreG: { bar: colors.fibre, track: colors.fibreTrack },
  calciumMg: { bar: colors.calcium, track: colors.calciumTrack },
  waterMl: { bar: colors.water, track: colors.waterSoft },
  steps: { bar: colors.steps, track: colors.stepsTrack },
  sleepMin: { bar: colors.sleepRem, track: colors.sleepSoft },
}));

/** What the user has, with what they already eat that would add more. The most useful part, so it comes first. */
export function Helpers({ r }: { r: Report }) {
  if (!r.helpers.length) return null;
  return (
    <View style={styles.help} testID="report-helpers">
      <View style={styles.row}>
        <Icon name="target" color={colors.accentDeep} size={18} />
        <Text style={styles.helpTitle}>{tr('Easy to add, from foods you already eat', 'Viegli pievienot no tā, ko jau ēd')}</Text>
      </View>
      {r.helpers.map((h) => (
        <View key={h.nutrient} style={{ gap: 6 }}>
          <Text style={styles.helpHead}>
            {loc(NAME[h.nutrient])}: {metricValue(h.nutrient, h.avg)} {tr(`a day, target ${metricValue(h.nutrient, h.target)}`, `dienā, mērķis ${metricValue(h.nutrient, h.target)}`)}
          </Text>
          {h.foods.map((f) => (
            <View key={f.name} style={styles.line}>
              <Text style={[styles.body, { flex: 1 }]}>
                {f.name}, {formatNumber(f.grams)} g
              </Text>
              <Text style={styles.adds}>{adds(h.nutrient, f.adds)}</Text>
            </View>
          ))}
        </View>
      ))}
      <Pressable onPress={() => router.push('/recipes')} accessibilityRole="link" style={styles.link}>
        <Text style={type.link}>{tr('Recipes that fit today', 'Receptes, kas der šodienai')}</Text>
        <Icon name="arrowRight" color={colors.accentText} size={18} />
      </Pressable>
    </View>
  );
}

const NAME: Record<HelpNutrient, { en: string; lv: string }> = {
  proteinG: METRIC.proteinG,
  fibreG: METRIC.fibreG,
  calciumMg: METRIC.calciumMg,
};

export function Averages({ r }: { r: Report }) {
  const before = r.averages.some((a) => change(a));
  return (
    <Card style={styles.card} testID="report-averages">
      <Text style={type.section}>{tr('Your daily averages', 'Tavi vidējie rādītāji dienā')}</Text>
      {r.averages.map((a) => {
        const diff = change(a);
        const c = COLOR[a.key];
        return (
          <View
            key={a.key}
            style={{ gap: 6 }}
            accessible
            accessibilityLabel={`${loc(METRIC[a.key])}: ${metricValue(a.key, a.avg)}${a.target ? tr(` of ${metricValue(a.key, a.target)}`, ` no ${metricValue(a.key, a.target)}`) : ''}`}>
            <View style={styles.line}>
              <Text style={[styles.body, { flex: 1 }]}>{loc(METRIC[a.key])}</Text>
              {diff && <Text style={styles.diff}>{diff}</Text>}
              <Text style={styles.value}>
                {metricValue(a.key, a.avg)}
                {a.target ? <Text style={styles.of}> / {metricValue(a.key, a.target)}</Text> : null}
              </Text>
            </View>
            {a.target ? <ProgressBar progress={a.avg / a.target} color={c.bar} trackColor={c.track} /> : null}
          </View>
        );
      })}
      {before && (
        <Text style={type.caption}>
          {tr(`+ and − compare with the ${r.days} days before.`, `+ un − salīdzina ar iepriekšējām ${r.days} dienām.`)}
        </Text>
      )}
    </Card>
  );
}

export function Foods({ r }: { r: Report }) {
  return (
    <Card style={styles.card} testID="report-foods">
      <Text style={type.section}>{tr('What you eat most', 'Ko ēd visbiežāk')}</Text>
      {r.groups.map((g, i) => (
        <View key={g.group} style={[styles.group, i > 0 && styles.divider]}>
          <View style={styles.line}>
            <Text style={[styles.groupName, { flex: 1 }]}>{loc(GROUP[g.group])}</Text>
            <Text style={type.caption}>{tr(`${g.days} of ${r.loggedDays} days`, `${g.days} no ${r.loggedDays} dienām`)}</Text>
          </View>
          <Text style={styles.foods}>
            {g.foods.map((f) => (f.times > 1 ? `${f.name} ${f.times}×` : f.name)).join(', ')}
          </Text>
        </View>
      ))}
      <Text style={type.caption}>{tr('Grouped by name, so a dish may land in another group.', 'Grupēts pēc nosaukuma, tāpēc kāds ēdiens var nonākt citā grupā.')}</Text>
    </Card>
  );
}

export function Sources({ r }: { r: Report }) {
  if (!r.sources.length) return null;
  return (
    <Card style={styles.card}>
      <Text style={type.section}>{tr('Where it comes from', 'No kurienes tas nāk')}</Text>
      {r.sources.map((s) => (
        <View key={s.nutrient} style={{ gap: 4 }}>
          <Text style={styles.groupName}>{loc(NAME[s.nutrient])}</Text>
          <Text style={styles.foods}>{s.foods.map((f) => `${f.name} ${Math.round(f.share * 100)}${tr('%', '\u00a0%')}`).join(' · ')}</Text>
        </View>
      ))}
    </Card>
  );
}

/** Protein through the day, and on days with a workout. */
export function DayRhythm({ r }: { r: Report }) {
  const max = Math.max(1, ...r.meals.slots.map((s) => s.proteinG));
  const t = r.training;
  return (
    <Card style={styles.card}>
      <Text style={type.section}>{tr('How your day is split', 'Kā sadalās tava diena')}</Text>
      <Text style={styles.body}>
        {tr(`${formatNumber(r.meals.perDay, 1)} meals a day on average. Protein in each:`, `Vidēji ${formatNumber(r.meals.perDay, 1)} maltītes dienā. Olbaltumvielas katrā:`)}
      </Text>
      {r.meals.slots.map((s) => (
        <View key={s.type} style={styles.line}>
          <Text style={[styles.body, { width: 104 }]}>{mealLabel(s.type, getLang())}</Text>
          <View style={{ flex: 1 }}>
            <ProgressBar progress={s.proteinG / max} color={colors.protein} trackColor={colors.proteinTrack} />
          </View>
          <Text style={[styles.value, { minWidth: 44, textAlign: 'right' }]}>{s.proteinG} g</Text>
        </View>
      ))}
      {t && (
        <Text style={styles.body}>
          {tr(
            `On ${t.days} days with a workout you had ${t.proteinG} g of protein on average, on the other days ${t.otherProteinG} g.`,
            `${t.days} dienās ar treniņu olbaltumvielas bija vidēji ${t.proteinG} g, pārējās dienās ${t.otherProteinG} g.`,
          )}
        </Text>
      )}
    </Card>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    card: { padding: 18, gap: 14 },
    help: { backgroundColor: colors.accentSoft, borderRadius: radius.card, padding: 18, gap: 14 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    helpTitle: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 14, color: colors.accentDeep },
    helpHead: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21, color: colors.ink },
    adds: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.accentText },
    link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, marginBottom: -10 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
    value: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
    of: { fontFamily: fonts.body, fontSize: 13, color: colors.text2 },
    diff: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.text2 },
    group: { gap: 4 },
    divider: { borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: 12 },
    groupName: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
    foods: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.text2 },
  }),
);
