import Anthropic from '@anthropic-ai/sdk';
import pino from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { anthropicAi } from '../src/ai';
import type { ClaudeClient } from '../src/ai/claude';
import { fakeAnalyzeMeal, fakeParseText } from '../src/ai/fake-food';
import { fakeTip } from '../src/ai/tone-templates';
import { toneSystem, type ToneInput } from '../src/ai/tone';
import { EMPTY_HISTORY } from '../src/ai/tone-types';
import { authed, JPEG_BASE64, loginByEmail, makeApp, resetDb, type TestContext } from './helpers';

const log = pino({ level: 'silent' });
const create = vi.fn();
const client = { beta: { messages: { create } } } as unknown as ClaudeClient;
const ai = anthropicAi(client, 'claude-opus-5-5');

function reply(json: unknown, stop_reason = 'end_turn') {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    stop_reason,
    stop_details: stop_reason === 'refusal' ? { type: 'refusal', category: null, explanation: null } : null,
    content: json === undefined ? [] : [{ type: 'text', text: typeof json === 'string' ? json : JSON.stringify(json) }],
    usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0, iterations: [] },
  };
}

const input: ToneInput = {
  date: '2026-09-27',
  lang: 'lv',
  sex: 'f',
  tone: 'plan',
  modifiers: { softer: true, social: false, warm: true },
  nutrition: {
    kcal: { value: 1480, target: 1750 },
    proteinG: { value: 68, target: 110 },
    carbsG: { value: 160, target: 190 },
    fatG: { value: 52, target: 60 },
    fibreG: { value: 18, target: 25 },
    waterMl: { value: 1200, target: 2300 },
  },
  mealsLogged: ['breakfast', 'lunch', 'snack'],
  steps: { value: 6430, target: 8000 },
  sleep: { totalMin: 400, targetMin: 450, bedtime: '23:48', window: { start: '23:00', end: '23:30', basedOnNights: 14 } },
  week: { avgKcal: 1715, avgProteinG: 89, avgSteps: 7796, nightsInWindow: 2 },
  care: false,
  findings: [],
  history: EMPTY_HISTORY,
  pantry: null,
  likedFoods: [],
  preferences: { diet: 'any', avoid: [] },
};

beforeEach(() => create.mockReset());

describe('Anthropic provider request shape', () => {
  it('sends structured output, effort, server-side fallback and a cached system prompt', async () => {
    create.mockResolvedValueOnce(
      reply({
        items: [
          {
            name: 'Griķi, vārīti',
            grams: 180.4,
            per100g: { kcal: 92, proteinG: 3.4, carbsG: 20, fatG: 0.6, fibreG: 2.7, calciumMg: 7 },
            confidence: 0.9,
            alternatives: [{ label: 'Rīsi', grams: 180, per100g: { kcal: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3, fibreG: 0.4, calciumMg: 10 } }],
            portionLabel: '',
          },
          {
            name: 'Mērce',
            grams: 40,
            per100g: { kcal: 320, proteinG: 1, carbsG: 6, fatG: 33, fibreG: 0, calciumMg: 20 },
            confidence: 1.4,
            alternatives: [],
            portionLabel: null,
          },
        ],
      }),
    );
    const items = await ai.food.analyzeMeal(JPEG_BASE64, 'image/jpeg', log);
    // Re-validated: grams rounded, confidence clamped, alternatives dropped for confident items.
    expect(items[0]).toMatchObject({ name: 'Griķi, vārīti', grams: 180, confidence: 0.9, alternatives: [], portionLabel: null });
    expect(items[0]!.per100g.calciumMg).toBe(7);
    expect(items[1]!.confidence).toBe(1);

    const params = create.mock.calls[0]![0];
    expect(params.model).toBe('claude-opus-5-5');
    expect(params.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect(params.fallbacks).toBe('default');
    expect(params.thinking).toBeUndefined(); // adaptive thinking is the model default
    expect(params.output_config.effort).toBe('medium');
    expect(params.output_config.format.type).toBe('json_schema');
    expect(params.output_config.format.schema.properties.items).toBeTruthy();
    expect(params.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(params.messages[0].content[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg' } });
  });

  it('uses low effort for parse-text and medium for tone copy', async () => {
    create.mockResolvedValueOnce(reply({ items: [] }));
    await ai.food.parseText('ābols', log);
    expect(create.mock.calls[0]![0].output_config.effort).toBe('low');
    create.mockResolvedValueOnce(reply({ angle: 'protein', body: 'Šodien trūkst 42 g olbaltumvielu. Plāns: biezpiens vakariņās (+18 g).', highlight: '42 g' }));
    const tip = await ai.tone.tip(input, [], log);
    expect(tip).toMatchObject({ angle: 'protein', body: 'Šodien trūkst 42 g olbaltumvielu. Plāns: biezpiens vakariņās (+18 g).', highlight: '42 g', aiGenerated: true });
    expect(create.mock.calls[1]![0].output_config.effort).toBe('medium');
    expect(create.mock.calls[1]![0].messages[0].content).toContain('"tone":"plan"');
  });
});

describe('food recognition and recipes in the user’s language', () => {
  const systemOf = (n: number) => create.mock.calls[n]![0].system[0].text as string;

  it('uses one stable system prompt per language and asks for names in that language', async () => {
    const image = [JPEG_BASE64, 'image/jpeg'] as const;
    create.mockResolvedValue(reply({ items: [] }));
    await ai.food.parseText('2 olas', log, 'en');
    await ai.food.parseText('2 eggs', log, 'lv');
    await ai.food.parseText('cits teksts', log, 'en');
    await ai.food.analyzeMeal(...image, log, 'en');
    await ai.food.analyzeMeal(...image, log, 'lv');
    await ai.food.scanPantry(...image, log, 'en');
    await ai.food.scanPantry(...image, log, 'lv');
    expect(systemOf(0)).toContain('"name" is always the English name');
    expect(systemOf(0)).toContain('"2 pcs", "1 slice", "1 glass"');
    expect(systemOf(1)).toContain('"name" is always the Latvian name');
    expect(systemOf(2)).toBe(systemOf(0)); // cacheable: nothing in it varies per request
    expect(systemOf(3)).toContain('"name" is the English name of the food');
    expect(systemOf(3)).toContain('"No sauce"');
    expect(systemOf(4)).toContain('"Bez mērces"');
    expect(systemOf(5)).toContain('English, lower case');
    expect(systemOf(6)).toContain('Latvian, lower case');
    // The user's own text goes in unchanged, whatever language it is in.
    expect(create.mock.calls[0]![0].messages[0].content).toBe('<user_text>2 olas</user_text>');
    expect(create.mock.calls[3]![0].messages[0].content[1].text).toBe('Analyse this meal.');
  });

  it('falls back to the fake provider in the same language', async () => {
    create.mockRejectedValueOnce(new Error('boom'));
    expect(await ai.food.parseText('2 olas un maize', log, 'en')).toEqual(fakeParseText('2 olas un maize', 'en'));
    expect(fakeParseText('2 olas un maize', 'en').map((i) => [i.name, i.portionLabel])).toEqual([['Eggs, boiled', '2 pcs'], ['Rye bread', '1 slice']]);
    create.mockResolvedValueOnce(reply(undefined, 'refusal'));
    expect(await ai.food.analyzeMeal(JPEG_BASE64, 'image/jpeg', log, 'en')).toEqual(fakeAnalyzeMeal('en'));
    expect(fakeAnalyzeMeal('en').map((i) => i.name)).toEqual(['Chicken breast', 'Rice, boiled', 'Salad', 'Sauce']);
    expect(fakeAnalyzeMeal('lv')).toEqual(fakeAnalyzeMeal());
  });

  it('asks Claude for English recipes and checks them with the English rules', async () => {
    const recipe = {
      title: 'Lentil stew with carrots',
      minutes: 30,
      servings: 2,
      servingGrams: 400,
      ingredients: [{ name: 'Red lentils', amount: '200 g' }, { name: 'Medium carrots', amount: '2' }, { name: 'Vegetable stock', amount: '1 l' }],
      steps: ['Fry the carrots, add the lentils and stock, and simmer for 20 minutes.'],
      perServing: { kcal: 420, proteinG: 26, carbsG: 60, fatG: 5, fibreG: 14 },
      why: '+26 g protein for dinner',
      tags: ['30 min', 'vegan'],
    };
    create.mockResolvedValueOnce(
      reply({
        recipes: [
          recipe,
          { ...recipe, title: 'Chicken stew', ingredients: [{ name: 'Chicken fillet', amount: '300 g' }, { name: 'Rice', amount: '120 g' }] }, // not vegan
          { ...recipe, title: 'Guilt-free lentil bowl' }, // diet framing
        ],
      }),
    );
    const res = await ai.recipes.recipes(
      { date: '2026-09-27', lang: 'en', sex: 'f', care: false, mealType: 'dinner', remaining: { kcal: 700, proteinG: 42, carbsG: 30, fatG: 8, fibreG: 7 }, focus: 'protein', preferences: { diet: 'vegan', avoid: [] } },
      log,
    );
    expect(res.aiGenerated).toBe(true);
    expect(res.recipes).toHaveLength(3);
    expect(res.recipes[0]).toMatchObject({ title: 'Lentil stew with carrots', why: '+26 g protein for dinner' });
    // The two rejected ones are replaced by curated English recipes that fit the diet.
    for (const r of res.recipes.slice(1)) {
      expect(r.title).not.toMatch(/chicken|guilt|[āčēģīķļņšūž]/i);
      expect(r.why).toMatch(/^\+\d+ g protein for dinner$/);
    }
    const params = create.mock.calls[0]![0];
    expect(params.system[0].text).toContain('English only');
    expect(params.system[0].text).toBe(toneSystem('en')); // shared with the other copy routes, so it is cached once
    expect(params.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(params.messages[0].content).toContain('Suggest 3 meal ideas for the meal "dinner"');
  });
});

describe('fallback to the fake provider', () => {
  it('on thrown errors (network, 5xx)', async () => {
    create.mockRejectedValueOnce(new Anthropic.APIConnectionError({ message: 'connection reset' }));
    expect(await ai.food.analyzeMeal(JPEG_BASE64, 'image/jpeg', log)).toEqual(fakeAnalyzeMeal());
    create.mockRejectedValueOnce(new Error('boom'));
    expect(await ai.food.parseText('2 olas un maize', log)).toEqual(fakeParseText('2 olas un maize'));
    create.mockRejectedValueOnce(new Error('boom'));
    expect(await ai.tone.tip(input, [], log)).toEqual(fakeTip(input, []));
  });

  it('on stop_reason refusal and max_tokens', async () => {
    create.mockResolvedValueOnce(reply(undefined, 'refusal'));
    expect(await ai.food.analyzeMeal(JPEG_BASE64, 'image/jpeg', log)).toEqual(fakeAnalyzeMeal());
    create.mockResolvedValueOnce(reply('{"items": [', 'max_tokens'));
    expect(await ai.food.analyzeMeal(JPEG_BASE64, 'image/jpeg', log)).toEqual(fakeAnalyzeMeal());
  });

  it('on output that breaks the copy rules', async () => {
    create.mockResolvedValueOnce(reply({ angle: 'overall', body: 'Lieliski! 🎉 Turpini tā.', highlight: null }));
    expect((await ai.tone.tip(input, [], log)).body).toBe(fakeTip(input, []).body);
    create.mockResolvedValueOnce(reply({ question: 'Kā gāja?', options: [{ label: 'Labi', reply: 'Super.' }] }));
    const q = await ai.tone.weeklyQuestion(input, log);
    expect(q.options).toHaveLength(4);
    create.mockResolvedValueOnce(reply({ title: 'Ūdens', body: 'x'.repeat(200) }));
    expect((await ai.tone.pushCopy('water', input, undefined, log)).title).toBe('Ūdens: 1,2 no 2,3 l');
  });

  it('drops a highlight that is not in the body', async () => {
    create.mockResolvedValueOnce(reply({ angle: 'protein', body: 'Olbaltumvielas: 68 no 110 g.', highlight: '42 g' }));
    expect((await ai.tone.tip(input, [], log)).highlight).toBeNull();
  });
});

describe('through the HTTP API', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await makeApp({ ai });
  });
  afterAll(() => ctx.app.close());

  it('POST /meals/analyze still answers when Claude fails', async () => {
    await resetDb();
    create.mockRejectedValue(new Anthropic.APIConnectionError({ message: 'down' }));
    const call = authed(ctx.app, (await loginByEmail(ctx.app, 'ai@example.lv')).accessToken);
    const res = await call({
      method: 'POST',
      url: '/v1/meals/analyze',
      payload: { imageBase64: JPEG_BASE64, mediaType: 'image/jpeg', takenAt: '2026-09-27T13:05:00+03:00' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().items).toHaveLength(4);
    expect(create).toHaveBeenCalled();
    create.mockReset();
  });
});
