import { and, eq, gte, inArray, lte } from 'drizzle-orm';

import type { FoodGroup, HelpNutrient, MealType, Nutrients, Report, ReportAverage, ReportDays, ReportMetric, Targets } from '../../../shared/api';
import { addDays } from '../../../shared/dates';
import { MEAL_ORDER, scale, sum } from '../../../shared/nutrition';
import { withDefaults } from '../../../shared/targets';
import { LOGGED_MEALS } from '../ai/analysis';
import type { UserRow } from '../db/schema';
import { healthDays, mealItems, meals, sleepNights, waterDays, workouts } from '../db/schema';
import type { AppDeps } from '../deps';
import { localNow } from '../lib/time';
import { careFor } from './analysis';
import { foodGroup, foodName } from './food-groups';
import { requirePro } from './users';

/**
 * The Pro report: the user's own entries of the last 7 or 30 complete days put together.
 * Everything is arithmetic on our server; nothing is sent to the AI and nothing is stored.
 *
 * Averages count only days with at least 2 meals, so a half-logged day does not look like a small
 * one. The report never suggests eating less: help is offered for protein, fibre and calcium only.
 */

export interface ReportItem {
  name: string;
  grams: number;
  per100g: Nutrients;
}
export interface ReportInput {
  /** Last complete day, inclusive. */
  end: string;
  days: ReportDays;
  /** Meals of the period and of the same number of days before it. */
  meals: { date: string; type: MealType; items: ReportItem[] }[];
  water: { date: string; ml: number }[];
  steps: { date: string; steps: number }[];
  nights: { date: string; totalMin: number }[];
  /** Days with a workout of at least 20 minutes. */
  trainingDates: string[];
  targets: Targets;
  care: boolean;
}

const MIN_DAYS = 3;
/** Shown to have room left below this share of the target. */
const HELP_BELOW = 0.9;
const NUTRIENTS: HelpNutrient[] = ['proteinG', 'fibreG', 'calciumMg'];
const GROUP_ORDER: FoodGroup[] = ['protein', 'vegetables', 'fruit', 'grains', 'dairy', 'fats', 'dishes', 'snacks', 'drinks'];

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const avgOrNull = (xs: number[]) => (xs.length >= MIN_DAYS ? Math.round(mean(xs)) : null);
/** The smaller of the two middle values: a portion that is suggested should not be the bigger one. */
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)]!;

interface Food {
  name: string;
  group: FoodGroup;
  times: number;
  grams: number[];
  total: Nutrients[];
}

export function buildReport(input: ReportInput): Report {
  const { end, days, targets: t, care } = input;
  const from = addDays(end, -(days - 1));
  const prevFrom = addDays(from, -days);
  const within = <T extends { date: string }>(list: T[], a: string, b: string) => list.filter((x) => x.date >= a && x.date <= b);

  /** Totals of the days with enough meals. */
  const loggedDays = (a: string, b: string) => {
    const byDate = new Map<string, ReportInput['meals']>();
    for (const m of within(input.meals, a, b)) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);
    return [...byDate].filter(([, list]) => list.length >= LOGGED_MEALS).map(([date, list]) => ({ date, meals: list, totals: sum(list.flatMap((m) => m.items.map((i) => scale(i.per100g, i.grams)))) }));
  };
  const logged = loggedDays(from, end);
  const before = loggedDays(prevFrom, addDays(from, -1));
  const base = { days, periodStart: from, periodEnd: end, loggedDays: logged.length };
  if (logged.length < MIN_DAYS) {
    return { ...base, enough: false, averages: [], groups: [], sources: [], helpers: [], meals: { perDay: 0, slots: [] }, training: null };
  }

  const items = logged.flatMap((d) => d.meals.flatMap((m) => m.items.map((i) => ({ ...i, date: d.date }))));
  // Calcium is unknown for entries from before it was tracked; an average over those would be too low.
  const knowsCalcium = (list: ReportItem[]) => list.length > 0 && list.filter((i) => i.per100g.calciumMg != null).length / list.length >= 0.8;
  const calcium = knowsCalcium(items);
  const calciumBefore = knowsCalcium(before.flatMap((d) => d.meals.flatMap((m) => m.items)));

  const averages: ReportAverage[] = [];
  const add = (key: ReportMetric, now: number[], prev: number[], target: number | null) => {
    const avg = avgOrNull(now);
    if (avg !== null) averages.push({ key, avg, target, prev: avgOrNull(prev) });
  };
  const food = (key: keyof Nutrients, target: number | null, prev = before) =>
    add(key, logged.map((d) => d.totals[key] ?? 0), prev.map((d) => d.totals[key] ?? 0), target);
  food('kcal', care ? null : t.kcal);
  food('proteinG', t.proteinG);
  food('carbsG', care ? null : t.carbsG);
  food('fatG', care ? null : t.fatG);
  food('fibreG', t.fibreG);
  if (calcium) food('calciumMg', t.calciumMg, calciumBefore ? before : []);
  const others = (key: ReportMetric, list: { date: string; v: number }[], target: number) =>
    add(key, within(list, from, end).map((x) => x.v), within(list, prevFrom, addDays(from, -1)).map((x) => x.v), target);
  others('waterMl', input.water.filter((w) => w.ml > 0).map((w) => ({ date: w.date, v: w.ml })), t.waterMl);
  others('steps', input.steps.map((s) => ({ date: s.date, v: s.steps })), t.steps);
  others('sleepMin', input.nights.map((n) => ({ date: n.date, v: n.totalMin })), t.sleepMin);

  // ---- foods
  const foods = new Map<string, Food>();
  const groupDays = new Map<FoodGroup, Set<string>>();
  for (const i of items) {
    const name = foodName(i.name);
    const key = name.toLowerCase();
    const f = foods.get(key) ?? { name, group: foodGroup(i.name), times: 0, grams: [], total: [] };
    f.times++;
    f.grams.push(i.grams);
    f.total.push(scale(i.per100g, i.grams));
    foods.set(key, f);
    groupDays.set(f.group, (groupDays.get(f.group) ?? new Set()).add(i.date));
  }
  const all = [...foods.values()].sort((a, b) => b.times - a.times || a.name.localeCompare(b.name, 'lv'));
  const groups = GROUP_ORDER.map((group) => ({
    group,
    days: groupDays.get(group)?.size ?? 0,
    foods: all.filter((f) => f.group === group).slice(0, 6).map((f) => ({ name: f.name, times: f.times })),
  })).filter((g) => g.foods.length > 0);

  const helpful = NUTRIENTS.filter((k) => k !== 'calciumMg' || calcium);
  const totalOf = (f: Food, k: HelpNutrient) => f.total.reduce((a, n) => a + (n[k] ?? 0), 0);
  const sources = helpful
    .map((nutrient) => {
      const whole = all.reduce((a, f) => a + totalOf(f, nutrient), 0);
      return {
        nutrient,
        foods: all
          .map((f) => ({ name: f.name, share: whole > 0 ? Math.round((totalOf(f, nutrient) / whole) * 100) / 100 : 0 }))
          .filter((f) => f.share >= 0.05)
          .sort((a, b) => b.share - a.share)
          .slice(0, 3),
      };
    })
    .filter((s) => s.foods.length > 0);

  const helpers = helpful.flatMap((nutrient) => {
    const avg = averages.find((a) => a.key === nutrient)!.avg;
    const target = t[nutrient];
    if (target <= 0 || avg >= target * HELP_BELOW) return [];
    const list = all
      // Foods the user really eats, in the portion they usually have; sweets and drinks are not advice.
      .filter((f) => f.times >= 2 && f.group !== 'snacks' && f.group !== 'drinks')
      .map((f) => {
        const grams = Math.max(5, Math.round(median(f.grams) / 5) * 5);
        const per100 = totalOf(f, nutrient) / (f.grams.reduce((a, b) => a + b, 0) / 100);
        const kcal = f.total.reduce((a, n) => a + n.kcal, 0);
        return { name: f.name, grams, adds: Math.round((per100 * grams) / 100), density: kcal > 0 ? totalOf(f, nutrient) / kcal : 0 };
      })
      .filter((f) => f.adds >= target * 0.08)
      .sort((a, b) => b.density - a.density)
      .slice(0, 3)
      .map(({ name, grams, adds }) => ({ name, grams, adds }));
    return list.length ? [{ nutrient, avg, target, foods: list }] : [];
  });

  // ---- the day
  const slots = MEAL_ORDER.map((type) => {
    const perDay = logged
      .map((d) => d.meals.filter((m) => m.type === type))
      .filter((list) => list.length > 0)
      .map((list) => sum(list.flatMap((m) => m.items.map((i) => scale(i.per100g, i.grams)))).proteinG);
    return { type, days: perDay.length, proteinG: perDay.length ? Math.round(mean(perDay)) : 0 };
  }).filter((s) => s.days > 0);
  // Two entries for one breakfast are one meal.
  const perDay = Math.round(mean(logged.map((d) => new Set(d.meals.map((m) => m.type)).size)) * 10) / 10;

  const trained = new Set(input.trainingDates);
  const on = logged.filter((d) => trained.has(d.date)).map((d) => d.totals.proteinG);
  const off = logged.filter((d) => !trained.has(d.date)).map((d) => d.totals.proteinG);
  const training = !care && on.length >= MIN_DAYS && off.length >= MIN_DAYS ? { days: on.length, proteinG: Math.round(mean(on)), otherProteinG: Math.round(mean(off)) } : null;

  return { ...base, enough: true, averages, groups, sources, helpers, meals: { perDay, slots }, training };
}

const TRAINING_MIN = 20;

export async function getReport(deps: AppDeps, user: UserRow, date: string, days: ReportDays): Promise<Report> {
  requirePro(user, deps.now());
  const { db } = deps;
  const end = addDays(date, -1);
  const from = addDays(end, -(2 * days - 1));
  const range = <T extends typeof waterDays | typeof healthDays | typeof sleepNights | typeof meals>(tbl: T) => and(eq(tbl.userId, user.id), gte(tbl.date, from), lte(tbl.date, end));
  const [mealRows, water, health, nights, workoutRows, care] = await Promise.all([
    db.select({ id: meals.id, date: meals.date, type: meals.type }).from(meals).where(range(meals)),
    db.select().from(waterDays).where(range(waterDays)),
    db.select().from(healthDays).where(range(healthDays)),
    db.select().from(sleepNights).where(range(sleepNights)),
    // A day of margin on both sides: the local date is worked out below.
    db
      .select({ type: workouts.type, date: workouts.date, startedAt: workouts.startedAt, durationMin: workouts.durationMin })
      .from(workouts)
      .where(and(eq(workouts.userId, user.id), gte(workouts.startedAt, new Date(`${addDays(from, -1)}T00:00:00Z`)), lte(workouts.startedAt, new Date(`${addDays(end, 1)}T23:59:59Z`)))),
    careFor(db, user, date),
  ]);
  const itemRows = mealRows.length ? await db.select().from(mealItems).where(inArray(mealItems.mealId, mealRows.map((m) => m.id))) : [];
  const byMeal = new Map<string, ReportItem[]>();
  for (const i of itemRows) byMeal.set(i.mealId, [...(byMeal.get(i.mealId) ?? []), { name: i.name, grams: i.grams, per100g: i.per100g }]);
  return buildReport({
    end,
    days,
    meals: mealRows.map((m) => ({ date: m.date, type: m.type as MealType, items: byMeal.get(m.id) ?? [] })),
    water,
    steps: health,
    nights,
    // Private activity is never turned into a statistic.
    trainingDates: workoutRows.filter((w) => w.type !== 'intimate' && w.durationMin >= TRAINING_MIN).map((w) => w.date ?? localNow(user.timezone, w.startedAt).date),
    targets: withDefaults(user.targets, user.profile),
    care: care.active,
  });
}
