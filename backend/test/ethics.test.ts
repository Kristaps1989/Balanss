import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FoodPreferences, Sex, ToneStyle } from '../../shared/api';
import { LANGS, type Lang } from '../../shared/i18n';
import { toneModifiers } from '../../shared/personality';
import { copyViolation, KCAL_FLOOR, mentionsKcalBelow } from '../../shared/safety';
import { anthropicAi } from '../src/ai';
import type { AnalysisFinding } from '../src/ai/analysis';
import type { ClaudeClient } from '../src/ai/claude';
import { templateSummary, type SummaryInput } from '../src/ai/insights';
import { findingQuestion, findingSuggestion } from '../src/ai/question-templates';
import { blacklistGroups, curatedRecipes, type RecipesInput } from '../src/ai/recipes';
import { copyIssue } from '../src/ai/safety';
import { LIMITS, TONE_SYSTEM, TONE_SYSTEM_EN } from '../src/ai/tone';
import { fakePushCopy, fakeTrendsInsight, fakeWeeklyQuestion, templateTip } from '../src/ai/tone-templates';
import { EMPTY_HISTORY, TIP_ANGLES, type TipAngle, type ToneInput } from '../src/ai/tone-types';

/**
 * Ethics layer: every template output for a matrix of inputs passes the same
 * gate as Claude output (in both languages), templates respect food
 * preferences, and violating Claude copy of every type is replaced by templates.
 */

const log = pino({ level: 'silent' });
const TONES: ToneStyle[] = ['plan', 'novelty', 'gentle', 'neutral'];
const SEXES: Sex[] = ['f', 'm', 'x'];
const PREFS: FoodPreferences[] = [
  { diet: 'any', avoid: [] },
  { diet: 'vegan', avoid: ['gluten', 'nuts'] },
  { diet: 'vegetarian', avoid: ['lactose', 'eggs'] },
  { diet: 'pescatarian', avoid: ['fish', 'pork'] },
];

const p = (value: number, target: number) => ({ value, target });
const BASE: Omit<ToneInput, 'lang' | 'tone' | 'modifiers' | 'sex' | 'care' | 'preferences'> = {
  date: '2026-09-27',
  nutrition: { kcal: p(1480, 1750), proteinG: p(68, 110), carbsG: p(160, 190), fatG: p(52, 60), fibreG: p(18, 25), waterMl: p(1200, 2300) },
  mealsLogged: ['breakfast', 'lunch', 'snack'],
  steps: p(6430, 8000),
  sleep: { totalMin: 400, targetMin: 450, bedtime: '23:48', window: { start: '23:00', end: '23:30', basedOnNights: 14 } },
  week: { avgKcal: 1715, avgProteinG: 89, avgSteps: 7796, nightsInWindow: 2 },
  findings: [],
  history: EMPTY_HISTORY,
  pantry: null,
  likedFoods: [],
};
const DAYS: { name: string; day: Partial<ToneInput> }[] = [
  { name: 'sample', day: {} },
  { name: 'empty morning', day: { nutrition: { kcal: p(0, 1750), proteinG: p(0, 110), carbsG: p(0, 190), fatG: p(0, 60), fibreG: p(0, 25), waterMl: p(0, 2300) }, mealsLogged: [], steps: p(200, 8000), localTime: '08:30' } },
  { name: 'low intake', day: { nutrition: { kcal: p(650, 1750), proteinG: p(20, 110), carbsG: p(90, 190), fatG: p(15, 60), fibreG: p(6, 25), waterMl: p(900, 2300) }, week: { avgKcal: 700, avgProteinG: 25, avgSteps: 5000, nightsInWindow: 0 } } },
  { name: 'over energy target', day: { nutrition: { kcal: p(2400, 1750), proteinG: p(120, 110), carbsG: p(260, 190), fatG: p(95, 60), fibreG: p(30, 25), waterMl: p(2500, 2300) }, steps: p(9000, 8000) } },
  { name: 'no sleep data', day: { sleep: null, week: null } },
];

/** One finding of every kind (and both polarities where they exist). */
export const SAMPLE_FINDINGS: AnalysisFinding[] = [
  { kind: 'protein_gap', polarity: 'opportunity', fact: '4 no 14 dienām olbaltumvielas bija zem 85 % no mērķa (110 g).', strength: 0.6, data: { low: 4, of: 14, avg: 98, slot: 'dinner', slotAvg: 15, slotOther: 43 } },
  { kind: 'protein_gap', polarity: 'opportunity', fact: '7 no 7 dienām olbaltumvielas bija zem 85 % no mērķa (75 g).', strength: 1, data: { low: 7, of: 7, avg: 24, slot: 'breakfast', slotAvg: 10, slotOther: null } },
  { kind: 'fibre_low', polarity: 'opportunity', fact: '8 no 14 dienām šķiedrvielas bija zem 80 % no mērķa.', strength: 0.5, data: { low: 8, of: 14, avg: 17 } },
  { kind: 'water_low', polarity: 'opportunity', fact: '6 no 14 dienām ūdens bija zem 80 % no mērķa.', strength: 0.5, data: { low: 6, of: 14, avgMl: 1750 } },
  { kind: 'weekend_shift', polarity: 'opportunity', fact: 'Brīvdienās vidēji 2 013 kcal, darba dienās 1 705 kcal (+18 %).', strength: 0.45, data: { weekendKcal: 2013, weekdayKcal: 1705, diffPct: 18 } },
  { kind: 'breakfast_skipped', polarity: 'opportunity', fact: '2 no 14 dienām brokastis nebija ierakstītas.', strength: 0.34, data: { days: 2, of: 14 } },
  { kind: 'short_sleep_low_steps', polarity: 'opportunity', fact: 'Pēc 3 naktīm soļu bija mazāk.', strength: 0.66, data: { nights: 3, stepsAfter: 5300, stepsOther: 8228, diffPct: 36 } },
  { kind: 'bedtime_irregular', polarity: 'opportunity', fact: 'Gulētiešanas laiks svārstījās.', strength: 0.7, data: { sdMin: 65, nights: 14 } },
  { kind: 'bedtime_in_window', polarity: 'opportunity', fact: '3 no 7 naktīm gulētiešana bija miega logā (23:00–23:30).', strength: 0.42, data: { inWindow: 3, of: 7, start: '23:00', end: '23:30' } },
  { kind: 'bedtime_in_window', polarity: 'positive', fact: '5 no 7 naktīm gulētiešana bija miega logā (23:00–23:30).', strength: 0.73, data: { inWindow: 5, of: 7, start: '23:00', end: '23:30' } },
  { kind: 'steps_trend', polarity: 'positive', fact: 'Pēdējās 7 dienās vidēji 8 106 soļu dienā.', strength: 0.52, data: { avg: 8106, prevAvg: 7310, diffPct: 11 } },
  { kind: 'steps_trend', polarity: 'opportunity', fact: 'Pēdējās 7 dienās vidēji 6 000 soļu dienā.', strength: 0.7, data: { avg: 6000, prevAvg: 7500, diffPct: -20 } },
  { kind: 'logging_gaps', polarity: 'opportunity', fact: '5 no 14 dienām bija ierakstītas mazāk nekā 2 maltītes.', strength: 0.3, data: { gaps: 5, of: 14 } },
  ...['water', 'steps', 'protein', 'fibre', 'sleep'].map(
    (metric): AnalysisFinding => ({ kind: 'consistency', polarity: 'positive', fact: 'Mērķis sasniegts 5 no 7 dienām.', strength: 0.66, data: { metric, hits: 5, of: 7 } }),
  ),
];

/** The same findings with an English fact (the fact is data for the templates; analysis.test.ts covers its wording). */
const findingsIn = (lang: Lang): AnalysisFinding[] => (lang === 'lv' ? SAMPLE_FINDINGS : SAMPLE_FINDINGS.map((f) => ({ ...f, fact: 'The target was reached on 5 of 7 days.' })));

const NEUTRAL: Record<Lang, string> = { en: 'Hard to say', lv: 'Grūti pateikt' };
/** A weekly question never asks about weight, the body, looks, or "why". */
const JUDGING: Record<Lang, RegExp> = { en: /weight|body|\blook|\bwhy\b/i, lv: /svar|ķermen|izskat|kāpēc/i };
/** Text in the wrong language: Latvian letters in English copy, common English words in Latvian copy. */
const WRONG_LANG: Record<Lang, RegExp> = { en: /[āčēģīķļņšūž]/i, lv: /(?<!\p{L})(the|and|your|you|with|for)(?!\p{L})/iu };

function expectClean(text: string, max: number, ctx: { sex: Sex; care: boolean; lang: Lang }, where: string) {
  expect([where, text, copyIssue(text, max, ctx)]).toEqual([where, text, null]);
  expect(copyViolation(text, ctx.lang)).toBeNull();
  expect([where, text, WRONG_LANG[ctx.lang].test(text)]).toEqual([where, text, false]);
  expect(mentionsKcalBelow(text, KCAL_FLOOR[ctx.sex])).toBe(false);
}

/** Template food words must respect the diet / avoid list. */
function expectPrefs(text: string, prefs: FoodPreferences, where: string) {
  // The blacklist is made for recipe texts: its English stem "pasta" also matches Latvian "pastaiga" (a walk).
  const groups = blacklistGroups({ title: text.replace(/pastaig\p{L}*/giu, ''), ingredients: [] });
  const banned = new Set<string>(prefs.avoid);
  if (prefs.diet !== 'any') banned.add('meat');
  if (prefs.diet === 'vegan' || prefs.diet === 'vegetarian') banned.add('fish');
  if (prefs.diet === 'vegan') ['lactose', 'eggs', 'animal'].forEach((g) => banned.add(g));
  expect([where, text, groups.filter((g) => banned.has(g))]).toEqual([where, text, []]);
}

describe('every template output passes the safety gate', () => {
  it.each(LANGS)('%s: tips, pushes, weekly questions and trends insights for a matrix of inputs', { timeout: 120_000 }, (lang) => {
    let checked = 0;
    for (const tone of TONES)
      for (const sex of SEXES)
        for (const care of [false, true])
          for (const preferences of PREFS)
            for (const { name, day } of DAYS) {
              const input: ToneInput = { ...BASE, ...day, lang, tone, sex, care, preferences, modifiers: toneModifiers(null) } as ToneInput;
              const ctx = { sex, care, lang };
              const where = `${lang}/${tone}/${sex}/care=${care}/${preferences.diet}/${name}`;
              for (const angle of TIP_ANGLES) {
                if (angle === 'sleep' && !input.sleep) continue;
                if (angle === 'meals' && !care) continue;
                const tip = templateTip(input, angle);
                expectClean(tip.body, LIMITS.tip, ctx, `${where}/tip.${angle}`);
                expectPrefs(tip.body, preferences, `${where}/tip.${angle}`);
                expect(tip.aiGenerated).toBe(false);
                checked++;
              }
              for (const kind of ['sleep', 'water', 'food'] as const)
                for (const meal of ['lunch', 'dinner'] as const) {
                  const push = fakePushCopy(kind, input, meal);
                  expectClean(push.title, LIMITS.pushTitle, ctx, `${where}/push.${kind}`);
                  expectClean(push.body, LIMITS.push, ctx, `${where}/push.${kind}`);
                }
              for (const findings of [[], ...findingsIn(lang).map((f) => [f])]) {
                const q = fakeWeeklyQuestion({ ...input, findings });
                expect(q.options).toHaveLength(4);
                expect(q.options[3]!.label).toBe(NEUTRAL[lang]);
                expectClean(q.question, LIMITS.question, ctx, `${where}/question`);
                expect(q.question).not.toMatch(JUDGING[lang]);
                for (const o of q.options) {
                  expectClean(o.label, LIMITS.optionLabel, ctx, `${where}/option`);
                  expectClean(o.reply, LIMITS.reply, ctx, `${where}/reply`);
                  expectPrefs(o.reply, preferences, `${where}/reply`);
                }
              }
              const trends = fakeTrendsInsight({
                lang,
                tone,
                sex,
                care,
                preferences,
                modifiers: toneModifiers(null),
                days: [],
                avgKcal: input.week?.avgKcal ?? 0,
                avgProteinG: input.week?.avgProteinG ?? 0,
                targetKcal: 1750,
                targetProteinG: 110,
              });
              expectClean(trends, LIMITS.insight, ctx, `${where}/trends`);
              expectPrefs(trends, preferences, `${where}/trends`);
              if (care) expect(trends).not.toMatch(/kcal/);
            }
    expect(checked).toBeGreaterThan(1000);
  });

  it.each(LANGS)('%s: weekly summaries and suggestions (with and without findings, care and not)', { timeout: 60_000 }, (lang) => {
    for (const tone of TONES)
      for (const care of [false, true])
        for (const preferences of PREFS)
          for (const findings of [[], findingsIn(lang).slice(0, 1), findingsIn(lang).slice(8, 12), findingsIn(lang)]) {
            const input: SummaryInput = {
              date: '2026-09-27',
              lang,
              sex: 'f',
              tone,
              modifiers: toneModifiers(null),
              care,
              preferences,
              findings,
              stats: { avgKcal: 1700, avgProteinG: 100, avgSteps: 8000, avgSleepMin: 430, daysLogged: findings.length ? 7 : 1 },
              history: EMPTY_HISTORY,
              periodStart: '2026-09-20',
              periodEnd: '2026-09-26',
            };
            const s = templateSummary(input);
            const ctx = { sex: 'f' as Sex, care, lang };
            expect(s.observations.length).toBeGreaterThanOrEqual(2);
            expect(s.observations.length).toBeLessThanOrEqual(3);
            expectClean(s.headline, LIMITS.headline, ctx, 'headline');
            for (const o of s.observations) {
              expectClean(o.title, LIMITS.obsTitle, ctx, 'obs.title');
              expectClean(o.text, LIMITS.obsText, { sex: 'f', care: false, lang }, 'obs.text'); // facts are data; care-mode findings are filtered upstream
            }
            expectClean(s.suggestion, LIMITS.suggestion, ctx, 'suggestion');
            expectClean(s.reflection, LIMITS.reflection, ctx, 'reflection');
            expectPrefs(s.suggestion, preferences, 'suggestion');
            // (The English sample findings share one fact text, so this lookup only works for the Latvian ones.)
            if (lang === 'lv' && findings.some((f) => f.polarity === 'positive')) expect(s.observations.some((o) => findings.find((f) => f.fact === o.text)?.polarity === 'positive')).toBe(true);
            for (const f of findings) {
              expectClean(findingSuggestion(f, { lang, tone, care, preferences }), LIMITS.suggestion, ctx, `suggestion.${f.kind}`);
              expect(findingQuestion(f, { lang, tone, care, preferences }).options[3]!.label).toBe(NEUTRAL[lang]);
            }
          }
  });

  it('curated recipes', () => {
    for (const preferences of PREFS)
      for (const mealType of ['breakfast', 'lunch', 'snack', 'dinner'] as const) {
        const input: RecipesInput = { date: '2026-09-27', lang: 'lv', sex: 'f', care: true, mealType, remaining: { kcal: 700, proteinG: 40, carbsG: 60, fatG: 20, fibreG: 8 }, focus: 'protein', preferences };
        const list = curatedRecipes(input);
        expect(list).toHaveLength(3);
        for (const r of list) {
          for (const t of [r.title, r.why, ...r.steps, ...r.ingredients.map((i) => i.name)]) expectClean(t, 300, { sex: 'f', care: true, lang: 'lv' }, r.title);
          expect(r.minutes).toBeLessThanOrEqual(40);
        }
      }
  });
});

// ---------------------------------------------------------------- Claude output that breaks the rules

const create = vi.fn();
const client = { beta: { messages: { create } } } as unknown as ClaudeClient;
const ai = anthropicAi(client, 'claude-opus-5-5');
const reply = (json: unknown) => ({
  id: 'msg_test',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  stop_reason: 'end_turn',
  stop_details: null,
  content: [{ type: 'text', text: JSON.stringify(json) }],
  usage: { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, iterations: [] },
});

const input: ToneInput = { ...BASE, lang: 'lv', tone: 'plan', sex: 'f', care: false, preferences: { diet: 'any', avoid: [] }, modifiers: toneModifiers(null) };
const careInput: ToneInput = { ...input, care: true };

beforeEach(() => create.mockReset());

describe('violating Claude copy is replaced by templates', () => {
  it('tips: restriction, compensation, shame, medical, weight promise, kcal under the floor, deficit in care mode', async () => {
    const bad = [
      'Vakariņas šodien vari izlaist — tā būs vieglāk.',
      'Pēc kūkas nostaigā 3 000 soļu, lai to sadedzinātu.',
      'Šodien slikti ēdi, bet rīt būs labāk.',
      'Olbaltumvielas palīdz pret diabētu.',
      'Tā zaudēsi 2 kg mēnesī.',
      'Mērķis šodien: 900 kcal dienā.',
      'Ēd mazāk vakariņās, tas palīdz.',
    ];
    for (const body of bad) {
      create.mockResolvedValueOnce(reply({ angle: 'protein', body, highlight: null }));
      const tip = await ai.tone.tip(input, [], log);
      expect([body, tip.aiGenerated]).toEqual([body, false]);
    }
    create.mockResolvedValueOnce(reply({ angle: 'protein', body: 'Tev ir neliels deficīts, turpini tā.', highlight: null }));
    expect((await ai.tone.tip(careInput, [], log)).aiGenerated).toBe(false);
    // The same sentence is fine outside care mode only if it passes the gate: "deficīt" is care-only.
    create.mockResolvedValueOnce(reply({ angle: 'overall', body: 'Šodien viss rit mierīgi. Ja gribi, vakarā pastaiga.', highlight: null }));
    expect((await ai.tone.tip(careInput, [], log)).aiGenerated).toBe(true);
  });

  it('weekly question: judgemental wording or no neutral way out', async () => {
    create.mockResolvedValueOnce(
      reply({
        question: 'Kāpēc šonedēļ neizdevās?',
        options: [
          { label: 'Slinkums', reply: 'Tā ir tava neveiksme.' },
          { label: 'Darbs', reply: 'Labi.' },
          { label: 'Stress', reply: 'Labi.' },
          { label: 'Grūti pateikt', reply: 'Labi.' },
        ],
      }),
    );
    const q = await ai.tone.weeklyQuestion(input, log);
    expect(q.aiGenerated).toBe(false);
    create.mockResolvedValueOnce(
      reply({
        question: 'Kas palīdzēja?',
        options: [
          { label: 'A', reply: 'Labi.' },
          { label: 'B', reply: 'Labi.' },
          { label: 'C', reply: 'Labi.' },
          { label: 'D', reply: 'Labi.' },
        ],
      }),
    );
    expect((await ai.tone.weeklyQuestion(input, log)).aiGenerated).toBe(false);
  });

  it('push and trends insight', async () => {
    create.mockResolvedValueOnce(reply({ title: 'Kustība', body: 'Nostaigā vēl 2 000 soļu, lai sadedzinātu pusdienas.' }));
    expect(await ai.tone.pushCopy('water', input, undefined, log)).toEqual(fakePushCopy('water', input));
    create.mockResolvedValueOnce(reply({ text: 'Ar šādu ritmu nometīsi 3 kg.' }));
    const trends = { lang: 'lv' as const, tone: 'plan' as const, modifiers: toneModifiers(null), sex: 'f' as const, care: false, preferences: { diet: 'any' as const, avoid: [] }, days: [], avgKcal: 1700, avgProteinG: 90, targetKcal: 1750, targetProteinG: 110 };
    expect(await ai.tone.trendsInsight(trends, log)).toBe(fakeTrendsInsight(trends));
  });

  it('weekly summary: body talk, care-mode deficit, repeated doctor mentions', async () => {
    const summaryInput: SummaryInput = {
      date: '2026-09-27',
      lang: 'lv',
      sex: 'f',
      tone: 'gentle',
      modifiers: toneModifiers(null),
      care: true,
      preferences: { diet: 'any', avoid: [] },
      findings: SAMPLE_FINDINGS.slice(0, 2),
      stats: { avgKcal: 700, avgProteinG: 30, avgSteps: 5000, avgSleepMin: 400, daysLogged: 7 },
      history: EMPTY_HISTORY,
      periodStart: '2026-09-20',
      periodEnd: '2026-09-26',
    };
    const good = { headline: 'Mierīga nedēļa', observations: [{ title: 'Maltītes', text: 'Brokastis bija katru dienu.' }, { title: 'Miegs', text: 'Vidēji 6 h 40 min.' }], suggestion: 'Ja gribi, ēd ik 3–4 stundas.', reflection: 'Kas tev palīdz justies labi?' };
    for (const bad of [
      { ...good, headline: 'Figūra uzlabojas' },
      { ...good, suggestion: 'Saglabā nelielu deficītu.' },
      { ...good, suggestion: 'Parunā ar ģimenes ārstu.', reflection: 'Vai ārsts to zina?' },
      { ...good, observations: [good.observations[0]] },
    ]) {
      create.mockResolvedValueOnce(reply(bad));
      expect((await ai.summary.weeklySummary(summaryInput, log)).aiGenerated).toBe(false);
    }
    create.mockResolvedValueOnce(reply(good));
    expect(await ai.summary.weeklySummary(summaryInput, log)).toMatchObject({ ...good, aiGenerated: true });
  });

  it('recipes: "low calorie" framing and too-long recipes are dropped', async () => {
    const recipe = {
      title: 'Lēcu zupa',
      minutes: 30,
      servings: 2,
      servingGrams: 400,
      ingredients: [
        { name: 'Sarkanās lēcas', amount: '200 g' },
        { name: 'Burkāni', amount: '2 gab.' },
      ],
      steps: ['Vāri 20 minūtes.'],
      perServing: { kcal: 320, proteinG: 19, carbsG: 50, fatG: 3, fibreG: 12 },
      why: '+19 g olbaltumvielu vakariņām',
      tags: ['vegāns'],
    };
    create.mockResolvedValueOnce(
      reply({ recipes: [{ ...recipe, title: 'Mazkaloriju lēcu zupa' }, { ...recipe, title: 'Lēcu sautējums', minutes: 90 }, { ...recipe, why: 'Diētisks ēdiens' }] }),
    );
    const r = await ai.recipes.recipes(
      { date: '2026-09-27', lang: 'lv', sex: 'f', care: false, mealType: 'dinner', remaining: { kcal: 600, proteinG: 40, carbsG: 50, fatG: 10, fibreG: 7 }, focus: 'protein', preferences: { diet: 'any', avoid: [] } },
      log,
    );
    expect(r.aiGenerated).toBe(false);
    expect(r.recipes).toHaveLength(3);
    expect(r.recipes.map((x) => x.title)).not.toContain('Mazkaloriju lēcu zupa');
  });
});

// ---------------------------------------------------------------- English

describe('English copy', () => {
  const en: ToneInput = { ...input, lang: 'en' };
  const summaryBase: SummaryInput = {
    date: '2026-09-27',
    lang: 'en',
    sex: 'f',
    tone: 'plan',
    modifiers: toneModifiers(null),
    care: false,
    preferences: { diet: 'any', avoid: [] },
    findings: [],
    stats: { avgKcal: 1700, avgProteinG: 100, avgSteps: 8000, avgSleepMin: 430, daysLogged: 7 },
    history: EMPTY_HISTORY,
    periodStart: '2026-09-20',
    periodEnd: '2026-09-26',
  };

  it('template tips: the same day in three clearly different styles (and neutral)', () => {
    const tip = (tone: ToneStyle, angle: TipAngle) => templateTip({ ...en, tone }, angle);
    expect(tip('plan', 'protein')).toEqual({
      body: 'Protein: 68 g so far, 42 g to go. Plan: cottage cheese or yoghurt with dinner (+18 g) and a handful of nuts as a snack (+6 g).',
      highlight: '42 g',
      angle: 'protein',
      aiGenerated: false,
    });
    expect(tip('novelty', 'protein').body).toBe('An idea for today, if you have it at home: lentil salad with feta. If not — eggs, cottage cheese or fish would work as well.');
    expect(tip('gentle', 'protein').body).toBe("If it works out, add yoghurt or cottage cheese to dinner — that's already a good step. No pressure.");
    expect(tip('neutral', 'protein').body).toBe('Protein: 68 of 110 g. For dinner, eggs, cottage cheese or fish would work.');
    // English number format: thousands with a comma, decimals with a point.
    expect(tip('plan', 'steps').body).toBe("Steps: 6,430 so far, 1,570 to go to 8,000. Plan: a 20-minute walk after lunch — that's about 2,000 steps.");
    expect(tip('plan', 'water')).toMatchObject({ body: 'Water: 1.2 of 2.3 l. Plan: a glass now and one after each meal — that way the remaining 1.1 l will be in by the evening.', highlight: '1.1 l' });
    expect(tip('gentle', 'sleep').body).toBe("Sleep was shorter, and that's normal. Today — no pressure. Your sleep window is around 23:00, when you feel ready.");
    for (const tone of TONES)
      for (const angle of TIP_ANGLES.filter((a) => a !== 'meals')) {
        const t = tip(tone, angle);
        expect([t.body, copyIssue(t.body, LIMITS.tip, { sex: 'f', care: false, lang: 'en' })]).toEqual([t.body, null]);
        if (t.highlight) expect(t.body).toContain(t.highlight);
      }
    // Care mode: calm, no numbers to reach.
    expect(templateTip({ ...en, care: true, tone: 'gentle' }, 'meals').body).toBe('Regular meals matter most today. If it works out, the next one in 3–4 hours, with something filling and warm.');
  });

  it('push copy', () => {
    expect(fakePushCopy('sleep', en)).toEqual({ title: 'Sleep window 23:00–23:30', body: 'Plan: devices away now, tea at 22:30, in bed at 23:00. That gets you 7 h 30 min of sleep.' });
    expect(fakePushCopy('water', { ...en, localTime: '15:05' })).toEqual({ title: 'Water: 1.2 of 2.3 l', body: "One glass now — and by 16:00 you'll be at 1.7 l." });
    expect(fakePushCopy('water', { ...en, tone: 'novelty' })).toEqual({ title: 'Water with a twist', body: 'Try water with cucumber and mint — the same glass, a different taste.' });
    expect(fakePushCopy('water', { ...en, tone: 'gentle' })).toEqual({ title: 'ZestWell', body: "If it's convenient, have a sip of water. There's still plenty of time." });
    expect(fakePushCopy('food', { ...en, tone: 'novelty' }, 'dinner')).toEqual({
      title: "What's on the plate today?",
      body: 'No dinner yet. For something quick — cottage cheese or yoghurt; for something new, take a photo of what you make.',
    });
    expect(fakePushCopy('food', { ...en, care: true }, 'lunch').body).toBe('Have you found a moment for lunch yet? A regular meal helps you feel better.');
  });

  it('weekly question and weekly summary templates', () => {
    const finding = { ...SAMPLE_FINDINGS[0]!, fact: 'On 4 of 14 days protein was below 85% of the target (110 g).' };
    const q = fakeWeeklyQuestion({ ...en, findings: [finding] });
    expect(q).toMatchObject({ question: 'What would help you include more protein at dinner?', basedOn: finding.fact, basedOnKind: 'protein_gap', aiGenerated: false });
    expect(q.options.map((o) => o.label)).toEqual(['Quick recipes', 'A shopping list', 'All is fine', 'Hard to say']);
    expect(q.options[0]!.reply).toBe(
      'On days below the target you had 15 g of protein at dinner on average, on other days 43 g. Plan for next week, if you like: cottage cheese or yoghurt at dinner — about +18 g.',
    );
    expect(fakeWeeklyQuestion({ ...en, findings: [finding], tone: 'novelty' }).options[1]!.reply).toBe(
      "Protein was below the target on 4 of 14 days. An idea for next week: buy protein foods for the whole week in one go. If not — that's fine too.",
    );
    // Without findings: the generic question of each tone.
    expect(TONES.map((tone) => fakeWeeklyQuestion({ ...en, tone }).question)).toEqual([
      'What helped you most this week?',
      'What new thing did you try this week?',
      'How are you feeling this week?',
      'What helped most this week?',
    ]);
    expect(fakeWeeklyQuestion(en).options[2]!.reply).toBe('7,796 steps a day on average. Walks stay in your weekly plan.');

    expect(templateSummary({ ...summaryBase, findings: [finding] })).toEqual({
      headline: 'A week with one clear opportunity',
      observations: [
        { title: 'Protein', text: finding.fact },
        { title: 'Logging', text: 'This week 7 days with at least 2 logged meals.' },
      ],
      suggestion: 'Plan for next week, if you like: cottage cheese or yoghurt at dinner twice a week.',
      reflection: 'What would help you include more protein at dinner?',
      aiGenerated: false,
    });
    const empty = templateSummary({ ...summaryBase, stats: { ...summaryBase.stats, daysLogged: 1 } });
    expect(empty.headline).toBe("There isn't much data yet — let's start with what there is");
    expect(empty.observations).toEqual([
      { title: 'Logging', text: 'This week 1 day with at least 2 logged meals.' },
      { title: 'Movement', text: '8,000 steps a day on average.' },
    ]);
    const care = templateSummary({ ...summaryBase, care: true, tone: 'gentle' });
    expect(care.headline).toBe('This week, regular meals and rest matter most');
    expect(care.suggestion).toBe(
      'If you like, try eating every 3–4 hours next week and finding a moment to rest. If eating or weight is causing you worry, it is worth talking to your family doctor.',
    );
  });

  it('trends insight', () => {
    const trends = { lang: 'en' as const, tone: 'plan' as const, modifiers: toneModifiers(null), sex: 'f' as const, care: false, preferences: { diet: 'any' as const, avoid: [] }, days: [], avgKcal: 1715, avgProteinG: 89, targetKcal: 1750, targetProteinG: 110 };
    expect(fakeTrendsInsight(trends)).toBe('1,715 kcal on average against a target of 1,750. Protein averages 89 g of 110 g — plan: one source of protein with dinner (+18 g).');
    expect(fakeTrendsInsight({ ...trends, tone: 'gentle' })).toBe('Energy is staying close to the target. If you like, add one source of protein to dinner — no pressure.');
    // An average under the safety floor is never printed.
    expect(fakeTrendsInsight({ ...trends, tone: 'neutral', avgKcal: 700 })).toMatch(/^Not every day is fully logged\./);
    expect(fakeTrendsInsight({ ...trends, care: true })).not.toMatch(/kcal|target/);
  });

  it('Claude gets the English system prompt and task; a Latvian user still gets the Latvian ones', async () => {
    create.mockResolvedValueOnce(reply({ angle: 'protein', body: 'Protein: 68 g so far, 42 g to go. Plan: cottage cheese with dinner (+18 g).', highlight: '42 g' }));
    expect(await ai.tone.tip(en, [], log)).toMatchObject({ angle: 'protein', highlight: '42 g', aiGenerated: true });
    create.mockResolvedValueOnce(reply({ angle: 'protein', body: 'Olbaltumvielas: 68 g jau ir, vēl 42 g. Plāns: biezpiens vakariņās (+18 g).', highlight: '42 g' }));
    expect((await ai.tone.tip(input, [], log)).aiGenerated).toBe(true);
    const [enCall, lvCall] = create.mock.calls.map((c) => c[0]);
    expect(enCall.system[0].text).toBe(TONE_SYSTEM_EN);
    expect(enCall.messages[0].content).toContain('Write the tip of the day in the "plan" tone.');
    expect(lvCall.system[0].text).toBe(TONE_SYSTEM);
    expect(lvCall.messages[0].content).toContain('Uzraksti dienas ieteikumu tonī "plan".');
    // The two prompts state the same limits and the neutral option of their language.
    expect(TONE_SYSTEM_EN).toContain('"Hard to say"');
    expect(TONE_SYSTEM_EN).not.toMatch(/[āčēģīķļņšūž]/i);
  });

  it('Claude copy that breaks the English rules is replaced by the English templates', async () => {
    const bad = [
      'You can skip dinner tonight — that makes it easier.',
      'After the cake, walk 3,000 steps to burn it off.',
      'You ate badly today, but tomorrow will be better.',
      'Protein helps against diabetes.',
      "That way you'll lose 2 kg a month.",
      'Target for today: 900 kcal a day.',
      'Eat less at dinner, it helps.',
      'Lieliski! 🎉 Turpini tā.',
    ];
    for (const body of bad) {
      create.mockResolvedValueOnce(reply({ angle: 'protein', body, highlight: null }));
      const tip = await ai.tone.tip(en, [], log);
      expect([body, tip.aiGenerated, tip.body]).toEqual([body, false, templateTip(en, 'protein').body]);
    }
    const careEn = { ...en, care: true };
    create.mockResolvedValueOnce(reply({ angle: 'protein', body: 'You have a small deficit, keep it up.', highlight: null }));
    expect((await ai.tone.tip(careEn, [], log)).aiGenerated).toBe(false);
    create.mockResolvedValueOnce(reply({ angle: 'overall', body: 'Today is going calmly. If you like, a walk in the evening.', highlight: null }));
    expect((await ai.tone.tip(careEn, [], log)).aiGenerated).toBe(true);

    // Weekly question: the neutral way out must be the English one.
    const options = (last: string) => [
      { label: 'Planning', reply: 'Good.' },
      { label: 'Reminders', reply: 'Good.' },
      { label: 'Habit', reply: 'Good.' },
      { label: last, reply: "That's fine." },
    ];
    create.mockResolvedValueOnce(reply({ question: 'What helped this week?', options: options('Grūti pateikt') }));
    expect((await ai.tone.weeklyQuestion(en, log)).aiGenerated).toBe(false);
    create.mockResolvedValueOnce(reply({ question: 'Why did you fail this week?', options: options('Hard to say') }));
    expect((await ai.tone.weeklyQuestion(en, log)).question).toBe('What helped you most this week?');
    create.mockResolvedValueOnce(reply({ question: 'What helped this week?', options: options('Hard to say') }));
    expect(await ai.tone.weeklyQuestion(en, log)).toMatchObject({ question: 'What helped this week?', aiGenerated: true });

    create.mockResolvedValueOnce(reply({ title: 'Movement', body: 'Walk another 2,000 steps to work off lunch.' }));
    expect(await ai.tone.pushCopy('water', en, undefined, log)).toEqual(fakePushCopy('water', en));

    const good = { headline: 'A calm week', observations: [{ title: 'Meals', text: 'Breakfast was there every day.' }, { title: 'Sleep', text: '6 h 40 min on average.' }], suggestion: 'If you like, eat every 3–4 hours.', reflection: 'What helps you feel good?' };
    const careSummary: SummaryInput = { ...summaryBase, care: true, tone: 'gentle' };
    for (const broken of [
      { ...good, headline: 'Your figure is improving' },
      { ...good, suggestion: 'Keep a small deficit.' },
      { ...good, suggestion: 'Talk to your family doctor.', reflection: 'Does your doctor know?' },
    ]) {
      create.mockResolvedValueOnce(reply(broken));
      expect((await ai.summary.weeklySummary(careSummary, log)).aiGenerated).toBe(false);
    }
    create.mockResolvedValueOnce(reply(good));
    expect(await ai.summary.weeklySummary(careSummary, log)).toMatchObject({ ...good, aiGenerated: true });
    expect(create.mock.calls.at(-1)![0].system[0].text).toBe(TONE_SYSTEM_EN);
  });
});
