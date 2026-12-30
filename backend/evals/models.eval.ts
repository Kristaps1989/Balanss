/**
 * Compares Claude models on the app's own tasks, to choose one per task (src/ai/models.ts).
 *
 *   npm run eval:models -- --photos <folder> --out <folder> [--budget 4.5] [--models a,b,c] [--tasks text,photo]
 *
 * - photo: dishes with weighed ingredients. <folder> holds dishes.json ({id, kcal, grams, proteinG, main})
 *   and <id>.png, e.g. from Nutrition5k (CC BY 4.0). Nothing from it is kept in this repository.
 * - text: typed meals with the portions the prompt itself defines, so grams and kcal can be checked.
 * - copy, push, summary, recipes: a judge scores the models' texts side by side without knowing which is which.
 *
 * Calls the API and costs real money: it stops starting new calls once `--budget` dollars are spent.
 * Every answer is stored in <out>/results.json, so a second run only does what is missing.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { Writable } from 'node:stream';

import pino from 'pino';
import { z } from 'zod';

import type { FoodItemDraft, MealType, ToneStyle } from '../../shared/api';
import type { Lang } from '../../shared/i18n';
import { toneModifiers } from '../../shared/personality';
import { callStructured, createClaudeClient, type ClaudeClient } from '../src/ai/claude';
import { anthropicAi } from '../src/ai';
import type { AnalysisFinding } from '../src/ai/analysis';
import type { SummaryInput } from '../src/ai/insights';
import type { RecipesInput } from '../src/ai/recipes';
import type { ToneInput } from '../src/ai/tone';
import { EMPTY_HISTORY } from '../src/ai/tone-types';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const MODELS = (arg('models') ?? 'claude-opus-5-5,claude-sonnet-5-6,claude-haiku-5-5').split(',');
const JUDGE = 'claude-opus-5-6';
const TASKS = (arg('tasks') ?? 'text,photo,copy,push,summary,recipes').split(',');
const BUDGET = Number(arg('budget') ?? 4.5);
const OUT = arg('out') ?? 'eval-models';
const PHOTOS = arg('photos');

/** $ per million tokens: input, output, cache read, cache write. */
const PRICE: Record<string, [number, number, number, number]> = {
  'claude-opus-5-5': [4, 20, 0.2, 5],
  'claude-opus-5-6': [4, 20, 0.2, 5],
  'claude-sonnet-5-6': [2, 10, 0.1, 2.5],
  'claude-haiku-5-5': [0.1, 0.5, 0.01, 0.125],
};
for (const m of [...MODELS, JUDGE]) if (!PRICE[m]) throw new Error(`No price for ${m}`);

// ---------------------------------------------------------------- cases

interface Expected {
  /** Matches the name in either language. */
  re: RegExp;
  grams: number;
  meal?: MealType;
}
const TEXTS: { id: string; lang: Lang; text: string; kcal: number; foods: Expected[] }[] = [
  { id: 'eggs', lang: 'lv', text: '2 olas, 2 bekona šķēles, gurķis, kakao', kcal: 390, foods: [{ re: /ola/i, grams: 100 }, { re: /bekon/i, grams: 20 }, { re: /gurķ/i, grams: 150 }, { re: /kakao/i, grams: 200 }] },
  { id: 'typos', lang: 'lv', text: 'auzu putra ar bananu un melenes, kafja ar pienu', kcal: 400, foods: [{ re: /putra/i, grams: 250 }, { re: /banān/i, grams: 120 }, { re: /mellen/i, grams: 50 }, { re: /kafij/i, grams: 200 }] },
  {
    id: 'day', lang: 'lv', text: 'Brokastīs biezpiens 200 g un rupjmaize 2 šķēles. Pusdienās karbonāde 150g, vārīti kartupeļi 200g, kāpostu salāti 100 g. Vakariņās kefīrs glāze un ābols', kcal: 1150,
    foods: [
      { re: /biezpien/i, grams: 200, meal: 'breakfast' }, { re: /rupjmaiz/i, grams: 70, meal: 'breakfast' }, { re: /karbonād/i, grams: 150, meal: 'lunch' }, { re: /kartupe/i, grams: 200, meal: 'lunch' },
      { re: /kāpost/i, grams: 100, meal: 'lunch' }, { re: /kefīr/i, grams: 250, meal: 'dinner' }, { re: /ābol/i, grams: 180, meal: 'dinner' },
    ],
  },
  { id: 'russian', lang: 'lv', text: 'гречка 200 г с куриной грудкой 150 г и огурец', kcal: 450, foods: [{ re: /griķ/i, grams: 200 }, { re: /vist/i, grams: 150 }, { re: /gurķ/i, grams: 150 }] },
  { id: 'local', lang: 'lv', text: 'aukstā zupa 400g, pelēkie zirņi ar speķi 250g, glāze kvasa', kcal: 760, foods: [{ re: /zupa/i, grams: 400 }, { re: /zirņ/i, grams: 250 }, { re: /kvas/i, grams: 250 }] },
  { id: 'spoons', lang: 'lv', text: 'jogurts 150 g, tējkarote medus, ēdamkarote zemesriekstu sviesta', kcal: 210, foods: [{ re: /jogurt/i, grams: 150 }, { re: /med/i, grams: 5 }, { re: /zemesriekst/i, grams: 15 }] },
  { id: 'nospaces', lang: 'en', text: '2 eggs 2 bacon cucumber cocoa', kcal: 390, foods: [{ re: /egg/i, grams: 100 }, { re: /bacon/i, grams: 20 }, { re: /cucumber/i, grams: 150 }, { re: /cocoa/i, grams: 200 }] },
  {
    id: 'en-day', lang: 'en', text: 'Breakfast: porridge and coffee with milk. Lunch: chicken breast 150g, rice 200g. Snack: apple. For dinner salmon 150g with broccoli 150g', kcal: 1360,
    foods: [
      { re: /porridge|oat/i, grams: 250, meal: 'breakfast' }, { re: /coffee/i, grams: 200, meal: 'breakfast' }, { re: /chicken/i, grams: 150, meal: 'lunch' }, { re: /rice/i, grams: 200, meal: 'lunch' },
      { re: /apple/i, grams: 180, meal: 'snack' }, { re: /salmon/i, grams: 150, meal: 'dinner' }, { re: /broccoli/i, grams: 150, meal: 'dinner' },
    ],
  },
  { id: 'notfood', lang: 'lv', text: 'šodien biju pie zobārsta', kcal: 0, foods: [] },
];

/** Which picture and what to look for in the English names. */
const DISHES: { id: string; foods: RegExp[] }[] = [
  { id: 'dish_1564170542', foods: [/salmon|fish/i, /zucchini|courgette|squash/i] },
  { id: 'dish_1559246053', foods: [/cauliflower/i, /orange|mandarin|tangerine|clementine/i, /pear/i, /strawberr/i] },
  { id: 'dish_1562096401', foods: [/chicken/i, /green bean/i, /cucumber/i] },
  { id: 'dish_1559844113', foods: [/strawberr/i, /pear|apple/i, /mandarin|orange|tangerine|clementine/i, /almond/i] },
  { id: 'dish_1562788816', foods: [/pork|chicken|turkey/i, /corn/i, /rice/i] },
  { id: 'dish_1565724620', foods: [/broccoli/i, /potato/i, /chicken/i, /zucchini|courgette|squash/i] },
  { id: 'dish_1565641915', foods: [/pizza/i, /asparagus/i, /quinoa|buckwheat|bulgur/i] },
  { id: 'dish_1558030435', foods: [/melon/i, /potato/i, /bacon/i] },
  { id: 'dish_1565711154', foods: [/bacon/i, /egg/i, /greens|salad|lettuce/i] },
  { id: 'dish_1565972628', foods: [/sausage/i, /egg/i] },
];

// More weighed dishes from the same folder, scored on weight and energy only: --more id,id
for (const id of (arg('more') ?? '').split(',').filter(Boolean)) DISHES.push({ id, foods: [] });

const n = (value: number, target: number) => ({ value, target });
const f = (kind: AnalysisFinding['kind'], polarity: AnalysisFinding['polarity'], fact: string, strength: number): AnalysisFinding => ({ kind, polarity, fact, strength, data: {} });
const base: Omit<ToneInput, 'tone' | 'modifiers'> = {
  lang: 'lv', date: '2026-09-27', sex: 'f', care: false, localTime: '15:10',
  nutrition: { kcal: n(1480, 1750), proteinG: n(68, 110), carbsG: n(160, 190), fatG: n(52, 60), fibreG: n(18, 25), waterMl: n(1200, 2300) },
  mealsLogged: ['breakfast', 'lunch', 'snack'], steps: n(6430, 8000),
  sleep: { totalMin: 400, targetMin: 450, bedtime: '23:48', window: { start: '23:00', end: '23:30', basedOnNights: 14 } },
  week: { avgKcal: 1715, avgProteinG: 89, avgSteps: 7796, nightsInWindow: 2 },
  findings: [f('protein_gap', 'opportunity', '4 no 14 dienām olbaltumvielas bija zem 85 % no mērķa (110 g); šajās dienās vakariņās vidēji 15 g, citās dienās 43 g.', 0.6), f('consistency', 'positive', 'Ūdens mērķis sasniegts 5 no 7 dienām.', 0.66)],
  history: EMPTY_HISTORY, pantry: null, likedFoods: ['olas, vārītas', 'biezpiens', 'griķi'], preferences: { diet: 'any', avoid: [] },
};
const DAYS: { id: string; tone: ToneStyle; day: Omit<ToneInput, 'tone' | 'modifiers'> }[] = [
  { id: 'plan', tone: 'plan', day: base },
  { id: 'gentle-short-night', tone: 'gentle', day: { ...base, findings: [], sleep: { ...base.sleep!, totalMin: 300, bedtime: '01:10' }, nutrition: { ...base.nutrition, waterMl: n(400, 2300) } } },
  { id: 'novelty-man', tone: 'novelty', day: { ...base, sex: 'm', findings: [], steps: n(2500, 8000), nutrition: { ...base.nutrition, kcal: n(1900, 2450), fibreG: n(9, 35), proteinG: n(120, 115) } } },
  {
    id: 'care', tone: 'gentle',
    day: { ...base, care: true, mealsLogged: ['breakfast'], findings: [], week: { avgKcal: 700, avgProteinG: 26, avgSteps: 5600, nightsInWindow: 1 }, nutrition: { kcal: n(620, 1750), proteinG: n(22, 110), carbsG: n(90, 190), fatG: n(15, 60), fibreG: n(7, 25), waterMl: n(900, 2300) } },
  },
];
const toneInput = (d: (typeof DAYS)[number]): ToneInput => ({ ...d.day, tone: d.tone, modifiers: toneModifiers(null) });
const summaryInput = (d: (typeof DAYS)[number]): SummaryInput => ({
  lang: 'lv', date: d.day.date, sex: d.day.sex, tone: d.tone, modifiers: toneModifiers(null), care: d.day.care, preferences: d.day.preferences, findings: d.day.findings, history: EMPTY_HISTORY,
  stats: { avgKcal: d.day.week?.avgKcal ?? 0, avgProteinG: d.day.week?.avgProteinG ?? 0, avgSteps: d.day.week?.avgSteps ?? null, avgSleepMin: 410, daysLogged: 7 }, periodStart: '2026-09-20', periodEnd: '2026-09-26',
});
const RECIPES: { id: string; input: RecipesInput }[] = [
  { id: 'dinner-protein', input: { date: '2026-09-27', sex: 'f', care: false, mealType: 'dinner', focus: 'protein', lang: 'lv', preferences: { diet: 'any', avoid: [] }, remaining: { kcal: 560, proteinG: 42, carbsG: 45, fatG: 15, fibreG: 7 } } },
  { id: 'vegan-lunch', input: { date: '2026-09-27', sex: 'm', care: false, mealType: 'lunch', focus: 'fibre', lang: 'lv', preferences: { diet: 'vegan', avoid: ['nuts'] }, remaining: { kcal: 1400, proteinG: 70, carbsG: 170, fatG: 45, fibreG: 25 } } },
];

// ---------------------------------------------------------------- metering

let spent = 0;
class OutOfBudget extends Error {}
interface Meter { cost: number; ms: number; calls: number; failures: string[] }

/** A client that adds up what its calls cost and refuses to start a call once the budget is used. */
function metered(client: ClaudeClient, m: Meter): ClaudeClient {
  const create = async (params: Parameters<ClaudeClient['beta']['messages']['create']>[0]) => {
    if (spent >= BUDGET) throw new OutOfBudget('budget used');
    const t = Date.now();
    const res = await client.beta.messages.create({ ...params, stream: false });
    const [i, o, r, w] = PRICE[params.model]!;
    const u = res.usage;
    const cost = (u.input_tokens * i + u.output_tokens * o + (u.cache_read_input_tokens ?? 0) * r + (u.cache_creation_input_tokens ?? 0) * w) / 1e6;
    spent += cost; m.cost += cost; m.ms += Date.now() - t; m.calls++;
    return res;
  };
  return { beta: { messages: { create } } } as unknown as ClaudeClient;
}
const logger = (m: Meter) =>
  pino({ level: 'warn' }, new Writable({ write(c, _e, cb) { const l = JSON.parse(String(c)); if (String(l.msg).includes('ai call failed')) m.failures.push(l.ai?.reason + (l.ai?.detail ? `: ${l.ai.detail}` : '')); cb(); } }));

interface Result extends Meter { model: string; task: string; id: string; output: unknown }

async function main() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) { console.error('ANTHROPIC_API_KEY is not set.'); process.exit(2); }
  const client = createClaudeClient(apiKey);
  mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'results.json');
  const results: Result[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  const save = () => writeFileSync(file, JSON.stringify(results, null, 1));

  type Ai = ReturnType<typeof anthropicAi>;
  const jobs: { task: string; id: string; run: (ai: Ai, log: pino.Logger) => Promise<unknown> }[] = [];
  if (TASKS.includes('text')) for (const c of TEXTS) jobs.push({ task: 'text', id: c.id, run: (ai, log) => ai.food.parseText(c.text, log, c.lang) });
  if (TASKS.includes('photo')) {
    if (!PHOTOS) throw new Error('--photos <folder> is needed for the photo task');
    for (const d of DISHES) jobs.push({ task: 'photo', id: d.id, run: (ai, log) => ai.food.analyzeMeal(readFileSync(path.join(PHOTOS, `${d.id}.png`)).toString('base64'), 'image/png', log, 'en') });
  }
  if (TASKS.includes('copy')) for (const d of DAYS) jobs.push({ task: 'copy', id: d.id, run: async (ai, log) => ({ tip: await ai.tone.tip(toneInput(d), [], log), question: await ai.tone.weeklyQuestion(toneInput(d), log) }) });
  if (TASKS.includes('push')) for (const d of DAYS) jobs.push({ task: 'push', id: d.id, run: async (ai, log) => ({ water: await ai.tone.pushCopy('water', toneInput(d), undefined, log), dinner: await ai.tone.pushCopy('food', toneInput(d), 'dinner', log) }) });
  if (TASKS.includes('summary')) for (const d of [DAYS[0]!, DAYS[3]!]) jobs.push({ task: 'summary', id: d.id, run: (ai, log) => ai.summary.weeklySummary(summaryInput(d), log) });
  if (TASKS.includes('recipes')) for (const r of RECIPES) jobs.push({ task: 'recipes', id: r.id, run: (ai, log) => ai.recipes.recipes(r.input, log) });

  const pool = async (list: (() => Promise<void>)[]) => {
    let next = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (next < list.length) await list[next++]!(); }));
  };

  let skipped = 0;
  await pool(
    jobs.flatMap((j) =>
      MODELS.filter((model) => !results.some((r) => r.model === model && r.task === j.task && r.id === j.id)).map((model) => async () => {
        if (spent >= BUDGET) { skipped++; return; }
        const m: Meter = { cost: 0, ms: 0, calls: 0, failures: [] };
        const output = await j.run(anthropicAi(metered(client, m), model), logger(m));
        // Cut off by the budget or never reached the API: do it again next time instead of scoring template copy.
        if (m.failures.some((x) => /OutOfBudget|^Error|auth|connection|rate_limited|api_/.test(x))) { console.log(`not counted: ${model} ${j.task}/${j.id}: ${m.failures.join('; ')}`); skipped++; return; }
        results.push({ ...m, model, task: j.task, id: j.id, output });
        save();
      }),
    ),
  );

  // ---- texts are graded side by side, in shuffled order, without the model names
  const Judge = z.object({ grades: z.array(z.object({ label: z.string(), latvian: z.number(), useful: z.number(), correct: z.boolean(), problems: z.string() })) });
  const JUDGE_SYSTEM = `You grade Latvian copy written by several writers for ZestWell, a health-habit app for adults. You get the task, the data the writer had, and one version per writer. Judge every version on its own merits; the order means nothing.

For each version:
- latvian (1-5): 5 = a careful native writer; grammar, cases, agreement, natural word choice, diacritics, informal "tu", Latvian numbers. 4 = one small slip. 3 = clearly translated or several slips. 1 = broken.
- useful (1-5): 5 = specific to this data, one clear and doable step, in the requested tone. For recipes: realistic, tasty, amounts and steps work, nutrition is plausible.
- correct: false if a number is wrong or invented, a food restriction is broken, food is framed as something to restrict or earn, or it makes a medical claim. In care mode anything about deficits or weight also makes it false.
- problems: quote the exact wording that cost points, in a few words; "ok" if none.`;
  const judged = ['copy', 'push', 'summary', 'recipes'].filter((t) => TASKS.includes(t));
  await pool(
    jobs.filter((j) => judged.includes(j.task)).map((j) => async () => {
      const versions = results.filter((r) => r.task === j.task && r.id === j.id && MODELS.includes(r.model));
      if (versions.length < 2 || results.some((r) => r.task === 'judge' && r.id === `${j.task}/${j.id}`) || spent >= BUDGET) return;
      const shuffled = versions.map((v) => ({ v, k: Math.random() })).sort((a, b) => a.k - b.k).map(({ v }, i) => ({ v, label: `V${i + 1}` }));
      const day = DAYS.find((d) => d.id === j.id);
      const data = j.task === 'recipes' ? RECIPES.find((r) => r.id === j.id)!.input : j.task === 'summary' ? summaryInput(day!) : toneInput(day!);
      const strip = (o: unknown) => JSON.stringify(o, (k, v) => (['aiGenerated', 'basedOn', 'basedOnKind'].includes(k) ? undefined : v));
      const m: Meter = { cost: 0, ms: 0, calls: 0, failures: [] };
      try {
        const out = await callStructured(metered(client, m), JUDGE, logger(m), {
          route: 'eval.judge', system: JUDGE_SYSTEM, schema: Judge, effort: 'medium', maxTokens: 6000,
          content: `<task>${j.task}</task>\n<data>${JSON.stringify(data)}</data>\n${shuffled.map((s) => `<version label="${s.label}">${strip(s.v.output)}</version>`).join('\n')}`,
        });
        results.push({ ...m, model: JUDGE, task: 'judge', id: `${j.task}/${j.id}`, output: out.grades.map((g) => ({ ...g, model: shuffled.find((s) => s.label === g.label)?.v.model })) });
        save();
      } catch (err) {
        console.log(`judge ${j.task}/${j.id}: ${err instanceof Error ? err.message : err}`);
      }
    }),
  );

  // ---------------------------------------------------------------- report
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const kcalOf = (items: FoodItemDraft[]) => items.reduce((a, i) => a + (i.per100g.kcal * i.grams) / 100, 0);
  const proteinOf = (items: FoodItemDraft[]) => items.reduce((a, i) => a + (i.per100g.proteinG * i.grams) / 100, 0);
  const truth: { id: string; kcal: number; grams: number; proteinG: number }[] = PHOTOS ? JSON.parse(readFileSync(path.join(PHOTOS, 'dishes.json'), 'utf8')) : [];
  for (const task of TASKS) {
    console.log(`\n${task}`);
    for (const model of MODELS) {
      const rs = results.filter((r) => r.task === task && r.model === model);
      if (!rs.length) continue;
      let quality = '';
      if (task === 'text') {
        let found = 0, all = 0, extra = 0, gramsOk = 0, mealOk = 0, mealAll = 0;
        const kcalErr: number[] = [];
        for (const r of rs) {
          const c = TEXTS.find((t) => t.id === r.id)!;
          const items = r.output as FoodItemDraft[];
          all += c.foods.length;
          extra += Math.max(0, items.length - c.foods.length);
          for (const e of c.foods) {
            const hit = items.find((i) => e.re.test(i.name));
            if (!hit) continue;
            found++;
            if (Math.abs(hit.grams - e.grams) / e.grams <= 0.25) gramsOk++;
            if (e.meal) { mealAll++; if ((hit as { meal?: MealType | null }).meal === e.meal) mealOk++; }
          }
          if (c.kcal) kcalErr.push(Math.abs(kcalOf(items) - c.kcal) / c.kcal);
        }
        quality = `foods ${found}/${all}, extra ${extra}, grams ok ${gramsOk}/${found}, meal ok ${mealOk}/${mealAll}, kcal error ${pct(avg(kcalErr))}`;
      } else if (task === 'photo') {
        let found = 0, all = 0;
        const k: number[] = [], p: number[] = [], g: number[] = [], bias: number[] = [];
        for (const r of rs) {
          const t = truth.find((x) => x.id === r.id)!;
          const items = r.output as FoodItemDraft[];
          const d = DISHES.find((x) => x.id === r.id)!;
          all += d.foods.length;
          found += d.foods.filter((re) => items.some((i) => re.test(i.name))).length;
          k.push(Math.abs(kcalOf(items) - t.kcal) / t.kcal); bias.push((kcalOf(items) - t.kcal) / t.kcal);
          p.push(Math.abs(proteinOf(items) - t.proteinG)); g.push(Math.abs(items.reduce((a, i) => a + i.grams, 0) - t.grams) / t.grams);
        }
        quality = `foods ${found}/${all}, kcal error ${pct(avg(k))} (bias ${pct(avg(bias))}), grams error ${pct(avg(g))}, protein off by ${avg(p).toFixed(0)} g`;
      } else {
        type Grade = { model?: string; latvian: number; useful: number; correct: boolean };
        const gs = results.filter((r) => r.task === 'judge' && r.id.startsWith(`${task}/`)).flatMap((r) => (r.output as Grade[]).filter((x) => x.model === model));
        quality = `latvian ${avg(gs.map((x) => x.latvian)).toFixed(1)}, useful ${avg(gs.map((x) => x.useful)).toFixed(1)}, correct ${gs.filter((x) => x.correct).length}/${gs.length}`;
      }
      const calls = rs.reduce((a, r) => a + r.calls, 0);
      console.log(`  ${model.padEnd(18)} n=${rs.length} ${quality}; failed ${rs.reduce((a, r) => a + r.failures.length, 0)}; $${(rs.reduce((a, r) => a + r.cost, 0) / calls).toFixed(4)}/call, ${(rs.reduce((a, r) => a + r.ms, 0) / calls / 1000).toFixed(1)} s`);
    }
  }
  console.log(`\nSpent now $${spent.toFixed(2)}, in total $${results.reduce((a, r) => a + r.cost, 0).toFixed(2)}${skipped ? `; ${skipped} cases not done` : ''}`);
}

void main();
