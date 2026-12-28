import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Meal, MealType } from '@/api';
import { useDay, useMe } from '@/api/hooks';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { IconButton } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { ProgressBar } from '@/components/ProgressBar';
import { ProCard, useSnooze } from '@/components/ProCard';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/States';
import { dayLabel, dayShort, formatNumber, grams, plural, timeOf } from '@/lib/format';
import { getLang, tr } from '@/lib/i18n';
import { useToday } from '@/lib/today';
import { addDays } from '@shared/dates';
import { MEAL_ORDER, itemsTotals, mealLabel } from '@shared/nutrition';
import { colors, fonts, radius, type, themed } from '@/theme';

/** "Kafija ar pienu" → "kafija ar pienu" when it follows another item (keeps acronyms). */
const lowerFirst = (s: string) => (/^[A-ZĀČĒĢĪĶĻŅŠŪŽ][a-zāčēģīķļņšūž]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

const TILE: Record<MealType, { bg: string; ink: string }> = themed(() => ({
  breakfast: { bg: colors.noticeSoft, ink: colors.notice },
  lunch: { bg: colors.moveSoft, ink: colors.moveDeep },
  snack: { bg: colors.fatTrack, ink: colors.fat },
  dinner: { bg: colors.sleepSoft, ink: colors.sleepDeep },
}));

/** Uzturs · dienas žurnāls (prototype: Food-Log.dc.html). */
export default function FoodLog() {
  const today = useToday();
  const [date, setDate] = useState(today);
  // Opened from today's numbers on Šodiena: show today, even if an earlier day was left open here.
  const { today: opened } = useLocalSearchParams<{ today?: string }>();
  const [seen, setSeen] = useState(opened);
  if (opened !== seen) {
    setSeen(opened);
    setDate(today);
  }
  const me = useMe();
  const day = useDay(date);
  const { snoozed, snooze } = useSnooze('recipes');
  const isToday = date === today;

  const header = (
    <View style={styles.header}>
      <Text style={type.h1} accessibilityRole="header">
        {tr('Food', 'Uzturs')}
      </Text>
      <View style={styles.dayNav}>
        <IconButton icon="chevronLeft" label={tr('Previous day', 'Iepriekšējā diena')} size={20} onPress={() => setDate(addDays(date, -1))} />
        <Text style={styles.dayLabel} testID="day-label">
          {dayLabel(date, today)}
        </Text>
        <IconButton
          icon="chevron"
          label={tr('Next day', 'Nākamā diena')}
          size={20}
          color={isToday ? colors.boxBorder : colors.ink}
          disabled={isToday}
          onPress={() => setDate(addDays(date, 1))}
        />
        <Avatar name={me.data?.profile.firstName || '?'} onPress={() => router.push('/me')} />
      </View>
    </View>
  );

  if (day.isPending) return <Screen>{header}<Loading /></Screen>;
  if (day.isError) return <ErrorState onRetry={() => day.refetch()} />;

  const { nutrition, meals } = day.data;
  const byType = new Map<MealType, Meal[]>();
  meals.forEach((m) => byType.set(m.type, [...(byType.get(m.type) ?? []), m]));
  const macros = [
    { label: tr('Protein', 'Olbaltumv.'), p: nutrition.proteinG, color: colors.protein, track: colors.proteinTrack },
    { label: tr('Carbs', 'Ogļhidr.'), p: nutrition.carbsG, color: colors.carbs, track: colors.carbsTrack },
    { label: tr('Fat', 'Tauki'), p: nutrition.fatG, color: colors.fat, track: colors.fatTrack },
    { label: tr('Fibre', 'Šķiedrv.'), p: nutrition.fibreG, color: colors.fibre, track: colors.fibreTrack },
  ];
  const calcium = nutrition.calciumMg;
  // Recipes are offered where the question "what next?" comes up: above the meals, or below them after "Not now".
  const offerRecipes = isToday && me.data?.plan === 'free' && !day.data.care.active && snoozed !== null;
  const protein = nutrition.proteinG;
  const toGo = Math.round(protein.target - protein.value);
  const recipeOffer = (
    <ProCard
      testID="recipe-offer"
      kicker={tr('Recipes for your goal', 'Receptes tavam mērķim')}
      title={
        toGo >= 10 && protein.value >= 1
          ? tr(`${Math.round(protein.value)} g protein so far. What to cook for the other ${toGo} g?`, `Olbaltumvielas ${Math.round(protein.value)} g jau ir. Ko pagatavot atlikušajiem ${toGo} g?`)
          : tr('What to cook next?', 'Ko pagatavot tālāk?')
      }
      cta={tr('Get recipes that fit today', 'Receptes, kas der šodienai')}
      href="/nutrition/recipes"
      onDismiss={snoozed ? undefined : snooze}
      label={tr('Recipes for your goal, Pro', 'Receptes tavam mērķim, Pro')}
    />
  );

  return (
    <Screen refreshing={day.isRefetching} onRefresh={() => day.refetch()} testID="food-log">
      {header}
      <Card style={styles.summary}>
        <View style={styles.summaryTop}>
          <Text testID="log-kcal">
            <Text style={styles.kcal}>{formatNumber(nutrition.kcal.value)}</Text>
            <Text style={styles.kcalTarget}> / {formatNumber(nutrition.kcal.target)} kcal</Text>
          </Text>
          <Pressable onPress={() => router.push('/nutrition/trends')} accessibilityRole="link" hitSlop={8} style={{ paddingVertical: 10, paddingLeft: 12 }}>
            <Text style={type.link}>{tr('Trends', 'Tendences')}</Text>
          </Pressable>
        </View>
        <ProgressBar progress={nutrition.kcal.value / nutrition.kcal.target} color={colors.kcal} trackColor={colors.kcalTrack} />
        <View style={styles.macros}>
          {macros.map((m) => (
            <View key={m.label} style={{ flex: 1, gap: 5 }}>
              <Text style={styles.macroLabel}>{m.label}</Text>
              <ProgressBar progress={m.p.value / m.p.target} color={m.color} trackColor={m.track} />
              <Text style={styles.macroValue}>
                {grams(Math.round(m.p.value))}/{m.p.target} g
              </Text>
            </View>
          ))}
        </View>
        <View style={styles.calcium} accessible accessibilityLabel={tr(`Calcium, approximate: ${formatNumber(calcium.value)} of ${formatNumber(calcium.target)} milligrams`, `Kalcijs, aptuveni: ${formatNumber(calcium.value)} no ${formatNumber(calcium.target)} miligramiem`)} testID="log-calcium">
          <Text style={styles.macroLabel}>{tr('Calcium · approx.', 'Kalcijs · aptuveni')}</Text>
          <View style={{ flex: 1 }}>
            <ProgressBar progress={calcium.value / calcium.target} color={colors.calcium} trackColor={colors.calciumTrack} />
          </View>
          <Text style={styles.macroValue}>
            {formatNumber(calcium.value)}/{formatNumber(calcium.target)} mg
          </Text>
        </View>
      </Card>

      {isToday ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label={tr('Photo', 'Foto')} icon="camera" onPress={() => router.push('/nutrition/camera')} style={{ flex: 1 }} size="md" />
          <Button label={tr('Other ways', 'Citādi')} icon="text" variant="light" onPress={() => router.push('/food-add')} style={{ flex: 1 }} size="md" />
        </View>
      ) : (
        <Button
          label={tr(`Add food · ${dayShort(date, today)}`, `Pievienot ēdienu · ${dayShort(date, today)}`)}
          icon="plus"
          variant="light"
          size="md"
          onPress={() => router.push({ pathname: '/food-add', params: { date } })}
          testID="add-past-day"
        />
      )}

      {offerRecipes && !snoozed && recipeOffer}

      {MEAL_ORDER.map((t) => {
        const list = byType.get(t);
        if (list?.length) return <MealCard key={t} type={t} meals={list} date={date} />;
        if (t === 'snack') return null;
        return <EmptyMeal key={t} type={t} date={date} isToday={isToday} />;
      })}

      {offerRecipes && snoozed && recipeOffer}

      {isToday && me.data?.plan === 'pro' && (
        <Card style={styles.recipes} onPress={() => router.push('/nutrition/recipes')} accessibilityLabel={tr('Recipes for your goal', 'Receptes tavam mērķim')}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.section}>{tr('Recipes for your goal', 'Receptes tavam mērķim')}</Text>
            <Text style={type.secondary}>{tr('Ideas for your next meal, based on what would still be useful today', 'Idejas nākamajai maltītei pēc tā, kas šodien vēl noderētu')}</Text>
          </View>
          <Icon name="chevron" color={colors.caption} size={20} />
        </Card>
      )}
    </Screen>
  );
}

function MealCard({ type: t, meals, date }: { type: MealType; meals: Meal[]; date: string }) {
  const items = meals.flatMap((m) => m.items);
  const totals = itemsTotals(items);
  const photo = meals.find((m) => m.photoUrl)?.photoUrl;
  const first = meals[0];
  const meta = [
    timeOf(first.eatenAt),
    tr(`${Math.round(totals.proteinG)} g protein`, `${Math.round(totals.proteinG)} g olbaltumvielu`),
    meals.some((m) => m.source === 'photo')
      ? tr('from a photo', 'no foto')
      : items.length > 2
        ? `${items.length} ${plural(items.length, tr('item', 'ieraksts'), tr('items', 'ieraksti'))}`
        : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card
      style={styles.meal}
      onPress={() => router.push({ pathname: '/meal/[id]', params: { id: first.id, date } })}
      accessibilityLabel={`${mealLabel(t, getLang())}, ${totals.kcal} kcal`}>
      <View style={styles.mealHead}>
        <Text style={type.section}>{mealLabel(t, getLang())}</Text>
        <Text style={styles.mealKcal}>{formatNumber(totals.kcal)} kcal</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        {photo && !photo.startsWith('data:') ? (
          <Image source={{ uri: photo }} style={styles.tile} accessibilityLabel={tr('Meal photo', 'Maltītes foto')} />
        ) : (
          <View style={[styles.tile, { backgroundColor: TILE[t].bg }]}>
            <Icon name="nutrition" color={TILE[t].ink} size={28} />
          </View>
        )}
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.items} numberOfLines={2}>
            {items.map((i, k) => (k === 0 ? i.name : lowerFirst(i.name))).join(', ')}
          </Text>
          <Text style={styles.meta}>{meta}</Text>
        </View>
      </View>
    </Card>
  );
}

function EmptyMeal({ type: t, date, isToday }: { type: MealType; date: string; isToday: boolean }) {
  return (
    <View style={styles.empty}>
      <View>
        <Text style={type.section}>{mealLabel(t, getLang())}</Text>
        <Text style={type.secondary}>{isToday ? tr('Nothing added yet', 'Vēl nav pievienotas') : tr('Nothing added', 'Nav pievienotas')}</Text>
      </View>
      <Pressable
        onPress={() => router.push({ pathname: '/food-add', params: isToday ? { meal: t } : { meal: t, date } })}
        accessibilityRole="button"
        accessibilityLabel={tr(`Add: ${mealLabel(t, getLang())}`, `Pievienot: ${mealLabel(t, getLang())}`)}
        style={styles.emptyAdd}>
        <Icon name="plus" color={colors.accentText} />
      </Pressable>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  calcium: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dayNav: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  dayLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink, minWidth: 52, textAlign: 'center' },
  summary: { paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  summaryTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  kcal: { fontFamily: fonts.light, fontSize: 44, lineHeight: 50, color: colors.ink, letterSpacing: -1.8 },
  kcalTarget: { fontFamily: fonts.body, fontSize: 15, color: colors.text2 },
  macros: { flexDirection: 'row', gap: 8 },
  macroLabel: { fontFamily: fonts.body, fontSize: 12, color: colors.text2 },
  macroValue: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.ink },
  meal: { paddingVertical: 16, paddingHorizontal: 18, gap: 12 },
  mealHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  mealKcal: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  tile: { width: 64, height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  items: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 20, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 13, color: colors.caption },
  empty: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.inputBorder,
    borderRadius: radius.card,
    paddingVertical: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recipes: { paddingVertical: 16, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  emptyAdd: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
}));
