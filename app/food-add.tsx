import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, type CreateMealRequest, type FoodItemDraft, type MealType } from '@/api';
import { invalidateDay, useFavourites } from '@/api/hooks';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { confirmLogged } from '@/components/Toast';
import { formatNumber, plural } from '@/lib/format';
import { getLang, tr } from '@/lib/i18n';
import { useMealDraft } from '@/lib/mealDraft';
import { useToday } from '@/lib/today';
import { PARSE_TEXT_MAX } from '@shared/api';
import { groupByMeal, itemsTotals, mealLabel, mealTimeFor, mealTypeForTime, scale } from '@shared/nutrition';
import { colors, fonts, type, themed } from '@/theme';

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const toItem = (i: FoodItemDraft) => ({ name: i.name, grams: i.grams, per100g: i.per100g, portionLabel: i.portionLabel ?? null });

/**
 * Pievienot citādi (prototype: Food-Add.dc.html). `?mode=append` adds to the photo result instead of saving.
 * The text is a list: several foods at once, separated by commas or new lines. Each recognised
 * food is a row that can be taken out before saving; amounts are changed on the result screen.
 * A whole day can be written at once, in the evening: when the text names the meals
 * ("Breakfast: … Lunch: …") the rows are shown under those meals and each is saved as its own meal.
 */
export default function FoodAdd() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const append = mode === 'append';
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

  const log = useMutation({
    mutationFn: (req: Pick<CreateMealRequest, 'items' | 'source'>) =>
      api.createMeal({ ...req, date, type: mealTypeForTime(new Date()), eatenAt: new Date().toISOString() }),
    onSuccess: () => {
      confirmLogged();
      invalidateDay(qc, date);
      router.back();
    },
  });

  const logDay = useMutation({
    mutationFn: async () => {
      const now = new Date();
      if (saved.current.text !== text) saved.current = { text, types: [] };
      for (const g of groups) {
        if (saved.current.types.includes(g.type)) continue;
        await api.createMeal({ date, type: g.type, eatenAt: mealTimeFor(g.type, now).toISOString(), source: 'text', items: g.items.map((r) => toItem(r.item)) });
        saved.current.types.push(g.type);
      }
    },
    onSuccess: () => {
      confirmLogged();
      invalidateDay(qc, date);
      router.back();
    },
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
    if (groups.length === 1) useMealDraft.getState().setType(groups[0]!.type);
    router.back();
    router.push('/nutrition/result');
  };

  return (
    <Sheet title={append ? tr('Add a food', 'Pievienot produktu') : tr('Add another way', 'Pievienot citādi')} scroll>
      <View style={{ gap: 8 }}>
        <Text style={styles.label} nativeID="food-q">
          {tr('Write what you ate', 'Uzraksti, ko ēdi')}
        </Text>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={tr('For example: 2 eggs, 2 slices of bacon, cucumber, cocoa', 'Piemēram: 2 olas, 2 bekona šķēles, gurķis, kakao')}
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabelledBy="food-q"
          accessibilityLabel={tr('Write what you ate', 'Uzraksti, ko ēdi')}
          autoFocus
          multiline
          maxLength={PARSE_TEXT_MAX}
          textAlignVertical="top"
          autoCapitalize="none"
          testID="food-text"
        />
        <Text style={type.secondary}>
          {tr('Write everything at once — separate the foods with a comma or a new line.', 'Raksti visu uzreiz — vairākus produktus atdali ar komatu vai jaunu rindu.')}
        </Text>
        {!append && (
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
                  <Text style={type.secondary}>
                    {items.length} {plural(items.length, tr('food', 'produkts'), tr('foods', 'produkti'))}
                    {groups.length > 1 ? ` · ${groups.length} ${tr('meals', 'maltītes')}` : ''} · {formatNumber(total)} kcal
                  </Text>
                )}
              </View>
            )}
          </View>
        )}
        {items.length > 0 && (
          <Button
            label={
              append
                ? tr(`Add ${formatNumber(total)} kcal to the meal`, `Pievienot ${formatNumber(total)} kcal maltītei`)
                : groups.length > 1
                  ? tr(`Add ${groups.length} meals · ${formatNumber(total)} kcal`, `Pievienot ${groups.length} maltītes · ${formatNumber(total)} kcal`)
                  : tr(`Add ${formatNumber(total)} kcal`, `Pievienot ${formatNumber(total)} kcal`)
            }
            size="md"
            onPress={addParsed}
            loading={saving}
            disabled={pending}
            testID="add-parsed"
          />
        )}
        {items.length > 0 && !append && groups.length <= 1 && (
          <Button label={tr('Adjust amounts', 'Mainīt daudzumus')} variant="ghost" size="md" onPress={adjust} disabled={pending || saving} testID="adjust-parsed" />
        )}
        {(log.isError || logDay.isError) && <Text style={styles.error}>{tr("Couldn't save. Please try again.", 'Neizdevās saglabāt. Mēģini vēlreiz.')}</Text>}
      </View>

      {!append && (
        <Pressable
          onPress={() => router.replace('/nutrition/camera?mode=barcode')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.barcode, pressed && { opacity: 0.85 }]}>
          <Icon name="barcode" color={colors.ink} size={28} />
          <View style={{ flex: 1 }}>
            <Text style={styles.barcodeTitle}>{tr('Scan a barcode', 'Skenēt svītrkodu')}</Text>
            <Text style={type.secondary}>{tr('For packaged foods', 'Iepakotiem produktiem')}</Text>
          </View>
          <Icon name="chevron" color={colors.ink} size={20} />
        </Pressable>
      )}

      {!append && (
        <View style={{ gap: 4 }}>
          <Text style={[styles.label, { paddingBottom: 4 }]}>{tr('Favourites', 'Iecienītākie')}</Text>
          {favs.data?.length === 0 && <Text style={type.secondary}>{tr('Save a meal as a favourite and it will appear here.', 'Saglabā maltīti kā iecienīto, un tā parādīsies šeit.')}</Text>}
          {favs.data?.map((f) => (
            <View key={f.id} style={styles.fav}>
              <View style={{ flex: 1 }}>
                <Text style={styles.favName}>{f.name}</Text>
                <Text style={type.secondary}>
                  {formatNumber(f.totals.kcal)} kcal · {Math.round(f.totals.proteinG)} {tr('g protein', 'g olb.')}
                </Text>
              </View>
              <Pressable
                onPress={() => log.mutate({ source: 'favourite', items: f.items })}
                accessibilityRole="button"
                accessibilityLabel={tr(`Add: ${f.name}`, `Pievienot: ${f.name}`)}
                style={styles.favAdd}>
                <Icon name="plus" color={colors.accentText} size={20} />
              </Pressable>
            </View>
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
  barcode: { minHeight: 64, borderRadius: 18, backgroundColor: colors.chip, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  barcodeTitle: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  fav: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderBottomColor: colors.divider },
  favName: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  favAdd: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  error: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentDeep },
}));
