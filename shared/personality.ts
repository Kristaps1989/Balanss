import type { PersonalityLevels, Sex, ToneStyle, Trait, TraitLevel } from './api';
import { pick, type Lang, type Loc } from './i18n';

/**
 * Short Big Five questionnaire: 10 statements, 2 per trait (one of them reverse-keyed),
 * 5-point scale — the size of the BFI-10. Original wording in the style of public-domain
 * IPIP items. Not a clinical or diagnostic instrument.
 * `key: -1` items are reverse-scored (6 − answer).
 *
 * Until 2026-11 the test had 20 statements; profiles stored from it keep their 20 answers
 * and their scores (`validateAnswers` only accepts the current length for new submissions).
 */
export interface PersonalityItem {
  trait: Trait;
  key: 1 | -1;
  text: Loc;
}

export const PERSONALITY_ITEMS: PersonalityItem[] = [
  { trait: 'conscientiousness', key: 1, text: { en: 'I like things to be in order and planned ahead.', lv: 'Man patīk, ja lietas ir kārtībā un iepriekš saplānotas.' } },
  { trait: 'emotionalStability', key: -1, text: { en: 'I tend to worry about small things.', lv: 'Es mēdzu uztraukties par sīkumiem.' } },
  { trait: 'openness', key: 1, text: { en: 'I enjoy trying new foods and ideas.', lv: 'Man patīk izmēģināt jaunus ēdienus un idejas.' } },
  { trait: 'extraversion', key: 1, text: { en: 'In a group of people I feel in my element.', lv: 'Kompānijā es jūtos kā zivs ūdenī.' } },
  { trait: 'agreeableness', key: 1, text: { en: 'I care about how the people around me feel.', lv: 'Man rūp, kā jūtas cilvēki man apkārt.' } },
  { trait: 'conscientiousness', key: -1, text: { en: 'I often have no plan and do things as they come.', lv: 'Man mēdz pietrūkt plāna, un es daru, kā sanāk.' } },
  { trait: 'emotionalStability', key: 1, text: { en: 'In stressful moments I usually stay calm.', lv: 'Stresa brīžos es parasti saglabāju mieru.' } },
  { trait: 'openness', key: -1, text: { en: 'I prefer the familiar to the new.', lv: 'Man labāk patīk ierastais nekā jaunais.' } },
  { trait: 'extraversion', key: -1, text: { en: 'I would rather stay in the background than be the centre of attention.', lv: 'Man labāk patīk palikt fonā, nevis uzmanības centrā.' } },
  { trait: 'agreeableness', key: -1, text: { en: 'The problems of other people do not interest me much.', lv: 'Citu cilvēku problēmas mani īpaši neinteresē.' } },
];

const LIKERT: Loc[] = [
  { en: 'Strongly disagree', lv: 'Pilnīgi nepiekrītu' },
  { en: 'Disagree', lv: 'Drīzāk nepiekrītu' },
  { en: 'Neutral', lv: 'Neitrāli' },
  { en: 'Agree', lv: 'Drīzāk piekrītu' },
  { en: 'Strongly agree', lv: 'Pilnīgi piekrītu' },
];
export const likertLabels = (lang: Lang): string[] => LIKERT.map((l) => l[lang]);

export const TRAITS: Trait[] = ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'emotionalStability'];

const TRAIT_LABEL: Record<Trait, Loc> = {
  openness: { en: 'Openness', lv: 'Atvērtība' },
  conscientiousness: { en: 'Conscientiousness', lv: 'Apzinīgums' },
  extraversion: { en: 'Extraversion', lv: 'Ekstraversija' },
  agreeableness: { en: 'Agreeableness', lv: 'Labvēlība' },
  emotionalStability: { en: 'Emotional stability', lv: 'Emocionālā stabilitāte' },
};

export const traitLabel = (trait: Trait, lang: Lang): string => TRAIT_LABEL[trait][lang];
export const traitLabelShort = (trait: Trait, lang: Lang): string =>
  trait === 'emotionalStability' ? pick(lang, 'Emot. stability', 'Emoc. stabilitāte') : TRAIT_LABEL[trait][lang];

/** Level label. In Latvian "Atvērtība/Labvēlība/…stabilitāte" are feminine, "Apzinīgums" masculine. */
export function levelLabel(trait: Trait, level: TraitLevel, lang: Lang): string {
  if (lang === 'en') return level === 'low' ? 'Low' : level === 'high' ? 'High' : 'Medium';
  const masc = trait === 'conscientiousness';
  if (level === 'low') return masc ? 'Zems' : 'Zema';
  if (level === 'high') return masc ? 'Augsts' : 'Augsta';
  return masc ? 'Vidējs' : 'Vidēja';
}

export const LOW_MAX = 2.6;
export const HIGH_MIN = 3.4;

export function levelOf(score: number): TraitLevel {
  if (score < LOW_MAX) return 'low';
  if (score > HIGH_MIN) return 'high';
  return 'medium';
}

export function validateAnswers(answers: unknown): answers is number[] {
  return (
    Array.isArray(answers) &&
    answers.length === PERSONALITY_ITEMS.length &&
    answers.every((a) => Number.isInteger(a) && a >= 1 && a <= 5)
  );
}

/** Mean 1..5 per trait (reverse keys applied), rounded to 2 decimals. */
export function scoreAnswers(answers: number[]): Record<Trait, number> {
  if (!validateAnswers(answers)) throw new Error(`answers must be ${PERSONALITY_ITEMS.length} integers 1..5`);
  const acc = Object.fromEntries(TRAITS.map((t) => [t, [] as number[]])) as Record<Trait, number[]>;
  PERSONALITY_ITEMS.forEach((item, i) => acc[item.trait].push(item.key === 1 ? answers[i] : 6 - answers[i]));
  return Object.fromEntries(
    TRAITS.map((t) => [t, Math.round((acc[t].reduce((a, b) => a + b, 0) / acc[t].length) * 100) / 100]),
  ) as Record<Trait, number>;
}

export function levelsFromScores(scores: Record<Trait, number>): PersonalityLevels {
  return Object.fromEntries(TRAITS.map((t) => [t, levelOf(scores[t])])) as PersonalityLevels;
}

/** Position of the score on a 0..100 bar (1 → 0 %, 5 → 100 %). */
export function scorePercent(score: number): number {
  return Math.round(((score - 1) / 4) * 100);
}

/**
 * Tone the engine writes in, from the personality levels.
 * Conscientiousness high → plan & numbers; openness high → novelty;
 * low emotional stability (without the two above) → gentle; otherwise neutral.
 * Low emotional stability always softens the delivery (see toneModifiers).
 */
export function selectTone(levels: PersonalityLevels | null): ToneStyle {
  if (!levels) return 'neutral';
  if (levels.conscientiousness === 'high') return 'plan';
  if (levels.openness === 'high') return 'novelty';
  if (levels.emotionalStability === 'low') return 'gentle';
  return 'neutral';
}

export interface ToneModifiers {
  /** No pressure, never frame a hard day as failure, fewer reminders. */
  softer: boolean;
  /** Social framing is welcome ("ar draugu"). */
  social: boolean;
  /** Warm, caring wording. */
  warm: boolean;
}

export function toneModifiers(levels: PersonalityLevels | null): ToneModifiers {
  return {
    softer: levels?.emotionalStability === 'low',
    social: levels?.extraversion === 'high',
    warm: levels?.agreeableness === 'high',
  };
}

export function effectiveTone(preference: 'auto' | ToneStyle, levels: PersonalityLevels | null): ToneStyle {
  return preference === 'auto' ? selectTone(levels) : preference;
}

type Gendered = { f: string; m: string; x: string };
type StyleKey = 'plan' | 'novelty' | 'social' | 'care' | 'balance';

const PRIMARY_LV: Record<StyleKey, Gendered> = {
  plan: { f: 'Plānotāja', m: 'Plānotājs', x: 'Plānotāja stils' },
  novelty: { f: 'Atklājēja', m: 'Atklājējs', x: 'Atklājēja stils' },
  social: { f: 'Enerģijas avots', m: 'Enerģijas avots', x: 'Enerģijas avots' },
  care: { f: 'Rūpju nesēja', m: 'Rūpju nesējs', x: 'Rūpju stils' },
  balance: { f: 'Līdzsvara meklētāja', m: 'Līdzsvara meklētājs', x: 'Līdzsvara stils' },
};
const PRIMARY_EN: Record<StyleKey, string> = { plan: 'Planner', novelty: 'Explorer', social: 'Energiser', care: 'Carer', balance: 'Balance seeker' };

/** "Planner with a gentle approach" / "Plānotāja ar maigu pieeju". Computed when shown, so it follows the language. */
export function styleName(levels: PersonalityLevels, sex: Sex, lang: Lang): string {
  const key: StyleKey =
    levels.conscientiousness === 'high'
      ? 'plan'
      : levels.openness === 'high'
        ? 'novelty'
        : levels.extraversion === 'high'
          ? 'social'
          : levels.agreeableness === 'high'
            ? 'care'
            : 'balance';
  const noun = lang === 'en' ? PRIMARY_EN[key] : PRIMARY_LV[key][sex];
  const modifier =
    levels.emotionalStability === 'low'
      ? pick(lang, 'with a gentle approach', 'ar maigu pieeju')
      : levels.emotionalStability === 'high'
        ? pick(lang, 'with a calm approach', 'ar mierīgu pieeju')
        : key !== 'novelty' && levels.openness === 'high'
          ? pick(lang, 'with curiosity', 'ar zinātkāri')
          : pick(lang, 'at your own pace', 'savā ritmā');
  return `${noun} ${modifier}`;
}

/** "How we will help you" paragraph on the result screen. */
export function styleDescription(levels: PersonalityLevels, lang: Lang): string {
  const tone = selectTone(levels);
  const mod = toneModifiers(levels);
  const t = (en: string, lv: string) => pick(lang, en, lv);
  const parts: string[] = [];
  if (tone === 'plan')
    parts.push(t('You like a clear plan, so tips will be specific — with numbers and one next step.', 'Tev patīk skaidrs plāns, tāpēc ieteikumi būs konkrēti — ar skaitļiem un vienu nākamo soli.'));
  else if (tone === 'novelty')
    parts.push(
      t(
        'You like new things, so tips will come with ideas — new recipes, routes and small changes.',
        'Tev patīk jaunais, tāpēc ieteikumi nāks ar idejām — jaunām receptēm, maršrutiem un mazām pārmaiņām.',
      ),
    );
  else if (tone === 'gentle') parts.push(t('Tips will be calm and without pressure — one small step, when it suits you.', 'Ieteikumi būs mierīgi un bez spiediena — viens mazs solis, kad tev der.'));
  else parts.push(t('Tips will be short and practical — only what is useful today.', 'Ieteikumi būs īsi un lietišķi — tikai tas, kas noder šodien.'));
  if (mod.softer)
    parts.push(
      t(
        'Reminders will be few and without pressure, and a harder day will never be singled out as a setback.',
        'Atgādinājumu būs maz un bez spiediena, un grūtāka diena nekad netiks izcelta kā neveiksme.',
      ),
    );
  else if (mod.social) parts.push(t('If you like, we will also suggest things to do together with friends.', 'Ja gribēsi, ieteiksim arī kopīgas aktivitātes ar draugiem.'));
  else if (mod.warm) parts.push(t('We will talk in a friendly and understanding way.', 'Runāsim draudzīgi un ar sapratni.'));
  return parts.join(' ');
}

/** Retest allowed 6 months after the test. */
export function retestFrom(testedAt: Date): Date {
  const d = new Date(testedAt);
  d.setMonth(d.getMonth() + 6);
  return d;
}

/** Answers that reproduce the CLAUDE.md sample user (C high, O medium, E low, A high, ES low). */
export const SAMPLE_ANSWERS: number[] = [5, 4, 3, 2, 5, 1, 2, 3, 4, 1];
