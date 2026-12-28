import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError, api, type Recipe } from '@/api';
import { invalidateDay, useMe, useRecipes } from '@/api/hooks';
import { AiLabel, AiReport } from '@/components/AiLabel';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { BackButton } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/States';
import { formatNumber } from '@/lib/format';
import { getLang, loc, tr } from '@/lib/i18n';
import { useToday } from '@/lib/today';
import { mealLabel } from '@shared/nutrition';
import { colors, fonts, type, themed } from '@/theme';

const DIET_LABEL = {
  any: { en: 'no restrictions', lv: 'bez ierobežojumiem' },
  vegetarian: { en: 'vegetarian', lv: 'veģetārs' },
  vegan: { en: 'vegan', lv: 'vegāns' },
  pescatarian: { en: 'pescatarian', lv: 'peskatārs' },
} as const;

/** Receptes tavam mērķim (Pro): ideas that fit what is left of today and the food preferences. */
export default function Recipes() {
  const date = useToday();
  const me = useMe();
  const pro = me.data?.plan === 'pro';
  const r = useRecipes(date, pro);
  const header = (
    <View style={{ gap: 6 }}>
      <View style={{ marginLeft: -10 }}>
        <BackButton />
      </View>
      <Text style={styles.h1} accessibilityRole="header">
        {tr('Recipes for your goal', 'Receptes tavam mērķim')}
      </Text>
    </View>
  );
  if (me.data && !pro) {
    return (
      <Screen>
        {header}
        <Text style={type.secondary}>
          {tr(
            'Ideas for your next meal that add what would still be useful today. Available with ZestWell Pro.',
            'Idejas nākamajai maltītei, kas papildina to, kas šodien vēl noderētu. Pieejamas ar ZestWell Pro.',
          )}
        </Text>
        <Button label={tr('Learn about Pro', 'Uzzināt par Pro')} onPress={() => router.push('/me/pro')} />
      </Screen>
    );
  }
  if (r.isPending) return <Screen>{header}<Loading label={tr('Looking for ideas…', 'Meklēju idejas…')} /></Screen>;
  if (r.isError) {
    if (r.error instanceof ApiError && r.error.status === 402) return <Screen>{header}<Button label={tr('Learn about Pro', 'Uzzināt par Pro')} onPress={() => router.push('/me/pro')} /></Screen>;
    return <ErrorState onRetry={() => r.refetch()} />;
  }
  const prefs = me.data!.preferences;
  return (
    <Screen testID="recipes">
      {header}
      <Text style={type.secondary}>
        {mealLabel(r.data.mealType, getLang())} · {loc(DIET_LABEL[prefs.diet])}
        {prefs.avoid.length
          ? tr(` · without ${prefs.avoid.length} ${prefs.avoid.length === 1 ? 'food group' : 'food groups'}`, ` · bez ${prefs.avoid.length} produktu grupām`)
          : ''}
      </Text>
      <Pressable onPress={() => router.push('/me/preferences')} accessibilityRole="link" style={{ minHeight: 32, justifyContent: 'center' }}>
        <Text style={type.link}>{tr('Change food preferences', 'Mainīt ēšanas paradumus')}</Text>
      </Pressable>
      {r.data.recipes.length === 0 && <Text style={type.secondary}>{tr('No suitable ideas right now. Try again later.', 'Šobrīd nav piemērotu ideju. Pamēģini vēlāk.')}</Text>}
      {r.data.recipes.map((x) => (
        <RecipeCard key={x.id} recipe={x} date={date} />
      ))}
      <Text style={type.caption}>
        {tr(
          'If you have an allergy or intolerance, always check the ingredients of each product. Nutrition values are approximate.',
          'Ja tev ir alerģija vai nepanesamība, vienmēr pārbaudi produktu sastāvu. Uzturvērtības ir aptuvenas.',
        )}
      </Text>
      <AiLabel ai={r.data.aiGenerated} />
      {r.data.aiGenerated && <AiReport kind="recipe" />}
    </Screen>
  );
}

function RecipeCard({ recipe, date }: { recipe: Recipe; date: string }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const log = useMutation({
    mutationFn: () => api.logRecipe(recipe.id, date),
    onSuccess: () => {
      invalidateDay(qc, date);
      router.dismissTo('/nutrition');
    },
  });
  const n = recipe.perServing;
  return (
    <Card style={styles.card}>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" aria-expanded={open} style={{ gap: 6 }}>
        <View style={styles.head}>
          <Text style={[type.section, { flex: 1 }]}>{recipe.title}</Text>
          <Icon name="chevron" color={colors.caption} size={20} />
        </View>
        <Text style={styles.why}>{recipe.why}</Text>
        <Text style={type.caption}>
          {recipe.minutes} min · {formatNumber(n.kcal)} kcal ·{' '}
          {tr(
            `${Math.round(n.proteinG)} g protein · ${Math.round(n.fibreG)} g fibre per serving`,
            `${Math.round(n.proteinG)} g olb. · ${Math.round(n.fibreG)} g šķiedrv. porcijā`,
          )}
        </Text>
      </Pressable>
      {open && (
        <View style={{ gap: 10 }}>
          <Text style={styles.sub}>
            {tr(
              `Ingredients (${recipe.servings} ${recipe.servings === 1 ? 'serving' : 'servings'})`,
              `Sastāvdaļas (${recipe.servings} ${recipe.servings === 1 ? 'porcija' : 'porcijas'})`,
            )}
          </Text>
          {recipe.ingredients.map((i) => (
            <View key={i.name} style={styles.ing}>
              <Text style={[styles.body, { flex: 1 }]}>{i.name}</Text>
              <Text style={styles.body}>{i.amount}</Text>
            </View>
          ))}
          <Text style={styles.sub}>{tr('Method', 'Pagatavošana')}</Text>
          {recipe.steps.map((st, k) => (
            <Text key={k} style={styles.body}>
              {k + 1}. {st}
            </Text>
          ))}
          <Button label={tr('Add as a meal', 'Pievienot kā maltīti')} size="md" icon="plus" onPress={() => log.mutate()} loading={log.isPending} />
        </View>
      )}
    </Card>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  card: { padding: 18, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  why: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.moveDeep },
  sub: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink, marginTop: 4 },
  ing: { flexDirection: 'row', gap: 8, borderBottomWidth: 1, borderBottomColor: colors.divider, paddingVertical: 6 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
}));
