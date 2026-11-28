import { describe, expect, it } from 'vitest';

import type { AvoidFood, FoodPreferences } from '../../shared/api';
import { blacklistGroups, curatedRecipes, preferenceViolation, recipeFocus, whyText } from '../src/ai/recipes';
import { CURATED_RECIPES, CURATED_RECIPES_EN, curatedText } from '../src/ai/recipes-data';
import { nextMealSlot } from '../src/services/insights';

const ing = (...names: string[]) => ({ title: 'Ideja', ingredients: names.map((name) => ({ name, amount: '1' })) });
const prefs = (diet: FoodPreferences['diet'], ...avoid: AvoidFood[]): FoodPreferences => ({ diet, avoid });

describe('preference blacklist', () => {
  it('catches meat, fish, dairy, eggs, gluten, nuts and pork by Latvian word stems', () => {
    expect(preferenceViolation(ing('Vistas fileja', 'Rīsi'), prefs('vegetarian'))).toBe('meat');
    expect(preferenceViolation(ing('Laša fileja'), prefs('vegetarian'))).toBe('fish');
    expect(preferenceViolation(ing('Laša fileja'), prefs('pescatarian'))).toBeNull();
    expect(preferenceViolation(ing('Cūkgaļas karbonāde'), prefs('pescatarian'))).toBe('meat');
    expect(preferenceViolation(ing('Biezpiens'), prefs('vegan'))).toBe('lactose');
    expect(preferenceViolation(ing('Olas'), prefs('vegan'))).toBe('eggs');
    expect(preferenceViolation(ing('Medus'), prefs('vegan'))).toBe('animal');
    expect(preferenceViolation(ing('Rupjmaize'), prefs('any', 'gluten'))).toBe('gluten');
    expect(preferenceViolation(ing('Sojas mērce'), prefs('any', 'gluten'))).toBe('gluten');
    expect(preferenceViolation(ing('Valrieksti'), prefs('any', 'nuts'))).toBe('nuts');
    expect(preferenceViolation(ing('Bekons'), prefs('any', 'pork'))).toBe('pork');
    expect(preferenceViolation({ title: 'Omlete ar sieru', ingredients: [] }, prefs('any', 'eggs'))).toBe('eggs');
  });

  it('does not trip on look-alikes and plant or free-from products', () => {
    expect(preferenceViolation(ing('Auzu dzēriens', 'Sojas jogurts', 'Kokosriekstu piens'), prefs('vegan'))).toBeNull();
    expect(preferenceViolation(ing('Olīveļļa', 'Granola bez olām?'), prefs('any', 'eggs'))).toBe('eggs');
    expect(preferenceViolation(ing('Olīveļļa', 'Šokolāde', 'Kola'), prefs('any', 'eggs'))).toBeNull();
    expect(preferenceViolation(ing('Tomātu pasta', 'Bezglutēna maize', 'Griķu milti'), prefs('any', 'gluten'))).toBeNull();
    expect(preferenceViolation(ing('Kokosriekstu skaidiņas', 'Muskatrieksts'), prefs('any', 'nuts'))).toBeNull();
    expect(preferenceViolation(ing('Zemesriekstu sviests'), prefs('any', 'lactose'))).toBeNull();
    expect(preferenceViolation(ing('Zemesriekstu sviests'), prefs('any', 'nuts'))).toBe('nuts');
    expect(preferenceViolation(ing('Dārzeņu buljons', 'Telefona lietotne'), prefs('vegan'))).toBeNull();
  });
});

describe('curated recipes', () => {
  it('has at least 12 recipes, ≤ 40 min, with realistic per-serving values', () => {
    expect(CURATED_RECIPES.length).toBeGreaterThanOrEqual(12);
    for (const r of CURATED_RECIPES) {
      expect(r.minutes).toBeLessThanOrEqual(40);
      expect(r.ingredients.length).toBeGreaterThanOrEqual(2);
      const macroKcal = r.perServing.proteinG * 4 + r.perServing.carbsG * 4 + r.perServing.fatG * 9;
      expect(Math.abs(macroKcal - r.perServing.kcal) / r.perServing.kcal).toBeLessThan(0.15);
    }
  });

  it('diet and allergen tags agree with the keyword blacklist', () => {
    const avoid: AvoidFood[] = ['lactose', 'gluten', 'nuts', 'fish', 'eggs', 'pork'];
    for (const r of CURATED_RECIPES) {
      const groups = blacklistGroups(r);
      for (const a of avoid) expect([r.key, a, groups.includes(a)]).toEqual([r.key, a, r.contains.includes(a)]);
      const meat = groups.includes('meat');
      const fish = groups.includes('fish');
      const animal = groups.includes('lactose') || groups.includes('eggs') || groups.includes('animal');
      expect([r.key, 'pescatarian', r.diets.includes('pescatarian')]).toEqual([r.key, 'pescatarian', !meat]);
      expect([r.key, 'vegetarian', r.diets.includes('vegetarian')]).toEqual([r.key, 'vegetarian', !meat && !fish]);
      expect([r.key, 'vegan', r.diets.includes('vegan')]).toEqual([r.key, 'vegan', !meat && !fish && !animal]);
    }
  });

  it('picks 3 for the slot, best for the focus, respecting preferences', () => {
    const base = { date: '2026-09-27', sex: 'f' as const, care: false, remaining: { kcal: 700, proteinG: 42, carbsG: 30, fatG: 8, fibreG: 7 }, lang: 'lv' as const };
    const any =curatedRecipes({ ...base, mealType: 'dinner', focus: 'protein', preferences: prefs('any') });
    expect(any.map((r) => r.title)).toEqual(['Griķi ar vistas fileju un gurķu salātiem', 'Tītara fileja ar ceptiem dārzeņiem', 'Cūkgaļas fileja ar kāpostu salātiem un kartupeļiem']);
    expect(any[0]!.why).toBe('+44 g olbaltumvielu vakariņām');
    const vegan = curatedRecipes({ ...base, mealType: 'dinner', focus: 'fibre', preferences: prefs('vegan', 'gluten') });
    expect(vegan).toHaveLength(3);
    for (const r of vegan) expect(preferenceViolation(r, prefs('vegan', 'gluten'))).toBeNull();
    expect(vegan[0]!.why).toMatch(/^\+\d+ g šķiedrvielu vakariņām$/);
  });

  it('focus is the largest relative gap, never energy', () => {
    const t = { kcal: 1750, proteinG: 110, carbsG: 190, fatG: 60, fibreG: 25 };
    expect(recipeFocus({ kcal: 270, proteinG: 42, carbsG: 30, fatG: 8, fibreG: 7 }, t)).toBe('protein');
    expect(recipeFocus({ kcal: 900, proteinG: 10, carbsG: 30, fatG: 8, fibreG: 15 }, t)).toBe('fibre');
    expect(recipeFocus({ kcal: 900, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 }, t)).toBe('balanced');
    expect(whyText({ perServing: { kcal: 1, proteinG: 1, carbsG: 1, fatG: 1, fibreG: 1 } }, 'balanced', 'lunch')).toBe('Sabalansēta maltīte pusdienām');
  });
});

describe('recipes in English', () => {
  const avoid: AvoidFood[] = ['lactose', 'gluten', 'nuts', 'fish', 'eggs', 'pork'];
  const base = { date: '2026-09-27', sex: 'f' as const, care: false, remaining: { kcal: 700, proteinG: 42, carbsG: 30, fatG: 8, fibreG: 7 }, lang: 'en' as const };

  it('catches the same groups by English words', () => {
    expect(preferenceViolation(ing('Chicken fillet', 'Rice'), prefs('vegetarian'))).toBe('meat');
    expect(preferenceViolation(ing('Salmon fillet'), prefs('vegetarian'))).toBe('fish');
    expect(preferenceViolation(ing('Salmon fillet'), prefs('pescatarian'))).toBeNull();
    expect(preferenceViolation(ing('Pork chop'), prefs('pescatarian'))).toBe('meat');
    expect(preferenceViolation(ing('Cottage cheese'), prefs('vegan'))).toBe('lactose');
    expect(preferenceViolation(ing('Eggs'), prefs('vegan'))).toBe('eggs');
    expect(preferenceViolation(ing('Honey'), prefs('vegan'))).toBe('animal');
    expect(preferenceViolation(ing('Rye bread'), prefs('any', 'gluten'))).toBe('gluten');
    expect(preferenceViolation(ing('Soy sauce'), prefs('any', 'gluten'))).toBe('gluten');
    expect(preferenceViolation(ing('Wholewheat pasta'), prefs('any', 'gluten'))).toBe('gluten');
    expect(preferenceViolation(ing('Walnuts'), prefs('any', 'nuts'))).toBe('nuts');
    expect(preferenceViolation(ing('Bacon'), prefs('any', 'pork'))).toBe('pork');
    expect(preferenceViolation({ title: 'Omelette with cheese', ingredients: [] }, prefs('any', 'eggs'))).toBe('eggs');
  });

  it('does not trip on English look-alikes and plant or free-from products', () => {
    expect(preferenceViolation(ing('Oat drink', 'Soya yoghurt', 'Coconut milk', 'Medium onion', 'Chickpeas'), prefs('vegan'))).toBeNull();
    expect(preferenceViolation(ing('Eggplant', 'Olive oil'), prefs('any', 'eggs'))).toBeNull();
    expect(preferenceViolation(ing('Buckwheat', 'Gluten-free bread', 'Rice noodles', 'Tomato purée'), prefs('any', 'gluten'))).toBeNull();
    expect(preferenceViolation(ing('Coconut flakes', 'Nutmeg', 'Butternut squash'), prefs('any', 'nuts'))).toBeNull();
    expect(preferenceViolation(ing('Peanut butter', 'Butternut squash'), prefs('any', 'lactose'))).toBeNull();
    expect(preferenceViolation(ing('Peanut butter'), prefs('any', 'nuts'))).toBe('nuts');
    expect(preferenceViolation(ing('Vegetable stock', 'Phone app'), prefs('vegan'))).toBeNull();
  });

  it('every curated recipe has English text with the same shape, and the blacklist agrees in both languages', () => {
    for (const r of CURATED_RECIPES) {
      const en = CURATED_RECIPES_EN[r.key];
      expect(en, r.key).toBeDefined();
      expect([r.key, en!.ingredients.length, en!.steps.length, en!.tags.length]).toEqual([r.key, r.ingredients.length, r.steps.length, r.tags.length]);
      expect(en!.tags[0]).toBe(r.tags[0]); // the time
      expect(curatedText(r, 'en')).toBe(en);
      expect(curatedText(r, 'lv').title).toBe(r.title);
      expect([r.key, blacklistGroups(en!).sort()]).toEqual([r.key, blacklistGroups(r).sort()]);
      for (const a of avoid) expect([r.key, a, blacklistGroups(en!).includes(a)]).toEqual([r.key, a, r.contains.includes(a)]);
      // No Latvian left behind in the English text.
      expect(JSON.stringify(en)).not.toMatch(/[āčēģīķļņšūž]/i);
    }
    expect(Object.keys(CURATED_RECIPES_EN).sort()).toEqual(CURATED_RECIPES.map((r) => r.key).sort());
  });

  it('picks English recipes for the slot and respects vegan + gluten-free', () => {
    const any = curatedRecipes({ ...base, mealType: 'dinner', focus: 'protein', preferences: prefs('any') });
    expect(any.map((r) => r.title)).toEqual(['Buckwheat with chicken fillet and cucumber salad', 'Turkey fillet with roasted vegetables', 'Pork fillet with cabbage salad and potatoes']);
    expect(any[0]!.why).toBe('+44 g protein for dinner');
    expect(any[0]!.ingredients[0]).toEqual({ name: 'Buckwheat', amount: '140 g' });
    expect(any[0]!.tags).toEqual(['25 min', 'gluten-free', 'lactose-free']);

    const p = prefs('vegan', 'gluten');
    const vegan = curatedRecipes({ ...base, mealType: 'dinner', focus: 'fibre', preferences: p });
    expect(vegan).toHaveLength(3);
    for (const r of vegan) {
      expect(preferenceViolation(r, p)).toBeNull();
      expect(JSON.stringify(r)).not.toMatch(/chicken|turkey|pork|salmon|cod |egg|cheese|honey|bread|oats/i);
    }
    expect(vegan[0]!.why).toMatch(/^\+\d+ g fibre for dinner$/);
    // The same recipes as in Latvian, only the text differs.
    const lv = curatedRecipes({ ...base, lang: 'lv', mealType: 'dinner', focus: 'fibre', preferences: p });
    expect(vegan.map((r) => r.perServing)).toEqual(lv.map((r) => r.perServing));
    expect(vegan.map((r) => r.title)).not.toEqual(lv.map((r) => r.title));
  });

  it('"why" is progress first in English', () => {
    const r = { perServing: { kcal: 400, proteinG: 31.6, carbsG: 30, fatG: 10, fibreG: 9 } };
    expect(whyText(r, 'protein', 'breakfast', 'en')).toBe('+32 g protein for breakfast');
    expect(whyText(r, 'fibre', 'snack', 'en')).toBe('+9 g fibre for a snack');
    expect(whyText(r, 'balanced', 'lunch', 'en')).toBe('A balanced meal for lunch');
  });
});

describe('next meal slot', () => {
  it('follows local time today and skips slots already logged', () => {
    expect(nextMealSlot('2026-09-27', '2026-09-27', '07:30', [])).toBe('breakfast');
    expect(nextMealSlot('2026-09-27', '2026-09-27', '09:00', ['breakfast'])).toBe('lunch');
    expect(nextMealSlot('2026-09-27', '2026-09-27', '18:30', ['breakfast', 'lunch', 'snack'])).toBe('dinner');
    expect(nextMealSlot('2026-09-27', '2026-09-27', '19:30', ['breakfast', 'lunch', 'dinner'])).toBe('snack');
    expect(nextMealSlot('2026-09-27', '2026-09-27', '16:00', [])).toBe('snack');
    expect(nextMealSlot('2026-09-28', '2026-09-27', '20:00', [])).toBe('breakfast');
    expect(nextMealSlot('2026-09-20', '2026-09-27', '20:00', ['breakfast'])).toBe('lunch');
  });
});
