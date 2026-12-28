import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { api, type Workout, type WorkoutType } from '@/api';
import { invalidateActivity, useMe, useMovement } from '@/api/hooks';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { BarChart, Sparkline, weekdayShort } from '@/components/Charts';
import { TitleRow } from '@/components/Header';
import { Icon, type IconName } from '@/components/Icon';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { SourceNote } from '@/components/SourceNote';
import { ErrorState, Loading } from '@/components/States';
import { formatNumber, workoutWhen } from '@/lib/format';
import { getLang, loc, tr } from '@/lib/i18n';
import { useHealthRefresh } from '@/lib/services';
import { hrTrend, hrvTrend } from '@/lib/sleepPlan';
import { useToday } from '@/lib/today';
import { colors, fonts, radius, type, themed } from '@/theme';

const ZONES = themed(() => [
  { name: { en: '1 · Very light', lv: '1 · Ļoti viegli' }, c: colors.sleepLight },
  { name: { en: '2 · Light', lv: '2 · Viegli' }, c: colors.sleepRem },
  { name: { en: '3 · Moderate', lv: '3 · Vidēji' }, c: colors.steps },
  { name: { en: '4 · Hard', lv: '4 · Intensīvi' }, c: colors.carbs },
  { name: { en: '5 · Maximum', lv: '5 · Maksimāli' }, c: colors.accent },
]);

const WORKOUT_ICON: Partial<Record<WorkoutType, IconName>> = { yoga: 'heart', swim: 'drop', strength: 'target' };

/** The workout day inside a sentence, without the time: "today", "Friday" / "šodien", "piektdien". */
const zoneDay = (when: string) => {
  const day = when.replace(/ \d\d:\d\d$/, '');
  return getLang() === 'lv' ? day.toLowerCase() : day.replace(/^(Today|Yesterday)$/, (s) => s.toLowerCase());
};

/** Kustība (prototype: Move.dc.html). */
export default function Movement() {
  const date = useToday();
  const me = useMe();
  const mv = useMovement(date);
  const hr = useHealthRefresh(mv.refetch);
  const header = <TitleRow title={tr('Move', 'Kustība')} right={<Avatar name={me.data?.profile.firstName || '?'} onPress={() => router.push('/me')} />} />;
  if (mv.isPending) return <Screen>{header}<Loading /></Screen>;
  if (mv.isError) return <ErrorState onRetry={() => mv.refetch()} />;
  const m = mv.data;
  const zoned = m.workouts.find((w) => w.zones);
  const labels = m.days.map((d) => weekdayShort(d.date));
  const max = Math.max(m.today.steps.target * 1.35, ...m.days.map((d) => d.steps));

  return (
    <Screen refreshing={hr.refreshing} onRefresh={hr.refresh} testID="movement">
      {header}
      <Card style={styles.card}>
        <View style={styles.stepsHead}>
          <View>
            <Text style={type.secondary}>{tr('Steps today', 'Soļi šodien')}</Text>
            <Text>
              <Text style={styles.huge}>{formatNumber(m.today.steps.value)}</Text>
              <Text style={styles.unit}> / {formatNumber(m.today.steps.target)}</Text>
            </Text>
          </View>
        </View>
        <ProgressBar progress={m.today.steps.value / m.today.steps.target} color={colors.steps} trackColor={colors.stepsTrack} />
        <View style={{ marginTop: 6 }}>
          <BarChart
            values={m.days.map((d) => d.steps)}
            labels={labels}
            max={max}
            height={96}
            target={{ value: m.today.steps.target, label: '' }}
            color={colors.steps}
            mutedColor={colors.stepsTrack}
            highlight={m.days.length - 1}
            accessibilityLabel={tr(`Steps over 7 days: ${m.days.map((d) => formatNumber(d.steps)).join(', ')}`, `Soļi 7 dienās: ${m.days.map((d) => formatNumber(d.steps)).join(', ')}`)}
          />
        </View>
        {m.source && <SourceNote source={m.source} />}
      </Card>

      <ActiveEnergy value={m.today.activeKcal} manual={m.today.manualKcal ?? 0} target={me.data?.care.active ? 0 : m.today.activeKcalTarget} />

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={styles.half}>
          <Text style={styles.small}>{tr('Resting heart rate', 'Miera pulss')}</Text>
          <Text>
            <Text style={styles.mid}>{m.restingHr.today ?? '—'}</Text>
            <Text style={styles.unitSm}>{tr(' bpm', ' sit./min')}</Text>
          </Text>
          <Sparkline values={m.restingHr.series} color={colors.accent} width={130} />
          <Text style={type.caption}>{tr('7 days', '7 dienas')} · {hrTrend(m.restingHr.series)}</Text>
        </Card>
        <Card style={styles.half}>
          <Text style={styles.small}>{tr('Heart rate variability', 'Sirds ritma mainība')}</Text>
          <Text>
            <Text style={styles.mid}>{m.hrv.today ?? '—'}</Text>
            <Text style={styles.unitSm}> ms</Text>
          </Text>
          <Sparkline values={m.hrv.series} color={colors.protein} width={130} />
          <Text style={type.caption}>{tr('7 days', '7 dienas')} · {hrvTrend(m.hrv.series)}</Text>
        </Card>
      </View>

      <Card style={styles.list}>
        <View style={styles.listHead}>
          <Text style={type.section}>{tr('Workouts', 'Treniņi')}</Text>
          <Button label={tr('Add', 'Pievienot')} accessibilityLabel={tr('Add a workout', 'Pievienot treniņu')} icon="plus" size="sm" variant="soft" onPress={() => router.push('/activity')} />
        </View>
        {m.workouts.length === 0 && <Text style={[type.secondary, { paddingBottom: 12 }]}>{tr('No workouts this week yet.', 'Vēl nav treniņu šonedēļ.')}</Text>}
        {m.workouts.slice(0, 10).map((w) => (
          <WorkoutRow key={w.id} w={w} today={date} showKcal={!me.data?.care.active} />
        ))}
      </Card>

      {zoned?.zones && (
        <Card style={styles.card}>
          <View>
            <Text style={type.section}>{tr('Heart rate zones', 'Pulsa zonas')}</Text>
            <Text style={styles.small}>
              {zoned.name}, {zoneDay(workoutWhen(zoned.startedAt, date))} · {zoned.durationMin} min
            </Text>
          </View>
          {ZONES.map((z, i) => {
            const mins = zoned.zones!.minutes[i];
            const zmax = Math.max(...zoned.zones!.minutes, 1);
            const name = loc(z.name);
            return (
              <View key={z.name.lv} style={styles.zone} accessible accessibilityLabel={tr(`${name}: ${mins} minutes`, `${name}: ${mins} minūtes`)}>
                <Text style={styles.zoneName}>{name}</Text>
                <View style={styles.zoneTrack}>
                  <View style={{ height: 12, borderRadius: 6, backgroundColor: z.c, width: `${(mins / zmax) * 100}%` }} />
                </View>
                <Text style={styles.zoneMin}>{mins} min</Text>
              </View>
            );
          })}
          <SourceNote source={zoned.source} devices={zoned.device ? [zoned.device] : undefined} />
        </Card>
      )}
    </Screen>
  );
}

/**
 * Active energy today against the day's target (shared/targets.ts: activeKcalTarget).
 * Progress first, never a debt to work off; in care mode (target 0) only the value is shown.
 */
function ActiveEnergy({ value, manual, target }: { value: number; manual: number; target: number }) {
  const left = Math.max(0, target - value);
  return (
    <Card style={styles.card} testID="active-energy">
      <View>
        <Text style={type.secondary}>{tr('Active energy today', 'Aktīvā enerģija šodien')}</Text>
        <Text>
          <Text style={styles.mid}>{formatNumber(value)}</Text>
          <Text style={styles.unitSm}>{target > 0 ? ` / ${formatNumber(target)} kcal` : ' kcal'}</Text>
        </Text>
      </View>
      {target > 0 && manual > 0 && (
        <Text style={type.caption}>{tr(`About ${formatNumber(manual)} kcal of it from activities you added.`, `No tām ap ${formatNumber(manual)} kcal no tevis pievienotajām aktivitātēm.`)}</Text>
      )}
      {target > 0 && (
        <>
          <ProgressBar progress={value / target} color={colors.steps} trackColor={colors.stepsTrack} />
          <Text style={type.caption}>
            {left === 0
              ? tr('The target for today is reached.', 'Šodienas mērķis ir sasniegts.')
              : value === 0
                ? tr(`A walk, the stairs or a workout — about ${formatNumber(target)} kcal of movement fits your plan.`, `Pastaiga, kāpnes vai treniņš — tavam plānam der ap ${formatNumber(target)} kcal kustību.`)
                : tr(`${formatNumber(value)} kcal done, ${formatNumber(left)} kcal to go.`, `${formatNumber(value)} kcal jau ir, vēl ${formatNumber(left)} kcal.`)}
          </Text>
          <Text style={type.caption}>
            {tr('Estimated from your profile, activity level and step target. Not medical advice.', 'Aplēse no tava profila, aktivitātes līmeņa un soļu mērķa. Nav medicīnisks ieteikums.')}
          </Text>
        </>
      )}
    </Card>
  );
}

function WorkoutRow({ w, today, showKcal }: { w: Workout; today: string; showKcal: boolean }) {
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const manual = w.source === 'manual';
  const remove = useMutation({ mutationFn: () => api.deleteActivity(w.id), onSuccess: () => invalidateActivity(qc, w.date ?? today) });
  const far = w.distanceM ? (w.type === 'swim' ? `${formatNumber(w.distanceM)} m` : `${formatNumber(w.distanceM / 1000, 1)} km`) : null;
  const meta = [
    workoutWhen(w.startedAt, today),
    `${w.durationMin} min`,
    far,
    showKcal && manual && w.kcal ? tr(`about ${formatNumber(w.kcal)} kcal`, `ap ${formatNumber(w.kcal)} kcal`) : null,
    w.device,
  ].filter(Boolean).join(' · ');
  return (
    <View style={styles.row} testID={manual ? 'workout-manual' : 'workout-device'}>
      <View style={styles.wIcon}>
        <Icon name={WORKOUT_ICON[w.type] ?? 'movement'} color={colors.moveDeep} size={22} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.wName}>{w.name}</Text>
        <Text style={styles.small}>{remove.isError ? tr("Couldn't delete. Please try again.", 'Neizdevās izdzēst. Mēģini vēlreiz.') : meta}</Text>
      </View>
      {w.avgHr !== null && (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.wName}>{w.avgHr}</Text>
          <Text style={type.caption}>{tr('avg HR', 'vid. pulss')}</Text>
        </View>
      )}
      {/* Two taps, so nothing is lost by accident; what a device recorded is deleted there. */}
      {manual &&
        (asking ? (
          <Pressable onPress={() => remove.mutate()} onBlur={() => setAsking(false)} disabled={remove.isPending} accessibilityRole="button" accessibilityLabel={tr(`Delete: ${w.name}`, `Dzēst: ${w.name}`)} style={styles.rowBtn}>
            <Text style={type.link}>{tr('Delete', 'Dzēst')}</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => setAsking(true)} accessibilityRole="button" accessibilityLabel={tr(`Remove: ${w.name}`, `Noņemt: ${w.name}`)} style={styles.rowBtn}>
            <Icon name="close" color={colors.caption} size={16} />
          </Pressable>
        ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  card: { padding: 18, gap: 12 },
  stepsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 4 },
  huge: { fontFamily: fonts.light, fontSize: 52, lineHeight: 58, color: colors.ink, letterSpacing: -2 },
  unit: { fontFamily: fonts.body, fontSize: 15, color: colors.text2 },
  half: { flex: 1, padding: 16, gap: 6, borderRadius: 22 },
  small: { fontFamily: fonts.body, fontSize: 13, color: colors.text2 },
  mid: { fontFamily: fonts.bodySemi, fontSize: 30, color: colors.ink, letterSpacing: -1 },
  unitSm: { fontFamily: fonts.body, fontSize: 13, color: colors.text2 },
  list: { paddingVertical: 8, paddingHorizontal: 18 },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, borderTopWidth: 1, borderTopColor: colors.divider },
  wIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.moveSoft, alignItems: 'center', justifyContent: 'center' },
  rowBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  wName: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  zone: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  zoneName: { width: 100, fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink },
  zoneTrack: { flex: 1, height: 12, borderRadius: 6, backgroundColor: colors.chip, overflow: 'hidden' },
  zoneMin: { width: 48, textAlign: 'right', fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  radius: { borderRadius: radius.card },
}));
