import type { FoodGroup, HelpNutrient, Report, ReportAverage, ReportMetric } from '@shared/api';
import type { Loc } from '@shared/i18n';
import { mealLabel } from '@shared/nutrition';

import { duration, formatNumber, litres } from './format';
import { getLang, loc, tr } from './i18n';

/** Words and numbers of the Pro report, shared by the screen and the text the user can send. */

export const METRIC: Record<ReportMetric, Loc> = {
  kcal: { en: 'Energy', lv: 'Enerģija' },
  proteinG: { en: 'Protein', lv: 'Olbaltumvielas' },
  carbsG: { en: 'Carbs', lv: 'Ogļhidrāti' },
  fatG: { en: 'Fat', lv: 'Tauki' },
  fibreG: { en: 'Fibre', lv: 'Šķiedrvielas' },
  calciumMg: { en: 'Calcium, approx.', lv: 'Kalcijs, aptuveni' },
  waterMl: { en: 'Water', lv: 'Ūdens' },
  steps: { en: 'Steps', lv: 'Soļi' },
  sleepMin: { en: 'Sleep', lv: 'Miegs' },
};

export const GROUP: Record<FoodGroup, Loc> = {
  protein: { en: 'Protein foods', lv: 'Olbaltumvielu avoti' },
  vegetables: { en: 'Vegetables', lv: 'Dārzeņi' },
  fruit: { en: 'Fruit and berries', lv: 'Augļi un ogas' },
  grains: { en: 'Grains and potatoes', lv: 'Graudaugi un kartupeļi' },
  dairy: { en: 'Dairy', lv: 'Piena produkti' },
  fats: { en: 'Nuts, seeds and oils', lv: 'Rieksti, sēklas un eļļas' },
  dishes: { en: 'Dishes and other', lv: 'Ēdieni un citi' },
  snacks: { en: 'Sweets and snacks', lv: 'Saldumi un našķi' },
  drinks: { en: 'Drinks', lv: 'Dzērieni' },
};

export function metricValue(key: ReportMetric, v: number): string {
  switch (key) {
    case 'kcal':
      return `${formatNumber(v)}\u00a0kcal`;
    case 'calciumMg':
      return `${formatNumber(v)}\u00a0mg`;
    case 'waterMl':
      return litres(Math.round(v / 100) * 100);
    case 'steps':
      return formatNumber(v);
    case 'sleepMin':
      return duration(v);
    default:
      return `${formatNumber(v)}\u00a0g`;
  }
}

/** "+6 g" / "−120 kcal" against the period before; null when it is about the same (under 5 %) or unknown. */
export function change(a: ReportAverage): string | null {
  if (a.prev === null || a.prev <= 0) return null;
  const diff = a.avg - a.prev;
  if (Math.abs(diff) / a.prev < 0.05) return null;
  if (a.key === 'waterMl' && Math.abs(diff) < 100) return null;
  return `${diff > 0 ? '+' : '−'}${metricValue(a.key, Math.abs(diff))}`;
}

export const adds = (nutrient: HelpNutrient, v: number) => `+${metricValue(nutrient, v)}`;

/** 2026-12-22 → "22.12." */
export const shortDate = (d: string) => `${Number(d.slice(8, 10))}.${d.slice(5, 7)}.`;

/** The report as plain text, for a trainer, a dietitian or oneself. The user picks where it goes. */
export function reportText(r: Report): string {
  const lines = [
    tr(`My ZestWell report, ${shortDate(r.periodStart)}–${shortDate(r.periodEnd)}`, `Mans ZestWell pārskats, ${shortDate(r.periodStart)}–${shortDate(r.periodEnd)}`),
    tr(`Days with entries: ${r.loggedDays} of ${r.days}`, `Dienas ar ierakstiem: ${r.loggedDays} no ${r.days}`),
    '',
    tr('Daily averages', 'Vidēji dienā'),
    ...r.averages.map((a) => `- ${loc(METRIC[a.key])}: ${metricValue(a.key, a.avg)}${a.target ? tr(` (target ${metricValue(a.key, a.target)})`, ` (mērķis ${metricValue(a.key, a.target)})`) : ''}`),
    '',
    tr('What I eat most', 'Ko ēdu visbiežāk'),
    ...r.groups.map((g) => `- ${loc(GROUP[g.group])}: ${g.foods.map((f) => f.name).join(', ')}`),
    '',
    tr('Meals', 'Maltītes'),
    tr(`- ${formatNumber(r.meals.perDay, 1)} meals a day on average`, `- Vidēji ${formatNumber(r.meals.perDay, 1)} maltītes dienā`),
    ...r.meals.slots.map((s) => tr(`- ${mealLabel(s.type, getLang())}: ${s.proteinG} g protein`, `- ${mealLabel(s.type, getLang())}: ${s.proteinG} g olbaltumvielu`)),
    '',
    tr('Nutrition values are approximate. This is not medical advice.', 'Uzturvērtības ir aptuvenas. Tas nav medicīnisks padoms.'),
  ];
  return lines.join('\n');
}
