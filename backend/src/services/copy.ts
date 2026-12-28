import { and, desc, eq, gt, gte, isNull } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';

import type { Tip, TipReportReason, WeeklyQuestion } from '../../../shared/api';
import { addDays, mondayOf } from '../../../shared/dates';
import { withDefaults } from '../../../shared/targets';
import { copyAiFor } from '../ai';
import type { TipAngle } from '../ai/tone-types';
import type { Db } from '../db/client';
import type { AppDeps } from '../deps';
import { healthDays, insights, meals, recipes, tips, users, weeklyQuestions, weeklySummaries, type UserRow } from '../db/schema';
import { notFound } from '../errors';
import { localNow, weekdayOf } from '../lib/time';
import { buildToneInput, toTip, toWeeklyQuestion, waterFor } from './day';
import { getPersonality } from './users';

const GLASS_ML = 250;
/** About ten minutes of walking: enough to count as having followed an accepted steps tip. */
const WALK_STEPS = 1000;

/** Whether the user has done what the tip suggests, going by what was logged since it was written. */
async function isDone(db: Db, user: UserRow, tip: typeof tips.$inferSelect, mealSince: boolean): Promise<boolean> {
  const target = withDefaults(user.targets, user.profile);
  if (tip.angle === 'water') {
    const now = await waterFor(db, user.id, tip.date);
    const base = tip.baseWaterMl ?? 0;
    return now >= base + GLASS_ML || (now > base && now >= target.waterMl);
  }
  if (tip.angle === 'steps') {
    const [h] = await db.select({ steps: healthDays.steps }).from(healthDays).where(and(eq(healthDays.userId, user.id), eq(healthDays.date, tip.date)));
    const now = h?.steps ?? 0;
    const base = tip.baseSteps ?? 0;
    return (base < target.steps && now >= target.steps) || (tip.accepted && tip.baseSteps !== null && now >= base + WALK_STEPS);
  }
  // Food: the next meal after "OK, I'll try it".
  return tip.accepted && mealSince && (tip.angle === 'protein' || tip.angle === 'fibre' || tip.angle === 'meals');
}

/**
 * Today's tip: generated once per user and date, then stored. Reported (hidden) tips are skipped.
 * - Done (the glass was drunk, the steps walked, a meal followed an accepted food tip): it is kept
 *   as followed and the focus moves on to something else.
 * - Not acted on, but a meal was logged since: it is out of date ("no protein yet" after lunch), so
 *   it is written again from the new numbers.
 */
export async function getOrCreateTip(deps: AppDeps, user: UserRow, date: string, log: FastifyBaseLogger): Promise<Tip> {
  const [existing] = await deps.db
    .select()
    .from(tips)
    .where(and(eq(tips.userId, user.id), eq(tips.date, date), eq(tips.hidden, false)))
    .orderBy(desc(tips.createdAt))
    .limit(1);
  if (existing) {
    const [newer] = await deps.db
      .select({ id: meals.id })
      .from(meals)
      .where(and(eq(meals.userId, user.id), eq(meals.date, date), gt(meals.createdAt, existing.createdAt)))
      .limit(1);
    if (await isDone(deps.db, user, existing, !!newer)) {
      if (!existing.accepted) await deps.db.update(tips).set({ accepted: true }).where(eq(tips.id, existing.id));
      return createTip(deps, user, date, log, existing.angle as TipAngle);
    }
    if (newer && !existing.accepted) {
      await deps.db.delete(tips).where(eq(tips.id, existing.id));
      return createTip(deps, user, date, log);
    }
  }
  if (existing) return toTip(existing);
  return createTip(deps, user, date, log);
}

/**
 * "Cits ieteikums": the tip on screen is marked dismissed (unless it was
 * accepted) and another one is generated, from a different angle than every
 * earlier tip of the day.
 */
export async function nextTip(deps: AppDeps, user: UserRow, date: string, log: FastifyBaseLogger): Promise<Tip> {
  const [current] = await deps.db
    .select()
    .from(tips)
    .where(and(eq(tips.userId, user.id), eq(tips.date, date), eq(tips.hidden, false)))
    .orderBy(desc(tips.createdAt))
    .limit(1);
  if (current && !current.accepted) await deps.db.update(tips).set({ dismissed: true }).where(eq(tips.id, current.id));
  return createTip(deps, user, date, log);
}

/**
 * After the pantry changes: the tip on screen is replaced by one that uses what is at home.
 * Not a "Cits ieteikums" (no dismissal is recorded); an accepted tip is kept in history.
 */
export async function refreshTip(deps: AppDeps, user: UserRow, date: string, log: FastifyBaseLogger): Promise<Tip> {
  const [current] = await deps.db
    .select()
    .from(tips)
    .where(and(eq(tips.userId, user.id), eq(tips.date, date), eq(tips.hidden, false)))
    .orderBy(desc(tips.createdAt))
    .limit(1);
  if (current && !current.accepted) await deps.db.delete(tips).where(eq(tips.id, current.id));
  return createTip(deps, user, date, log);
}

/** Reported tips are hidden for good; the reason is stored for review. The next GET /tips/today avoids its angle. */
export async function reportTip(deps: AppDeps, userId: string, id: string, reason: TipReportReason): Promise<void> {
  const rows = await deps.db
    .update(tips)
    .set({ hidden: true, reportReason: reason, reportedAt: deps.now() })
    .where(and(eq(tips.id, id), eq(tips.userId, userId)))
    .returning({ id: tips.id });
  if (!rows.length) throw notFound('Tip');
}

async function createTip(deps: AppDeps, user: UserRow, date: string, log: FastifyBaseLogger, justDone?: TipAngle): Promise<Tip> {
  const earlier = await deps.db
    .select({ body: tips.body, angle: tips.angle, hidden: tips.hidden })
    .from(tips)
    .where(and(eq(tips.userId, user.id), eq(tips.date, date)));
  const avoid = [...new Set(earlier.filter((t) => t.hidden && t.angle).map((t) => t.angle as TipAngle).concat(justDone ?? []))];
  const personality = await getPersonality(deps.db, user.id);
  const input = await buildToneInput(deps.db, deps.config, user, personality, date, undefined, avoid, deps.now());
  const tip = await copyAiFor(deps.ai, user).tone.tip(
    input,
    earlier.map((p) => p.body),
    log,
  );
  const [row] = await deps.db
    .insert(tips)
    .values({ userId: user.id, date, tone: input.tone, angle: tip.angle, body: tip.body, highlight: tip.highlight, aiGenerated: tip.aiGenerated, baseWaterMl: input.nutrition.waterMl.value, baseSteps: input.steps?.value ?? null })
    .returning();
  return toTip(row!);
}

/**
 * The weekly question for the week containing `date`. Generated for the week's
 * Monday on Friday–Sunday if missing, from the strongest finding of the last
 * 28 days; earlier in the week only an existing one is returned.
 */
export async function getWeeklyQuestion(deps: AppDeps, user: UserRow, date: string, log: FastifyBaseLogger): Promise<WeeklyQuestion | null> {
  const week = mondayOf(date);
  const [existing] = await deps.db
    .select()
    .from(weeklyQuestions)
    .where(and(eq(weeklyQuestions.userId, user.id), eq(weeklyQuestions.week, week)));
  if (existing) return toWeeklyQuestion(existing);
  if (weekdayOf(date) < 4) return null;

  const personality = await getPersonality(deps.db, user.id);
  const input = await buildToneInput(deps.db, deps.config, user, personality, date, undefined, [], deps.now());
  const q = await copyAiFor(deps.ai, user).tone.weeklyQuestion(input, log);
  await deps.db
    .insert(weeklyQuestions)
    .values({
      userId: user.id,
      week,
      tone: input.tone,
      question: q.question,
      options: q.options,
      basedOn: q.basedOn,
      basedOnKind: q.basedOnKind,
      aiGenerated: q.aiGenerated,
    })
    .onConflictDoNothing();
  const [row] = await deps.db
    .select()
    .from(weeklyQuestions)
    .where(and(eq(weeklyQuestions.userId, user.id), eq(weeklyQuestions.week, week)));
  return toWeeklyQuestion(row!);
}

/**
 * Drops the copy generated for a user in their previous language, so the next request
 * writes it again in the new one: today's tips that were not acted on, the unanswered
 * weekly question, and the cached insights, weekly summaries and recipes.
 */
export async function clearGeneratedCopy(db: Db, userId: string, now: Date = new Date()): Promise<void> {
  const [user] = await db.select({ timezone: users.timezone }).from(users).where(eq(users.id, userId));
  if (!user) return;
  // "Today" in the user's time zone, plus yesterday: covers a request made right around
  // midnight and a client whose clock (and so its ?date=) is a few hours off.
  const today = localNow(user.timezone, now).date;
  await Promise.all([
    // Tips the user has not acted on. Accepted tips stay as history; reported ones stay as records.
    db.delete(tips).where(and(eq(tips.userId, userId), gte(tips.date, addDays(today, -1)), eq(tips.accepted, false), eq(tips.hidden, false))),
    // This week's question, unless it already has an answer.
    db.delete(weeklyQuestions).where(and(eq(weeklyQuestions.userId, userId), gte(weeklyQuestions.week, mondayOf(today)), isNull(weeklyQuestions.answerIndex))),
    // Pure caches: rebuilt on the next request.
    db.delete(insights).where(eq(insights.userId, userId)),
    db.delete(weeklySummaries).where(eq(weeklySummaries.userId, userId)),
    db.delete(recipes).where(eq(recipes.userId, userId)),
  ]);
}
