import type { ActivityLevel, Profile, Sex, Targets } from './api';
import { formatNumberFor, pick, type Lang } from './i18n';
import { KCAL_FLOOR, weightLossAllowed } from './safety';

/**
 * Daily targets from the onboarding basics (prototype: Onb-Goals).
 * General guidance for healthy adults, not medical advice.
 *
 * - Energy: Mifflin-St Jeor BMR × activity factor (TDEE); a gentle ~11 % deficit
 *   to lose weight, ~10 % surplus to gain; rounded to 50 kcal.
 * - Protein: 1,55 g/kg when losing weight (keeps muscle in a deficit), else 1,3 g/kg.
 * - Fat: 30 % of energy. Carbs: the remainder. Fibre: 14 g per 1 000 kcal.
 * - Water: EFSA adequate intake (women 2,0 l, men 2,5 l from all sources) + activity.
 * - Calcium: EFSA population reference intake — 1 150 mg (under 18), 1 000 mg (18–24), 950 mg (25+).
 * - Steps: 8 000 (benefit plateaus around there for adults). Sleep: 7 h 30 min.
 * - Active energy to burn (what a watch reports as "active kcal", above resting): the larger of
 *   (a) the movement the energy target already counts on — BMR × (activity factor − 1,1), the
 *   1,1 being rest plus digesting food — and (b) what the step target is worth, about
 *   0,5 kcal per kg per 1 000 steps. Rounded to 10 kcal. Eating at the target and burning this
 *   much is what keeps the plan's deficit or surplus real.
 */

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = { sit: 1.2, light: 1.375, active: 1.55, very: 1.725 };
const WATER_BASE_ML: Record<Sex, number> = { f: 2000, m: 2500, x: 2250 };
const WATER_ACTIVITY_ML: Record<ActivityLevel, number> = { sit: 0, light: 300, active: 500, very: 700 };

const roundTo = (x: number, step: number) => Math.round(x / step) * step;

export function bmr(p: Pick<Profile, 'weightKg' | 'heightCm' | 'age' | 'sex'>): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  const sexTerm = p.sex === 'm' ? 5 : p.sex === 'f' ? -161 : -78;
  return base + sexTerm;
}

export function maintenanceKcal(p: Pick<Profile, 'weightKg' | 'heightCm' | 'age' | 'sex' | 'activity'>): number {
  return bmr(p) * ACTIVITY_FACTOR[p.activity];
}

function losing(p: Pick<Profile, 'goals' | 'weightDirection' | 'goalWeightKg' | 'weightKg' | 'age' | 'heightCm'>) {
  return (
    p.goals.includes('weight') && p.weightDirection === 'down' && (p.goalWeightKg ?? p.weightKg) < p.weightKg && weightLossAllowed(p)
  );
}
function gaining(p: Pick<Profile, 'goals' | 'weightDirection' | 'goalWeightKg' | 'weightKg' | 'age' | 'heightCm'>) {
  return p.goals.includes('weight') && p.weightDirection === 'up' && (p.goalWeightKg ?? p.weightKg) > p.weightKg;
}

const STEPS_TARGET = 8000;

/** Active kcal to burn in a day (see the header). */
export function activeKcalTarget(p: Pick<Profile, 'weightKg' | 'heightCm' | 'age' | 'sex' | 'activity'>, steps = STEPS_TARGET): number {
  const fromPlan = bmr(p) * (ACTIVITY_FACTOR[p.activity] - 1.1);
  const fromSteps = (steps / 1000) * 0.5 * p.weightKg;
  return Math.max(100, roundTo(Math.max(fromPlan, fromSteps), 10));
}

export function computeTargets(p: Profile): Targets {
  const tdee = maintenanceKcal(p);
  // Never below the safety floor, whatever the formula says.
  const kcal = Math.max(KCAL_FLOOR[p.sex], roundTo(losing(p) ? tdee * 0.89 : gaining(p) ? tdee * 1.1 : tdee, 50));
  const proteinG = roundTo(p.weightKg * (losing(p) ? 1.55 : 1.3), 5);
  const fatG = roundTo((kcal * 0.3) / 9, 5);
  // Floor so the macro energy never exceeds the kcal target.
  const carbsG = Math.max(0, Math.floor((kcal - proteinG * 4 - fatG * 9) / 4 / 5) * 5);
  const fibreG = Math.round((kcal / 1000) * 14);
  const waterMl = WATER_BASE_ML[p.sex] + WATER_ACTIVITY_ML[p.activity];
  return { kcal, proteinG, carbsG, fatG, fibreG, calciumMg: calciumTarget(p.age), waterMl, steps: STEPS_TARGET, sleepMin: 450, activeKcal: activeKcalTarget(p) };
}

export function calciumTarget(age: number): number {
  return age < 18 ? 1150 : age < 25 ? 1000 : 950;
}

/** Fills targets added after a user's targets were stored (calcium, active kcal). */
export function withDefaults(t: Targets, p: Pick<Profile, 'weightKg' | 'heightCm' | 'age' | 'sex' | 'activity'>): Targets {
  return { ...t, calciumMg: t.calciumMg ?? calciumTarget(p.age), activeKcal: t.activeKcal ?? activeKcalTarget(p, t.steps) };
}

/** Source lines shown under each target. */
export function targetSources(p: Profile, lang: Lang) {
  const t = (en: string, lv: string) => pick(lang, en, lv);
  const n = formatNumberFor(lang, roundTo(maintenanceKcal(p), 10));
  const kcal = losing(p)
    ? t(`Mifflin-St Jeor formula: ~${n} kcal to keep your weight, minus a gentle deficit`, `Mifflin-St Jeor formula: ~${n} kcal svara uzturēšanai, mīnus maigs deficīts`)
    : gaining(p)
      ? t(`Mifflin-St Jeor formula: ~${n} kcal to keep your weight, plus a small surplus`, `Mifflin-St Jeor formula: ~${n} kcal svara uzturēšanai, plus neliels pārpalikums`)
      : t(`Mifflin-St Jeor formula: ~${n} kcal to keep your weight`, `Mifflin-St Jeor formula: ~${n} kcal svara uzturēšanai`);
  const water =
    p.sex === 'm'
      ? t('EFSA: men ~2.5 l a day from all sources; + for activity', 'EFSA: vīriešiem ~2,5 l dienā no visiem avotiem; + aktivitātei')
      : p.sex === 'f'
        ? t('EFSA: women ~2.0 l a day from all sources; + for activity', 'EFSA: sievietēm ~2,0 l dienā no visiem avotiem; + aktivitātei')
        : t('EFSA: adults 2.0–2.5 l a day from all sources; + for activity', 'EFSA: pieaugušajiem 2,0–2,5 l dienā no visiem avotiem; + aktivitātei');
  return {
    kcal,
    water,
    steps: t('WHO: 150–300 min of movement a week; studies show benefit up to ~8,000 steps', 'PVO: 150–300 min kustību nedēļā; pētījumi — ieguvums līdz ~8 000 soļiem'),
    sleep: t('7–9 hours of sleep are recommended for adults', 'Pieaugušajiem ieteicamas 7–9 stundas miega'),
    protein: losing(p)
      ? t('1.5–1.6 g per kg of body weight, to keep muscle in a deficit', '1,5–1,6 g uz kg ķermeņa svara, lai deficītā saglabātu muskuļus')
      : t('1.2–1.4 g per kg of body weight', '1,2–1,4 g uz kg ķermeņa svara'),
    activeKcal: t(
      'Estimate from your resting energy, activity level and step target — the movement your food target counts on',
      'Aplēse no tava miera patēriņa, aktivitātes līmeņa un soļu mērķa — kustība, ar ko rēķinās tavs uztura mērķis',
    ),
  };
}

/**
 * The steps behind the energy target, for "How is this worked out?": resting energy from age,
 * height, weight and sex; × the activity level; then the goal. `kcal` is what computeTargets
 * gives; a stored target that differs was set by the user.
 */
export function energyBreakdown(p: Profile): { restingKcal: number; maintenanceKcal: number; goal: 'lose' | 'gain' | 'keep'; kcal: number } {
  return {
    restingKcal: roundTo(bmr(p), 10),
    maintenanceKcal: roundTo(maintenanceKcal(p), 10),
    goal: losing(p) ? 'lose' : gaining(p) ? 'gain' : 'keep',
    kcal: computeTargets(p).kcal,
  };
}

/** Weeks to reach the goal weight at 0,35 kg/week (prototype copy: 0,25–0,5 kg nedēļā). */
export function weeksToGoal(weightKg: number, goalKg: number): number {
  return Math.round(Math.abs(weightKg - goalKg) / 0.35);
}
