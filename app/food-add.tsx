import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import type { TextInput as TextInputRef } from 'react-native';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, type CreateMealRequest, type FoodItemDraft, type Meal, type MealType } from '@/api';
import { invalidateDay, keys, useFavourites } from '@/api/hooks';
import { Button } from '@/components/Button';
import { Segmented } from '@/components/Controls';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { confirmLogged } from '@/components/Toast';
import { formatNumber, plural } from '@/lib/format';
import { getLang, tr } from '@/lib/i18n';
import { useMealDraft } from '@/lib/mealDraft';
import { useToday } from '@/lib/today';
import { PARSE_TEXT_MAX } from '@shared/api';
import { groupByMeal, itemsTotals, MEAL_ORDER, mealLabel, mealTimeFor, mealTypeForTime, scale } from '@shared/nutrition';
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

/**
 * Pievienot citādi (prototype: Food-Add.dc.html). `?mode=append` adds to the photo result instead of saving.
 * The text is a list: several foods at once, separated by commas or new lines. Each recognised
 * food is a row that can be taken out before saving; amounts are changed on the result screen.
 * A whole day can be written at once, in the evening: when the text names the meals
 * ("Breakfast: … Lunch: …") the rows are shown under those meals and each is saved as its own meal.
 * Otherwise the meal is the one picked at the top (`?meal=`, else the one that fits the clock).
 * The sheet stays open after saving: what was added is listed with an undo and a star (favourite),
 * the text is cleared and the picker moves to the next meal; "Done" closes it.
 */
export default function FoodAdd() {
  const params = useLocalSearchParams<{ mode?: string; meal?: string }>();
  const append = params.mode === 'append';
  const [meal, setMeal] = useState<MealType>(isMealType(params.meal) ? params.meal : mealTypeForTime(new Date()));
  const input = useRef<TextInputRef>(null);
  // Meals added while the sheet is open, newest last.
  const [added, setAdded] = useState<Meal[]>([]);
  const date = useToday();
  const qc = useQueryClient();
  const addItems = useMealDraft((s) => s.addItems);
  const startItems = useMealDraft((s) => s.startItems);
  const favs = useFavourites();
  const [q, setQ] = useState('');
  const text = useDebounced(q.trim(), 700);
  const parsed = useQuery({
    queryKey: ['parse', text],
    queryFn: () => api.parseText(text),
    enabled: text.length >= 2,
    staleTime: Infinity,
    // While the list grows, the rows found so far stay on screen instead of flashing a spinner.
    placeholderData: keepPreviousData,
  });
  const all: FoodItemDraft[] = text.length >= 2 ? (parsed.data?.items ?? []) : [];
  // Rows the user took out, remembered per parsed text: a new parse starts with everything in.
  const [removed, setRemoved] = useState<{ text: string; idx: number[] }>({ text: '', idx: [] });
  const hidden = removed.text === text ? removed.idx : [];
  const items = all.filter((_, k) => !hidden.includes(k));
  const total = itemsTotals(items).kcal;
  // The words on screen are newer than the rows (still typing, or the answer is on its way).
  const pending = text.length >= 2 && (parsed.isFetching || q.trim() !== text);
  // Meals the user named. Foods before the first name belong to the meal that fits the clock.
  const named = !append && items.some((i) => i.meal);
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
    const last = meals[meals.length - 1]!.type;
    setMeal(NEXT_MEAL[last]);
  };

  const log = useMutation({
    mutationFn: (req: Pick<CreateMealRequest, 'items' | 'source'>) =>
      api.createMeal({ ...req, date, type: meal, eatenAt: mealTimeFor(meal, new Date()).toISOString() }),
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
      if (saved.current.text !== text) saved.current = { text, types: [] };
      const out: Meal[] = [];
      for (const g of groups) {
        if (saved.current.types.includes(g.type)) continue;
        out.push(await api.createMeal({ date, type: g.type, eatenAt: mealTimeFor(g.type, now).toISOString(), source: 'text', items: g.items.map((r) => toItem(r.item)) }));
        saved.current.types.push(g.type);
      }
      return out;
    },
    onSuccess: (meals) => (meals.length ? done(meals) : undefined),
    // Some of the meals may be in already: show them behind the sheet.
    onError: () => invalidateDay(qc, date),
  });
  const saving = log.isPending || logDay.isPending;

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
    startItems(items, 'text');
    useMealDraft.getState().setType(groups.length === 1 ? groups[0]!.type : meal);
    router.back();
    router.push('/nutrition/result');
  };

  const footer = (items.length > 0 || added.length > 0 || log.isError || logDay.isError) && (
    <View style={{ gap: 8 }}>
      {items.length > 0 && (
        <Button
          label={
            append
              ? tr(`Add ${formatNumber(total)} kcal to the meal`, `Pievienot ${formatNumber(total)} kcal maltītei`)
              : groups.length > 1
                ? tr(`Add ${groups.length} meals · ${formatNumber(total)} kcal`, `Pievienot ${groups.length} maltītes · ${formatNumber(total)} kcal`)
                : named && groups.length === 1
                  ? tr(`Add to ${mealLabel(groups[0]!.type, 'en').toLowerCase()} · ${formatNumber(total)} kcal`, `Pievienot: ${mealLabel(groups[0]!.type, 'lv').toLowerCase()} · ${formatNumber(total)} kcal`)
                  : tr(`Add to ${mealLabel(meal, 'en').toLowerCase()} · ${formatNumber(total)} kcal`, `Pievienot: ${mealLabel(meal, 'lv').toLowerCase()} · ${formatNumber(total)} kcal`)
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
                {mealLabel(m.type, getLang())} · {formatNumber(m.totals.kcal)} kcal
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

      <View style={{ gap: 8 }}>
        {!append && !named && (
          <View style={{ gap: 8 }}>
            <Text style={styles.label}>{added.length ? tr('Next meal', 'Nākamā maltīte') : tr('Which meal?', 'Kura maltīte?')}</Text>
            <Segmented options={MEAL_ORDER.map((t) => ({ value: t, label: mealLabel(t, getLang()) }))} value={meal} onChange={setMeal} />
          </View>
        )}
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
        {!append && !q && (
          <Text style={type.secondary}>
            {tr('The whole day? Name the meals: Breakfast: … Lunch: … Dinner: …', 'Visa diena? Nosauc maltītes: Brokastis: … Pusdienas: … Vakariņas: …')}
          </Text>
        )}
        {text.length >= 2 && (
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
                  {g.items.map(({ item: i, k }) => (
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
                  ))}
                </View>
              ))
            )}
            {all.length > 0 && (
              <View style={styles.previewRow}>
                {pending ? (
                  <ActivityIndicator color={colors.accent} />
                ) : items.length === 0 ? (
                  <Text style={type.secondary}>{tr('Everything removed — add to the list.', 'Viss noņemts — papildini sarakstu.')}</Text>
                ) : (
                  <>
                    <Text style={[type.secondary, { flex: 1 }]}>
                      {items.length} {plural(items.length, tr('food', 'produkts'), tr('foods', 'produkti'))}
                      {groups.length > 1 ? ` · ${groups.length} ${tr('meals', 'maltītes')}` : ''} · {formatNumber(total)} kcal
                    </Text>
                    {!append && groups.length <= 1 && (
                      <Pressable onPress={adjust} disabled={saving} accessibilityRole="button" hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }} testID="adjust-parsed">
                        <Text style={type.link}>{tr('Adjust amounts', 'Mainīt daudzumus')}</Text>
                      </Pressable>
                    )}
                  </>
                )}
              </View>
            )}
          </View>
        )}
      </View>

      {!append && (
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
}));

/** "Ko ēdi brokastīs?": the meal in the locative. */
const MEAL_LOC: Record<MealType, string> = { breakfast: 'brokastīs', lunch: 'pusdienās', snack: 'uzkodās', dinner: 'vakariņās' };
