import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Me, MealType, Nutrients, Report } from '../../shared/api';
import { addDays, lastNDates } from '../../shared/dates';
import { computeTargets } from '../../shared/targets';
import { analysisUsage, users } from '../src/db/schema';
import { zonedTime } from '../src/lib/time';
import { CARE_EMAIL, ILZE_EMAIL, ILZE_PROFILE, seedIlze, seedMarta } from '../src/seed-data';
import { foodGroup, foodName } from '../src/services/food-groups';
import { TEST_PRO_ANALYSES_PER_DAY } from '../src/services/quota';
import { buildReport, type ReportInput } from '../src/services/report';
import { authed, db, JPEG_BASE64, loginByEmail, makeApp, resetDb, type TestContext } from './helpers';

const TODAY = '2026-09-27';
const NOW = zonedTime(TODAY, '18:30', 'Europe/Riga');
const END = addDays(TODAY, -1);
const n = (kcal: number, proteinG: number, fibreG = 0, calciumMg?: number): Nutrients => ({ kcal, proteinG, carbsG: 10, fatG: 5, fibreG, ...(calciumMg === undefined ? {} : { calciumMg }) });

describe('food groups', () => {
  it.each([
    ['Olas, vārītas', 'protein'], ['Līdakas kotletes', 'protein'], ['Turku zirņi', 'protein'], ['Kaņepju proteīns', 'protein'], ['Chicken breast', 'protein'],
    ['Burkānu salāti', 'vegetables'], ['Cepti dārzeņi ar eļļu', 'vegetables'], ['Puķkāposti', 'vegetables'], ['Lociņi', 'vegetables'],
    ['Āboli', 'fruit'], ['Rozīnes', 'fruit'], ['Pineapple', 'fruit'], ['Peach', 'fruit'],
    ['Rupjmaize', 'grains'], ['Auzu putra ar ogām', 'grains'], ['Kartupeļi, vārīti', 'grains'], ['Rīsi, vārīti', 'grains'], ['Banana bread', 'grains'], ['Čabata', 'grains'],
    ['Biezpiens, 5 %', 'dairy'], ['Jogurts ar granolu', 'dairy'], ['Zilais siers', 'dairy'], ['Greek yoghurt', 'dairy'],
    ['Rieksti', 'fats'], ['Zemesriekstu sviests', 'fats'], ['Olīveļļa', 'fats'], ['Peanut butter', 'fats'],
    ['Proteīna batoniņš', 'snacks'], ['Siera rauši', 'snacks'], ['Šokolādes konfektes', 'snacks'], ['Protein bar', 'snacks'],
    ['Kafija ar pienu', 'drinks'], ['Auzu piens', 'drinks'], ['Tēja', 'drinks'], ['Oat milk', 'drinks'], ['Watermelon', 'fruit'],
    ['Vistas zupa', 'dishes'], ['Salātu mērce ar eļļu', 'dishes'], ['Sviestmaize ar sieru', 'dishes'], ['Kaut kas nezināms', 'dishes'],
  ])('%s → %s', (name, group) => expect(foodGroup(name)).toBe(group));

  it('drops the detail after a comma or bracket', () => {
    expect(foodName('Griķi, vārīti')).toBe('Griķi');
    expect(foodName('Rīsi (vārīti)')).toBe('Rīsi');
  });
});

describe('buildReport', () => {
  const targets = { ...computeTargets(ILZE_PROFILE), proteinG: 100, fibreG: 25, calciumMg: 1000 };
  const meal = (date: string, type: MealType, ...items: [string, number, Nutrients][]) => ({ date, type, items: items.map(([name, grams, per100g]) => ({ name, grams, per100g })) });
  const input = (over: Partial<ReportInput> = {}): ReportInput => ({ end: END, days: 7, meals: [], water: [], steps: [], nights: [], trainingDates: [], targets, care: false, ...over });
  const week = lastNDates(END, 7);
  const cottage: [string, number, Nutrients] = ['Biezpiens, 5 %', 150, n(120, 17, 0, 85)];
  const buckwheat: [string, number, Nutrients] = ['Griķi, vārīti', 200, n(92, 3.4, 2.7, 7)];
  const chocolate: [string, number, Nutrients] = ['Šokolāde', 100, n(550, 6, 8, 200)];

  it('needs three days with two meals; half-logged days do not count', () => {
    const r = buildReport(input({ meals: [...week.slice(0, 2).flatMap((d) => [meal(d, 'breakfast', cottage), meal(d, 'lunch', buckwheat)]), meal(week[2]!, 'lunch', buckwheat)] }));
    expect(r).toMatchObject({ enough: false, loggedDays: 2, averages: [], helpers: [] });
  });

  it('averages against targets and the period before, and what is easy to add', () => {
    const before = lastNDates(addDays(END, -7), 7);
    const r = buildReport(
      input({
        meals: [
          ...week.flatMap((d) => [meal(d, 'breakfast', cottage), meal(d, 'lunch', buckwheat, chocolate)]),
          meal(week[0]!, 'lunch', cottage),
          ...before.flatMap((d) => [meal(d, 'breakfast', cottage), meal(d, 'lunch', cottage)]),
        ],
        water: week.map((date) => ({ date, ml: 2000 })),
      }),
    );
    expect(r).toMatchObject({ enough: true, loggedDays: 7, periodStart: week[0], periodEnd: END });
    const protein = r.averages.find((a) => a.key === 'proteinG')!;
    expect(protein).toMatchObject({ target: 100, prev: 51 });
    expect(protein.avg).toBe(42); // 25.5 + 6.8 + 6, plus one extra portion in seven days
    expect(r.averages.find((a) => a.key === 'waterMl')).toMatchObject({ avg: 2000, prev: null });
    expect(r.averages.some((a) => a.key === 'steps')).toBe(false);
    // Usual portion, most nutrient for its energy first, and never sweets.
    const help = r.helpers.find((h) => h.nutrient === 'proteinG')!;
    expect(help.foods[0]).toEqual({ name: 'Biezpiens', grams: 150, adds: 26 });
    expect(JSON.stringify(r.helpers)).not.toContain('Šokolāde');
    // A second lunch entry is still one lunch.
    expect(r.meals.perDay).toBe(2);
    expect(r.groups.map((g) => g.group)).toEqual(['grains', 'dairy', 'snacks']);
    expect(r.groups[1]).toEqual({ group: 'dairy', days: 7, foods: [{ name: 'Biezpiens', times: 8 }] });
    expect(r.sources.find((s) => s.nutrient === 'proteinG')!.foods[0]!.name).toBe('Biezpiens');
  });

  it('leaves calcium out when most entries do not have it', () => {
    const r = buildReport(input({ meals: week.flatMap((d) => [meal(d, 'breakfast', ['Olas', 100, n(156, 12)]), meal(d, 'lunch', buckwheat)]) }));
    expect(r.averages.some((a) => a.key === 'calciumMg')).toBe(false);
    expect(r.helpers.some((h) => h.nutrient === 'calciumMg')).toBe(false);
  });

  it('compares training days only with enough of both, and care mode has no energy target', () => {
    const meals = week.flatMap((d, i) => [meal(d, 'breakfast', cottage), meal(d, 'lunch', i < 3 ? buckwheat : cottage)]);
    expect(buildReport(input({ meals, trainingDates: week.slice(0, 3) })).training).toEqual({ days: 3, proteinG: 32, otherProteinG: 51 });
    expect(buildReport(input({ meals, trainingDates: week.slice(0, 2) })).training).toBeNull();
    const care = buildReport(input({ meals, trainingDates: week.slice(0, 3), care: true }));
    expect(care.training).toBeNull();
    for (const key of ['kcal', 'carbsG', 'fatG']) expect(care.averages.find((a) => a.key === key)!.target).toBeNull();
  });
});

describe('Pro test mode and the report route', () => {
  let ctx: TestContext;
  let now = NOW;
  beforeAll(async () => {
    ctx = await makeApp({ now: () => now });
  });
  afterAll(() => ctx.app.close());
  beforeEach(async () => {
    now = NOW;
    await resetDb();
    await seedIlze(db, TODAY, NOW);
    await seedMarta(db, TODAY, NOW);
  });
  const login = async (c: TestContext, email: string) => authed(c.app, (await loginByEmail(c.app, email)).accessToken);
  const me = async (call: ReturnType<typeof authed>) => (await call({ method: 'GET', url: '/v1/me' })).json() as Me;

  it('is switched on and off by the user and ends by itself after 30 days', async () => {
    const ilze = await login(ctx, ILZE_EMAIL);
    expect(await me(ilze)).toMatchObject({ plan: 'free', proTest: { available: true, until: null } });
    expect((await ilze({ method: 'GET', url: '/v1/insights/report' })).statusCode).toBe(402);
    const on = (await ilze({ method: 'PUT', url: '/v1/me/pro-test', payload: { enabled: true } })).json() as Me;
    expect(on.plan).toBe('pro');
    expect(on.proTest!.until).toBe(new Date(NOW.getTime() + 30 * 86_400_000).toISOString());
    expect((await ilze({ method: 'GET', url: `/v1/insights/weekly?date=${TODAY}` })).statusCode).toBe(200);
    expect(((await ilze({ method: 'PUT', url: '/v1/me/pro-test', payload: { enabled: false } })).json() as Me).plan).toBe('free');

    await ilze({ method: 'PUT', url: '/v1/me/pro-test', payload: { enabled: true } });
    await db.update(users).set({ proTestUntil: new Date(NOW.getTime() - 1000) }).where(eq(users.email, ILZE_EMAIL));
    expect(await me(ilze)).toMatchObject({ plan: 'free', proTest: { available: true, until: null } });
  });

  it('does not touch a paid plan', async () => {
    const ilze = await login(ctx, ILZE_EMAIL);
    await db.update(users).set({ plan: 'pro' }).where(eq(users.email, ILZE_EMAIL));
    expect((await me(ilze)).proTest!.available).toBe(false);
    expect(((await ilze({ method: 'PUT', url: '/v1/me/pro-test', payload: { enabled: false } })).json() as Me).plan).toBe('pro');
  });

  it('has a daily photo ceiling, which a paid plan does not', async () => {
    const ilze = await login(ctx, ILZE_EMAIL);
    const id = (await me(ilze)).id;
    await ilze({ method: 'PUT', url: '/v1/me/pro-test', payload: { enabled: true } });
    const photo = () => ilze({ method: 'POST', url: '/v1/meals/analyze', payload: { imageBase64: JPEG_BASE64, mediaType: 'image/jpeg', takenAt: NOW.toISOString() } });
    expect((await photo()).statusCode).toBe(200);
    await db.update(analysisUsage).set({ count: TEST_PRO_ANALYSES_PER_DAY }).where(and(eq(analysisUsage.userId, id), eq(analysisUsage.date, TODAY)));
    expect((await photo()).statusCode).toBe(402);
    await db.update(users).set({ plan: 'pro' }).where(eq(users.id, id));
    expect((await photo()).statusCode).toBe(200);
  });

  it('is not there when the server does not offer it', async () => {
    const off = await makeApp({ now: () => NOW, config: { proTest: false } });
    try {
      const ilze = await login(off, ILZE_EMAIL);
      expect((await me(ilze)).proTest!.available).toBe(false);
      expect((await ilze({ method: 'PUT', url: '/v1/me/pro-test', payload: { enabled: true } })).statusCode).toBe(404);
    } finally {
      await off.app.close();
    }
  });

  it('reports on the seeded month', async () => {
    const ilze = await login(ctx, ILZE_EMAIL);
    await ilze({ method: 'PUT', url: '/v1/me/pro-test', payload: { enabled: true } });
    const get = async (days: number) => (await ilze({ method: 'GET', url: `/v1/insights/report?date=${TODAY}&days=${days}` })).json() as Report;
    const w = await get(7);
    expect(w).toMatchObject({ days: 7, enough: true, loggedDays: 7, periodEnd: END });
    expect(w.averages.map((a) => a.key)).toEqual(['kcal', 'proteinG', 'carbsG', 'fatG', 'fibreG', 'calciumMg', 'waterMl', 'steps', 'sleepMin']);
    expect(w.averages.every((a) => a.prev !== null)).toBe(true);
    expect((await get(30)).loggedDays).toBe(28);
    expect((await ilze({ method: 'GET', url: '/v1/insights/report?days=9' })).statusCode).toBe(400);

    const marta = await login(ctx, CARE_EMAIL);
    await marta({ method: 'PUT', url: '/v1/me/pro-test', payload: { enabled: true } });
    const c = (await marta({ method: 'GET', url: `/v1/insights/report?date=${TODAY}` })).json() as Report;
    expect(c.averages.find((a) => a.key === 'kcal')?.target ?? null).toBeNull();
  });
});
