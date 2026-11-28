import type { FindingKind, FoodPreferences, MealType, Sex, ToneStyle, WeeklyQuestionOption } from '../../../shared/api';
import { mondayOf } from '../../../shared/dates';
import { pick, type Lang, type Loc } from '../../../shared/i18n';
import type { AnalysisFinding } from './analysis';
import { copyFormat } from './copy-format';
import { foodIdeas } from './food-ideas';
import type { ToneHistory } from './tone-types';

/**
 * Template weekly questions, summary titles and suggestions built from a
 * finding, in the user's language. Rules (same as for Claude):
 * - curious and non-judgemental; never about weight, body image or "why it failed";
 * - 4 options, the last one is always the neutral way out "Grūti pateikt" / "Hard to say";
 * - replies reference the user's own numbers and offer at most one small,
 *   optional next step ("ja gribi" / "if you like"), never a command;
 * - care mode: regular meals, rest and gentle movement only.
 */

export interface QuestionContext {
  date: string;
  lang: Lang;
  sex: Sex;
  tone: ToneStyle;
  care: boolean;
  preferences: FoodPreferences;
  history: ToneHistory;
  findings: AnalysisFinding[];
}

/** The neutral way out, always the last option. */
export const neutralOption = (lang: Lang): string => pick(lang, 'Hard to say', 'Grūti pateikt');

/** A meal slot inside a sentence: "vakariņās" (locative) / "at dinner". */
const SLOT_IN: Record<MealType, Loc> = {
  breakfast: { en: 'at breakfast', lv: 'brokastīs' },
  lunch: { en: 'at lunch', lv: 'pusdienās' },
  snack: { en: 'in snacks', lv: 'uzkodās' },
  dinner: { en: 'at dinner', lv: 'vakariņās' },
};

/** One optional next step in the user's tone (lower-case `step` in `lang`, no final period). */
export function offer(tone: ToneStyle, step: string, lang: Lang): string {
  switch (tone) {
    case 'plan':
      return pick(lang, `Plan for next week, if you like: ${step}.`, `Plāns nākamnedēļai, ja gribi: ${step}.`);
    case 'novelty':
      return pick(lang, `An idea for next week: ${step}. If not — that's fine too.`, `Ideja nākamnedēļai: ${step}. Ja negribas — arī labi.`);
    case 'gentle':
      return pick(lang, `If it works out, ${step}. No pressure.`, `Ja sanāk, ${step}. Bez spiediena.`);
    default:
      return pick(lang, `If you like: ${step}.`, `Ja gribi: ${step}.`);
  }
}

const NEUTRAL_REPLY: Record<ToneStyle, Loc> = {
  plan: { en: "That's completely normal. We'll look at the data again in a week.", lv: 'Tas ir pilnīgi normāli. Pēc nedēļas paskatīsimies uz datiem vēlreiz.' },
  novelty: { en: "That happens too. Next week we'll look at it from another angle.", lv: 'Arī tā gadās. Nākamnedēļ paskatīsimies no cita skatpunkta.' },
  gentle: {
    en: "That's completely normal. There's no need to answer — I'm here whenever you feel like it.",
    lv: 'Tas ir pilnīgi normāli. Nekas nav jāatbild — esmu šeit, kad būs vēlme.',
  },
  neutral: { en: "OK. I'll ask again later.", lv: 'Labi. Pajautāšu vēlreiz vēlāk.' },
};

const opt = (label: string, reply: string): WeeklyQuestionOption => ({ label, reply });

/** The strongest finding whose topic was not asked about last week. */
export function pickQuestionFinding(ctx: Pick<QuestionContext, 'date' | 'history' | 'findings'>): AnalysisFinding | null {
  if (!ctx.findings.length) return null;
  const week = mondayOf(ctx.date);
  const lastTopic = ctx.history.weeklyAnswers.find((w) => w.week < week)?.topic ?? null;
  return ctx.findings.find((f) => f.kind !== lastTopic) ?? ctx.findings[0]!;
}

const num = (v: number | string | null | undefined) => (typeof v === 'number' ? v : Number(v ?? 0));

type TemplateContext = Pick<QuestionContext, 'lang' | 'tone' | 'care' | 'preferences'>;

export function findingQuestion(f: AnalysisFinding, ctx: TemplateContext): { question: string; options: WeeklyQuestionOption[] } {
  const d = f.data;
  const { tone, lang } = ctx;
  const t = (en: string, lv: string) => pick(lang, en, lv);
  /** An optional next step, phrased in the tone. */
  const o = (en: string, lv: string) => offer(tone, t(en, lv), lang);
  const F = copyFormat(lang);
  const food = foodIdeas(ctx.preferences, lang);
  const neutral = opt(neutralOption(lang), NEUTRAL_REPLY[tone][lang]);

  switch (f.kind) {
    case 'protein_gap': {
      const slot = (d.slot as MealType | null) ?? null;
      const where = slot ? SLOT_IN[slot][lang] : t('in your meals', 'maltītēs');
      const slotFact =
        slot && d.slotAvg != null && d.slotOther != null
          ? t(
              `On days below the target you had ${F.int(num(d.slotAvg))} g of protein ${where} on average, on other days ${F.int(num(d.slotOther))} g.`,
              `Dienās zem mērķa ${where} bija vidēji ${F.int(num(d.slotAvg))} g olbaltumvielu, citās — ${F.int(num(d.slotOther))} g.`,
            )
          : slot && d.slotAvg != null
            ? t(
                `About ${F.int(num(d.slotAvg))} g of protein ${where} on average.`,
                `${where.charAt(0).toUpperCase()}${where.slice(1)} vidēji ${F.int(num(d.slotAvg))} g olbaltumvielu.`,
              )
            : t(`${F.int(num(d.avg))} g of protein a day on average.`, `Vidēji ${F.int(num(d.avg))} g olbaltumvielu dienā.`);
      return {
        question: t(`What would help you include more protein ${where}?`, `Kas tev palīdzētu ${where} iekļaut vairāk olbaltumvielu?`),
        options: [
          opt(
            t('Quick recipes', 'Ātras receptes'),
            `${slotFact} ${o(`${food.proteinEvening} ${where} — about +${food.proteinEveningGrams} g`, `${food.proteinEvening} ${where} — ap +${food.proteinEveningGrams} g`)}`,
          ),
          opt(
            t('A shopping list', 'Iepirkumu saraksts'),
            `${t(`Protein was below the target on ${num(d.low)} of ${num(d.of)} days.`, `Olbaltumvielas bija zem mērķa ${num(d.low)} no ${num(d.of)} dienām.`)} ${o('buy protein foods for the whole week in one go', 'iepērc olbaltumvielu produktus visai nedēļai vienā reizē')}`,
          ),
          opt(t('All is fine', 'Viss ir kārtībā'), t('Good, then nothing needs to change. You know your own rhythm best.', 'Labi, tad nekas nav jāmaina. Tu savu ritmu zini vislabāk.')),
          neutral,
        ],
      };
    }
    case 'fibre_low':
      return {
        question: t('Which do you enjoy most: vegetables, pulses or grains?', 'Kas no dārzeņiem, pākšaugiem vai graudaugiem tev garšo visvairāk?'),
        options: [
          opt(
            t('Vegetables', 'Dārzeņi'),
            `${t(`Fibre averages ${F.int(num(d.avg))} g a day.`, `Šķiedrvielas vidēji ${F.int(num(d.avg))} g dienā.`)} ${o('a handful of vegetables with one meal a day', 'sauja dārzeņu vienā maltītē dienā')}`,
          ),
          opt(
            t('Pulses', 'Pākšaugi'),
            `${t('Pulses are rich in fibre.', 'Pākšaugos ir daudz šķiedrvielu.')} ${o(`${food.fibreNovelty} once a week`, `${food.fibreNovelty} vienu reizi nedēļā`)}`,
          ),
          opt(
            t('Grains', 'Graudaugi'),
            `${t('Good.', 'Labi.')} ${
              ctx.preferences.avoid.includes('gluten')
                ? o('buckwheat or brown rice with one meal', 'griķi vai brūnie rīsi vienā maltītē')
                : o('buckwheat or wholegrain bread with one meal', 'griķi vai pilngraudu maize vienā maltītē')
            }`,
          ),
          neutral,
        ],
      };
    case 'water_low':
      return {
        question: t('What helps you remember to drink water?', 'Kas tev palīdz atcerēties par ūdeni?'),
        options: [
          opt(
            t('A bottle within reach', 'Pudele pie rokas'),
            `${t(`${F.litres(num(d.avgMl))} a day on average.`, `Vidēji ${F.litres(num(d.avgMl))} dienā.`)} ${o('a water bottle on your desk while you work', 'ūdens pudele uz galda darba laikā')}`,
          ),
          opt(t('Reminders', 'Atgādinājumi'), `${t('Good.', 'Labi.')} ${o('water reminders, switched on under Me', 'ūdens atgādinājumi sadaļā Es')}`),
          opt(t('Flavoured water', 'Garša ūdenim'), `${t('Flavour helps.', 'Garša palīdz.')} ${o('water with lemon, cucumber or mint', 'ūdens ar citronu, gurķi vai piparmētru')}`),
          neutral,
        ],
      };
    case 'weekend_shift':
      return {
        question: t('How do your weekend meals usually go?', 'Kā tev parasti paiet brīvdienu maltītes?'),
        options: [
          opt(
            t('Visiting or eating out', 'Ciemos vai ārpus mājas'),
            `${t("That's normal — weekends are different.", 'Tas ir normāli — brīvdienas ir citādākas.')} ${o('the same meal rhythm at weekends as on weekdays', 'brīvdienās tāds pats maltīšu ritms kā darba dienās')}`,
          ),
          opt(
            t('More time to cook', 'Vairāk laika gatavot'),
            `${t('Weekends are a good time to cook.', 'Brīvdienas ir labs laiks gatavot.')} ${o('cook one dish with vegetables for Monday as well', 'pagatavo vienu ēdienu ar dārzeņiem arī pirmdienai')}`,
          ),
          opt(
            t('A different rhythm', 'Cits dienas ritms'),
            t('Understandable — a different rhythm at weekends is completely normal. Nothing needs to change.', 'Saprotams — cits ritms brīvdienās ir pilnīgi normāls. Nekas nav jāmaina.'),
          ),
          neutral,
        ],
      };
    case 'breakfast_skipped':
      return {
        question: t('How does your morning usually start?', 'Kā tev parasti sākas rīts?'),
        options: [
          opt(
            t('No time', 'Nav laika'),
            `${t(`On ${num(d.days)} of ${num(d.of)} days breakfast was not logged.`, `${num(d.days)} no ${num(d.of)} dienām brokastis nebija ierakstītas.`)} ${o(`in the evening, prepare ${food.breakfastToGo} to take with you`, `vakarā sagatavo ${food.breakfastToGo} līdzi`)}`,
          ),
          opt(
            t('Not hungry', 'Nav izsalkuma'),
            `${t("That's normal — a later breakfast counts too.", 'Tas ir normāli — arī vēlākas brokastis skaitās.')} ${o('a small snack before 11:00', 'neliela uzkoda līdz 11:00')}`,
          ),
          opt(
            t('I forget to log', 'Aizmirstu ierakstīt'),
            t(
              "Thanks, that's good to know — then the data for those days is simply incomplete. Nothing needs to change.",
              'Paldies, tas ir labi zināt — tad šo dienu dati vienkārši ir nepilnīgi. Nekas nav jāmaina.',
            ),
          ),
          neutral,
        ],
      };
    case 'short_sleep_low_steps':
      return {
        question: t('What helps you feel more awake after a shorter night?', 'Kas tev palīdz justies možāk pēc īsākas nakts?'),
        options: [
          opt(
            t('A walk outside', 'Pastaiga ārā'),
            `${t(`After shorter nights you took ${F.int(num(d.diffPct))}% fewer steps.`, `Pēc īsākām naktīm soļu bija par ${F.int(num(d.diffPct))} % mazāk.`)} ${o('a short walk after lunch', 'īsa pastaiga pēc pusdienām')}`,
          ),
          opt(t('Earlier bedtime', 'Agrāka gulētiešana'), `${t('Good.', 'Labi.')} ${o('an evening reminder before your sleep window', 'vakara atgādinājums pirms miega loga')}`),
          opt(t('Rest', 'Atpūta'), t('Rest after a short night is completely normal. There is nothing to catch up on.', 'Atpūta pēc īsas nakts ir pilnīgi normāla. Nekas nav jāatgūst.')),
          neutral,
        ],
      };
    case 'bedtime_in_window':
      if (f.polarity === 'positive') {
        return {
          question: t('What helped you go to bed within your sleep window?', 'Kas tev palīdzēja iet gulēt miega logā?'),
          options: [
            opt(
              t('Evening routine', 'Vakara rutīna'),
              `${t(`You were in your sleep window on ${num(d.inWindow)} of ${num(d.of)} nights — it's working.`, `${num(d.inWindow)} no ${num(d.of)} naktīm biji miega logā — tas strādā.`)} ${o('keep the same evening routine', 'paturi to pašu vakara rutīnu')}`,
            ),
            opt(
              t('The reminder', 'Atgādinājums'),
              t(
                `Good, the reminder stays. ${num(d.inWindow)} of ${num(d.of)} nights in the sleep window is a steady rhythm.`,
                `Labi, atgādinājums paliek. ${num(d.inWindow)} no ${num(d.of)} naktīm miega logā ir stabils ritms.`,
              ),
            ),
            opt(t('Fewer screens', 'Mazāk ekrānu'), `${t('That helps.', 'Tas palīdz.')} ${o('phone away 30 minutes before your sleep window', 'telefons malā 30 minūtes pirms miega loga')}`),
            neutral,
          ],
        };
      }
      return {
        question: t('What most often delays bedtime in the evenings?', 'Kas vakaros visbiežāk aizkavē gulētiešanu?'),
        options: [
          opt(
            t('Work or studies', 'Darbs vai mācības'),
            `${t(`This week you were in your sleep window (${d.start}–${d.end}) on ${num(d.inWindow)} of ${num(d.of)} nights.`, `Šonedēļ ${num(d.inWindow)} no ${num(d.of)} naktīm biji miega logā (${d.start}–${d.end}).`)} ${o('finish work 30 minutes earlier on one evening', 'vienu vakaru beidz darbus 30 minūtes agrāk')}`,
          ),
          opt(
            t('Phone or TV series', 'Telefons vai seriāli'),
            `${t('Understandable.', 'Saprotams.')} ${o('phone outside the bedroom one evening a week', 'telefons ārpus guļamistabas vienu vakaru nedēļā')}`,
          ),
          opt(t('Chores', 'Mājas darbi'), `${t('That happens.', 'Tā gadās.')} ${o('leave one chore for the morning', 'atstāj vienu mājas darbu rītam')}`),
          neutral,
        ],
      };
    case 'bedtime_irregular':
      return {
        question: t('What affects your bedtime?', 'Kas ietekmē tavu gulētiešanas laiku?'),
        options: [
          opt(
            t('Work schedule', 'Darba grafiks'),
            `${t(`Your bedtime varied by ${F.int(num(d.sdMin))} min on average.`, `Gulētiešanas laiks svārstījās vidēji par ${F.int(num(d.sdMin))} min.`)} ${o('one fixed evening ritual, even when the time changes', 'viens nemainīgs vakara rituāls, arī ja laiks mainās')}`,
          ),
          opt(
            t('Evening plans', 'Vakara plāni'),
            `${t("That's normal.", 'Tas ir normāli.')} ${o('after a late evening, the usual time the next evening', 'pēc vēla vakara nākamajā vakarā — ierastajā laikā')}`,
          ),
          opt(
            t("Can't fall asleep", 'Nevaru aizmigt'),
            t(
              'Thank you for telling me. A calm evening without screens can help; if sleep keeps troubling you for a long time, it is worth talking to your family doctor.',
              'Paldies, ka pastāstīji. Mierīgs vakars bez ekrāniem var palīdzēt; ja miegs ilgstoši traucē, par to vērts parunāt ar ģimenes ārstu.',
            ),
          ),
          neutral,
        ],
      };
    case 'steps_trend':
      if (f.polarity === 'positive') {
        return {
          question: t('What helped you move more this week?', 'Kas šonedēļ palīdzēja vairāk kustēties?'),
          options: [
            opt(
              t('Walks', 'Pastaigas'),
              `${t(`${F.int(num(d.avg))} steps a day on average — ${F.int(num(d.diffPct))}% more than before.`, `Vidēji ${F.int(num(d.avg))} soļu dienā — par ${F.int(num(d.diffPct))} % vairāk nekā iepriekš.`)} ${o('keep walks in your weekly rhythm', 'paturi pastaigas savā nedēļas ritmā')}`,
            ),
            opt(
              t('A workout', 'Treniņš'),
              `${t(`Good. ${F.int(num(d.avg))} steps a day on average.`, `Labi. Vidēji ${F.int(num(d.avg))} soļu dienā.`)} ${o('one workout next week too', 'viens treniņš arī nākamnedēļ')}`,
            ),
            opt(t('Everyday errands', 'Ikdienas gaitas'), t('Everyday errands count too. Nothing needs to change.', 'Arī ikdienas gaitas skaitās. Nekas nav jāmaina.')),
            neutral,
          ],
        };
      }
      return {
        question: t('How did movement go for you this week?', 'Kā tev šonedēļ gāja ar kustību?'),
        options: [
          opt(
            t('The weather', 'Laikapstākļi'),
            `${t(`${F.int(num(d.avg))} steps a day on average.`, `Vidēji ${F.int(num(d.avg))} soļu dienā.`)} ${
              ctx.care ? o('an easy walk when the weather allows', 'mierīga pastaiga, kad laiks atļauj') : o('a short walk indoors or on the stairs', 'īsa pastaiga iekštelpās vai pa kāpnēm')
            }`,
          ),
          opt(t('Lots of work', 'Daudz darba'), `${t('Understandable.', 'Saprotams.')} ${o('a 10-minute walk in your lunch break', '10 minūšu pastaiga pusdienu pārtraukumā')}`),
          opt(t('Tiredness', 'Nogurums'), t('Rest is just as important as movement. There is nothing to catch up on.', 'Atpūta ir tikpat svarīga kā kustība. Nekas nav jāatgūst.')),
          neutral,
        ],
      };
    case 'logging_gaps':
      return {
        question: t('What would make logging food easier?', 'Kas padarītu ēdiena ierakstīšanu vieglāku?'),
        options: [
          opt(
            t('Photo', 'Foto'),
            `${t(`On ${num(d.gaps)} days there were fewer than 2 meals.`, `${num(d.gaps)} dienās bija mazāk par 2 maltītēm.`)} ${o('one photo right at the table', 'viens foto uzreiz pie galda')}`,
          ),
          opt(t('Favourites', 'Izlase'), `${t('Good.', 'Labi.')} ${o('save your most frequent meals to favourites', 'saglabā biežākās maltītes izlasē')}`),
          opt(
            t('Fewer entries', 'Mazāk ierakstu'),
            t("That's fine — you don't have to log every day. Nothing needs to change.", 'Tas ir labi — ieraksti nav obligāti katru dienu. Nekas nav jāmaina.'),
          ),
          neutral,
        ],
      };
    case 'consistency':
    default: {
      const metric = String(d.metric ?? '');
      const what: Record<string, Loc> = {
        water: { en: 'drink enough water', lv: 'dzert pietiekami daudz ūdens' },
        steps: { en: 'reach your step target', lv: 'sasniegt soļu mērķi' },
        protein: { en: 'include enough protein', lv: 'iekļaut pietiekami daudz olbaltumvielu' },
        fibre: { en: 'include enough fibre', lv: 'iekļaut pietiekami daudz šķiedrvielu' },
        sleep: { en: 'get enough sleep', lv: 'izgulēties' },
      };
      const doing = what[metric]?.[lang] ?? t('keep your rhythm', 'noturēt ritmu');
      return {
        question: t(`What helped you ${doing} this week?`, `Kas tev šonedēļ palīdzēja ${doing}?`),
        options: [
          opt(
            t('Planning', 'Plānošana'),
            `${t(`${num(d.hits)} of ${num(d.of)} days — a steady rhythm.`, `${num(d.hits)} no ${num(d.of)} dienām — stabils ritms.`)} ${o('the same rhythm', 'tāds pats ritms')}`,
          ),
          opt(
            t('Reminders', 'Atgādinājumi'),
            t(`Good, the reminders stay. ${num(d.hits)} of ${num(d.of)} days is a good result.`, `Labi, atgādinājumi paliek. ${num(d.hits)} no ${num(d.of)} dienām ir labs rezultāts.`),
          ),
          opt(t('Habit', 'Ieradums'), t('Habit is the strongest helper. Nothing needs to change.', 'Ieradums ir spēcīgākais palīgs. Nekas nav jāmaina.')),
          neutral,
        ],
      };
    }
  }
}

// ---------------------------------------------------------------- summary pieces

const FINDING_TITLE: Record<FindingKind, Loc> = {
  protein_gap: { en: 'Protein', lv: 'Olbaltumvielas' },
  fibre_low: { en: 'Fibre', lv: 'Šķiedrvielas' },
  water_low: { en: 'Water', lv: 'Ūdens' },
  weekend_shift: { en: 'Weekends', lv: 'Brīvdienas' },
  breakfast_skipped: { en: 'Breakfast', lv: 'Brokastis' },
  short_sleep_low_steps: { en: 'Sleep and movement', lv: 'Miegs un kustība' },
  bedtime_irregular: { en: 'Bedtime', lv: 'Gulētiešanas laiks' },
  bedtime_in_window: { en: 'Sleep window', lv: 'Miega logs' },
  steps_trend: { en: 'Steps', lv: 'Soļi' },
  logging_gaps: { en: 'Logging', lv: 'Ieraksti' },
  consistency: { en: 'Steady rhythm', lv: 'Stabils ritms' },
};

/** Title of the observation built from a finding. */
export const findingTitle = (kind: FindingKind, lang: Lang): string => FINDING_TITLE[kind][lang];

/** Headline when this finding leads the summary. */
export function findingHeadline(f: AnalysisFinding, lang: Lang): string {
  if (f.polarity === 'positive') {
    switch (f.kind) {
      case 'steps_trend':
        return pick(lang, 'More movement this week', 'Šonedēļ vairāk kustības');
      case 'bedtime_in_window':
        return pick(lang, 'The sleep window is starting to work', 'Miega logs sāk strādāt');
      default:
        return pick(lang, 'A week with a steady rhythm', 'Nedēļa ar stabilu ritmu');
    }
  }
  return pick(lang, 'A week with one clear opportunity', 'Nedēļa ar vienu skaidru iespēju');
}

/** One small, optional suggestion for an opportunity finding. */
export function findingSuggestion(f: AnalysisFinding, ctx: TemplateContext): string {
  const { lang } = ctx;
  const food = foodIdeas(ctx.preferences, lang);
  const o = (en: string, lv: string) => offer(ctx.tone, pick(lang, en, lv), lang);
  const d = f.data;
  switch (f.kind) {
    case 'protein_gap': {
      const slot = (d.slot as MealType | null) ?? 'dinner';
      return o(`${food.proteinEvening} ${SLOT_IN[slot].en} twice a week`, `${food.proteinEvening} ${SLOT_IN[slot].lv} divas reizes nedēļā`);
    }
    case 'fibre_low':
      return o('a handful of vegetables or pulses with one meal a day', 'sauja dārzeņu vai pākšaugu vienā maltītē dienā');
    case 'water_low':
      return o('a glass of water with every meal', 'glāze ūdens pie katras maltītes');
    case 'weekend_shift':
      return o('the same meal rhythm at weekends as on weekdays', 'brīvdienās tāds pats maltīšu ritms kā darba dienās');
    case 'breakfast_skipped':
      return o(`in the evening, prepare ${food.breakfastToGo} for the next morning`, `vakarā sagatavo ${food.breakfastToGo} nākamajam rītam`);
    case 'short_sleep_low_steps':
      return ctx.care
        ? o('after a shorter night — an easy walk in the fresh air', 'pēc īsākas nakts — mierīga pastaiga svaigā gaisā')
        : o('after a shorter night — a short walk after lunch', 'pēc īsākas nakts — īsa pastaiga pēc pusdienām');
    case 'bedtime_in_window':
    case 'bedtime_irregular':
      return o('phone away 30 minutes before your sleep window', 'telefons malā 30 minūtes pirms miega loga');
    case 'steps_trend':
      return ctx.care ? o('an easy walk when you feel like it', 'mierīga pastaiga, kad ir vēlme') : o('a 10-minute walk in your lunch break', '10 minūšu pastaiga pusdienu pārtraukumā');
    case 'logging_gaps':
      return o('save your most frequent meals to favourites so logging is quicker', 'saglabā biežākās maltītes izlasē, lai ierakstīt būtu ātrāk');
    default:
      return o("carry on as you are — it's working", 'turpini tāpat — tas strādā');
  }
}
