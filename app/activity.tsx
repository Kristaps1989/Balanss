import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, type Effort, type Workout, type WorkoutType } from '@/api';
import { invalidateActivity, useMe, useMovement } from '@/api/hooks';
import { Button } from '@/components/Button';
import { CheckRow, Segmented, StepperCard, Toggle } from '@/components/Controls';
import { DayChips } from '@/components/DayChips';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { confirmLogged } from '@/components/Toast';
import { dayShort, formatNumber } from '@/lib/format';
import { loc, tr } from '@/lib/i18n';
import { useToday } from '@/lib/today';
import { ACTIVITY_NAME_MAX, activityKcal, countedByDevice, hasDistance, INTIMATE_MIN_AGE, WORKOUT_NAMES } from '@shared/activity';
import { parseISODate, toISODate } from '@shared/dates';
import { colors, fonts, type, themed } from '@/theme';

/** The usual ones first; the rest behind "More". */
const COMMON: WorkoutType[] = ['walk', 'swim', 'run', 'bike', 'strength', 'yoga', 'dance'];
const MORE: WorkoutType[] = ['hike', 'nordic_walk', 'aerobics', 'ball', 'racket', 'skate', 'ski', 'xc_ski', 'garden', 'housework', 'intimate', 'other'];

/** Intimacy is only ever called "Private activity": Google Play does not allow sexual words in an app like this. */
const pickLabel = (t: WorkoutType) => (t === 'other' ? tr('Something else', 'Kas cits') : loc(WORKOUT_NAMES[t]));

type Slot = 'now' | 'morning' | 'noon' | 'afternoon' | 'evening';
const SLOT_HOUR: Record<Exclude<Slot, 'now'>, number> = { morning: 8, noon: 12, afternoon: 16, evening: 20 };
const SLOT_LABEL: Record<Slot, { en: string; lv: string }> = {
  now: { en: 'Just now', lv: 'Tikko' },
  morning: { en: 'Morning', lv: 'Rīts' },
  noon: { en: 'Midday', lv: 'Pusdienlaiks' },
  afternoon: { en: 'Afternoon', lv: 'Pēcpusdiena' },
  evening: { en: 'Evening', lv: 'Vakars' },
};

/** When it began: a rough time of that day, never in the future. */
function startOf(day: string, slot: Slot, minutes: number): Date {
  const latest = new Date(Date.now() - minutes * 60_000);
  if (slot === 'now') return latest;
  const d = parseISODate(day);
  d.setHours(SLOT_HOUR[slot], 0, 0, 0);
  return d > latest ? latest : d;
}

/** "2:13 / 100 m", "5:40 / km", "18.5 km/h". */
function paceText(t: WorkoutType, minutes: number, metres: number): string {
  if (t === 'bike') return `${formatNumber(metres / 1000 / (minutes / 60), 1)} km/h`;
  const per = t === 'swim' ? 100 : 1000;
  const sec = Math.round((minutes * 60 * per) / metres);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} / ${t === 'swim' ? '100 m' : 'km'}`;
}

/**
 * An activity the watch or phone did not record, for today or one of the six days before.
 * The active energy is estimated from the kind, the time, the distance or effort, and the
 * user's weight (shared/activity.ts); nobody has to know their kcal. What a device has counted
 * already is not added twice. The sheet stays open after saving, with an undo, as in Add food.
 */
export default function ActivitySheet() {
  const today = useToday();
  const qc = useQueryClient();
  const me = useMe();
  const mv = useMovement(today);
  const [picked, setDay] = useState(today);
  const day = picked > today ? today : picked;
  const [kind, setKind] = useState<WorkoutType>('walk');
  const [more, setMore] = useState(false);
  const [minutes, setMinutes] = useState(30);
  const [distance, setDistance] = useState('');
  const [effort, setEffort] = useState<Effort>('moderate');
  const [slot, setSlot] = useState<Slot>('now');
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  // What the user said about the device having it; null: as worked out below.
  const [said, setSaid] = useState<boolean | null>(null);
  const [added, setAdded] = useState<Workout[]>([]);

  const isPast = day < today;
  const slots = (Object.keys(SLOT_LABEL) as Slot[]).filter((s) => (s === 'now' ? !isPast : isPast || SLOT_HOUR[s] < new Date().getHours()));
  const when = slots.includes(slot) ? slot : slots[0]!;
  const metres = hasDistance(kind) ? Math.round((Number(distance.replace(/\s/g, '').replace(',', '.')) || 0) * (kind === 'swim' ? 1 : 1000)) : 0;
  const input = { type: kind, effort, durationMin: minutes, distanceM: metres || null };
  const weightKg = me.data?.profile.weightKg;
  const kcal = weightKg ? activityKcal(input, weightKg) : 0;
  // In care mode the app does not put numbers on exercise.
  const showKcal = !!weightKg && !me.data?.care.active;
  const adult = (me.data?.profile.age ?? 0) >= INTIMATE_MIN_AGE;
  const types = (more ? [...COMMON, ...MORE] : COMMON.includes(kind) ? COMMON : [...COMMON, kind]).filter((t) => t !== 'intimate' || adult);

  const recorded = (mv.data?.workouts ?? []).filter((w) => w.source !== 'manual' && toISODate(new Date(w.startedAt)) === day);
  const steps = mv.data?.days.find((d) => d.date === day)?.steps ?? 0;
  const found = countedByDevice({ ...input, startedAt: startOf(day, when, minutes).toISOString() }, recorded, steps);
  const inDevice = said ?? found;

  /** A different activity or day: what was said about the device no longer applies. */
  const change = (f: () => void) => {
    setSaid(null);
    f();
  };

  const save = useMutation({
    mutationFn: () =>
      api.createActivity({
        type: kind,
        startedAt: startOf(day, when, minutes).toISOString(),
        durationMin: minutes,
        date: day,
        effort,
        distanceM: metres || null,
        counted: !inDevice,
        ...(kind === 'other' && name.trim() ? { name: name.trim() } : {}),
        ...(kind === 'intimate' ? { consent } : {}),
      }),
    onSuccess: (w) => {
      confirmLogged();
      invalidateActivity(qc, day);
      setAdded((a) => [...a, w]);
      setDistance('');
      setName('');
      setSaid(null);
    },
  });
  const undo = useMutation({
    mutationFn: (w: Workout) => api.deleteActivity(w.id),
    onSuccess: (_, w) => {
      setAdded((a) => a.filter((x) => x.id !== w.id));
      invalidateActivity(qc, w.date ?? today);
    },
  });

  const footer = (
    <View style={{ gap: 8 }}>
      {showKcal && (
        <View style={styles.estimate} testID="activity-kcal" accessible>
          <Text style={styles.kcal}>{tr(`About ${formatNumber(kcal)} kcal`, `Ap ${formatNumber(kcal)} kcal`)}</Text>
          <Text style={[type.caption, { flex: 1, textAlign: 'right' }]}>
            {inDevice
              ? tr('Counted by your device, not added again', 'Ierīce jau saskaitīja, otrreiz nepievienos')
              : metres
                ? paceText(kind, minutes, metres)
                : tr(`Estimated for ${formatNumber(weightKg!, weightKg! % 1 ? 1 : 0)} kg`, `Aplēse ${formatNumber(weightKg!, weightKg! % 1 ? 1 : 0)} kg svaram`)}
          </Text>
        </View>
      )}
      {(save.isError || undo.isError) && <Text style={styles.error}>{tr("Couldn't save. Please try again.", 'Neizdevās saglabāt. Mēģini vēlreiz.')}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {added.length > 0 && <Button label={tr('Done', 'Gatavs')} variant="light" size="md" onPress={() => router.back()} style={{ flex: 1 }} testID="activity-done" />}
        <Button
          label={tr('Add', 'Pievienot') + (isPast ? ` · ${dayShort(day, today)}` : '')}
          size="md"
          onPress={() => save.mutate()}
          loading={save.isPending}
          disabled={kind === 'intimate' && !consent}
          style={{ flex: 2 }}
          testID="activity-save"
        />
      </View>
    </View>
  );

  return (
    <Sheet title={tr('Add an activity', 'Pievienot aktivitāti')} footer={footer} scroll>
      {added.length > 0 && (
        <View style={styles.added} testID="activity-added">
          {added.map((w) => (
            <View key={w.id} style={styles.addedRow}>
              <Icon name="check" color={colors.accentText} size={18} strokeWidth={2.4} />
              <Text style={styles.addedText} numberOfLines={2}>
                {w.name}
                {w.date && w.date !== today ? ` · ${dayShort(w.date, today)}` : ''} · {w.durationMin} min{showKcal && w.kcal ? tr(` · about ${formatNumber(w.kcal)} kcal`, ` · ap ${formatNumber(w.kcal)} kcal`) : ''}
              </Text>
              <Pressable onPress={() => undo.mutate(w)} disabled={undo.isPending} accessibilityRole="button" accessibilityLabel={tr(`Undo: ${w.name}`, `Atsaukt: ${w.name}`)} style={styles.undo}>
                <Text style={type.link}>{tr('Undo', 'Atsaukt')}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <DayChips today={today} value={day} onChange={(d) => change(() => setDay(d))} testID="activity" />

      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={tr('Activity', 'Aktivitāte')}>
        {types.map((t) => (
          <Chip key={t} label={pickLabel(t)} on={t === kind} onPress={() => change(() => {
            // Metres in the pool are not kilometres on the road.
            if ((t === 'swim') !== (kind === 'swim')) setDistance('');
            setKind(t);
            // Picked: fold the long list away, so the rest of the form is in view.
            setMore(false);
          })} testID={`activity-${t}`} />
        ))}
        {!more && (
          <Pressable onPress={() => setMore(true)} accessibilityRole="button" style={styles.moreBtn} testID="activity-more">
            <Text style={type.link}>{tr('More…', 'Vairāk…')}</Text>
          </Pressable>
        )}
      </View>

      {kind === 'other' && (
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={tr('What was it? For example: shovelling snow', 'Kas tas bija? Piemēram: sniega šķūrēšana')}
          placeholderTextColor={colors.muted}
          accessibilityLabel={tr('Name of the activity', 'Aktivitātes nosaukums')}
          maxLength={ACTIVITY_NAME_MAX}
          style={styles.input}
          testID="activity-name"
        />
      )}

      {kind === 'intimate' && (
        <CheckRow
          checked={consent}
          onChange={setConsent}
          title={tr('I agree that ZestWell stores this', 'Piekrītu, ka ZestWell to glabā')}
          hint={tr(
            'For intimacy. Shown as “Private activity” and used only for your own overview: never in tips or notifications, and never sent to the AI. You can delete it any time.',
            'Intimitātei. Sarakstos redzama kā “Privāta aktivitāte” un vajadzīga tikai tavam pārskatam: ne padomos, ne paziņojumos, un AI to nesaņem. Vari izdzēst jebkurā brīdī.',
          )}
        />
      )}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <StepperCard
          label={tr('Duration', 'Ilgums')}
          value={String(minutes)}
          unit="min"
          onDec={() => setMinutes((m) => Math.max(5, m - 5))}
          onInc={() => setMinutes((m) => Math.min(600, m + 5))}
        />
        {hasDistance(kind) && (
          <View style={styles.distance}>
            <Text style={styles.distanceLabel} nativeID="distance-label">
              {tr('Distance', 'Attālums')}
            </Text>
            <TextInput
              value={distance}
              onChangeText={(v) => setDistance(v.replace(/[^\d.,]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="–"
              placeholderTextColor={colors.muted}
              accessibilityLabelledBy="distance-label"
              accessibilityLabel={tr('Distance', 'Attālums')}
              maxLength={6}
              style={styles.distanceInput}
              testID="activity-distance"
            />
            <Text style={styles.distanceLabel}>{kind === 'swim' ? tr('m · optional', 'm · nav obligāts') : tr('km · optional', 'km · nav obligāts')}</Text>
          </View>
        )}
      </View>

      {!metres && (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>{tr('How hard was it?', 'Cik intensīvi?')}</Text>
          <Segmented<Effort>
            options={[
              { value: 'light', label: tr('Light', 'Viegli') },
              { value: 'moderate', label: tr('Moderate', 'Vidēji') },
              { value: 'hard', label: tr('Hard', 'Intensīvi') },
            ]}
            value={effort}
            onChange={setEffort}
          />
        </View>
      )}

      <View style={{ gap: 8 }}>
        <Text style={styles.label}>{tr('About when?', 'Aptuveni kad?')}</Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={tr('About when?', 'Aptuveni kad?')}>
          {slots.map((s) => (
            <Chip key={s} label={loc(SLOT_LABEL[s])} on={s === when} onPress={() => change(() => setSlot(s))} testID={`activity-at-${s}`} />
          ))}
        </View>
      </View>

      {(mv.data?.source || recorded.length > 0) && kind !== 'intimate' && (
        <View style={styles.device}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.label}>{tr('My watch or phone counted it', 'Pulkstenis vai telefons to saskaitīja')}</Text>
            <Text style={type.caption}>
              {found
                ? tr('It looks like it did, so the energy is not added twice.', 'Izskatās, ka jā, tāpēc enerģija netiks pieskaitīta divreiz.')
                : tr('Turn on if you had it with you.', 'Ieslēdz, ja tas bija līdzi.')}
            </Text>
          </View>
          <Toggle value={inDevice} onChange={setSaid} label={tr('My watch or phone counted it', 'Pulkstenis vai telefons to saskaitīja')} testID="activity-in-device" />
        </View>
      )}
    </Sheet>
  );
}

function Chip({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" aria-checked={on} style={[styles.chip, { backgroundColor: on ? colors.ink : colors.chip }]} testID={testID}>
      <Text style={[styles.chipText, { color: on ? colors.onInk : colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center' },
  chipText: { fontFamily: fonts.bodySemi, fontSize: 14 },
  moreBtn: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  label: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  input: { minHeight: 52, borderRadius: 16, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.card, paddingHorizontal: 14, fontFamily: fonts.body, fontSize: 16, color: colors.ink },
  distance: { flex: 1, borderWidth: 1, borderColor: colors.optionBorder, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  distanceLabel: { fontFamily: fonts.body, fontSize: 13, color: colors.text2 },
  distanceInput: { alignSelf: 'stretch', minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: colors.inputBorder, textAlign: 'center', fontFamily: fonts.bodySemi, fontSize: 22, color: colors.ink },
  estimate: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  kcal: { fontFamily: fonts.bodySemi, fontSize: 20, color: colors.ink },
  device: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  added: { borderRadius: 16, backgroundColor: colors.accentSoft, paddingLeft: 14, paddingVertical: 2 },
  addedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  addedText: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  undo: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  error: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentDeep },
}));
