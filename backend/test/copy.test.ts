import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { NutritionStats, Tip, WeeklyQuestion } from '../../shared/api';
import { addDays, mondayOf } from '../../shared/dates';
import { healthDays, insights, tips, users, weeklyQuestions } from '../src/db/schema';
import { localNow, zonedTime } from '../src/lib/time';
import { ILZE_EMAIL, seedIlze } from '../src/seed-data';
import { clearGeneratedCopy } from '../src/services/copy';
import { authed, db, loginByEmail, makeApp, resetDb, type TestContext } from './helpers';

const SUNDAY = '2026-09-27';
let ctx: TestContext;
let call: ReturnType<typeof authed>;

beforeAll(async () => {
  ctx = await makeApp();
});
afterAll(() => ctx.app.close());
beforeEach(async () => {
  await resetDb();
  await seedIlze(db, SUNDAY);
  call = authed(ctx.app, (await loginByEmail(ctx.app, ILZE_EMAIL)).accessToken);
});

describe('tips', () => {
  it('generates today’s tip once in the user’s tone (Home copy for Ilze)', async () => {
    const res = await call({ method: 'GET', url: `/v1/tips/today?date=${SUNDAY}` });
    expect(res.statusCode).toBe(200);
    const tip = res.json() as Tip;
    // Plan tone, built from the foods Ilze logs most often (seed data), softened because her sleep was short.
    expect(tip).toMatchObject({ date: SUNDAY, tone: 'plan', accepted: false, highlight: 'olas, vārītas', aiGenerated: false });
    expect(tip.body).toMatch(/^Olbaltumvielas \d+ g jau ir, vēl 42 g\. Plāns no tā, ko ēd bieži: olas, vārītas .*vakariņās\. Miegs bija nedaudz īsāks — tāpēc šodien bez spiediena\.$/);
    const again = (await call({ method: 'GET', url: `/v1/tips/today?date=${SUNDAY}` })).json() as Tip;
    expect(again.id).toBe(tip.id);
    expect(await db.select().from(tips).where(eq(tips.date, SUNDAY))).toHaveLength(1);
  });

  it('POST /tips/next gives a different tip each time and becomes today’s tip', async () => {
    const first = (await call({ method: 'GET', url: `/v1/tips/today?date=${SUNDAY}` })).json() as Tip;
    const second = (await call({ method: 'POST', url: `/v1/tips/next?date=${SUNDAY}` })).json() as Tip;
    const third = (await call({ method: 'POST', url: `/v1/tips/next?date=${SUNDAY}` })).json() as Tip;
    expect(new Set([first.body, second.body, third.body]).size).toBe(3);
    expect(second.highlight === null || second.body.includes(second.highlight)).toBe(true);
    const today = (await call({ method: 'GET', url: `/v1/tips/today?date=${SUNDAY}` })).json() as Tip;
    expect(today.id).toBe(third.id);
  });

  it('writes the tip again after a meal is logged, from the new numbers', async () => {
    const before = (await call({ method: 'GET', url: `/v1/tips/today?date=${SUNDAY}` })).json() as Tip;
    const per100g = { kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6, fibreG: 0, calciumMg: 15 };
    const meal = { date: SUNDAY, type: 'dinner', eatenAt: '2026-09-27T19:00:00+03:00', source: 'text', items: [{ name: 'Vistas fileja', grams: 150, per100g }] };
    expect((await call({ method: 'POST', url: '/v1/meals', payload: meal })).statusCode).toBe(200);
    const after = (await call({ method: 'GET', url: `/v1/tips/today?date=${SUNDAY}` })).json() as Tip;
    expect(after.id).not.toBe(before.id);
    expect(after.body).not.toBe(before.body);
    // Nothing new since: the same tip again.
    expect(((await call({ method: 'GET', url: `/v1/tips/today?date=${SUNDAY}` })).json() as Tip).id).toBe(after.id);
  });

  describe('once the tip is done, the focus moves on', () => {
    const today = async () => (await call({ method: 'GET', url: `/v1/tips/today?date=${SUNDAY}` })).json() as Tip;
    const row = async (id: string) => (await db.select().from(tips).where(eq(tips.id, id)))[0]!;
    /** The tip on screen, about the given subject. */
    const showing = async (angle: Tip['angle']) => {
      const t = await today();
      await db.update(tips).set({ angle }).where(eq(tips.id, t.id));
      return t;
    };
    const water = (ml: number) => call({ method: 'POST', url: '/v1/water', payload: { date: SUNDAY, ml } });

    it('water: after the glass, a different subject; the tip is kept as followed', async () => {
      const t = await showing('water');
      await water(100);
      expect((await today()).id).toBe(t.id); // not a glass yet
      await water(150);
      const next = await today();
      expect(next.id).not.toBe(t.id);
      expect(next.angle).not.toBe('water');
      expect(next.accepted).toBe(false);
      expect(await row(t.id)).toMatchObject({ accepted: true, dismissed: false });
      expect((await today()).id).toBe(next.id);
    });
    it('never says the targets are met when they are not, whatever was dismissed', async () => {
      for (let i = 0; i < 9; i++) {
        const t = (await call({ method: 'POST', url: `/v1/tips/next?date=${SUNDAY}` })).json() as Tip;
        expect(t.body).not.toMatch(/mērķi ir izpildīti/);
      }
    });
    it('water drunk does not touch a tip about something else', async () => {
      const t = await showing('protein');
      await water(500);
      expect((await today()).id).toBe(t.id);
    });
    it('steps: when the target is reached, or after a walk once accepted', async () => {
      const t = await showing('steps');
      const base = (await row(t.id)).baseSteps!;
      const walk = (steps: number) => db.update(healthDays).set({ steps }).where(eq(healthDays.date, SUNDAY));
      await walk(base + 1000);
      expect((await today()).id).toBe(t.id);
      await call({ method: 'POST', url: `/v1/tips/${t.id}/accept` });
      const next = await today();
      expect(next.id).not.toBe(t.id);
      expect(next.angle).not.toBe('steps');
      await db.update(tips).set({ angle: 'steps' }).where(eq(tips.id, next.id));
      await walk(20_000);
      expect((await today()).id).not.toBe(next.id);
    });
    it('food: an accepted tip stays until the next meal', async () => {
      const t = await showing('protein');
      await call({ method: 'POST', url: `/v1/tips/${t.id}/accept` });
      expect((await today()).id).toBe(t.id);
      const per100g = { kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6, fibreG: 0, calciumMg: 15 };
      await call({ method: 'POST', url: '/v1/meals', payload: { date: SUNDAY, type: 'dinner', eatenAt: '2026-09-27T19:00:00+03:00', source: 'text', items: [{ name: 'Vistas fileja', grams: 150, per100g }] } });
      const next = await today();
      expect(next.id).not.toBe(t.id);
      expect(next.angle).not.toBe('protein');
      expect((await row(t.id)).accepted).toBe(true);
    });
  });

  it('accepts a tip', async () => {
    const tip = (await call({ method: 'GET', url: `/v1/tips/today?date=${SUNDAY}` })).json() as Tip;
    const res = await call({ method: 'POST', url: `/v1/tips/${tip.id}/accept` });
    expect(res.json()).toMatchObject({ id: tip.id, accepted: true });
    expect((await call({ method: 'POST', url: '/v1/tips/00000000-0000-4000-8000-000000000000/accept' })).statusCode).toBe(404);
  });

  it('follows the tone preference', async () => {
    await call({ method: 'PUT', url: '/v1/me/tone', payload: { preference: 'gentle' } });
    const tip = (await call({ method: 'GET', url: `/v1/tips/today?date=2026-09-26` })).json() as Tip;
    expect(tip.tone).toBe('gentle');
    expect(tip.body).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe('weekly question', () => {
  it('is null early in the week when none exists', async () => {
    const res = await call({ method: 'GET', url: '/v1/weekly-question?date=2026-09-23' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toBeNull();
  });

  it('is generated on Friday–Sunday for the week’s Monday, then answered', async () => {
    const q = (await call({ method: 'GET', url: `/v1/weekly-question?date=${SUNDAY}` })).json() as WeeklyQuestion;
    expect(q.week).toBe('2026-09-21');
    // Based on the strongest finding that was not last week's topic (last week: bedtime).
    expect(q.question).toBe('Kas tev šonedēļ palīdzēja dzert pietiekami daudz ūdens?');
    expect(q.basedOn).toBe('Ūdens mērķis sasniegts 5 no 7 dienām.');
    expect(q.aiGenerated).toBe(false);
    expect(q.options).toHaveLength(4);
    expect(q.options[0]!.reply).toContain('5 no 7 dienām');
    expect(q.options[3]!.label).toBe('Grūti pateikt');
    expect(q.answerIndex).toBeNull();

    // The same question is returned for the rest of the week, even on Monday–Thursday of it.
    const again = (await call({ method: 'GET', url: '/v1/weekly-question?date=2026-09-22' })).json() as WeeklyQuestion;
    expect(again.id).toBe(q.id);

    const answered = await call({ method: 'POST', url: `/v1/weekly-question/${q.id}/answer`, payload: { optionIndex: 2 } });
    expect(answered.json()).toMatchObject({ id: q.id, answerIndex: 2 });
    expect((await call({ method: 'POST', url: `/v1/weekly-question/${q.id}/answer`, payload: { optionIndex: 4 } })).statusCode).toBe(400);
  });
});

describe('language of the copy', () => {
  /** Requests as the app sends them: the language rides on Accept-Language. */
  const as = (lang: string) => (opts: Parameters<typeof call>[0]) => call({ ...opts, headers: { 'accept-language': lang } });
  const LATVIAN_LETTERS = /[āčēģīķļņšūž]/i;
  const langOf = async () => (await db.select({ lang: users.lang }).from(users).where(eq(users.email, ILZE_EMAIL)))[0]!.lang;

  it('an English app gets English copy; switching to Latvian rewrites it the same day', async () => {
    // The switch clears the copy of the real "today", so the sample day is seeded there.
    const today = localNow('Europe/Riga').date;
    await resetDb();
    await seedIlze(db, today);
    call = authed(ctx.app, (await loginByEmail(ctx.app, ILZE_EMAIL)).accessToken);
    expect(await langOf()).toBe('lv'); // no header yet: an app from before English existed

    const en = (await as('en-GB,en;q=0.9')({ method: 'GET', url: '/v1/tips/today' })).json() as Tip;
    expect(await langOf()).toBe('en');
    expect(en).toMatchObject({ date: today, tone: 'plan', aiGenerated: false });
    expect(en.body).toMatch(/^Protein \d+ g so far, \d+ g to go\. Plan from what you often eat: .+ for dinner\./);
    expect(en.body).not.toMatch(/jau ir|vakariņās|Plāns/);
    expect(((await as('en')({ method: 'GET', url: '/v1/tips/today' })).json() as Tip).id).toBe(en.id);
    const enStats = (await as('en')({ method: 'GET', url: '/v1/stats/nutrition?days=7' })).json() as NutritionStats;
    expect(enStats.insight).toMatch(/^[\d,]+ kcal on average against a target of 1,750\. Protein averages \d+ g of 110 g/);

    const lv = (await as('lv-LV,lv;q=0.9,en;q=0.8')({ method: 'GET', url: '/v1/tips/today' })).json() as Tip;
    expect(await langOf()).toBe('lv');
    expect(lv.id).not.toBe(en.id);
    expect(lv.body).toMatch(/^Olbaltumvielas \d+ g jau ir, vēl \d+ g\. Plāns no tā, ko ēd bieži: .+ vakariņās\./);
    expect(await db.select().from(tips).where(eq(tips.date, today))).toHaveLength(1);
    const lvStats = (await as('lv')({ method: 'GET', url: '/v1/stats/nutrition?days=7' })).json() as NutritionStats;
    expect(lvStats.insight).toMatch(/^Vidēji [\d ]+ kcal pret mērķi 1 750\. Olbaltumvielas vidēji/);

    // A request without the header leaves the language (and the tip) alone.
    expect(((await call({ method: 'GET', url: '/v1/tips/today' })).json() as Tip).id).toBe(lv.id);
    expect(await langOf()).toBe('lv');
  });

  it('the weekly question follows the language until it is answered', async () => {
    const today = localNow('Europe/Riga').date;
    await resetDb();
    await seedIlze(db, today);
    call = authed(ctx.app, (await loginByEmail(ctx.app, ILZE_EMAIL)).accessToken);
    // Asked for the Sunday of the current week, so the question is generated whatever weekday the test runs on.
    const url = `/v1/weekly-question?date=${addDays(mondayOf(today), 6)}`;

    const en = (await as('en')({ method: 'GET', url })).json() as WeeklyQuestion;
    expect(en.options).toHaveLength(4);
    expect(en.options[3]!.label).toBe('Hard to say');
    expect(`${en.question} ${en.options.map((o) => `${o.label} ${o.reply}`).join(' ')} ${en.basedOn ?? ''}`).not.toMatch(LATVIAN_LETTERS);

    const lv = (await as('lv')({ method: 'GET', url })).json() as WeeklyQuestion;
    expect(lv.id).not.toBe(en.id);
    expect(lv.options[3]!.label).toBe('Grūti pateikt');

    // Once answered it is the user's record: it stays as it was written.
    await as('lv')({ method: 'POST', url: `/v1/weekly-question/${lv.id}/answer`, payload: { optionIndex: 0 } });
    const kept = (await as('en')({ method: 'GET', url })).json() as WeeklyQuestion;
    expect(kept).toMatchObject({ id: lv.id, answerIndex: 0, question: lv.question });
  });

  it('clearGeneratedCopy drops only what can be written again', async () => {
    const now = zonedTime(SUNDAY, '12:00', 'Europe/Riga');
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, ILZE_EMAIL));
    const userId = user!.id;
    const tip = (body: string, date: string, flags: Partial<typeof tips.$inferInsert> = {}) => ({ userId, date, tone: 'plan', body, ...flags });
    await db.insert(tips).values([
      tip('open today', SUNDAY),
      tip('dismissed today', SUNDAY, { dismissed: true }),
      tip('open yesterday', '2026-09-26'),
      tip('accepted today', SUNDAY, { accepted: true }),
      tip('reported today', SUNDAY, { hidden: true, reportReason: 'not_relevant', reportedAt: now }),
      tip('open last week', '2026-09-20'),
    ]);
    const question = (await call({ method: 'GET', url: `/v1/weekly-question?date=${SUNDAY}` })).json() as WeeklyQuestion;
    await call({ method: 'GET', url: `/v1/stats/nutrition?days=7&date=${SUNDAY}` });
    expect(await db.select().from(insights).where(eq(insights.userId, userId))).toHaveLength(1);

    const before = await db.select({ body: tips.body }).from(tips).where(eq(tips.userId, userId));

    await clearGeneratedCopy(db, userId, now);
    const left = (await db.select({ body: tips.body }).from(tips).where(eq(tips.userId, userId))).map((t) => t.body);
    // Gone: today's and yesterday's tips that were not acted on. Everything older (seed history included) stays.
    expect(before.map((t) => t.body).filter((b) => !left.includes(b)).sort()).toEqual(['dismissed today', 'open today', 'open yesterday']);
    expect(left).toEqual(expect.arrayContaining(['accepted today', 'open last week', 'reported today']));
    expect(await db.select().from(insights).where(eq(insights.userId, userId))).toHaveLength(0);
    // This week's unanswered question is gone; last week's answered one (seed data) stays.
    const questions = await db.select().from(weeklyQuestions).where(eq(weeklyQuestions.userId, userId));
    expect(questions.map((q) => [q.week, q.answerIndex])).toEqual([['2026-09-14', 1]]);
    expect(questions.some((q) => q.id === question.id)).toBe(false);

    // An answered question of this week survives the next switch.
    const again = (await call({ method: 'GET', url: `/v1/weekly-question?date=${SUNDAY}` })).json() as WeeklyQuestion;
    await call({ method: 'POST', url: `/v1/weekly-question/${again.id}/answer`, payload: { optionIndex: 1 } });
    await clearGeneratedCopy(db, userId, now);
    expect(await db.select().from(weeklyQuestions).where(and(eq(weeklyQuestions.userId, userId), eq(weeklyQuestions.id, again.id)))).toHaveLength(1);
  });
});
