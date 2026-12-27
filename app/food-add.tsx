import { keepPreviousData, useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import type { TextInput as TextInputRef } from 'react-native';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, type CreateMealRequest, type FoodItemDraft, type Meal, type MealType } from '@/api';
import { invalidateDay, keys, useFavourites } from '@/api/hooks';
import { Button } from '@/components/Button';
import { Segmented } from '@/components/Controls';
import { Icon } from '@/components/Icon';
import { Sheet, useKeyboardOpen } from '@/components/Sheet';
import { confirmLogged } from '@/components/Toast';
import { dayShort, formatNumber, plural } from '@/lib/format';
import { getLang, tr } from '@/lib/i18n';
import { useMealDraft } from '@/lib/mealDraft';
import { useToday } from '@/lib/today';
import { PARSE_TEXT_MAX } from '@shared/api';
import { addDays } from '@shared/dates';
import { groupByMeal, itemsTotals, MEAL_ORDER, mealLabel, mealTimeOn, mealTypeForTime, scale } from '@shared/nutrition';
import { colors, fonts, type, themed } from '@/theme';

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const toItem = (i: Pick<FoodItemDraft, 'name' | 'grams' | 'per100g' | 'portionLabel'>) => ({ name: i.name, grams: i.grams, per100g: i.per100g, portionLabel: i.portionLabel ?? null });

/** After a meal is saved the picker moves on, so breakfast, lunch and dinner can be written one after another. */
const NEXT_MEAL: Record<MealType, MealType> = { breakfast: 'lunch', lunch: 'dinner', snack: 'dinner', dinner: 'dinner' };
const isMealType = (v: unknown): v is MealType => typeof v === 'string' && (MEAL_ORDER as string[]).includes(v);
/** How far back the day chips go: today and the six days before. */
const DAYS_BACK = 6;
type Drafts = Record<MealType, string>;
const NO_DRAFTS: Drafts = { breakfast: '', lunch: '', snack: '', dinner: '' };

/**
 * Pievienot citādi (prototype: Food-Add.dc.html). `?mode=append` adds to the photo result instead of saving.
 * The text is a list: several foods at once, separated by commas or new lines. Each recognised
 * food is a row that can be taken out before saving; amounts are changed on the result screen.
 * A whole day can be written at once, in the evening: when the text names the meals
 * ("Breakfast: … Lunch: …") the rows are shown under those meals and each is saved as its own meal.
 * Otherwise the meal is the one picked at the top (`?meal=`, else the one that fits the clock).
 * "Whole day" shows one box per meal instead, so a day can be filled in without typing meal names.
 * The day chips at the top (`?date=`, else today) let a missed earlier day be written down; its
 * meals are saved at their usual hours on that day.
 * The sheet stays open after saving: what was added is listed with an undo and a star (favourite),
 * the text is cleared and the picker moves to the next meal; "Done" closes it.
 */
export default function FoodAdd() {
  const params = useLocalSearchParams<{ mode?: string; meal?: string; date?: string; resume?: string }>();
  // Back from the result screen: the text is there again, as it was left.
  const [resumed] = useState(() => (params.resume ? useMealDraft.getState().typed : null));
  const keyboard = useKeyboardOpen();
  const append = params.mode === 'append';
  const today = useToday();
  const earliest = addDays(today, -DAYS_BACK);
  // The day the sheet was opened for (from Uzturs) keeps its own chip, even when it is older than the row.
  const [opened] = useState(() => (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) && params.date < today ? params.date : null));
  const [day, setDay] = useState(opened ?? today);
  const date = day > today ? today : day;
  const chips = Array.from({ length: DAYS_BACK + 1 }, (_, n) => addDays(today, -n));
  // First, so the chosen day is in sight.
  if (opened && opened < earliest) chips.unshift(opened);
  const isPast = date < today;
  // An earlier day is usually filled in all at once; today one meal at a time.
  const [mode, setMode] = useState<'meal' | 'day'>(isPast && !isMealType(params.meal) ? 'day' : 'meal');
  const dayMode = !append && mode === 'day';
  const [meal, setMeal] = useState<MealType>(isMealType(params.meal) ? params.meal : isPast ? 'breakfast' : mealTypeForTime(new Date()));
  // A meal the user chose stays chosen when the day changes.
  const [picked, setPicked] = useState(isMealType(params.meal));
  const pickMeal = (m: MealType) => {
    setPicked(true);
    setMeal(m);
  };
  // Whole day: which box has the cursor, so it is highlighted even while empty.
  const [focused, setFocused] = useState<MealType | null>(null);
  const input = useRef<TextInputRef>(null);
  // Meals added while the sheet is open, newest last.
  const [added, setAdded] = useState<Meal[]>([]);
  const qc = useQueryClient();
  const addItems = useMealDraft((s) => s.addItems);
  const startItems = useMealDraft((s) => s.startItems);
  const favs = useFavourites();
  const [q, setQ] = useState(resumed?.text ?? '');
  // Whole day: one box per meal.
  const [drafts, setDrafts] = useState<Drafts>(NO_DRAFTS);
  // What is parsed: the one text, or each meal's box with its meal.
  const live: { meal: MealType | null; text: string }[] = dayMode
    ? MEAL_ORDER.map((m) => ({ meal: m, text: drafts[m].trim() })).filter((p) => p.text)
    : q.trim()
      ? [{ meal: null, text: q.trim() }]
      : [];
  const liveKey = JSON.stringify(live);
  const debouncedKey = useDebounced(liveKey, 700);
  const parts: { meal: MealType | null; text: string }[] = JSON.parse(debouncedKey);
  const text = debouncedKey === '[]' ? '' : debouncedKey;
  const parsed = useQueries({
    queries: parts.map((p) => ({
      queryKey: ['parse', p.text],
      queryFn: () => api.parseText(p.text),
      enabled: p.text.length >= 2,
      staleTime: Infinity,
      // While the list grows, the rows found so far stay on screen instead of flashing a spinner.
      placeholderData: keepPreviousData,
    })),
  });
  // A box belongs to its meal, whatever the words in it say.
  const all: FoodItemDraft[] = parts.flatMap((p, n) => (p.text.length >= 2 ? (parsed[n]?.data?.items ?? []).map((i) => (p.meal ? { ...i, meal: p.meal } : i)) : []));
  // Rows the user took out, remembered per parsed text: a new parse starts with everything in.
  const [removed, setRemoved] = useState<{ text: string; idx: number[] }>(resumed?.removed ?? { text: '', idx: [] });
  const hidden = removed.text === text ? removed.idx : [];
  const items = all.filter((_, k) => !hidden.includes(k));
  const total = itemsTotals(items).kcal;
  // The words on screen are newer than the rows (still typing, or the answer is on its way).
  const pending = parts.some((p) => p.text.length >= 2) && (parsed.some((r) => r.isFetching) || liveKey !== debouncedKey);
  // Meals the user named, or wrote in that meal's box. Foods before the first name belong to the meal that fits the clock.
  const named = !append && (dayMode || items.some((i) => i.meal));
  const rows = all.map((item, k) => ({ item, k, meal: item.meal })).filter((r) => !hidden.includes(r.k));
  const groups = named ? groupByMeal(rows, mealTypeForTime(new Date())) : [];
  // Meals already saved from this text, so that trying again after a failure adds only the rest.
  const saved = useRef<{ text: string; types: MealType[] }>({ text: '', types: [] });

  /** A meal is in: list it, clear the text and get ready for the next meal. */
  const done = (meals: Meal[]) => {
    confirmLogged(
      meals.length === 1
        ? tr(`${mealLabel(meals[0]!.type, 'en')} added`, `Pierakstīts: ${mealLabel(meals[0]!.type, 'lv').toLowerCase()}`)
        : tr(`${meals.length} meals added`, `Pievienotas ${meals.length} maltītes`),
    );
    invalidateDay(qc, date);
    setAdded((a) => [...a, ...meals]);
    setQ('');
    setDrafts(NO_DRAFTS);
    const last = meals[meals.length - 1]!.type;
    setMeal(NEXT_MEAL[last]);
  };

  const log = useMutation({
    mutationFn: (req: Pick<CreateMealRequest, 'items' | 'source'>) =>
      api.createMeal({ ...req, date, type: meal, eatenAt: mealTimeOn(meal, date, new Date()).toISOString() }),
    onSuccess: (m) => done([m]),
  });
  const undo = useMutation({
    mutationFn: (id: string) => api.deleteMeal(id),
    onSuccess: (_, id) => {
      setAdded((a) => a.filter((m) => m.id !== id));
      invalidateDay(qc, date);
    },
  });
  const star = useMutation({
    mutationFn: (m: Meal) => api.createFavourite({ name: m.items.map((i) => i.name).join(', '), items: m.items.map(toItem) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.favourites }),
  });
  const [starred, setStarred] = useState<string[]>([]);

  const logDay = useMutation({
    mutationFn: async () => {
      const now = new Date();
      if (saved.current.text !== date + text) saved.current = { text: date + text, types: [] };
      const out: Meal[] = [];
      for (const g of groups) {
        if (saved.current.types.includes(g.type)) continue;
        out.push(await api.createMeal({ date, type: g.type, eatenAt: mealTimeOn(g.type, date, now).toISOString(), source: 'text', items: g.items.map((r) => toItem(r.item)) }));
        saved.current.types.push(g.type);
      }
      return out;
    },
    onSuccess: (meals) => {
      // All in: the same words written again (after an undo) are a new meal.
      saved.current = { text: '', types: [] };
      if (meals.length) done(meals);
    },
    // Some of the meals may be in already: show them behind the sheet.
    onError: () => invalidateDay(qc, date),
  });
  const saving = log.isPending || logDay.isPending;
  const hasText = parts.some((p) => p.text.length >= 2);
  // On an earlier day the main button says which day, so nothing lands on the wrong one.
  const onDay = isPast ? ` · ${dayShort(date, today)}` : '';

  /** One recognised food, with a cross to take it out. */
  const foodRow = ({ item: i, k }: { item: FoodItemDraft; k: number }) => (
    <View key={k} style={[styles.previewRow, styles.previewBorder]}>
      <Text style={styles.previewName}>
        {i.name}
        {i.portionLabel ? ` · ${i.portionLabel}` : ` · ${formatNumber(i.grams)} g`}
      </Text>
      <Text style={styles.previewKcal}>{formatNumber(scale(i.per100g, i.grams).kcal)} kcal</Text>
      <Pressable
        onPress={() => setRemoved({ text, idx: [...hidden, k] })}
        accessibilityRole="button"
        accessibilityLabel={tr(`Remove: ${i.name}`, `Noņemt: ${i.name}`)}
        style={styles.previewRemove}>
        <Icon name="close" color={colors.caption} size={16} />
      </Pressable>
    </View>
  );

  /** Whole day: what was understood from one box, right under it. */
  const boxPreview = (t: MealType) => {
    const part = parts.find((p) => p.meal === t);
    if (!drafts[t].trim() || !part || part.text.length < 2) return null;
    const mine = rows.filter((r) => r.meal === t);
    const found = parsed[parts.indexOf(part)]?.data?.items.length ?? 0;
    return (
      <View style={styles.preview} testID={`food-rows-${t}`}>
        {mine.length > 0 ? (
          mine.map(foodRow)
        ) : pending ? (
          <View style={styles.previewRow}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <View style={styles.previewRow}>
            <Text style={type.secondary}>
              {found ? tr('Everything removed — add to the list.', 'Viss noņemts — papildini sarakstu.') : tr("I didn't recognise that — try other words.", 'Neatpazinu — pamēģini citiem vārdiem.')}
            </Text>
          </View>
        )}
      </View>
    );
  };

  /** Switching keeps what was written: the one text goes into its meal's box, and back. */
  const switchMode = (m: 'meal' | 'day') => {
    if (m === mode) return;
    if (m === 'day' && q.trim()) {
      setDrafts((d) => ({ ...d, [meal]: d[meal] ? `${d[meal]}, ${q.trim()}` : q.trim() }));
      setQ('');
    }
    if (m === 'meal') {
      const filled = MEAL_ORDER.filter((t) => drafts[t].trim());
      if (filled.length === 1) {
        setMeal(filled[0]!);
        setQ(drafts[filled[0]!].trim());
      } else if (filled.length > 1) {
        setQ(filled.map((t) => `${mealLabel(t, getLang())}: ${drafts[t].trim()}`).join('\n'));
      }
      setDrafts(NO_DRAFTS);
    }
    setMode(m);
  };

  const addParsed = () => {
    if (append) {
      addItems(items);
      router.back();
      return;
    }
    if (named) logDay.mutate();
    else log.mutate({ source: 'text', items: items.map(toItem) });
  };

  /** Open the same list on the result screen, where every amount has a slider. */
  const adjust = () => {
    Keyboard.dismiss();
    startItems(items, 'text');
    useMealDraft.getState().setType(groups.length === 1 ? groups[0]!.type : meal);
    useMealDraft.getState().setDate(date);
    useMealDraft.getState().setTyped({ text: q, meal, date, removed });
    router.back();
    router.push('/nutrition/result');
  };

  const footer = (items.length > 0 || added.length > 0 || log.isError || logDay.isError) && (
    <View style={{ gap: 8 }}>
      {/* Pinned with the button: at the end of the list the keyboard would hide it. */}
      {items.length > 0 && !dayMode && (
        <View style={styles.summaryRow}>
          <View style={{ flex: 1 }}>
            <Text style={type.secondary}>
              {items.length} {plural(items.length, tr('food', 'produkts'), tr('foods', 'produkti'))}
              {groups.length > 1 ? ` · ${groups.length} ${tr('meals', 'maltītes')}` : ''} · {formatNumber(total)} kcal
            </Text>
            {/* The keyboard covers the list itself: say here what was understood. */}
            {keyboard && (
              <Text style={type.caption} numberOfLines={1}>
                {items.map((i) => i.name).join(' · ')}
              </Text>
            )}
          </View>
          {pending ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            !append &&
            groups.length <= 1 && (
              <Pressable onPress={adjust} disabled={saving} accessibilityRole="button" style={styles.adjust} testID="adjust-parsed">
                <Text style={type.link}>{tr('Adjust amounts', 'Mainīt daudzumus')}</Text>
              </Pressable>
            )
          )}
        </View>
      )}
      {items.length > 0 && (
        <Button
          label={
            append
              ? tr(`Add ${formatNumber(total)} kcal to the meal`, `Pievienot ${formatNumber(total)} kcal maltītei`)
              : (groups.length > 1
                ? tr(`Add ${groups.length} meals · ${formatNumber(total)} kcal`, `Pievienot ${groups.length} maltītes · ${formatNumber(total)} kcal`)
                : named && groups.length === 1
                  ? tr(`Add to ${mealLabel(groups[0]!.type, 'en').toLowerCase()} · ${formatNumber(total)} kcal`, `Pievienot: ${mealLabel(groups[0]!.type, 'lv').toLowerCase()} · ${formatNumber(total)} kcal`)
                  : tr(`Add to ${mealLabel(meal, 'en').toLowerCase()} · ${formatNumber(total)} kcal`, `Pievienot: ${mealLabel(meal, 'lv').toLowerCase()} · ${formatNumber(total)} kcal`)) + onDay
          }
          size="md"
          onPress={addParsed}
          loading={saving}
          disabled={pending}
          testID="add-parsed"
        />
      )}
      {(log.isError || logDay.isError) && <Text style={styles.error}>{tr("Couldn't save. Please try again.", 'Neizdevās saglabāt. Mēģini vēlreiz.')}</Text>}
      {added.length > 0 && items.length === 0 && (
        <Button label={tr('Done', 'Gatavs')} size="md" onPress={() => router.back()} testID="food-done" />
      )}
    </View>
  );

  return (
    <Sheet footer={footer || undefined} title={append ? tr('Add a food', 'Pievienot produktu') : tr('Add food', 'Pievienot ēdienu')} scroll>
      {added.length > 0 && (
        <View style={styles.added} testID="food-added">
          {added.map((m) => (
            <View key={m.id} style={styles.addedRow}>
              <Icon name="check" color={colors.accentText} size={18} strokeWidth={2.4} />
              <Text style={styles.addedText} numberOfLines={1}>
                {mealLabel(m.type, getLang())}
                {m.date !== today ? ` · ${dayShort(m.date, today)}` : ''} · {formatNumber(m.totals.kcal)} kcal
              </Text>
              <Pressable
                onPress={() => {
                  if (starred.includes(m.id)) return;
                  setStarred((s) => [...s, m.id]);
                  star.mutate(m);
                }}
                accessibilityRole="button"
                accessibilityLabel={tr('Save as a favourite', 'Saglabāt kā iecienīto')}
                aria-checked={starred.includes(m.id)}
                style={styles.addedIcon}>
                <Icon name={starred.includes(m.id) ? 'check' : 'star'} color={colors.accentText} size={18} />
              </Pressable>
              <Pressable
                onPress={() => undo.mutate(m.id)}
                disabled={undo.isPending}
                accessibilityRole="button"
                accessibilityLabel={tr(`Undo: ${mealLabel(m.type, 'en')}`, `Atsaukt: ${mealLabel(m.type, 'lv')}`)}
                style={styles.undo}>
                <Text style={type.link}>{tr('Undo', 'Atsaukt')}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {!append && (
        <View style={{ gap: 10 }}>
          <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days} accessibilityRole="radiogroup" accessibilityLabel={tr('Day', 'Diena')} testID="food-days">
            {chips.map((d) => {
              const on = d === date;
              return (
                <Pressable
                  key={d}
                  onPress={() => {
                    if (d === date) return;
                    setDay(d);
                    // Catching up on a missed day starts at breakfast, today at the meal that fits the clock, unless a meal was chosen.
                    if (!picked) setMeal(d < today ? 'breakfast' : mealTypeForTime(new Date()));
                  }}
                  accessibilityRole="radio"
                  aria-checked={on}
                  style={[styles.day, on && styles.dayOn]}
                  testID={`food-day-${d}`}>
                  <Text style={[styles.dayText, on && styles.dayTextOn]}>{dayShort(d, today)}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Segmented
            options={[
              { value: 'meal' as const, label: tr('One meal', 'Viena maltīte') },
              { value: 'day' as const, label: tr('Whole day', 'Visa diena') },
            ]}
            value={mode}
            onChange={switchMode}
          />
        </View>
      )}

      <View style={{ gap: 8 }}>
        {!append && !dayMode && !named && (
          <View style={{ gap: 8 }}>
            <Text style={styles.label}>{added.length ? tr('Next meal', 'Nākamā maltīte') : tr('Which meal?', 'Kura maltīte?')}</Text>
            <Segmented options={MEAL_ORDER.map((t) => ({ value: t, label: mealLabel(t, getLang()) }))} value={meal} onChange={pickMeal} />
          </View>
        )}
        {dayMode ? (
          <View style={{ gap: 12 }} testID="food-day-boxes">
            <Text style={type.secondary}>{tr('Fill in what you remember — empty meals are skipped.', 'Ieraksti, ko atceries, — tukšās maltītes tiek izlaistas.')}</Text>
            {MEAL_ORDER.map((t, n) => (
              <View key={t} style={{ gap: 6 }}>
                <Text style={styles.label} nativeID={`food-q-${t}`}>
                  {mealLabel(t, getLang())}
                </Text>
                <TextInput
                  value={drafts[t]}
                  onChangeText={(v) => setDrafts((d) => ({ ...d, [t]: v }))}
                  placeholder={MEAL_EXAMPLE[t][getLang()]}
                  placeholderTextColor={colors.muted}
                  style={[styles.input, styles.boxInput, !drafts[t] && focused !== t && styles.boxEmpty]}
                  onFocus={() => setFocused(t)}
                  onBlur={() => setFocused((f) => (f === t ? null : f))}
                  accessibilityLabelledBy={`food-q-${t}`}
                  accessibilityLabel={mealLabel(t, getLang())}
                  autoFocus={n === 0}
                  multiline
                  scrollEnabled
                  maxLength={PARSE_TEXT_MAX}
                  textAlignVertical="top"
                  autoCapitalize="none"
                  testID={`food-text-${t}`}
                />
                {boxPreview(t)}
              </View>
            ))}
          </View>
        ) : (
          <>
            <Text style={styles.label} nativeID="food-q">
              {append || named ? tr('Write what you ate', 'Uzraksti, ko ēdi') : tr(`What did you have for ${mealLabel(meal, 'en').toLowerCase()}?`, `Ko ēdi ${MEAL_LOC[meal]}?`)}
            </Text>
            <TextInput
              ref={input}
              value={q}
              onChangeText={setQ}
              placeholder={tr('For example: 2 eggs, 2 slices of bacon, cucumber, cocoa', 'Piemēram: 2 olas, 2 bekona šķēles, gurķis, kakao')}
              placeholderTextColor={colors.muted}
              style={styles.input}
              accessibilityLabelledBy="food-q"
              accessibilityLabel={tr('Write what you ate', 'Uzraksti, ko ēdi')}
              autoFocus
              multiline
              scrollEnabled
              maxLength={PARSE_TEXT_MAX}
              textAlignVertical="top"
              autoCapitalize="none"
              testID="food-text"
            />
            {!q && (
              <Text style={type.secondary}>
                {tr('Write everything at once — separate the foods with a comma or a new line.', 'Raksti visu uzreiz — vairākus produktus atdali ar komatu vai jaunu rindu.')}
              </Text>
            )}
          </>
        )}
        {hasText && !dayMode && (
          <View style={styles.preview}>
            {all.length === 0 && pending ? (
              <View style={styles.previewRow}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : all.length === 0 ? (
              <View style={styles.previewRow}>
                <Text style={type.secondary}>{tr("I didn't recognise that — try other words.", 'Neatpazinu — pamēģini citiem vārdiem.')}</Text>
              </View>
            ) : (
              (named ? groups : [{ type: null, items: rows }]).map((g) => (
                <View key={g.type ?? 'all'}>
                  {g.type && (
                    <View style={styles.groupRow}>
                      <Text style={styles.groupTitle}>{mealLabel(g.type, getLang())}</Text>
                      <Text style={styles.groupTitle}>{formatNumber(itemsTotals(g.items.map((r) => r.item)).kcal)} kcal</Text>
                    </View>
                  )}
                  {g.items.map(foodRow)}
                </View>
              ))
            )}
            {all.length > 0 && items.length === 0 && (
              <View style={styles.previewRow}>
                {pending ? (
                  <ActivityIndicator color={colors.accent} />
                ) : (
                  <Text style={type.secondary}>{tr('Everything removed — add to the list.', 'Viss noņemts — papildini sarakstu.')}</Text>
                )}
              </View>
            )}
          </View>
        )}
      </View>

      {!append && !isPast && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            onPress={() => router.replace('/nutrition/camera')}
            accessibilityRole="button"
            testID="food-add-photo"
            style={({ pressed }) => [styles.barcode, pressed && { opacity: 0.85 }]}>
            <Icon name="camera" color={colors.ink} size={24} />
            <View style={{ flex: 1 }}>
              <Text style={styles.barcodeTitle}>{tr('Photo', 'Foto')}</Text>
              <Text style={type.caption}>{tr('Of your plate', 'No šķīvja')}</Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.replace('/nutrition/camera?mode=barcode')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.barcode, pressed && { opacity: 0.85 }]}>
            <Icon name="barcode" color={colors.ink} size={24} />
            <View style={{ flex: 1 }}>
              <Text style={styles.barcodeTitle}>{tr('Barcode', 'Svītrkods')}</Text>
              <Text style={type.caption}>{tr('Packaged foods', 'Iepakotiem')}</Text>
            </View>
          </Pressable>
        </View>
      )}

      {!append && (
        <View style={{ gap: 4 }}>
          <Text style={[styles.label, { paddingBottom: 4 }]}>{tr('Favourites', 'Iecienītākie')}</Text>
          {favs.data?.length === 0 && (
            <Text style={type.secondary}>
              {tr(
                'Meals you eat often, added in one tap. After adding a meal, tap the star next to it and it will appear here.',
                'Maltītes, ko ēd bieži, — pievienojamas ar vienu pieskārienu. Pēc maltītes pievienošanas pieskaries zvaigznītei blakus tai, un tā parādīsies šeit.',
              )}
            </Text>
          )}
          {favs.data?.map((f) => (
            <Pressable
              key={f.id}
              onPress={() => log.mutate({ source: 'favourite', items: f.items })}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={tr(`Add to ${mealLabel(meal, 'en').toLowerCase()}: ${f.name}`, `Pievienot (${mealLabel(meal, 'lv').toLowerCase()}): ${f.name}`)}
              style={({ pressed }) => [styles.fav, pressed && { opacity: 0.7 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.favName} numberOfLines={2}>
                  {f.name}
                </Text>
                <Text style={type.secondary}>
                  {formatNumber(f.totals.kcal)} kcal · {Math.round(f.totals.proteinG)} {tr('g protein', 'g olb.')}
                </Text>
              </View>
              <View style={styles.favAdd}>
                <Icon name="plus" color={colors.accentText} size={20} />
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  label: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  input: {
    minHeight: 52,
    maxHeight: 132,
    paddingTop: 14,
    paddingBottom: 14,
    lineHeight: 22,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  preview: { borderRadius: 16, backgroundColor: colors.bg, paddingVertical: 4, paddingHorizontal: 14 },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, gap: 8 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 },
  adjust: { minHeight: 44, justifyContent: 'center' },
  groupRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', minHeight: 36, paddingBottom: 4, marginRight: 30 },
  groupTitle: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.caption },
  previewBorder: { borderBottomWidth: 1, borderBottomColor: colors.navBorder },
  previewName: { fontFamily: fonts.body, fontSize: 15, color: colors.ink, flex: 1 },
  previewRemove: { width: 44, height: 44, marginRight: -14, alignItems: 'center', justifyContent: 'center' },
  previewKcal: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  barcode: { flex: 1, minHeight: 64, borderRadius: 18, backgroundColor: colors.chip, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  barcodeTitle: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  fav: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderBottomColor: colors.divider },
  favName: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  favAdd: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  error: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentDeep },
  added: { borderRadius: 16, backgroundColor: colors.accentSoft, paddingLeft: 14, paddingVertical: 2 },
  addedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  addedText: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  addedIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  undo: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  days: { gap: 8, paddingRight: 8 },
  day: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  dayOn: { backgroundColor: colors.ink },
  dayText: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  dayTextOn: { color: colors.onInk },
  boxInput: { minHeight: 48, paddingTop: 12, paddingBottom: 12 },
  boxEmpty: { borderColor: colors.inputBorder, borderWidth: 1 },
}));

/** A light example per box, so each one reads as that meal. */
const MEAL_EXAMPLE: Record<MealType, { en: string; lv: string }> = {
  breakfast: { en: 'e.g. porridge, coffee with milk', lv: 'piem., auzu putra, kafija ar pienu' },
  lunch: { en: 'e.g. chicken soup, bread', lv: 'piem., vistas zupa, maize' },
  snack: { en: 'e.g. apple, yoghurt', lv: 'piem., ābols, jogurts' },
  dinner: { en: 'e.g. salmon, potatoes, salad', lv: 'piem., lasis, kartupeļi, salāti' },
};

/** "Ko ēdi brokastīs?": the meal in the locative. */
const MEAL_LOC: Record<MealType, string> = { breakfast: 'brokastīs', lunch: 'pusdienās', snack: 'uzkodās', dinner: 'vakariņās' };
