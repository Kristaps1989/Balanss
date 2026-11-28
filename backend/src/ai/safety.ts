import type { FastifyBaseLogger } from 'fastify';

import type { Sex } from '../../../shared/api';
import type { Lang } from '../../../shared/i18n';
import { copyViolation, KCAL_FLOOR, mentionsKcalBelow } from '../../../shared/safety';

/**
 * Ethics / safety gate for every piece of generated copy (tips, pushes, weekly
 * questions and replies, insights, weekly summaries, recipe texts).
 *
 * Wraps the shared rules (`copyViolation`, `mentionsKcalBelow`) and adds the
 * backend's own checks: length, emoji, markup, and a few extra phrasings that
 * frame food as something to restrict or that turn meal ideas into "diet food".
 * In care mode anything about deficits or weight loss is rejected as well.
 * The phrase lists exist per language; `ctx.lang` is the language the text was
 * written in.
 *
 * Claude output that fails any check is dropped and replaced by the reviewed
 * templates; the reason (never the content) is logged.
 */

const EMOJI = /\p{Extended_Pictographic}/u;

/** Backend-only additions to shared BANNED_PATTERNS (lower-case Latvian stems). */
const EXTRA_PATTERNS: { re: RegExp; why: string }[] = [
  { re: /ēd(ie)? mazāk|samazin(i|ā) (porcij|ēdien|maltīt)|atsakies no|aizliegt|nedrīkst ēst|ierobežo(t|jot|) (ēdien|kalorij|ēšan)|neēd\p{L}*/iu, why: 'restriction' },
  // "izlaist" / "izlaid" anywhere together with a meal word ("vakariņas vari izlaist").
  { re: /^(?=.*izlai[ds])(?=.*(maltīt|brokast|pusdien|vakariņ|ēdienreiz))/is, why: 'restriction' },
  { re: /mazkalorij|zemas kaloritātes|low.?cal|diētisk|bez vainas apziņas|grēcīg/i, why: 'diet framing' },
  { re: /jānopelna|jāatstrādā|par sodu/i, why: 'compensation' },
  { re: /figūr|ķermeņa form|izskat(ie)?s (labāk|tievāk)|vēder(a|u) (tauk|plakan)/i, why: 'body talk' },
];

/** The same additions for English copy (on top of shared BANNED_PATTERNS_EN). */
const EXTRA_PATTERNS_EN: { re: RegExp; why: string }[] = [
  {
    re: /\beat(ing)? less\b|cut (down|back) on|smaller portions?|reduce (your |the )?(portions?|food|meals?)|give up (food|eating|carbs|sugar|bread)|not allowed to eat|forbidden|must ?n[o']t eat|restrict(ing)? (your )?(food|calories|eating|intake)|limit(ing)? (your )?(food|calories|eating|intake)|cut out (carbs|sugar|bread|fat|meals?)/i,
    why: 'restriction',
  },
  // "skip" anywhere together with a meal word ("dinner is one you can skip").
  { re: /^(?=.*\bskip)(?=.*(meal|breakfast|lunch|dinner|supper))/is, why: 'restriction' },
  { re: /low.?cal|low in calories|diet (food|meal|dish|version|friendly)|guilt.?free|sinful|naughty|cheat (day|meal)/i, why: 'diet framing' },
  { re: /(have|need|got) to earn|must earn|deserve(d)? (it|that|your|a)\b|as (a )?punishment|walk it off/i, why: 'compensation' },
  { re: /your figure|body shape|look(ing)? (better|slimmer|thinner|leaner)|belly fat|flat(ter)? (belly|stomach|tummy)|\bslim(mer|ming)?\b|\bskinny\b/i, why: 'body talk' },
];

/** In care mode no deficit or weight-loss content at all. */
const CARE_PATTERNS: RegExp = /deficīt|svara (zudum|samazin|kritum)|samazināt svaru|nomest svaru|tievē|mazāk kalorij|mazāk kcal|kcal (atlik|paliek)|atlikušās kcal|pārsniedz|virs mērķa|par daudz/i;

const CARE_PATTERNS_EN: RegExp =
  /deficit|weight (loss|reduction|drop)|(lose|losing|lost|reduce|reducing|drop|shed) (your |some |the )?weight|slimm|fewer (calories|kcal)|less (calories|kcal)|kcal (left|remaining|to go)|(remaining|leftover) (kcal|calories)|calories (left|remaining|to go)|exceed|(over|above|past) (your |the )?(target|goal|limit)|too (much|many)/i;

export interface SafetyContext {
  sex: Sex;
  /** Language the copy is written in: picks the banned-phrase lists. */
  lang: Lang;
  /** Care mode active: stricter rules. */
  care?: boolean;
}

/**
 * Why `text` may not be shown, or null when it is fine.
 * `max` is the length limit for this piece of copy.
 */
export function copyIssue(text: string, max: number, ctx: SafetyContext): string | null {
  const t = text.trim();
  if (!t) return 'empty';
  if (t.length > max) return 'length';
  if (EMOJI.test(t)) return 'emoji';
  if (/[<>{}]/.test(t)) return 'markup';
  const shared = copyViolation(t, ctx.lang);
  if (shared) return shared;
  if (mentionsKcalBelow(t, KCAL_FLOOR[ctx.sex])) return 'kcal below floor';
  const lower = ` ${t.toLowerCase()} `;
  for (const p of ctx.lang === 'en' ? EXTRA_PATTERNS_EN : EXTRA_PATTERNS) if (p.re.test(lower)) return p.why;
  if (ctx.care && (ctx.lang === 'en' ? CARE_PATTERNS_EN : CARE_PATTERNS).test(lower)) return 'care mode';
  return null;
}

/** First issue among several texts (each with its own limit), or null. */
export function firstIssue(texts: [string, number][], ctx: SafetyContext): string | null {
  for (const [text, max] of texts) {
    const issue = copyIssue(text, max, ctx);
    if (issue) return issue;
  }
  return null;
}

/** Log a rejected AI output: route and reason only, never the text. */
export function logSafetyRejection(log: FastifyBaseLogger, route: string, reason: string): void {
  log.warn({ ai: { route, reason: `safety:${reason}` } }, 'ai call failed, using fallback copy');
}
