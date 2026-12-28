import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, type MealType } from '@/api';
import { invalidateDay } from '@/api/hooks';
import { AiReport } from '@/components/AiLabel';
import { Button } from '@/components/Button';
import { RoundButton, Segmented } from '@/components/Controls';
import { IconButton } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Slider } from '@/components/Slider';
import { confirmLogged } from '@/components/Toast';
import { dayShort, formatNumber, grams as fmtGrams, plural } from '@/lib/format';
import { getLang, tr } from '@/lib/i18n';
import { useMealDraft, type DraftItem } from '@/lib/mealDraft';
import { portionMax } from '@/lib/portion';
import { useToday } from '@/lib/today';
import { MEAL_ORDER, itemsTotals, mealLabel, mealTimeOn, scale } from '@shared/nutrition';
import { colors, fonts, radius, type, themed } from '@/theme';

/** Foto · rezultāts (prototype: Food-Result.dc.html). */
export default function Result() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const today = useToday();
  const draft = useMealDraft();
  // Text entry for an earlier day carries that day; photos are always today.
  const date = draft.date && draft.date < today ? draft.date : today;
  const [pickType, setPickType] = useState(false);
  const items = draft.items;
  const totals = itemsTotals(items);

  const save = useMutation({
    mutationFn: () =>
      api.createMeal({
        date,
        type: draft.type,
        // A photo is taken at the table; a written meal may be from earlier in the day.
        eatenAt: draft.source === 'photo' ? (draft.takenAt ?? new Date().toISOString()) : mealTimeOn(draft.type, date, new Date()).toISOString(),
        source: draft.source,
        photoUrl: draft.photoUrl,
        items: items.filter((i) => i.grams > 0).map((i) => ({ name: i.name, grams: i.grams, per100g: i.per100g, portionLabel: i.portionLabel ?? null })),
      }),
    onSuccess: () => {
      confirmLogged();
      invalidateDay(qc, date);
      // The draft is left as it is: emptying it here showed "I couldn't spot any food" while the screen closed. Every new draft starts clean.
      router.dismissTo('/nutrition');
    },
  });

  // A typed list goes back to the sheet it was written in, with the text still there.
  const typed = draft.typed;
  const back = useCallback(() => {
    if (draft.source !== 'text') return router.replace('/nutrition/camera');
    router.back();
    if (typed) router.push({ pathname: '/food-add', params: { resume: '1', meal: typed.meal, date: typed.date } });
  }, [draft.source, typed]);
  // The phone's own Back does the same as the arrow.
  useFocusEffect(
    useCallback(() => {
      if (!typed) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [typed, back]),
  );

  const n = items.length;
  const title =
    draft.source === 'photo'
      ? n
        ? tr(`I found ${n} ${plural(n, 'food', 'foods')}`, `Atpazinu ${n} ${plural(n, 'produktu', 'produktus')}`)
        : tr("I couldn't spot any food", 'Neatpazinu ēdienu')
      : tr('Check and save', 'Pārbaudi un saglabā');

  return (
    <View style={styles.root} testID="result">
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.photo, { height: draft.photo ? 200 : insets.top + 64 }]}>
          {draft.photo && <Image source={{ uri: draft.photo.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
          <View style={{ position: 'absolute', left: 16, top: insets.top + 12 }}>
            <IconButton
              icon="back"
              label={draft.source === 'text' ? tr('Back', 'Atpakaļ') : tr('Back to the camera', 'Atpakaļ uz kameru')}
              color={colors.white}
              bg="rgba(0,0,0,0.45)"
              size={20}
              onPress={back}
            />
          </View>
        </View>
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Pressable
              onPress={() => setPickType((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={tr(`Meal: ${mealLabel(draft.type, getLang())}. Change`, `Maltīte: ${mealLabel(draft.type, getLang())}. Mainīt`)}
              style={styles.typeBtn}>
              <Text style={styles.typeText}>
                {mealLabel(draft.type, getLang())}
                {date !== today ? ` · ${dayShort(date, today)}` : ''}
              </Text>
              <Icon name="chevron" color={colors.ink} size={16} />
            </Pressable>
          </View>
          {pickType && (
            <Segmented<MealType>
              options={MEAL_ORDER.map((t) => ({ value: t, label: mealLabel(t, getLang()) }))}
              value={draft.type}
              onChange={(t) => {
                draft.setType(t);
                setPickType(false);
              }}
            />
          )}
          {n === 0 && draft.source === 'photo' && (
            <Text style={type.secondary}>
              {tr("I couldn't see any food in the photo. Try again or add the foods as text.", 'Fotoattēlā neredzēju ēdienu. Pamēģini vēlreiz vai pievieno produktus ar tekstu.')}
            </Text>
          )}
          {items.map((it) => (
            <ItemCard key={it.key} item={it} />
          ))}
          <Pressable onPress={() => router.push('/food-add?mode=append')} accessibilityRole="button" style={styles.addMissing}>
            <Icon name="plus" color={colors.text2} size={18} />
            <Text style={styles.addMissingText}>{tr("Add what I didn't spot", 'Pievienot, ko nepamanīju')}</Text>
          </Pressable>
          {n > 0 && draft.source !== 'barcode' && <AiReport kind="food" />}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 24 }]}>
        <View style={styles.totals}>
          <Text style={styles.totalsText}>
            <Text style={styles.totalKcal} testID="result-total">
              {formatNumber(totals.kcal)} kcal
            </Text>{' '}
            {tr('in total', 'kopā')}
          </Text>
          <Text style={styles.totalsText}>
            {tr(
              `protein ${Math.round(totals.proteinG)} g · carbs ${Math.round(totals.carbsG)} g · fat ${Math.round(totals.fatG)} g · calcium ~${formatNumber(totals.calciumMg ?? 0)} mg`,
              `olb. ${Math.round(totals.proteinG)} g · ogļh. ${Math.round(totals.carbsG)} g · tauki ${Math.round(totals.fatG)} g · kalcijs ~${formatNumber(totals.calciumMg ?? 0)} mg`,
            )}
          </Text>
        </View>
        {save.isError && <Text style={styles.error}>{tr("Couldn't save. Please try again.", 'Neizdevās saglabāt. Mēģini vēlreiz.')}</Text>}
        <Button label={tr('Save', 'Saglabāt')} variant="accent" onPress={() => save.mutate()} loading={save.isPending} disabled={!items.some((i) => i.grams > 0)} testID="save-meal" />
      </View>
    </View>
  );
}

function ItemCard({ item }: { item: DraftItem }) {
  const update = useMealDraft((s) => s.updateItem);
  const remove = useMealDraft((s) => s.removeItem);
  const t = scale(item.per100g, item.grams);
  const unsure = item.confidence < 0.6 && item.alternatives.length > 0 && !item.picked;
  // Range fixed from the first estimate: recomputing it from the current grams made each drag
  // raise the maximum, which raised the value again (180 g → millions). Alternatives may set more.
  const [baseMax] = useState(() => portionMax(item.grams));
  const max = Math.max(baseMax, item.grams);
  const nudge = (d: number) => update(item.key, { grams: Math.max(0, Math.min(max, item.grams + d)), portionLabel: null });
  return (
    <View style={styles.item}>
      <View style={styles.itemHead}>
        <Text style={styles.itemName}>{item.name}</Text>
        <Text style={styles.itemKcal}>{formatNumber(t.kcal)} kcal</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={styles.itemMeta}>
          {item.portionLabel ? `${item.portionLabel} · ` : ''}
          {fmtGrams(item.grams)} g · {Math.round(t.proteinG)} {tr('g protein', 'g olb.')}{unsure ? tr(' · approx.', ' · aptuveni') : ''}
        </Text>
        <Pressable onPress={() => remove(item.key)} accessibilityRole="button" accessibilityLabel={tr(`Remove: ${item.name}`, `Noņemt: ${item.name}`)} hitSlop={8} style={styles.remove}>
          <Icon name="close" color={colors.caption} size={16} />
        </Pressable>
      </View>
      <View style={styles.sliderRow}>
        <RoundButton icon="minus" label={tr(`Less: ${item.name}, −10 g`, `Mazāk: ${item.name}, −10 g`)} onPress={() => nudge(-10)} />
        <View style={{ flex: 1 }}>
          <Slider
            label={tr(`Portion: ${item.name}`, `Porcija: ${item.name}`)}
            value={item.grams}
            min={0}
            max={max}
            step={5}
            onChange={(g) => update(item.key, { grams: g, portionLabel: null })}
            testID="portion-slider"
          />
        </View>
        <RoundButton icon="plus" label={tr(`More: ${item.name}, +10 g`, `Vairāk: ${item.name}, +10 g`)} onPress={() => nudge(10)} />
      </View>
      {unsure && (
        <View style={styles.unsure}>
          <Text style={styles.unsureTitle}>{tr(`I'm not quite sure about ${item.name} — which is it?`, `${item.name} atpazinu neskaidri — precizē?`)}</Text>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {item.alternatives.map((a) => (
              <Pressable
                key={a.label}
                onPress={() =>
                  update(item.key, {
                    picked: a.label,
                    name: a.grams === 0 ? item.name : a.label,
                    grams: a.grams,
                    per100g: a.per100g,
                    confidence: 1,
                  })
                }
                accessibilityRole="button"
                style={styles.altChip}>
                <Text style={styles.altText}>{a.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  root: { flex: 1, backgroundColor: colors.bg },
  photo: { backgroundColor: colors.avatar, overflow: 'hidden' },
  body: { paddingTop: 18, paddingHorizontal: 20, gap: 12 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 30, color: colors.ink, flexShrink: 1, letterSpacing: -0.7 },
  typeBtn: {
    height: 36,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  typeText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
  item: { backgroundColor: colors.card, borderRadius: radius.option, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 6, gap: 2 },
  itemHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  itemName: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink, flexShrink: 1 },
  itemKcal: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  itemMeta: { fontFamily: fonts.body, fontSize: 13, color: colors.text2 },
  remove: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  unsure: { marginTop: 4, marginBottom: 8, borderRadius: 14, backgroundColor: colors.accentSoft, paddingVertical: 10, paddingHorizontal: 12, gap: 8 },
  unsureTitle: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentDeep },
  altChip: { height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: colors.card, justifyContent: 'center' },
  altText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.ink },
  addMissing: {
    height: 48,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.inputBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addMissingText: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.text2 },
  footer: { backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.navBorder, paddingTop: 12, paddingHorizontal: 20, gap: 10 },
  totals: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 4 },
  totalsText: { fontFamily: fonts.body, fontSize: 14, color: colors.text2 },
  totalKcal: { fontFamily: fonts.number, fontSize: 18, color: colors.ink },
  error: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentDeep },
}));
