import { hmToMin, minToHm } from '../../../shared/dates';
import { pick, pluralFor } from '../../../shared/i18n';
import { KCAL_FLOOR } from '../../../shared/safety';
import { copyFormat } from './copy-format';
import { foodIdeas } from './food-ideas';
import { findingQuestion, neutralOption, pickQuestionFinding } from './question-templates';
import type { PushCopy, PushKind, ToneInput, TrendsInput, TipAngle, TipResult, WeeklyQuestionResult } from './tone-types';

/**
 * Deterministic tone copy in the user's language (`input.lang`: English or
 * Latvian), built from the day's numbers. Used by the fake AI provider, when AI
 * personalisation is off, and as the fallback whenever a Claude call fails or
 * its output breaks a rule. The Latvian wording follows prototype/Tone-Compare,
 * Notif-* and Home; the English says the same in the same three styles
 * (plan & numbers / novelty / gentle, no pressure).
 *
 * Every template passes the same safety gate as Claude output
 * (test/ethics.test.ts renders a matrix of inputs through all of them, in both
 * languages). Food words follow the user's preferences (food-ideas.ts). Care
 * mode: no target framed as a limit, no push to move more; regular meals, rest
 * and gentle movement only.
 */

type InLang = Pick<ToneInput, 'lang'>;

/** "1,2 no 2,3 l" (prototype wording) / "1.2 of 2.3 l". */
function litresOf(p: { value: number; target: number }, input: InLang): string {
  const F = copyFormat(input.lang);
  return pick(input.lang, `${F.dec(p.value / 1000)} of ${F.litres(p.target)}`, `${F.dec(p.value / 1000)} no ${F.litres(p.target)}`);
}

const ratio = (p: { value: number; target: number }) => (p.target > 0 ? p.value / p.target : 1);

/** Whether every target of the day is reached; only then may a tip say so. */
const allMet = (i: ToneInput) => [i.nutrition.proteinG, i.nutrition.waterMl, i.nutrition.fibreG, i.steps].every((p) => ratio(p) >= 1);

const DEFAULT_PREFS = { diet: 'any', avoid: [] } as const;

/**
 * Angles worth talking about today, most pressing first (share of target reached;
 * lower = more pressing). Water, steps and fibre get a small handicap because they
 * usually catch up during the day, while a protein gap needs a planned meal.
 *
 * Memory: angles the user dismissed ("Cits ieteikums") or reported in the last
 * 14 days are pushed down, accepted ones slightly up. Reported angles of the
 * day (`avoidAngles`) are never used. In care mode "regular meals" comes first
 * and movement is only ever suggested gently.
 */
export function rankAngles(input: ToneInput): TipAngle[] {
  const n = input.nutrition;
  const scored: [TipAngle, number][] = [
    ['protein', ratio(n.proteinG)],
    ['water', ratio(n.waterMl) + 0.15],
    ['steps', ratio(input.steps) + (input.care ? 0.3 : 0.1)],
    ['fibre', ratio(n.fibreG) + 0.1],
  ];
  if (input.sleep) scored.push(['sleep', input.sleep.totalMin / Math.max(1, input.sleep.targetMin) + 0.05]);
  if (input.care) scored.push(['meals', -1]);
  const feedback = new Map((input.history?.tipFeedback ?? []).map((f) => [f.angle, f]));
  const avoid = new Set(input.avoidAngles ?? []);
  // Past feedback changes the order only: something not reached yet stays open however often it was waved off. Only a reported subject can drop out.
  const adjusted = scored
    .filter(([a, r]) => !avoid.has(a) && r < 1)
    .map(([a, r]): [TipAngle, number] => {
      const f = feedback.get(a);
      if (!f) return [a, r];
      return [a, r + 0.15 * Math.min(3, f.dismissed) + 0.4 * f.reported - 0.05 * Math.min(3, f.accepted)];
    });
  const open = adjusted.filter(([a, r]) => r < 1 || !feedback.get(a)?.reported).sort((a, b) => a[1] - b[1]);
  return [...open.map(([a]) => a), ...(avoid.has('overall') ? [] : (['overall'] as TipAngle[]))];
}

function sleepShort(input: ToneInput): boolean {
  return !!input.sleep && input.sleep.totalMin < input.sleep.targetMin - 20;
}

/** Latvian agrees with the user's sex; English has one form. */
function readyWord(input: Pick<ToneInput, 'sex' | 'lang'>): string {
  if (input.lang === 'en') return 'when you feel ready';
  return input.sex === 'm' ? 'kad jūties gatavs' : input.sex === 'f' ? 'kad jūties gatava' : 'kad sajūti, ka ir laiks';
}

type FoodTag = 'dairy' | 'egg' | 'fish' | 'meat' | 'pork' | 'nuts' | 'gluten';
/**
 * Stems of common products, by what they help with; tags let us respect diet and avoid-lists.
 * The names are the user's own (pantry, logged foods), so both Latvian and English stems are
 * matched whatever the app language is.
 */
const PANTRY_PROTEIN: [RegExp, FoodTag[]][] = [
  [/^ola|olas\b/, ['egg']],
  [/biezpien/, ['dairy']],
  [/jogurt/, ['dairy']],
  [/kefīr/, ['dairy']],
  [/sier/, ['dairy']],
  [/pupiņ|lēc|zirņ|aunazirņ|tofu/, []],
  [/vist|tītar|liellop|gaļ/, ['meat']],
  [/cūk|šķiņķ|bekon/, ['meat', 'pork']],
  [/zivs|zivis|las[is]|tunzi|siļķ|menc/, ['fish']],
  [/riekst/, ['nuts']],
  // English
  [/\beggs?\b|omelette?/, ['egg']],
  [/cottage cheese|quark|\bcurd/, ['dairy']],
  [/yog(h)?urt/, ['dairy']],
  [/kefir/, ['dairy']],
  [/cheese/, ['dairy']],
  [/\bbeans?\b|lentil|\bpeas?\b|chickpea|hummus/, []],
  [/chicken|turkey|beef|\bmeat/, ['meat']],
  [/pork|\bham\b|bacon/, ['meat', 'pork']],
  [/\bfish\b|salmon|tuna|herring|\bcod\b|trout|mackerel/, ['fish']],
  [/\bnuts?\b|almond|walnut|hazelnut|peanut/, ['nuts']],
];
const PANTRY_FIBRE: [RegExp, FoodTag[]][] = [
  [/auzu|pārsl/, ['gluten']],
  [/rupjmaiz|pilngrauda/, ['gluten']],
  [/griķ|brūnie rīsi|kvinoj/, []],
  [/ābol|bumbier|ogas|ogu|banān|plūm/, []],
  [/burkān|kāpost|brokol|biete|dārzeņ|ķirb/, []],
  [/pupiņ|lēc|zirņ/, []],
  // English
  [/\boats?\b|oatmeal|porridge|muesli/, ['gluten']],
  [/rye bread|whole ?grain|whole ?meal|whole ?wheat/, ['gluten']],
  [/buckwheat|brown rice|quinoa/, []],
  [/apple|\bpears?\b|berr(y|ies)|banana|plum/, []],
  [/carrot|cabbage|broccoli|beetroot|vegetable|pumpkin/, []],
  [/\bbeans?\b|lentil|\bpeas?\b|chickpea/, []],
];

function allowedTag(tag: FoodTag, p: ToneInput['preferences']): boolean {
  const avoid = p?.avoid ?? [];
  const diet = p?.diet ?? 'any';
  if (tag === 'dairy') return diet !== 'vegan' && !avoid.includes('lactose');
  if (tag === 'egg') return diet !== 'vegan' && !avoid.includes('eggs');
  if (tag === 'fish') return diet !== 'vegan' && diet !== 'vegetarian' && !avoid.includes('fish');
  if (tag === 'meat') return diet === 'any';
  if (tag === 'pork') return !avoid.includes('pork');
  if (tag === 'nuts') return !avoid.includes('nuts');
  return !avoid.includes('gluten');
}

function picksFrom(list: string[] | null | undefined, input: ToneInput, angle: TipAngle): string[] {
  if (!list?.length || (angle !== 'protein' && angle !== 'fibre')) return [];
  const table = angle === 'protein' ? PANTRY_PROTEIN : PANTRY_FIBRE;
  const picks: string[] = [];
  for (const item of list) {
    const hit = table.find(([re]) => re.test(item.toLowerCase()));
    if (hit && hit[1].every((t) => allowedTag(t, input.preferences)) && !picks.includes(item)) picks.push(item);
    if (picks.length === 2) break;
  }
  return picks;
}

/** Items from the user's pantry that fit the angle and their preferences (at most 2, in their own words). */
export const pantryPicks = (input: ToneInput, angle: TipAngle): string[] => picksFrom(input.pantry, input, angle);

/** Foods the user logs often (or favourites) that fit the angle: what they already like. */
export const likedPicks = (input: ToneInput, angle: TipAngle): string[] => picksFrom(input.likedFoods, input, angle);

/** A concrete food to name in a reminder: from the pantry first, then liked foods, then a safe default. */
export function namedFood(input: ToneInput): string {
  const or = pick(input.lang, ' or ', ' vai ');
  const p = pantryPicks(input, 'protein');
  if (p.length) return p.join(or);
  const l = likedPicks(input, 'protein');
  if (l.length) return l.join(or);
  return foodIdeas(input.preferences ?? DEFAULT_PREFS, input.lang).proteinEvening;
}

const both = (picks: string[], input: InLang) => (picks.length === 2 ? `${picks[0]} ${pick(input.lang, 'and', 'un')} ${picks[1]}` : picks[0]!);

const capital = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/** Food tip built only from what is at home. */
function pantryTip(input: ToneInput, angle: 'protein' | 'fibre', picks: string[], t: (body: string, h: string | null) => TipResult): TipResult {
  const n = input.nutrition;
  const L = (en: string, lv: string) => pick(input.lang, en, lv);
  const F = copyFormat(input.lang);
  const what = angle === 'protein' ? L('protein', 'olbaltumvielām') : L('fibre', 'šķiedrvielām');
  const gap = angle === 'protein' ? Math.max(0, Math.round(n.proteinG.target - n.proteinG.value)) : null;
  const two = both(picks, input);
  switch (input.tone) {
    case 'plan':
      return t(
        angle === 'protein'
          ? L(
              `From what's at home: ${two} for dinner — protein ${F.int(n.proteinG.value)} g so far, ${gap} g to go.`,
              `No tā, kas ir mājās: ${two} vakariņās — olbaltumvielas ${F.int(n.proteinG.value)} g jau ir, vēl ${gap} g.`,
            )
          : L(`From what's at home: ${two} — fibre ${F.dec(n.fibreG.value)} of ${n.fibreG.target} g.`, `No tā, kas ir mājās: ${two} — šķiedrvielas ${F.dec(n.fibreG.value)} no ${n.fibreG.target} g.`),
        picks[0]!,
      );
    case 'novelty':
      return t(
        picks.length === 2
          ? L(
              `An idea from what's already at home: ${picks[0]} together with ${picks[1]} — a new combination for ${what}, no shopping needed.`,
              `Ideja no tā, kas jau ir mājās: ${picks[0]} kopā ar ${picks[1]} — jauna kombinācija ${what}, bez iepirkšanās.`,
            )
          : L(
              `An idea from what's already at home: ${picks[0]}, made a different way than usual — for ${what}, no shopping needed.`,
              `Ideja no tā, kas jau ir mājās: ${picks[0]} citā veidā nekā parasti — ${what}, bez iepirkšanās.`,
            ),
        picks[0]!,
      );
    case 'gentle':
      return t(L(`If it works out, ${two} from what's already at home would be good for ${what}. No pressure.`, `Ja sanāk, no tā, kas jau ir mājās, ${what} der ${two}. Bez spiediena.`), picks[0]!);
    default:
      return t(L(`From what's at home, ${two} would work for ${what}.`, `No mājās esošā ${what} der ${two}.`), picks[0]!);
  }
}

/** Food tip built from what the user already eats often (no pantry known). */
function likedTip(input: ToneInput, angle: 'protein' | 'fibre', liked: string[], t: (body: string, h: string | null) => TipResult): TipResult {
  const n = input.nutrition;
  const L = (en: string, lv: string) => pick(input.lang, en, lv);
  const F = copyFormat(input.lang);
  const picks = liked.map((p) => p[0]!.toLowerCase() + p.slice(1)); // the user's names, mid-sentence
  const two = both(picks, input);
  const gap = Math.max(0, Math.round(n.proteinG.target - n.proteinG.value));
  const what =
    angle === 'protein'
      ? L(`protein ${F.int(n.proteinG.value)} g so far, ${gap} g to go`, `olbaltumvielas ${F.int(n.proteinG.value)} g jau ir, vēl ${gap} g`)
      : L(`fibre ${F.dec(n.fibreG.value)} of ${n.fibreG.target} g`, `šķiedrvielas ${F.dec(n.fibreG.value)} no ${n.fibreG.target} g`);
  const soft = input.modifiers.softer && sleepShort(input) ? L(' Sleep was a little shorter — so no pressure today.', ' Miegs bija nedaudz īsāks — tāpēc šodien bez spiediena.') : '';
  switch (input.tone) {
    case 'plan':
      return t(L(`${capital(what)}. Plan from what you often eat: ${two} for dinner.${soft}`, `${capital(what)}. Plāns no tā, ko ēd bieži: ${two} vakariņās.${soft}`), picks[0]!);
    case 'novelty':
      return t(
        L(`You often eat ${picks[0]} — today try it a different way than usual. ${capital(what)}.`, `Tu bieži ēd ${picks[0]} — šodien pamēģini to citā veidā nekā parasti. ${capital(what)}.`),
        picks[0]!,
      );
    case 'gentle':
      return t(L(`If it works out, ${two} would be good for dinner — you already like it. No pressure.`, `Ja sanāk, vakariņās der ${two} — tas tev jau garšo. Bez spiediena.`), picks[0]!);
    default:
      return t(L(`${capital(what)}. A good fit: ${two} — you eat it often.`, `${capital(what)}. Der ${two} — tu to ēd bieži.`), picks[0]!);
  }
}

export function templateTip(input: ToneInput, angle: TipAngle): TipResult {
  const n = input.nutrition;
  const L = (en: string, lv: string) => pick(input.lang, en, lv);
  const F = copyFormat(input.lang);
  const proteinGap = Math.max(0, Math.round(n.proteinG.target - n.proteinG.value));
  const waterGap = Math.max(0, n.waterMl.target - n.waterMl.value);
  const stepsGap = Math.max(0, Math.round(input.steps.target - input.steps.value));
  const window = input.sleep?.window;
  const start = window?.start ?? '23:00';
  const soft = input.modifiers.softer && sleepShort(input) ? L(' Sleep was a little shorter — so no pressure today.', ' Miegs bija nedaudz īsāks — tāpēc šodien bez spiediena.') : '';
  const food = foodIdeas(input.preferences ?? DEFAULT_PREFS, input.lang);
  const water = litresOf(n.waterMl, input);
  const sleepTotal = input.sleep ? F.duration(input.sleep.totalMin) : '';
  const sleepTarget = input.sleep ? F.duration(input.sleep.targetMin) : '';

  const t = (body: string, highlight: string | null): TipResult => ({
    body,
    highlight: highlight && body.includes(highlight) ? highlight : null,
    angle,
    aiGenerated: false,
  });

  // Care mode: the same calm copy in every tone for meals, movement and the day overall.
  if (input.care) {
    if (angle === 'meals') {
      return input.tone === 'plan'
        ? t(
            L(
              'Plan for today: meals every 3–4 hours, each with something filling — for example soup, porridge or potatoes with vegetables.',
              'Plāns šodienai: ēdienreizes ik 3–4 stundas, katrā kaut kas sātīgs — piemēram, zupa, putra vai kartupeļi ar dārzeņiem.',
            ),
            L('every 3–4 hours', 'ik 3–4 stundas'),
          )
        : t(
            L(
              'Regular meals matter most today. If it works out, the next one in 3–4 hours, with something filling and warm.',
              'Šodien svarīgākais ir regulāras maltītes. Ja sanāk, nākamā — pēc 3–4 stundām, ar kaut ko sātīgu un siltu.',
            ),
            L('Regular meals', 'regulāras maltītes'),
          );
    }
    if (angle === 'steps')
      return t(
        L(
          'If you feel like it, a short, easy walk in the fresh air. There is nothing to reach — rest matters as well.',
          'Ja gribas, īsa, mierīga pastaiga svaigā gaisā. Nekas nav jāsasniedz — atpūta arī ir svarīga.',
        ),
        L('easy walk', 'mierīga pastaiga'),
      );
    if (angle === 'overall')
      return t(
        L('Regular meals and rest matter most today. There is nothing to reach.', 'Šodien svarīgākais ir regulāras maltītes un atpūta. Nekas nav jāsasniedz.'),
        L('Regular meals and rest', 'regulāras maltītes un atpūta'),
      );
  }

  const picks = pantryPicks(input, angle);
  if (picks.length && (angle === 'protein' || angle === 'fibre')) return pantryTip(input, angle, picks, t);
  const liked = !input.pantry?.length ? likedPicks(input, angle) : [];
  if (liked.length && (angle === 'protein' || angle === 'fibre')) return likedTip(input, angle, liked, t);

  switch (input.tone) {
    case 'plan':
      switch (angle) {
        case 'protein':
          return soft
            ? t(
                L(
                  `Protein: ${F.int(n.proteinG.value)} g so far, ${proteinGap} g to go. One easy step: ${food.proteinEvening} with dinner (+${food.proteinEveningGrams} g).${soft}`,
                  `Olbaltumvielas: ${F.int(n.proteinG.value)} g jau ir, vēl ${proteinGap} g. Viens viegls solis: ${food.proteinEvening} vakariņās (+${food.proteinEveningGrams} g).${soft}`,
                ),
                `${proteinGap} g`,
              )
            : t(
                L(
                  `Protein: ${F.int(n.proteinG.value)} g so far, ${proteinGap} g to go. Plan: ${food.proteinEvening} with dinner (+${food.proteinEveningGrams} g) and ${food.proteinSnack} as a snack (+6 g).`,
                  `Olbaltumvielas: ${F.int(n.proteinG.value)} g jau ir, vēl ${proteinGap} g. Plāns: ${food.proteinEvening} vakariņās (+${food.proteinEveningGrams} g) un ${food.proteinSnack} uzkodām (+6 g).`,
                ),
                `${proteinGap} g`,
              );
        case 'water':
          return t(
            L(
              `Water: ${water}. Plan: a glass now and one after each meal — that way the remaining ${F.litres(waterGap)} will be in by the evening.`,
              `Ūdens: ${water}. Plāns: glāze tagad un pa glāzei pēc katras maltītes — tā atlikušie ${F.litres(waterGap)} sanāks līdz vakaram.`,
            ),
            F.litres(waterGap),
          );
        case 'steps':
          return t(
            L(
              `Steps: ${F.int(input.steps.value)} so far, ${F.int(stepsGap)} to go to ${F.int(input.steps.target)}. Plan: a 20-minute walk after lunch — that's about ${F.int(2000)} steps.${soft}`,
              `Soļi: ${F.int(input.steps.value)} jau ir, līdz ${F.int(input.steps.target)} vēl ${F.int(stepsGap)}. Plāns: 20 minūšu pastaiga pēc pusdienām — tas ir ap 2 000 soļu.${soft}`,
            ),
            `${F.int(stepsGap)}`,
          );
        case 'fibre':
          return t(
            L(
              `Fibre: ${F.dec(n.fibreG.value)} of ${n.fibreG.target} g. Plan: an apple as a snack (+4 g) and ${food.fibreStep}.`,
              `Šķiedrvielas: ${F.dec(n.fibreG.value)} no ${n.fibreG.target} g. Plāns: ābols uzkodām (+4 g) un ${food.fibreStep}.`,
            ),
            L(`${F.dec(n.fibreG.value)} of ${n.fibreG.target} g`, `${F.dec(n.fibreG.value)} no ${n.fibreG.target} g`),
          );
        case 'sleep':
          return t(
            L(
              `Sleep: ${sleepTotal} of ${sleepTarget}. Plan for tonight: devices away at ${minToHm(hmToMin(start) - 30)}, in bed at ${start}.`,
              `Miegs: ${sleepTotal} no ${sleepTarget}. Plāns šovakar: ${minToHm(hmToMin(start) - 30)} ierīces malā, ${start} gultā.`,
            ),
            start,
          );
        default:
          if (!allMet(input))
            return t(
              L(`Plan for the rest of the day: carry on at your usual rhythm, in bed around ${start}.`, `Plāns atlikušajai dienai: turpini ierastajā ritmā, gultā ap ${start}.`),
              start,
            );
          return t(
            L(
              `Today's targets are met. Plan for tomorrow: the same rhythm and bedtime around ${start}.`,
              `Šodienas mērķi ir izpildīti. Plāns rītdienai: tāds pats ritms un gulētiešana ap ${start}.`,
            ),
            start,
          );
      }
    case 'novelty':
      switch (angle) {
        case 'protein':
          return t(
            L(
              `An idea for today, if you have it at home: ${food.proteinNovelty}. If not — ${food.proteinList} would work as well.`,
              `Ideja šodienai, ja tas ir mājās: ${food.proteinNovelty}. Ja nav — der arī ${food.proteinList}.`,
            ),
            food.proteinNovelty,
          );
        case 'water':
          return t(
            L('Try water with cucumber and mint — the same glass, a different taste.', 'Pamēģini ūdeni ar gurķi un piparmētru — tā pati glāze, cita garša.'),
            L('cucumber and mint', 'gurķi un piparmētru'),
          );
        case 'steps':
          return t(
            L(
              `An idea: explore a new route around your area today — ${F.int(stepsGap)} more steps, and you might find a new favourite spot.`,
              `Ideja: šodien izpēti jaunu maršrutu pa apkārtni — vēl ${F.int(stepsGap)} soļu, un varbūt atradīsi jaunu iecienītu vietu.`,
            ),
            L('a new route', 'jaunu maršrutu'),
          );
        case 'fibre':
          return t(
            L(
              `An idea for today, if you have it at home: ${food.fibreNovelty}. If not — ${food.fibreList} would work as well.`,
              `Ideja šodienai, ja tas ir mājās: ${food.fibreNovelty}. Ja nav — der arī ${food.fibreList}.`,
            ),
            food.fibreNovelty,
          );
        case 'sleep':
          return t(
            L(
              `Something new tonight: linden tea and 10 minutes with a paper book instead of your phone. Your sleep window starts at ${start}.`,
              `Šovakar kaut kas jauns: liepziedu tēja un 10 minūtes papīra grāmatas telefona vietā. Miega logs sākas ${start}.`,
            ),
            L('linden tea', 'liepziedu tēja'),
          );
        default:
          return t(
            L(
              "An idea for tomorrow: try one new vegetable you haven't had in a while.",
              'Ideja rītdienai: pamēģini vienu jaunu dārzeni, ko sen neesi ēdis vai ēdusi.',
            ),
            L('one new vegetable', 'vienu jaunu dārzeni'),
          );
      }
    case 'gentle':
      switch (angle) {
        case 'protein':
          return t(
            L(
              `If it works out, add ${food.proteinEveningAcc} to dinner — that's already a good step. No pressure.`,
              `Ja sanāk, vakariņās pievieno ${food.proteinEveningAcc} — tas jau ir labs solis. Bez spiediena.`,
            ),
            food.proteinEveningAcc,
          );
        case 'water':
          return t(L("If it's convenient, have a sip of water. There's still plenty of time.", 'Ja ērti, iedzer malku ūdens. Nekas nav nokavēts.'), L('a sip of water', 'malku ūdens'));
        case 'steps':
          return t(
            L(
              `${sleepShort(input) ? "Sleep was shorter, and that's normal. Today — no pressure. " : ''}If it works out, a 15-minute walk in the afternoon.`,
              `${sleepShort(input) ? 'Miegs bija īsāks, tas ir normāli. Šodien — bez spiediena. ' : ''}Ja sanāk, 15 minūšu pastaiga pēcpusdienā.`,
            ),
            L('15-minute walk', '15 minūšu pastaiga'),
          );
        case 'fibre':
          return t(
            L("If you fancy a snack, an apple or a carrot would be nice. If not — that's fine too.", 'Ja gribas uzkodu, ābols vai burkāns būs labs. Ja ne — arī labi.'),
            L('an apple or a carrot', 'ābols vai burkāns'),
          );
        case 'sleep':
          return t(
            L(
              `Sleep was shorter, and that's normal. Today — no pressure. Your sleep window is around ${start}, ${readyWord(input)}.`,
              `Miegs bija īsāks, tas ir normāli. Šodien — bez spiediena. Miega logs ir ap ${start}, ${readyWord(input)}.`,
            ),
            L('no pressure', 'bez spiediena'),
          );
        default:
          return t(
            L('The day is going at its own pace. Nothing needs to change — you can simply carry on.', 'Diena rit savā ritmā. Nekas nav jāmaina — vari vienkārši turpināt.'),
            L('its own pace', 'savā ritmā'),
          );
      }
    default:
      switch (angle) {
        case 'protein':
          return t(
            L(
              `Protein: ${F.dec(n.proteinG.value)} of ${n.proteinG.target} g. For dinner, ${food.proteinList} would work.`,
              `Olbaltumvielas: ${F.dec(n.proteinG.value)} no ${n.proteinG.target} g. Vakariņās der ${food.proteinList}.`,
            ),
            L(`${F.dec(n.proteinG.value)} of ${n.proteinG.target} g`, `${F.dec(n.proteinG.value)} no ${n.proteinG.target} g`),
          );
        case 'water':
          return t(L(`Water: ${water}. A glass now will help.`, `Ūdens: ${water}. Glāze tagad palīdzēs.`), water);
        case 'steps':
          return t(
            L(
              `Steps: ${F.int(input.steps.value)} of ${F.int(input.steps.target)}. A short walk after lunch will cover the difference.`,
              `Soļi: ${F.int(input.steps.value)} no ${F.int(input.steps.target)}. Īsa pastaiga pēc pusdienām aizpildīs starpību.`,
            ),
            L(`${F.int(input.steps.value)} of ${F.int(input.steps.target)}`, `${F.int(input.steps.value)} no ${F.int(input.steps.target)}`),
          );
        case 'fibre':
          return t(
            L(`Fibre: ${F.dec(n.fibreG.value)} of ${n.fibreG.target} g. Good options: ${food.fibreList}.`, `Šķiedrvielas: ${F.dec(n.fibreG.value)} no ${n.fibreG.target} g. Der ${food.fibreList}.`),
            L(`${F.dec(n.fibreG.value)} of ${n.fibreG.target} g`, `${F.dec(n.fibreG.value)} no ${n.fibreG.target} g`),
          );
        case 'sleep': {
          const end = window?.end ?? minToHm(hmToMin(start) + 30);
          return t(L(`Sleep: ${sleepTotal}. Tonight's sleep window is ${start}–${end}.`, `Miegs: ${sleepTotal}. Šovakar miega logs ${start}–${end}.`), `${start}`);
        }
        default:
          return allMet(input)
            ? t(L("Today's targets are met.", 'Šodienas mērķi ir izpildīti.'), null)
            : t(L(`The day is under way. Your next step: a calm evening, in bed around ${start}.`, `Diena turpinās. Nākamais solis: mierīgs vakars, gultā ap ${start}.`), start);
      }
  }
}

/** A tip for the first angle whose copy is not in `exclude` (and not an avoided angle); cycles through all angles if needed. */
export function fakeTip(input: ToneInput, exclude: string[] = []): TipResult {
  const angles = rankAngles(input);
  const avoid = new Set(input.avoidAngles ?? []);
  const rest = (['protein', 'water', 'steps', 'fibre', 'overall'] as TipAngle[]).filter((a) => !angles.includes(a) && !avoid.has(a));
  for (const a of [...angles, ...rest]) {
    if (a === 'sleep' && !input.sleep) continue;
    // With a known pantry, skip food angles nothing at home fits (no shopping lists).
    if (input.pantry?.length && (a === 'protein' || a === 'fibre') && !pantryPicks(input, a).length) continue;
    const tip = templateTip(input, a);
    if (!exclude.includes(tip.body)) return tip;
  }
  return templateTip(input, angles[0] ?? 'overall');
}

/**
 * Weekly question from the strongest finding the user was not asked about last
 * week; the generic tone questions only when there is not enough data yet.
 */
export function fakeWeeklyQuestion(input: ToneInput): WeeklyQuestionResult {
  const finding = pickQuestionFinding(input);
  if (finding) {
    const q = findingQuestion(finding, input);
    return { ...q, basedOn: finding.fact, basedOnKind: finding.kind, aiGenerated: false };
  }
  return { ...genericWeeklyQuestion(input), basedOn: null, basedOnKind: null, aiGenerated: false };
}

/** Generic questions for users without enough data for any finding. */
function genericWeeklyQuestion(input: ToneInput): Pick<WeeklyQuestionResult, 'question' | 'options'> {
  const { lang } = input;
  const L = (en: string, lv: string) => pick(lang, en, lv);
  const F = copyFormat(lang);
  const opt = (label: [string, string], reply: [string, string]) => ({ label: L(...label), reply: L(...reply) });
  const neutral = (en: string, lv: string) => ({ label: neutralOption(lang), reply: L(en, lv) });
  const w = input.week;
  const nights = w?.nightsInWindow;
  const steps = w?.avgSteps;
  if (input.care) {
    return {
      question: L('What helped you feel good this week?', 'Kas tev šonedēļ palīdzēja justies labi?'),
      options: [
        opt(
          ['Regular meals', 'Regulāras maltītes'],
          ["Good to hear. Regular meals are a solid support — let's keep the same calm rhythm.", 'Prieks dzirdēt. Regulāras maltītes ir laba atbalsta sistēma — turpinām tādā pašā mierīgā ritmā.'],
        ),
        opt(
          ['Rest', 'Atpūta'],
          ["Rest matters. If you like, we'll keep the evening reminder about your sleep window next week.", 'Atpūta ir svarīga. Ja gribi, nākamnedēļ paturēsim vakara atgādinājumu par miega logu.'],
        ),
        opt(
          ['Time with others', 'Laiks ar citiem'],
          [
            "That's valuable. Sharing a meal or going for a walk with someone close is also a way of looking after yourself.",
            'Tas ir vērtīgi. Kopīgas maltītes vai pastaiga ar kādu tuvu cilvēku arī ir rūpes par sevi.',
          ],
        ),
        neutral("That's completely normal. I'm here whenever you feel like it.", 'Tas ir pilnīgi normāli. Esmu šeit, kad būs vēlme.'),
      ],
    };
  }
  switch (input.tone) {
    case 'plan':
      return {
        question: L('What helped you most this week?', 'Kas šonedēļ tev palīdzēja visvairāk?'),
        options: [
          opt(
            ['Planned meals', 'Plānotas maltītes'],
            [
              "Good, let's keep that going. Next week we'll also plan 2 dinners with protein — only if you want to.",
              'Labi, turpinām to. Nākamnedēļ ieplānosim arī 2 vakariņas ar olbaltumvielām — tikai ja gribi.',
            ],
          ),
          {
            label: L('Earlier bedtime', 'Agrāka gulētiešana'),
            reply:
              nights != null
                ? L(
                    `This week you were in your sleep window on ${nights} ${pluralFor('en', nights, 'night', 'nights')}. We'll keep the evening reminder so there are more next week.`,
                    `Šonedēļ ${nights} ${nights === 1 ? 'nakti' : 'naktis'} biji miega logā. Paturēsim vakara brīdinājumu, lai nākamnedēļ būtu vairāk.`,
                  )
                : L(
                    "We'll keep the evening reminder so more nights land in your sleep window next week.",
                    'Paturēsim vakara brīdinājumu, lai nākamnedēļ miega logā būtu vairāk nakšu.',
                  ),
          },
          {
            label: L('Walks', 'Pastaigas'),
            reply:
              steps != null
                ? L(`${F.int(steps)} steps a day on average. Walks stay in your weekly plan.`, `Vidēji ${F.int(steps)} soļu dienā. Pastaigas paliks tavā nedēļas plānā.`)
                : L('Walks stay in your weekly plan.', 'Pastaigas paliks tavā nedēļas plānā.'),
          },
          neutral("That's completely normal. I'll ask again next week — no pressure.", 'Tas ir pilnīgi normāli. Nākamnedēļ pajautāšu vēlreiz — bez spiediena.'),
        ],
      };
    case 'novelty':
      return {
        question: L('What new thing did you try this week?', 'Ko jaunu šonedēļ izmēģināji?'),
        options: [
          opt(
            ['A new recipe', 'Jaunu recepti'],
            ["Lovely. Next week I'll suggest another one — this time with pulses, if you like.", 'Lieliski. Nākamnedēļ ieteikšu vēl vienu — šoreiz ar pākšaugiem, ja gribi.'],
          ),
          opt(
            ['A new route', 'Jaunu maršrutu'],
            ['A new route is the best reason to get outside. Another direction next week?', 'Jauns maršruts ir labākais iemesls iziet ārā. Nākamnedēļ — vēl viens virziens?'],
          ),
          opt(
            ['A new activity', 'Jaunu kustību'],
            ['Nice. Maybe try it again next week, or something completely different.', 'Forši. Varbūt nākamnedēļ pamēģini to vēlreiz vai kaut ko pavisam citu.'],
          ),
          neutral("That happens too. Next week I'll send one small idea to try, if you want.", 'Arī tā gadās. Nākamnedēļ atsūtīšu vienu mazu ideju, ko pamēģināt, ja gribēsi.'),
        ],
      };
    case 'gentle':
      return {
        question: L('How are you feeling this week?', 'Kā tu šonedēļ jūties?'),
        options: [
          opt(['Good', 'Labi'], ["Good to hear. Let's carry on at the same calm pace.", 'Prieks dzirdēt. Turpinām tādā pašā mierīgā ritmā.']),
          opt(['So-so', 'Tā neko'], ["That's completely normal. Nothing needs to change — one step at a time.", 'Tas ir pilnīgi normāli. Nekas nav jāmaina — solis pa solim.']),
          opt(
            ["It's hard", 'Grūti'],
            ['Thank you for telling me. Next week there will be fewer reminders and more calm.', 'Paldies, ka pastāstīji. Nākamnedēļ būs mazāk atgādinājumu un vairāk miera.'],
          ),
          neutral("That's okay. I'm here whenever you feel like it.", 'Tas ir labi. Esmu šeit, kad būs vēlme.'),
        ],
      };
    default:
      return {
        question: L('What helped most this week?', 'Kas šonedēļ palīdzēja visvairāk?'),
        options: [
          opt(['Meals', 'Maltītes'], ['Good. The meal rhythm stays the same.', 'Labi. Maltīšu ritms paliek tāds pats.']),
          {
            label: L('Sleep', 'Miegs'),
            reply:
              nights != null
                ? L(`${nights} ${pluralFor('en', nights, 'night', 'nights')} in the sleep window this week.`, `Šonedēļ ${nights} ${nights === 1 ? 'nakts' : 'naktis'} miega logā.`)
                : L('The sleep window stays the same.', 'Miega logs paliek tāds pats.'),
          },
          {
            label: L('Movement', 'Kustība'),
            reply: steps != null ? L(`${F.int(steps)} steps a day on average.`, `Vidēji ${F.int(steps)} soļu dienā.`) : L('The movement target stays the same.', 'Kustības mērķis paliek tāds pats.'),
          },
          neutral("OK. I'll ask next week.", 'Labi. Pajautāšu nākamnedēļ.'),
        ],
      };
  }
}

export function fakePushCopy(kind: PushKind, input: ToneInput, meal: 'lunch' | 'dinner' = 'lunch'): PushCopy {
  const L = (en: string, lv: string) => pick(input.lang, en, lv);
  const F = copyFormat(input.lang);
  const start = input.sleep?.window?.start ?? '23:00';
  const end = input.sleep?.window?.end ?? minToHm(hmToMin(start) + 30);
  const water = input.nutrition.waterMl;
  const mealWord = meal === 'lunch' ? L('Lunch', 'Pusdienas') : L('Dinner', 'Vakariņas');
  if (kind === 'sleep') {
    switch (input.tone) {
      case 'plan':
        return {
          title: L(`Sleep window ${start}–${end}`, `Miega logs ${start}–${end}`),
          body: L(
            `Plan: devices away now, tea at ${minToHm(hmToMin(start) - 30)}, in bed at ${start}. That gets you ${F.duration(input.sleep?.targetMin ?? 450)} of sleep.`,
            `Plāns: tagad ierīces malā, ${minToHm(hmToMin(start) - 30)} tēja, ${start} gultā. Tā sasniegsi ${F.duration(input.sleep?.targetMin ?? 450)} miega.`,
          ),
        };
      case 'novelty':
        return {
          title: L(`Sleep window starts at ${start}`, `Miega logs sākas ${start}`),
          body: L(
            'Something new tonight: linden tea and 10 minutes with a paper book instead of your phone. Tell me tomorrow how you slept.',
            'Šovakar kaut kas jauns: liepziedu tēja un 10 minūtes papīra grāmatas telefona vietā. Rīt pastāsti, kā gulējās.',
          ),
        };
      case 'gentle':
        return {
          title: 'ZestWell',
          body: L(
            `The day has been enough. Your sleep window is around ${start} — ${readyWord(input)}, put your phone down and make some tea.`,
            `Diena bija gana. Tavs miega logs ir ap ${start} — ${readyWord(input)}, noliec telefonu un uztaisi tēju.`,
          ),
        };
      default:
        return {
          title: L(`Sleep window ${start}–${end}`, `Miega logs ${start}–${end}`),
          body: L('Your sleep window starts soon. Time to put devices away.', `Drīz sākas tavs miega logs. Laiks nolikt ierīces malā.`),
        };
    }
  }
  if (kind === 'water') {
    switch (input.tone) {
      case 'plan': {
        const hour = Math.min(21, Math.floor(hmToMin(input.localTime ?? '15:00') / 60) + 1);
        const by = F.litres(Math.min(water.target, water.value + 500));
        return {
          title: L(`Water: ${litresOf(water, input)}`, `Ūdens: ${litresOf(water, input)}`),
          body: L(`One glass now — and by ${hour}:00 you'll be at ${by}.`, `Viena glāze tagad — un līdz ${hour}:00 būsi pie ${by}.`),
        };
      }
      case 'novelty':
        return {
          title: L('Water with a twist', 'Ūdens ar garšu'),
          body: L('Try water with cucumber and mint — the same glass, a different taste.', 'Pamēģini ūdeni ar gurķi un piparmētru — tā pati glāze, cita garša.'),
        };
      case 'gentle':
        return { title: 'ZestWell', body: L("If it's convenient, have a sip of water. There's still plenty of time.", 'Ja ērti, iedzer malku ūdens. Nekas nav nokavēts.') };
      default:
        return { title: L('Water', 'Ūdens'), body: L(`${litresOf(water, input)} today. Time for a glass of water.`, `Šodien ${litresOf(water, input)}. Laiks glāzei ūdens.`) };
    }
  }
  // Care mode: a meal reminder is about eating regularly, never about tracking.
  if (input.care) {
    return {
      title: 'ZestWell',
      body: L(
        `Have you found a moment for ${meal === 'lunch' ? 'lunch' : 'dinner'} yet? A regular meal helps you feel better.`,
        `Vai ${meal === 'lunch' ? 'pusdienām' : 'vakariņām'} jau ir atrasts brīdis? Regulāra maltīte palīdz justies labāk.`,
      ),
    };
  }
  // Name a concrete option (pantry → liked foods → default) so the reminder is usable, not just a nudge to log.
  const food = namedFood(input);
  switch (input.tone) {
    case 'plan':
      return {
        title: mealWord,
        body: L(`${mealWord} isn't logged yet. A quick option: ${food}. One photo — and the plan is complete.`, `${mealWord} vēl nav ierakstītas. Ātrs variants: ${food}. Viens foto — un plāns būs pilns.`),
      };
    case 'novelty':
      return {
        title: L("What's on the plate today?", `Kas šodien uz šķīvja?`),
        body: L(
          `No ${meal} yet. For something quick — ${food}; for something new, take a photo of what you make.`,
          `${mealWord} vēl nav. Ja gribi ko ātru — ${food}; ja ko jaunu, nofotografē, kas sanāk.`,
        ),
      };
    case 'gentle':
      return {
        title: 'ZestWell',
        body: L(`If it works out, have some ${meal} — even just ${food}. Close enough is fine too.`, `Ja sanāk, paēd ${meal === 'lunch' ? 'pusdienas' : 'vakariņas'} — kaut vai ${food}. Arī aptuveni ir labi.`),
      };
    default:
      return { title: mealWord, body: L(`${mealWord} hasn't been added yet. A good option: ${food}.`, `${mealWord} vēl nav pievienotas. Der ${food}.`) };
  }
}

export function fakeTrendsInsight(input: TrendsInput): string {
  const L = (en: string, lv: string) => pick(input.lang, en, lv);
  const F = copyFormat(input.lang);
  const food = foodIdeas(input.preferences ?? DEFAULT_PREFS, input.lang);
  const proteinLow = input.avgProteinG < input.targetProteinG * 0.9;
  // Care mode: no energy comparisons at all.
  if (input.care) {
    return proteinLow
      ? L(
          'Regular meals matter most these days. If you like, add one source of protein to dinner.',
          'Šajās dienās svarīgākais ir regulāras maltītes. Ja gribi, vakariņām pievieno vienu olbaltumvielu avotu.',
        )
      : L('Regular meals and rest matter most these days. There is nothing to reach.', 'Šajās dienās svarīgākais ir regulāras maltītes un atpūta. Nekas nav jāsasniedz.');
  }
  const kcalClose = input.targetKcal > 0 && Math.abs(input.avgKcal - input.targetKcal) / input.targetKcal <= 0.08;
  // Never print a daily energy figure below the safety floor (e.g. when only a few meals were logged).
  const kcalOk = input.avgKcal >= KCAL_FLOOR[input.sex];
  const energyClose = L('Energy is staying close to the target.', 'Enerģija turas tuvu mērķim.');
  switch (input.tone) {
    case 'plan':
      return L(
        `${kcalOk ? `${F.int(input.avgKcal)} kcal on average against a target of ${F.int(input.targetKcal)}. ` : ''}Protein averages ${F.int(input.avgProteinG)} g of ${F.int(input.targetProteinG)} g${proteinLow ? ' — plan: one source of protein with dinner (+18 g).' : " — the plan is working, let's keep going."}`,
        `${kcalOk ? `Vidēji ${F.int(input.avgKcal)} kcal pret mērķi ${F.int(input.targetKcal)}. ` : ''}Olbaltumvielas vidēji ${F.int(input.avgProteinG)} g no ${F.int(input.targetProteinG)} g${proteinLow ? ' — plāns: vakariņās viens olbaltumvielu avots (+18 g).' : ' — plāns strādā, turpinām.'}`,
      );
    case 'novelty':
      return proteinLow
        ? L(
            `Dinner is the best place for protein. An idea: this week try one new dinner recipe with ${food.dinnerNovelty}.`,
            `Vakariņas ir labākā vieta olbaltumvielām. Ideja: šonedēļ pamēģini vienu jaunu vakariņu recepti ar ${food.dinnerNovelty}.`,
          )
        : L(
            "The week was balanced. An idea: try one new dish you haven't cooked before.",
            'Nedēļa bija līdzsvarota. Ideja: pamēģini vienu jaunu ēdienu, ko vēl neesi gatavojis vai gatavojusi.',
          );
    case 'gentle':
      return `${kcalClose ? energyClose : L('The week had its own rhythm.', 'Nedēļa bija sava ritma.')} ${
        proteinLow ? L('If you like, add one source of protein to dinner — no pressure.', 'Ja gribi, vakariņām pievieno vienu olbaltumvielu avotu — bez spiediena.') : L('Nothing needs to change.', 'Nekas nav jāmaina.')
      }`;
    default:
      return `${
        kcalClose ? energyClose : kcalOk ? L(`${F.int(input.avgKcal)} kcal a day on average.`, `Vidēji ${F.int(input.avgKcal)} kcal dienā.`) : L('Not every day is fully logged.', 'Ne visas dienas ir pilnībā ierakstītas.')
      } ${
        proteinLow
          ? L(
              'Dinner is the best place for protein — if you like, add one source of protein to it.',
              'Vakariņas ir labākā vieta olbaltumvielām — ja gribi, pievieno tām vienu olbaltumvielu avotu.',
            )
          : L('Protein is close to the target.', 'Olbaltumvielas ir tuvu mērķim.')
      }`;
  }
}

export { readyWord };
