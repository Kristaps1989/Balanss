import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { api, type Day, type Meal, type Me, type Progress, type Tip, type TipFocus, type ToneStyle, type WeeklyPreview, type WeeklyQuestion } from '@/api';
import { keys, useDay, useMe, useTip, useWeeklyPreview, useWeeklyQuestion, useWeeklySummary } from '@/api/hooks';
import { AiLabel, AiReport } from '@/components/AiLabel';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { CareCard } from '@/components/CareCard';
import { Card } from '@/components/Card';
import { IconButton } from '@/components/Header';
import { Icon, type IconName } from '@/components/Icon';
import { ProgressBar } from '@/components/ProgressBar';
import { ProgressRing } from '@/components/ProgressRing';
import { ProBadge, ProCard, useSnooze } from '@/components/ProCard';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/States';
import { duration, formatNumber, greeting, itemList, litres, longDate, plural, syncedAgo, timeOf } from '@/lib/format';
import { getLang, loc, tr } from '@/lib/i18n';
import { GLASS_ML, useAddWater } from '@/lib/mutations';
import { useHealthRefresh } from '@/lib/services';
import { useToday } from '@/lib/today';
import { mealLabel } from '@shared/nutrition';
import { colors, fonts, hit, radius, space, themed, type } from '@/theme';

/** The tone the tips are written in, as the user knows it from "Es → Tonis". */
const TONE_TITLE: Record<ToneStyle, { en: string; lv: string }> = {
  plan: { en: 'plan and numbers', lv: 'plāns un skaitļi' },
  novelty: { en: 'variety and new things', lv: 'dažādība un jaunais' },
  gentle: { en: 'gentle, no pressure', lv: 'maigi, bez spiediena' },
  neutral: { en: 'neutral', lv: 'neitrāls' },
};

const SOURCE_LABEL = {
  apple_health: { en: 'Apple Health', lv: 'Apple Health' },
  health_connect: { en: 'Health Connect', lv: 'Health Connect' },
  phone: { en: 'this phone', lv: 'šī tālruņa' },
  manual: { en: 'entered manually', lv: 'ievadīts manuāli' },
} as const;

/**
 * Šodiena: one question answered at a glance — how is today going?
 * Food, water and sleep as three equal rings, one focus for the day, then food
 * in more detail, steps and the meals. Everything else is one tap down.
 */
export default function HomeScreen() {
  const date = useToday();
  const me = useMe();
  const day = useDay(date);
  const hr = useHealthRefresh(day.refetch);
  // Loaded together with the day, so the offer at the top does not push the ring down later.
  const week = useWeeklyPreview(date, me.data?.plan !== 'pro');
  if (day.isPending || me.isPending || week.isLoading) return <Loading />;
  if (day.isError || !me.data) return <ErrorState onRetry={() => day.refetch()} />;
  return <HomeContent date={date} me={me.data} day={day.data} refreshing={hr.refreshing} onRefresh={hr.refresh} />;
}

function HomeContent({ date, me, day, refreshing, onRefresh }: { date: string; me: Me; day: Day; refreshing: boolean; onRefresh: () => void }) {
  const now = new Date();
  const firstName = me.profile.firstName;
  const pro = me.plan === 'pro';
  const tip = useTip(date);
  const focus = tip.data?.angle ?? null;
  // The weekly summary is offered at the top once there is something real to show, and lower down
  // until then. After "Not now" it waits a week as a plain row; in care mode nothing is sold.
  const free = !pro && !day.care.active;
  const week = useWeeklyPreview(date, free);
  const { snoozed, snooze } = useSnooze('week');
  const offer = !free || snoozed !== false || !week.data ? null : week.data.patterns > 0 ? 'top' : 'soon';

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh} testID="home" gap={22}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.date}>{longDate(now)}</Text>
          <Text style={type.h1} accessibilityRole="header">
            {greeting(now)}
            {firstName ? `, ${firstName}` : ''}
          </Text>
        </View>
        <Avatar name={firstName || '?'} onPress={() => router.push('/me')} />
      </View>

      {day.care.active && <CareCard />}

      {offer === 'top' && <WeekOffer preview={week.data!} onDismiss={snooze} />}

      <Rings date={date} day={day} sleepTarget={me.targets.sleepMin} focus={focus} />

      <TipCard date={date} tip={tip.data} pending={tip.isPending} updating={tip.isFetching} tone={me.tone} />

      <FoodDetails day={day} focus={focus} />

      <StepsRow day={day} focus={focus} />

      {offer === 'soon' && (
        <ProCard
          testID="week-offer"
          kicker={tr('Weekly summary', 'Nedēļas kopsavilkums')}
          title={tr('See what works in your week', 'Uzzini, kas tavā nedēļā strādā')}
          text={tr('Your first patterns appear after about five days of entries.', 'Pirmās likumsakarības parādās pēc apmēram piecām dienām ar ierakstiem.')}
          cta={tr('What you will get', 'Ko tu saņemsi')}
          href="/summary"
          onDismiss={snooze}
          label={tr('Weekly AI summary, Pro', 'Nedēļas AI kopsavilkums, Pro')}
        />
      )}

      {pro && (
        <View style={styles.more}>
          <SummaryRow date={date} pro />
        </View>
      )}

      <MealsSection meals={day.meals} />

      <WeeklyQuestionCard date={date} />

      <View style={styles.more}>
        {!pro && offer === null && !day.care.active && (
          <>
            <SummaryRow date={date} pro={false} />
            <View style={styles.rowDivider} />
          </>
        )}
        <LeisureRow />
      </View>

      <Text style={styles.week} testID="week-logged">
        {tr(
          `Meals logged on ${day.week.loggedDays} of ${day.week.days} days this week`,
          `Šonedēļ maltītes pierakstītas ${day.week.loggedDays} no ${day.week.days} dienām`,
        )}
      </Text>

      <SyncLine me={me} source={day.movement.source} />
    </Screen>
  );
}

// ---------------------------------------------------------------- hero

/**
 * Food, water and sleep side by side, the same size: what there is, out of what, and one thing to do.
 * No target is shown for food in care mode.
 */
function Rings({ date, day, sleepTarget, focus }: { date: string; day: Day; sleepTarget: number; focus: TipFocus | null }) {
  const water = useAddWater(date);
  const { width } = useWindowDimensions();
  const size = Math.min(124, Math.floor((width - 2 * space.screen - 2 * RING_GAP) / 3));
  const { kcal, waterMl: w } = day.nutrition;
  const care = day.care.active;
  const sleep = day.sleep;
  const connected = !!day.movement.source && day.movement.source !== 'manual' && day.movement.source !== 'phone';
  const openFood = () => router.navigate({ pathname: '/nutrition', params: { today: String(Date.now()) } });
  const addWater = () => water.mutate(GLASS_ML);
  const openSleep = () => (sleep || connected ? router.navigate('/sleep') : router.push('/me/devices'));
  return (
    <View style={styles.rings}>
      <RingColumn
        size={size}
        name={tr('Food', 'Uzturs')}
        focused={focus === 'protein' || focus === 'fibre' || focus === 'meals'}
        value={formatNumber(kcal.value)}
        valueTestID="kcal-value"
        of={care ? 'kcal' : tr(`of ${formatNumber(kcal.target)} kcal`, `no ${formatNumber(kcal.target)} kcal`)}
        progress={kcal.value / kcal.target}
        color={colors.kcal}
        track={colors.kcalTrack}
        onPress={openFood}
        role="link"
        label={care ? tr(`Food: ${formatNumber(kcal.value)} kcal`, `Uzturs: ${formatNumber(kcal.value)} kcal`) : tr(`Food: ${formatNumber(kcal.value)} of ${formatNumber(kcal.target)} kcal`, `Uzturs: ${formatNumber(kcal.value)} no ${formatNumber(kcal.target)} kcal`)}
        testID="kcal-ring"
        action={{ text: tr('+ Add', '+ Pievienot'), label: tr('Add food', 'Pievienot ēdienu'), onPress: () => router.push('/food-add'), testID: 'ring-add-food' }}
      />
      <RingColumn
        size={size}
        name={tr('Water', 'Ūdens')}
        focused={focus === 'water'}
        value={litres(w.value)}
        valueTestID="water-total"
        of={tr(`of ${litres(w.target)}`, `no ${litres(w.target)}`)}
        progress={w.value / w.target}
        color={colors.water}
        track={colors.waterSoft}
        onPress={addWater}
        role="button"
        label={tr(`Water: ${litres(w.value)} of ${litres(w.target)}. Add ${GLASS_ML} ml`, `Ūdens: ${litres(w.value)} no ${litres(w.target)}. Pievienot ${GLASS_ML} ml`)}
        action={{ text: `+ ${GLASS_ML} ml`, label: tr(`Add a glass of water, ${GLASS_ML} ml`, `Pievienot glāzi ūdens, ${GLASS_ML} ml`), onPress: addWater, testID: 'water-add' }}
      />
      <RingColumn
        size={size}
        name={tr('Sleep', 'Miegs')}
        focused={focus === 'sleep'}
        value={sleep ? `${Math.floor(sleep.totalMin / 60)} h ${String(sleep.totalMin % 60).padStart(2, '0')}` : '–'}
        valueTestID="sleep-total"
        of={sleep ? tr(`of ${shortHours(sleepTarget)}`, `no ${shortHours(sleepTarget)}`) : tr('no data yet', 'vēl nav datu')}
        progress={sleep ? sleep.totalMin / sleepTarget : 0}
        color={colors.sleepRem}
        track={colors.sleepSoft}
        onPress={openSleep}
        role="link"
        label={sleep ? tr(`Sleep last night: ${duration(sleep.totalMin)}`, `Miegs šonakt: ${duration(sleep.totalMin)}`) : tr('Sleep: no data yet', 'Miegs: vēl nav datu')}
        action={
          sleep?.window
            ? { text: tr(`Bed ${sleep.window.start}`, `Gulēt ${sleep.window.start}`), label: tr(`Your sleep window tonight starts at ${sleep.window.start}`, `Tavs miega logs šovakar sākas ${sleep.window.start}`), onPress: openSleep, testID: 'ring-sleep' }
            : sleep || connected
              ? { text: tr('Details', 'Skatīt'), label: tr('Open Sleep', 'Atvērt Miegu'), onPress: openSleep, testID: 'ring-sleep' }
              : { text: tr('Connect', 'Savienot'), label: tr('Connect a watch to see your sleep', 'Savienot pulksteni, lai redzētu miegu'), onPress: openSleep, testID: 'ring-sleep' }
        }
      />
    </View>
  );
}

const RING_GAP = 14;

/** 480 → "8 h", 450 → "7 h 30". */
const shortHours = (min: number) => `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`;

function RingColumn({ size, name, focused, value, valueTestID, of, progress, color, track, onPress, role, label, testID, action }: { size: number; name: string; focused: boolean; value: string; valueTestID: string; of: string; progress: number; color: string; track: string; onPress: () => void; role: 'button' | 'link'; label: string; testID?: string; action: { text: string; label: string; onPress: () => void; testID: string } }) {
  return (
    <View style={[styles.ringCol, { width: size }]}>
      <Pressable
        onPress={onPress}
        accessibilityRole={role}
        accessibilityLabel={`${label}${focused ? tr(", today's focus", ', šodienas fokuss') : ''}`}
        testID={testID}
        style={({ pressed }) => [styles.ringTap, pressed && { opacity: 0.8 }]}>
        <Text style={[styles.ringName, focused && styles.ringNameFocus]} numberOfLines={1}>
          {name}
        </Text>
        <ProgressRing size={size} stroke={7} progress={progress} color={color} trackColor={track} animate>
          <View style={{ width: size - 26, alignItems: 'center' }}>
            <Text style={styles.ringValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.15} testID={valueTestID}>
              {value}
            </Text>
            <Text style={styles.ringOf} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.15}>
              {of}
            </Text>
          </View>
        </ProgressRing>
      </Pressable>
      <Pressable
        onPress={action.onPress}
        accessibilityRole="button"
        accessibilityLabel={action.label}
        testID={action.testID}
        style={({ pressed }) => [styles.ringAction, pressed && { opacity: 0.7 }]}>
        <Text style={styles.ringActionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15}>
          {action.text}
        </Text>
      </Pressable>
    </View>
  );
}

/** Food in one more line: what is left, and the three macros. Fibre and calcium live on Uzturs. */
function FoodDetails({ day, focus }: { day: Day; focus: TipFocus | null }) {
  const n = day.nutrition;
  const left = Math.round(n.kcal.target - n.kcal.value);
  const care = day.care.active;
  return (
    <View style={styles.food}>
      <View style={styles.foodHead}>
        <Text style={[type.section, { flexShrink: 1 }]} testID="kcal-left">
          {care
            ? tr('What matters most: regular meals and plenty of rest.', 'Galvenais — regulāras maltītes un pietiekami daudz atpūtas.')
            : left < 0
              ? tr(`${formatNumber(n.kcal.value)} kcal today`, `${formatNumber(n.kcal.value)} kcal šodien`)
              : tr(`${formatNumber(left)} kcal left today`, `Vēl ${formatNumber(left)} kcal šodien`)}
        </Text>
        {!care && (
          <Pressable onPress={() => router.push('/targets')} accessibilityRole="link" accessibilityHint={tr('Shows how your daily target is worked out', 'Parāda, kā aprēķināts tavs dienas mērķis')} hitSlop={8} style={styles.link} testID="why-target">
            <Text style={type.link}>{tr('Why this target?', 'Kāpēc tāds mērķis?')}</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.macros}>
        <Macro label={tr('Protein', 'Olbaltumvielas')} short={tr('Protein', 'Olbaltumv.')} p={n.proteinG} color={colors.protein} track={colors.proteinTrack} focused={focus === 'protein'} />
        <Macro label={tr('Carbs', 'Ogļhidrāti')} p={n.carbsG} color={colors.carbs} track={colors.carbsTrack} />
        <Macro label={tr('Fat', 'Tauki')} p={n.fatG} color={colors.fat} track={colors.fatTrack} />
      </View>
    </View>
  );
}

function Macro({ label, short, p, color, track, focused }: { label: string; short?: string; p: Progress; color: string; track: string; focused?: boolean }) {
  const value = `${formatNumber(Math.round(p.value))} / ${formatNumber(p.target)} g`;
  return (
    <Pressable
      onPress={() => router.navigate({ pathname: '/nutrition', params: { today: String(Date.now()) } })}
      accessibilityRole="link"
      accessibilityLabel={`${label}: ${value}${focused ? tr(", today's focus", ', šodienas fokuss') : ''}`}
      accessibilityHint={tr('Opens Food', 'Atver Uzturu')}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      style={({ pressed }) => [styles.macro, pressed && { opacity: 0.7 }]}>
      <Text style={[styles.macroLabel, focused && styles.macroLabelFocus]} numberOfLines={1}>
        {short ?? label}
      </Text>
      <Text style={styles.macroValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <ProgressBar progress={p.value / p.target} color={color} trackColor={track} height={3} />
    </Pressable>
  );
}

// ---------------------------------------------------------------- focus tip

function TipCard({ date, tip, pending, updating, tone }: { date: string; tip: Tip | null | undefined; pending: boolean; updating: boolean; tone: ToneStyle }) {
  const qc = useQueryClient();
  const water = useAddWater(date);
  const setTip = (t: Tip) => {
    qc.setQueryData(keys.tip(date), t);
    qc.invalidateQueries({ queryKey: keys.day(date) });
  };
  const next = useMutation({ mutationFn: () => api.tipNext(date), onSuccess: setTip });
  const accept = useMutation({ mutationFn: (id: string) => api.acceptTip(id), onSuccess: setTip });

  if (pending) {
    return (
      <View style={[styles.tip, { minHeight: 120, justifyContent: 'center' }]}>
        <TipTitle tone={tone} />
        <Text style={styles.tipBody}>{tr("Preparing today's focus…", 'Gatavoju šodienas fokusu…')}</Text>
      </View>
    );
  }
  if (!tip) return null;
  const t = tip;
  const [before, after] = t.highlight && t.body.includes(t.highlight) ? t.body.split(t.highlight, 2) : [t.body, undefined];
  const drunk = t.angle === 'water' && (water.isPending || (water.isSuccess && updating));
  // One action per tip: the water tip logs the glass it suggests; the rest are a "yes, I'll try".
  const action =
    t.angle === 'water'
      ? {
          label: tr(`Add ${GLASS_ML} ml`, `Pievienot ${GLASS_ML} ml`),
          // Logging the glass is what completes the tip: the server then moves the focus on.
          run: () => water.mutate(GLASS_ML),
        }
      : { label: tr("OK, I'll try it", 'Labi, pamēģināšu'), run: () => accept.mutate(t.id) };
  return (
    <View style={styles.tip} testID="tip-card">
      <TipTitle tone={tone} />
      <Text style={styles.tipBody} testID="tip-body">
        {before}
        {after !== undefined && (
          <>
            <Text style={{ fontFamily: fonts.bodyBold }}>{t.highlight}</Text>
            {after}
          </>
        )}
      </Text>
      <View style={styles.tipActions}>
        {drunk ? (
          <View style={styles.accepted} accessibilityLiveRegion="polite">
            <Icon name="check" color={colors.onLime} size={18} strokeWidth={2.4} />
            <Text style={styles.acceptedText}>{tr('Done! Finding the next focus…', 'Izdarīts! Meklēju nākamo fokusu…')}</Text>
          </View>
        ) : t.accepted ? (
          <View style={styles.accepted}>
            <Icon name="check" color={colors.onLime} size={18} strokeWidth={2.4} />
            <Text style={styles.acceptedText}>{tr('Accepted', 'Pieņemts')}</Text>
          </View>
        ) : (
          <Chip primary label={action.label} onPress={action.run} disabled={accept.isPending} />
        )}
        <Chip label={next.isPending ? tr('Looking…', 'Meklēju…') : tr('Another tip', 'Cits ieteikums')} onPress={() => next.mutate()} disabled={next.isPending} />
        {(t.angle === 'protein' || t.angle === 'fibre' || t.angle === 'meals') && (
          <Chip label={tr("What's at home?", 'Kas ir mājās?')} onPress={() => router.push({ pathname: '/pantry', params: { date } })} testID="tip-pantry" />
        )}
      </View>
      <View style={styles.tipFoot}>
        <View style={{ flex: 1 }}>
          <AiLabel ai={t.aiGenerated} color={colors.limeDeep} />
        </View>
        <IconButton
          icon="dots"
          label={tr('Report this tip', 'Ziņot par ieteikumu')}
          color={colors.limeDeep}
          size={20}
          onPress={() => router.push({ pathname: '/tip-report', params: { id: t.id, date } })}
          testID="tip-report"
        />
      </View>
    </View>
  );
}

function TipTitle({ tone }: { tone: ToneStyle }) {
  return (
    <View style={styles.tipHead}>
      <View style={styles.tipTitle}>
        <Icon name="bulb" color={colors.onLime} size={18} />
        <Text style={styles.tipTitleText}>{tr("Today's focus", 'Šodienas fokuss')}</Text>
      </View>
      <Pressable onPress={() => router.push('/me/tone')} accessibilityRole="link" hitSlop={10} testID="tip-tone">
        <Text style={styles.toneLabel}>{tr(`In your style: ${loc(TONE_TITLE[tone])}`, `Tavā stilā: ${loc(TONE_TITLE[tone])}`)}</Text>
      </Pressable>
    </View>
  );
}

function Chip({ label, primary, onPress, disabled, testID }: { label: string; primary?: boolean; onPress?: () => void; disabled?: boolean; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      hitSlop={{ top: 2, bottom: 2 }}
      style={({ pressed }) => [styles.chip, primary ? styles.chipPrimary : styles.chipSecondary, (pressed || disabled) && { opacity: 0.7 }]}>
      <Text style={[styles.chipText, primary && { color: colors.lime }]}>{label}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- meals

function MealsSection({ meals }: { meals: Meal[] }) {
  return (
    <View style={{ gap: 10 }}>
      <SectionHeader title={tr("Today's meals", 'Šodienas maltītes')} link={tr('All', 'Visas')} href="/nutrition" />
      {meals.length === 0 ? (
        <Card style={styles.emptyMeals}>
          <Text style={type.secondary}>
            {tr('No meals yet. Take a photo of the first one — it only takes a few seconds.', 'Vēl nav nevienas maltītes. Nofotografē pirmo — tas aizņem dažas sekundes.')}
          </Text>
          <Button label={tr('Photo', 'Foto')} icon="camera" size="md" variant="accent" onPress={() => router.push('/nutrition/camera')} style={{ alignSelf: 'flex-start', paddingHorizontal: 24 }} />
        </Card>
      ) : (
        <Card style={styles.list}>
          {meals.map((m, i) => (
            <View key={m.id}>
              {i > 0 && <View style={styles.rowDivider} />}
              <MealRow meal={m} />
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

function MealRow({ meal }: { meal: Meal }) {
  const photo = meal.photoUrl && !meal.photoUrl.startsWith('data:') ? meal.photoUrl : null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/meal/[id]', params: { id: meal.id, date: meal.date } })}
      accessibilityRole="button"
      accessibilityLabel={`${mealLabel(meal.type, getLang())}, ${meal.totals.kcal} kcal`}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
      {photo ? (
        <Image source={{ uri: photo }} style={styles.thumb} accessibilityLabel={tr('Meal photo', 'Maltītes foto')} />
      ) : (
        <View style={[styles.thumb, styles.thumbEmpty]}>
          <Icon name="nutrition" color={colors.accentDeep} size={22} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {itemList(meal.items.map((i) => i.name))}
        </Text>
        <Text style={styles.rowMeta}>
          {mealLabel(meal.type, getLang())} · {timeOf(meal.eatenAt)}
        </Text>
      </View>
      <Text style={styles.rowValue}>{formatNumber(meal.totals.kcal)} kcal</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- one-line rows

function StepsRow({ day, focus }: { day: Day; focus: TipFocus | null }) {
  const steps = day.movement.steps;
  return (
    <Pressable
      onPress={() => router.navigate('/movement')}
      accessibilityRole="link"
      accessibilityLabel={tr(`Steps: ${formatNumber(steps.value)} of ${formatNumber(steps.target)}`, `Soļi: ${formatNumber(steps.value)} no ${formatNumber(steps.target)}`) + (focus === 'steps' ? tr(", today's focus", ', šodienas fokuss') : '')}
      testID="steps-row"
      style={({ pressed }) => [styles.steps, pressed && { opacity: 0.8 }]}>
      <RowIcon icon="movement" color={colors.steps} />
      <View style={{ flex: 1, gap: 8 }}>
        <View style={styles.stepsHead}>
          <Text style={styles.rowTitle}>{tr('Steps', 'Soļi')}</Text>
          <Text style={styles.rowMeta}>{tr(`${formatNumber(steps.value)} of ${formatNumber(steps.target)}`, `${formatNumber(steps.value)} no ${formatNumber(steps.target)}`)}</Text>
        </View>
        <ProgressBar progress={steps.value / steps.target} color={colors.steps} trackColor={colors.track} height={3} />
      </View>
    </Pressable>
  );
}

function RowIcon({ icon, color }: { icon: IconName; color: string }) {
  return (
    <View style={styles.rowIcon}>
      <Icon name={icon} color={color} size={20} />
    </View>
  );
}

function SectionHeader({ title, link, href }: { title: string; link: string; href: Href }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={type.section}>{title}</Text>
      <Pressable onPress={() => router.navigate(href)} accessibilityRole="link" hitSlop={8} style={styles.link}>
        <Text style={type.link}>{link}</Text>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- below the fold

/** The offer at the top: one true thing about this user's week, and how much more there is. */
function WeekOffer({ preview, onDismiss }: { preview: WeeklyPreview; onDismiss: () => void }) {
  const more = preview.patterns - 1;
  return (
    <ProCard
      testID="week-offer"
      kicker={tr('Your week', 'Tava nedēļa')}
      title={preview.first!.fact}
      cta={
        more > 0
          ? tr(`See ${more} more ${plural(more, 'pattern', 'patterns')}`, `Skatīt vēl ${more} ${plural(more, 'likumsakarību', 'likumsakarības')}`)
          : tr('See your week', 'Skatīt savu nedēļu')
      }
      href="/summary"
      onDismiss={onDismiss}
      label={tr('Weekly AI summary, Pro', 'Nedēļas AI kopsavilkums, Pro')}
    />
  );
}

function SummaryRow({ date, pro }: { date: string; pro: boolean }) {
  const summary = useWeeklySummary(date, pro);
  return (
    <Pressable
      onPress={() => router.push('/summary')}
      accessibilityRole="button"
      accessibilityLabel={pro ? tr('Your report', 'Tavs pārskats') : tr('Weekly AI summary, Pro', 'Nedēļas AI kopsavilkums, Pro')}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
      <RowIcon icon="trend" color={colors.accentDeep} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle}>{tr('Your report', 'Tavs pārskats')}</Text>
        {pro ? (
          <Text style={styles.rowMeta} testID="summary-headline" numberOfLines={2}>
            {summary.data?.headline ?? (summary.isError ? tr('The summary is still being prepared', 'Kopsavilkums vēl gatavojas') : tr('Looking at your week…', 'Analizēju tavu nedēļu…'))}
          </Text>
        ) : (
          <Text style={styles.rowMeta}>{tr('What is working and one small next step', 'Kas strādā un viens mazs nākamais solis')}</Text>
        )}
      </View>
      {pro ? <Icon name="chevron" color={colors.caption} size={20} /> : <ProBadge />}
    </Pressable>
  );
}

/** Brīvais laiks: films, books and events in the user's city. */
function LeisureRow() {
  return (
    <Pressable
      onPress={() => router.push('/leisure')}
      accessibilityRole="button"
      accessibilityLabel={tr('Free time: a film, a book or an event', 'Brīvais laiks: filma, grāmata vai pasākums')}
      testID="leisure-card"
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
      <RowIcon icon="star" color={colors.accentDeep} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle}>{tr('Free time', 'Brīvais laiks')}</Text>
        <Text style={styles.rowMeta}>{tr('A film, a book or an event in your city', 'Filma, grāmata vai pasākums tavā pilsētā')}</Text>
      </View>
      <Icon name="chevron" color={colors.caption} size={20} />
    </Pressable>
  );
}

function WeeklyQuestionCard({ date }: { date: string }) {
  const qc = useQueryClient();
  const wq = useWeeklyQuestion(date);
  const answer = useMutation({
    mutationFn: ({ id, i }: { id: string; i: number }) => api.answerWeeklyQuestion(id, i),
    onSuccess: (q: WeeklyQuestion) => qc.setQueryData(keys.weekly(date), q),
  });
  const q = wq.data;
  if (!q) return null;
  const picked = q.answerIndex !== null ? q.options[q.answerIndex] : null;
  return (
    <Card style={{ gap: 12 }}>
      <View style={styles.sectionHead}>
        <View style={styles.tipTitle}>
          <Icon name="chat" color={colors.accentDeep} size={18} />
          <Text style={styles.cardKicker}>{tr('Question of the week', 'Nedēļas jautājums')}</Text>
        </View>
        <Text style={type.caption} numberOfLines={1} ellipsizeMode="clip">{tr('Once a week', '1 reizi nedēļā').replace(/ /g, '\u00a0')}</Text>
      </View>
      {picked ? (
        <View style={{ gap: 8 }}>
          <Text style={type.secondary}>
            {tr('Your answer: ', 'Tava atbilde: ')}
            <Text style={{ fontFamily: fonts.bodyBold, color: colors.ink }}>{picked.label}</Text>
          </Text>
          <Text style={styles.reply}>{picked.reply}</Text>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {q.basedOn && <Text style={styles.basedOn}>{tr(`I noticed: ${q.basedOn}`, `Pamanīju: ${q.basedOn}`)}</Text>}
          <Text style={styles.question}>{q.question}</Text>
          <View style={styles.options}>
            {q.options.map((o, i) => (
              <Pressable
                key={o.label}
                onPress={() => answer.mutate({ id: q.id, i })}
                disabled={answer.isPending}
                accessibilityRole="button"
                hitSlop={{ top: 2, bottom: 2 }}
                style={({ pressed }) => [styles.option, pressed && { opacity: 0.8 }]}>
                <Text style={styles.optionText}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={type.caption}>{tr('Optional — feel free to leave it.', 'Nav obligāti — vari arī izlaist.')}</Text>
        </View>
      )}
      {q.aiGenerated && <AiReport kind="question" />}
    </Card>
  );
}

function SyncLine({ me, source }: { me: Me; source: Day['movement']['source'] }) {
  if (!source || source === 'manual') return null;
  const ago = me.devices.lastSyncAt ? tr(` · synced ${syncedAgo(me.devices.lastSyncAt)}`, ` · sinhronizēts ${syncedAgo(me.devices.lastSyncAt)}`) : '';
  return (
    <View style={styles.sync} testID="sync-line">
      <View style={[styles.dot, { backgroundColor: colors.accent }]} />
      <Text style={type.caption}>
        {tr(`Data from ${loc(SOURCE_LABEL[source])}`, `Dati no ${loc(SOURCE_LABEL[source])}`)}
        {me.devices.devices.length ? ` · ${me.devices.devices.join(', ')}` : ''}
        {ago}
      </Text>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2, paddingTop: 4 },
    date: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 18, color: colors.caption },

    // The rings sit straight on the screen background: no card around the main numbers.
    rings: { flexDirection: 'row', justifyContent: 'space-between', gap: RING_GAP, paddingTop: 2 },
    ringCol: { alignItems: 'center', gap: 10 },
    ringTap: { alignItems: 'center', gap: 10 },
    ringName: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20, color: colors.text2 },
    ringNameFocus: { color: colors.ink, fontFamily: fonts.bodyBold },
    ringValue: { fontFamily: fonts.light, fontSize: 27, lineHeight: 34, letterSpacing: -0.8, color: colors.ink },
    ringOf: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.text2 },
    ringAction: { alignSelf: 'stretch', height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, backgroundColor: colors.chip },
    ringActionText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
    food: { gap: 4 },
    foodHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 2 },
    steps: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.card, borderRadius: radius.card, padding: space.lg },
    stepsHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
    macros: { flexDirection: 'row', gap: 16, alignSelf: 'stretch', paddingTop: 10, paddingHorizontal: 2 },
    macro: { flex: 1, gap: 4 },
    macroLabel: { fontFamily: fonts.body, fontSize: 13, color: colors.text2 },
    macroLabelFocus: { fontFamily: fonts.bodyBold, color: colors.ink },
    macroValue: { fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 22, color: colors.ink, marginBottom: 4 },
    dot: { width: 8, height: 8, borderRadius: 4 },


    tip: { backgroundColor: colors.lime, borderRadius: radius.card, padding: space.card, gap: 10 },
    tipHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
    tipTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    tipTitleText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.onLime },
    toneLabel: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.limeDeep, textDecorationLine: 'underline' },
    tipBody: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: colors.onLime },
    tipActions: { flexDirection: 'row', gap: 8, paddingTop: 2, flexWrap: 'wrap' },
    chip: { height: 40, paddingHorizontal: 16, borderRadius: radius.chip, justifyContent: 'center' },
    chipPrimary: { backgroundColor: colors.onLime },
    chipSecondary: { borderWidth: 1.5, borderColor: colors.onLime },
    chipText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.onLime },
    accepted: { height: 40, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
    acceptedText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.onLime },
    tipFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -4, marginBottom: -8, marginRight: -10 },

    sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 2 },
    link: { minHeight: hit - 6, justifyContent: 'center', paddingLeft: 12 },
    list: { paddingVertical: 4, paddingHorizontal: space.lg },
    emptyMeals: { gap: 12 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8 },
    rowDivider: { height: 1, backgroundColor: colors.divider },
    rowIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
    rowTitle: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20, color: colors.ink },
    rowMeta: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.text2 },
    rowValue: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
    thumb: { width: 48, height: 48, borderRadius: 14 },
    thumbEmpty: { backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },

    more: { backgroundColor: colors.card, borderRadius: radius.card, paddingHorizontal: space.lg, paddingVertical: 4 },
    cardKicker: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.accentDeep },
    basedOn: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.text2 },
    question: { fontFamily: fonts.bodySemi, fontSize: 17, lineHeight: 24, color: colors.ink },
    reply: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    option: { height: 40, paddingHorizontal: 16, borderRadius: radius.chip, justifyContent: 'center', backgroundColor: colors.chip },
    optionText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },

    week: { fontFamily: fonts.body, fontSize: 13, color: colors.text2, textAlign: 'center' },
    sync: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingBottom: 8 },
  }),
);
