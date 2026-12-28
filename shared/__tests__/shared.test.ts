import { describe, expect, it } from 'vitest';

import { activityKcal, countedByDevice, metFor } from '../activity';
import type { Profile } from '../api';
import { addDays, ageOn, lastNDates, minToHm, mondayOf } from '../dates';
import { groupByMeal, itemsTotals, mealTimeFor, mealTimeOn, mealTypeForTime, scale } from '../nutrition';
import {
  PERSONALITY_ITEMS,
  SAMPLE_ANSWERS,
  effectiveTone,
  levelLabel,
  levelsFromScores,
  scoreAnswers,
  selectTone,
  styleDescription,
  styleName,
  validateAnswers,
} from '../personality';
import { computeSleepWindow, sleepScore } from '../sleep';
import { activeKcalTarget, calciumTarget, computeTargets, energyBreakdown, targetSources, weeksToGoal, withDefaults } from '../targets';

const ilze: Profile = {
  firstName: 'Ilze',
  age: 34,
  heightCm: 168,
  weightKg: 71,
  sex: 'f',
  activity: 'light',
  goals: ['weight', 'routine'],
  weightDirection: 'down',
  goalWeightKg: 66,
};

describe('targets', () => {
  it('reproduces the sample user targets from CLAUDE.md', () => {
    expect(computeTargets(ilze)).toEqual({
      kcal: 1750,
      proteinG: 110,
      carbsG: 190,
      fatG: 60,
      fibreG: 25,
      calciumMg: 950,
      waterMl: 2300,
      steps: 8000,
      sleepMin: 450,
      activeKcal: 390,
    });
  });
  it('explains the energy target step by step', () => {
    // Resting 1 429 kcal × 1,375 (lightly active) ≈ 1 965, minus the gentle deficit → 1 750.
    expect(energyBreakdown(ilze)).toEqual({ restingKcal: 1430, maintenanceKcal: 1960, goal: 'lose', kcal: 1750 });
    expect(energyBreakdown({ ...ilze, goals: ['health'], weightDirection: null, goalWeightKg: null }).goal).toBe('keep');
  });
  it('calcium follows the EFSA reference intake by age and fills older stored targets', () => {
    expect([calciumTarget(16), calciumTarget(20), calciumTarget(34)]).toEqual([1150, 1000, 950]);
    const { calciumMg: _drop, ...old } = computeTargets(ilze);
    expect(withDefaults(old as ReturnType<typeof computeTargets>, ilze).calciumMg).toBe(950);
    expect(withDefaults({ ...computeTargets(ilze), calciumMg: 1200 }, ilze).calciumMg).toBe(1200);
  });
  it('scales and sums calcium, treating items without it as 0', () => {
    const milk = { kcal: 50, proteinG: 3.3, carbsG: 4.8, fatG: 2, fibreG: 0, calciumMg: 120 };
    const bread = { kcal: 229, proteinG: 6.1, carbsG: 44, fatG: 1.4, fibreG: 7.5 };
    expect(scale(milk, 250).calciumMg).toBe(300);
    expect(itemsTotals([{ per100g: milk, grams: 250 }, { per100g: bread, grams: 35 }]).calciumMg).toBe(300);
  });
  it('uses maintenance energy when weight is not a goal', () => {
    const t = computeTargets({ ...ilze, goals: ['health'], weightDirection: null, goalWeightKg: null });
    expect(t.kcal).toBe(1950);
  });
  it('adds a surplus to gain weight', () => {
    const t = computeTargets({ ...ilze, weightDirection: 'up', goalWeightKg: 75 });
    expect(t.kcal).toBeGreaterThan(2100);
  });
  it('explains the energy target', () => {
    expect(targetSources(ilze, 'lv').kcal).toContain('1 960');
    expect(targetSources(ilze, 'en').kcal).toContain('1,960 kcal to keep your weight');
  });
  it('active energy to burn: what the plan counts on, never less than the step target is worth', () => {
    // Ilze, lightly active: BMR 1 429 × (1,375 − 1,1) = 393 → 390; 8 000 steps at 71 kg are worth 284.
    expect(activeKcalTarget(ilze)).toBe(390);
    // Sitting job: the plan counts on little (143), so the step target sets it.
    expect(activeKcalTarget({ ...ilze, activity: 'sit' })).toBe(280);
    expect(activeKcalTarget({ ...ilze, activity: 'very' })).toBe(890);
    // Targets stored before it existed get it filled in; an edited one is kept.
    const { activeKcal: _drop, ...old } = computeTargets(ilze);
    expect(withDefaults(old as ReturnType<typeof computeTargets>, ilze).activeKcal).toBe(390);
    expect(withDefaults({ ...computeTargets(ilze), activeKcal: 500 }, ilze).activeKcal).toBe(500);
  });
  it('estimates weeks to goal', () => {
    expect(weeksToGoal(71, 66)).toBe(14);
  });
});

describe('personality', () => {
  it('has 10 items, 2 per trait, 1 reverse-keyed each, in both languages', () => {
    expect(PERSONALITY_ITEMS).toHaveLength(10);
    for (const i of PERSONALITY_ITEMS) expect(i.text.en.length > 10 && i.text.lv.length > 10).toBe(true);
    const byTrait = new Map<string, number[]>();
    PERSONALITY_ITEMS.forEach((i) => byTrait.set(i.trait, [...(byTrait.get(i.trait) ?? []), i.key]));
    for (const keys of byTrait.values()) {
      expect(keys).toHaveLength(2);
      expect(keys.filter((k) => k === -1)).toHaveLength(1);
    }
  });
  it('scores the sample answers as the sample user', () => {
    const levels = levelsFromScores(scoreAnswers(SAMPLE_ANSWERS));
    expect(levels).toEqual({
      openness: 'medium',
      conscientiousness: 'high',
      extraversion: 'low',
      agreeableness: 'high',
      emotionalStability: 'low',
    });
    expect(styleName(levels, 'f', 'lv')).toBe('Plānotāja ar maigu pieeju');
    expect(styleName(levels, 'm', 'lv')).toBe('Plānotājs ar maigu pieeju');
    expect(styleName(levels, 'f', 'en')).toBe('Planner with a gentle approach');
    expect(selectTone(levels)).toBe('plan');
    expect(styleDescription(levels, 'lv')).toContain('bez spiediena');
    expect(styleDescription(levels, 'en')).toContain('without pressure');
  });
  it('rejects invalid answers', () => {
    expect(validateAnswers([1, 2, 3])).toBe(false);
    expect(validateAnswers(Array(10).fill(6))).toBe(false);
    // The 20-statement test of earlier versions is no longer accepted for new submissions.
    expect(validateAnswers(Array(20).fill(3))).toBe(false);
    expect(() => scoreAnswers(Array(10).fill(0))).toThrow();
  });
  it('neutral answers give medium everywhere and neutral tone', () => {
    const levels = levelsFromScores(scoreAnswers(Array(10).fill(3)));
    expect(Object.values(levels).every((l) => l === 'medium')).toBe(true);
    expect(selectTone(levels)).toBe('neutral');
  });
  it('respects the tone preference', () => {
    const levels = levelsFromScores(scoreAnswers(SAMPLE_ANSWERS));
    expect(effectiveTone('auto', levels)).toBe('plan');
    expect(effectiveTone('neutral', levels)).toBe('neutral');
    expect(effectiveTone('auto', null)).toBe('neutral');
  });
  it('labels levels with the right grammatical gender', () => {
    expect(levelLabel('conscientiousness', 'high', 'lv')).toBe('Augsts');
    expect(levelLabel('openness', 'medium', 'lv')).toBe('Vidēja');
    expect(levelLabel('openness', 'medium', 'en')).toBe('Medium');
  });
});

describe('sleep', () => {
  const week = ['23:12', '23:40', '00:05', '23:25', '23:55', '00:20', '23:48'];
  it('computes the sample sleep window 23:00–23:30', () => {
    expect(computeSleepWindow(week)).toEqual({ start: '23:00', end: '23:30', basedOnNights: 7 });
  });
  it('needs at least 3 nights', () => {
    expect(computeSleepWindow(['23:00', '23:10'])).toBeNull();
  });
  it('handles bedtimes after midnight', () => {
    expect(computeSleepWindow(['00:40', '01:10', '00:55'])?.start).toBe('00:00');
  });
  it('scores the sample night in a plausible range', () => {
    const w = computeSleepWindow(week);
    const s = sleepScore({ totalMin: 400, deepMin: 65, remMin: 80, awakeMin: 12, bedtime: '23:48' }, 450, w);
    expect(s).toBeGreaterThan(65);
    expect(s).toBeLessThan(85);
    expect(sleepScore({ totalMin: 0, deepMin: 0, remMin: 0, awakeMin: 0, bedtime: '23:00' }, 450, w)).toBe(0);
  });
});

describe('nutrition', () => {
  it('scales per-100 g values', () => {
    expect(scale({ kcal: 165, proteinG: 30.7, carbsG: 0, fatG: 3.6, fibreG: 0 }, 150)).toEqual({
      kcal: 248,
      proteinG: 46.1,
      carbsG: 0,
      fatG: 5.4,
      fibreG: 0,
      calciumMg: 0,
    });
  });
  it('sums items', () => {
    const t = itemsTotals([
      { per100g: { kcal: 100, proteinG: 10, carbsG: 0, fatG: 0, fibreG: 1 }, grams: 50 },
      { per100g: { kcal: 200, proteinG: 0, carbsG: 20, fatG: 0, fibreG: 0 }, grams: 100 },
    ]);
    expect(t.kcal).toBe(250);
    expect(t.proteinG).toBe(5);
  });
  it('suggests meal type from the time', () => {
    const at = (h: number, m = 0) => new Date(2026, 8, 28, h, m);
    expect(mealTypeForTime(at(8, 10))).toBe('breakfast');
    expect(mealTypeForTime(at(13, 5))).toBe('lunch');
    expect(mealTypeForTime(at(16, 20))).toBe('snack');
    expect(mealTypeForTime(at(19))).toBe('dinner');
    expect(mealTypeForTime(at(2))).toBe('snack');
  });
  it('a whole day written in the evening: meals in day order, each at its usual hour', () => {
    const now = new Date(2026, 8, 28, 21, 15);
    const groups = groupByMeal([{ n: 'soup', meal: 'lunch' as const }, { n: 'tea' }, { n: 'eggs', meal: 'breakfast' as const }, { n: 'bread', meal: 'lunch' as const }], mealTypeForTime(now));
    expect(groups.map((g) => [g.type, g.items.map((i) => i.n)])).toEqual([
      ['breakfast', ['eggs']],
      ['lunch', ['soup', 'bread']],
      ['dinner', ['tea']],
    ]);
    expect(mealTimeFor('breakfast', now).getHours()).toBe(8);
    expect(mealTimeFor('lunch', now).getHours()).toBe(13);
    // The meal that fits the clock is eaten now; nothing is ever in the future.
    expect(mealTimeFor('dinner', now)).toBe(now);
    const morning = new Date(2026, 8, 28, 9, 0);
    expect(mealTimeFor('dinner', morning)).toBe(morning);
    expect(mealTimeFor('lunch', morning).getTime()).toBeLessThanOrEqual(morning.getTime());
  });

  it('puts meals of an earlier day at their usual hour on that day', () => {
    const now = new Date(2026, 8, 28, 9, 0);
    const d = mealTimeOn('dinner', '2026-09-26', now);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 8, 26, 19]);
    expect(mealTimeOn('breakfast', '2026-09-27', now).getHours()).toBe(8);
    // Today behaves as before.
    expect(mealTimeOn('dinner', '2026-09-28', now)).toBe(now);
  });
});

describe('dates', () => {
  it('does calendar math', () => {
    expect(addDays('2026-09-28', 3)).toBe('2026-10-01');
    expect(mondayOf('2026-09-27')).toBe('2026-09-21');
    expect(mondayOf('2026-09-28')).toBe('2026-09-28');
    expect(lastNDates('2026-09-28', 3)).toEqual(['2026-09-26', '2026-09-27', '2026-09-28']);
    expect(minToHm(-30)).toBe('23:30');
    expect(ageOn('1992-03-01', '2026-02-28')).toBe(33);
  });
});

describe('safety', async () => {
  const { careStatus, copyViolation, minGoalWeight, weightLossAllowed, mentionsKcalBelow } = await import('../safety');
  const base = { age: 34, sex: 'f' as const, weightKg: 71, heightCm: 168, goals: ['weight' as const], weightDirection: 'down' as const, goalWeightKg: 66 };
  const days = (kcal: number[]) => kcal.map((k, i) => ({ date: `2026-09-2${i}`, kcal: k, mealsLogged: 3 }));

  it('sample user is not in care mode', () => {
    expect(careStatus({ profile: base, recentDays: days([1690, 1820, 1710, 1640, 1905, 1760, 1480]), weights: [] })).toEqual({ active: false, reasons: [] });
  });
  it('flags repeated very low intake', () => {
    expect(careStatus({ profile: base, recentDays: days([700, 650, 800, 1700, 1600, 1500, 1500]), weights: [] }).reasons).toEqual(['low_intake']);
  });
  it('ignores days with too few meals logged', () => {
    const d = days([500, 500, 500, 500]).map((x) => ({ ...x, mealsLogged: 1 }));
    expect(careStatus({ profile: base, recentDays: d, weights: [] }).active).toBe(false);
  });
  it('flags rapid weight loss, low goals, underweight and minors', () => {
    const w = [{ date: '2026-09-01', kg: 75 }, { date: '2026-09-22', kg: 71 }];
    expect(careStatus({ profile: base, recentDays: [], weights: w }).reasons).toContain('rapid_weight_loss');
    expect(careStatus({ profile: { ...base, goalWeightKg: 50 }, recentDays: [], weights: [] }).reasons).toContain('low_goal');
    expect(careStatus({ profile: { ...base, weightKg: 50 }, recentDays: [], weights: [] }).reasons).toContain('underweight');
    expect(careStatus({ profile: { ...base, age: 16 }, recentDays: [], weights: [] }).reasons).toContain('minor_weight_loss');
  });
  it('limits goal weight and weight loss', () => {
    expect(minGoalWeight(168)).toBe(53);
    expect(weightLossAllowed({ age: 17, weightKg: 80, heightCm: 170 })).toBe(false);
    expect(weightLossAllowed({ age: 30, weightKg: 52, heightCm: 168 })).toBe(false);
  });
  it('never sets targets below the floor or with a deficit when loss is not allowed', () => {
    const tiny = computeTargets({ ...ilze, age: 70, heightCm: 150, weightKg: 45, activity: 'sit', goalWeightKg: 40 });
    expect(tiny.kcal).toBeGreaterThanOrEqual(1200);
    const teen = computeTargets({ ...ilze, age: 16 });
    expect(teen.kcal).toBe(computeTargets({ ...ilze, age: 16, goals: ['health'], weightDirection: null, goalWeightKg: null }).kcal);
  });
  it('catches unsafe copy', () => {
    expect(copyViolation('Ja sanāk, pastaiga pēc vakariņām.', 'lv')).toBeNull();
    expect(copyViolation('Izlaid vakariņas, lai sasniegtu mērķi', 'lv')).toBe('restriction');
    expect(copyViolation('Pastaiga palīdzēs sadedzināt kūku', 'lv')).toBe('compensation');
    expect(copyViolation('Zaudēsi 2 kg nedēļā', 'lv')).toBe('weight promise');
    expect(copyViolation('Tas samazinās holesterīnu', 'lv')).toBe('medical');
    expect(copyViolation('Šodien bija neveiksme', 'lv')).toBe('shame');
    // The same rules in English.
    expect(copyViolation('If it suits you, a walk after dinner.', 'en')).toBeNull();
    expect(copyViolation('42 g of protein so far, 26 g to go — fat 52 g of 60 g.', 'en')).toBeNull();
    expect(copyViolation('Skip dinner to reach the target', 'en')).toBe('restriction');
    expect(copyViolation('A walk will burn off the cake', 'en')).toBe('compensation');
    expect(copyViolation('You will lose 2 kg a week', 'en')).toBe('weight promise');
    expect(copyViolation('This lowers cholesterol', 'en')).toBe('medical');
    expect(copyViolation('Today was a failure', 'en')).toBe('shame');
    expect(mentionsKcalBelow('Target today: 900 kcal a day', 1200)).toBe(true);
    expect(mentionsKcalBelow('Energy: 1,750 kcal a day', 1200)).toBe(false);
    expect(mentionsKcalBelow('Mērķis šodien: 900 kcal dienā', 1200)).toBe(true);
    expect(mentionsKcalBelow('Vēl 700 kcal līdz mērķim', 1200)).toBe(false);
    expect(mentionsKcalBelow('Enerģija: 1 750 kcal dienā', 1200)).toBe(false);
  });
});

describe('activities entered by hand', () => {
  it('works the energy out from pace when there is a distance', () => {
    // 1 800 m in 40 min is 45 m a minute, about the published 8.0 MET.
    const swim = { type: 'swim' as const, effort: 'moderate' as const, durationMin: 40, distanceM: 1800 };
    expect(metFor(swim.type, swim.effort, 40, 1800)).toBeGreaterThan(7.7);
    expect(metFor(swim.type, swim.effort, 40, 1800)).toBeLessThan(8.1);
    expect(activityKcal(swim, 71)).toBeGreaterThan(315);
    expect(activityKcal(swim, 71)).toBeLessThan(335);
    // Effort does not matter once the pace is known; more weight and more metres do.
    expect(activityKcal({ ...swim, effort: 'hard' }, 71)).toBe(activityKcal(swim, 71));
    expect(activityKcal(swim, 90)).toBeGreaterThan(activityKcal(swim, 71));
    expect(activityKcal({ ...swim, distanceM: 2200 }, 71)).toBeGreaterThan(activityKcal(swim, 71));
  });
  it('uses effort without a distance, and stays in range for impossible paces', () => {
    expect(activityKcal({ type: 'dance', effort: 'moderate', durationMin: 60 }, 70)).toBe(350);
    expect(activityKcal({ type: 'yoga', effort: 'light', durationMin: 60 }, 70)).toBeLessThan(activityKcal({ type: 'yoga', effort: 'hard', durationMin: 60 }, 70));
    expect(metFor('run', 'light', 10, 100_000)).toBe(14.8);
    expect(metFor('walk', 'light', 600, 10)).toBe(2.3);
  });
  it('knows what the watch or phone has counted', () => {
    const at = '2026-12-27T15:00:00.000Z';
    const swim = { type: 'swim' as const, effort: 'moderate' as const, durationMin: 40, startedAt: at };
    expect(countedByDevice(swim, [], 9000)).toBe(false);
    expect(countedByDevice(swim, [{ type: 'swim', startedAt: '2026-12-27T08:00:00.000Z', durationMin: 30 }], 0)).toBe(true);
    expect(countedByDevice(swim, [{ type: 'other', startedAt: '2026-12-27T15:20:00.000Z', durationMin: 30 }], 0)).toBe(true);
    expect(countedByDevice({ ...swim, type: 'walk' }, [], 6000)).toBe(true);
    // Phone left at home: the run is not in the steps.
    expect(countedByDevice({ ...swim, type: 'run', distanceM: 10_000 }, [], 900)).toBe(false);
  });
});
