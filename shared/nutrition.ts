import type { MealType, Nutrients } from './api';
import { parseISODate, toISODate } from './dates';
import type { Lang, Loc } from './i18n';

export const ZERO: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0, calciumMg: 0 };

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Nutrients for `grams` of a food given per-100 g values. */
export function scale(per100g: Nutrients, grams: number): Nutrients {
  const f = grams / 100;
  return {
    kcal: Math.round(per100g.kcal * f),
    proteinG: round1(per100g.proteinG * f),
    carbsG: round1(per100g.carbsG * f),
    fatG: round1(per100g.fatG * f),
    fibreG: round1(per100g.fibreG * f),
    calciumMg: Math.round((per100g.calciumMg ?? 0) * f),
  };
}

export function sum(list: Nutrients[]): Nutrients {
  const t = list.reduce(
    (a, n) => ({
      kcal: a.kcal + n.kcal,
      proteinG: a.proteinG + n.proteinG,
      carbsG: a.carbsG + n.carbsG,
      fatG: a.fatG + n.fatG,
      fibreG: a.fibreG + n.fibreG,
      calciumMg: (a.calciumMg ?? 0) + (n.calciumMg ?? 0),
    }),
    ZERO,
  );
  return { kcal: Math.round(t.kcal), proteinG: round1(t.proteinG), carbsG: round1(t.carbsG), fatG: round1(t.fatG), fibreG: round1(t.fibreG), calciumMg: Math.round(t.calciumMg ?? 0) };
}

export function itemsTotals(items: { per100g: Nutrients; grams: number }[]): Nutrients {
  return sum(items.map((i) => scale(i.per100g, i.grams)));
}

/** Suggest the meal slot from a local time. */
export function mealTypeForTime(d: Date): MealType {
  const m = d.getHours() * 60 + d.getMinutes();
  if (m < 4 * 60) return 'snack';
  if (m < 10 * 60 + 30) return 'breakfast';
  if (m < 15 * 60) return 'lunch';
  if (m < 17 * 60 + 30) return 'snack';
  return 'dinner';
}

export const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner'];

/** A usual hour for each meal, for meals written down later in the day. */
const MEAL_HOUR: Record<MealType, number> = { breakfast: 8, lunch: 13, snack: 16, dinner: 19 };

/**
 * When a meal that is logged at `now` was probably eaten: now for the meal that fits the
 * clock, otherwise that meal's usual hour today. Never in the future.
 */
export function mealTimeFor(type: MealType, now: Date): Date {
  if (type === mealTypeForTime(now)) return now;
  const d = new Date(now);
  d.setHours(MEAL_HOUR[type], 0, 0, 0);
  return d.getTime() > now.getTime() ? now : d;
}

/**
 * When a meal logged for `date` was probably eaten: today as `mealTimeFor`, an earlier day at
 * that meal's usual hour (a missed day written down later).
 */
export function mealTimeOn(type: MealType, date: string, now: Date): Date {
  if (date >= toISODate(now)) return mealTimeFor(type, now);
  const d = parseISODate(date);
  d.setHours(MEAL_HOUR[type], 0, 0, 0);
  return d;
}

/**
 * Split a typed list into meals ("Breakfast: … Lunch: …"), in the order of the day.
 * Foods without a meal go to `fallback` (the meal that fits the clock).
 */
export function groupByMeal<T extends { meal?: MealType | null }>(items: T[], fallback: MealType): { type: MealType; items: T[] }[] {
  return MEAL_ORDER.map((type) => ({ type, items: items.filter((i) => (i.meal ?? fallback) === type) })).filter((g) => g.items.length > 0);
}

const MEAL_LABEL: Record<MealType, Loc> = {
  breakfast: { en: 'Breakfast', lv: 'Brokastis' },
  lunch: { en: 'Lunch', lv: 'Pusdienas' },
  snack: { en: 'Snack', lv: 'Uzkodas' },
  dinner: { en: 'Dinner', lv: 'Vakariņas' },
};
export const mealLabel = (type: MealType, lang: Lang): string => MEAL_LABEL[type][lang];
