import type { FoodItemDraft, MealType, Nutrients } from '../../../shared/api';
import { pick, type Lang } from '../../../shared/i18n';

/**
 * Deterministic food "AI" used when AI_PROVIDER=fake and as the graceful
 * fallback when a Claude call fails. Names and portion labels come out in the
 * user's language; the input may be Latvian or English either way.
 */

const n = (kcal: number, proteinG: number, carbsG: number, fatG: number, fibreG: number, calciumMg = 0): Nutrients => ({
  kcal,
  proteinG,
  carbsG,
  fatG,
  fibreG,
  calciumMg,
});

/** The prototype's Food-Result screen: chicken, rice, salad and an uncertain sauce (514 kcal). */
export function fakeAnalyzeMeal(lang: Lang = 'lv'): FoodItemDraft[] {
  const t = (en: string, lv: string) => pick(lang, en, lv);
  return [
    { name: t('Chicken breast', 'Vistas krūtiņa'), grams: 150, per100g: n(165, 30.7, 0, 3.6, 0, 15), confidence: 0.92, alternatives: [], portionLabel: null },
    { name: t('Rice, boiled', 'Rīsi, vārīti'), grams: 120, per100g: n(130, 2.7, 28, 0.3, 0.4, 10), confidence: 0.88, alternatives: [], portionLabel: null },
    { name: t('Salad', 'Salāti'), grams: 80, per100g: n(18, 1.2, 3, 0.2, 1.5, 36), confidence: 0.81, alternatives: [], portionLabel: null },
    {
      name: t('Sauce', 'Mērce'),
      grams: 30,
      per100g: n(320, 1, 6, 33, 0, 20),
      confidence: 0.45,
      alternatives: [
        { label: t('Yoghurt sauce', 'Jogurta mērce'), grams: 30, per100g: n(90, 3.5, 5, 6, 0, 110) },
        { label: t('Mayonnaise', 'Majonēze'), grams: 30, per100g: n(680, 1, 1, 75, 0, 8) },
        { label: t('No sauce', 'Bez mērces'), grams: 0, per100g: n(0, 0, 0, 0, 0) },
      ],
      portionLabel: null,
    },
  ];
}

type UnitLabel = (count: number, lang: Lang) => string;

interface DictEntry {
  match: RegExp;
  /** Latvian name. */
  name: string;
  nameEn: string;
  per100g: Nutrients;
  /** Grams of one unit (egg, slice, glass …). */
  unitG: number;
  unitLabel: UnitLabel;
}

/** "1,5" in Latvian, "1.5" in English. */
function fmtCount(c: number, lang: Lang): string {
  return Number.isInteger(c) ? String(c) : lang === 'lv' ? String(c).replace('.', ',') : String(c);
}

/** A unit with a singular and a plural form in each language. */
const unit =
  (lvOne: string, lvMany: string, enOne: string, enMany: string): UnitLabel =>
  (c, lang) =>
    `${fmtCount(c, lang)} ${lang === 'lv' ? (c === 1 ? lvOne : lvMany) : c === 1 ? enOne : enMany}`;

const gab = unit('gab.', 'gab.', 'pc', 'pcs');
const skele = unit('šķēle', 'šķēles', 'slice', 'slices');
const glaze = unit('glāze', 'glāzes', 'glass', 'glasses');
const porcija = unit('porcija', 'porcijas', 'portion', 'portions');
const tase = unit('tase', 'tases', 'cup', 'cups');
const trauciņš = unit('trauciņš', 'trauciņi', 'pot', 'pots');

/** Order matters: more specific entries first (kafija ar pienu before piens, biezpiens before piens). */
const DICT: DictEntry[] = [
  { match: /auzu\s*putr|auzu\s*pārsl|putr|porridge|oat/, name: 'Auzu putra', nameEn: 'Porridge', per100g: n(88, 3, 15, 1.7, 1.7, 80), unitG: 250, unitLabel: porcija },
  { match: /kaka|cacao|cocoa/, name: 'Kakao ar pienu', nameEn: 'Cocoa with milk', per100g: n(77, 3.5, 10.7, 2.3, 0.8, 110), unitG: 200, unitLabel: tase },
  { match: /kafij|coffee/, name: 'Kafija ar pienu', nameEn: 'Coffee with milk', per100g: n(30, 1.6, 2.4, 1.5, 0, 60), unitG: 200, unitLabel: tase },
  { match: /biezpien|curd|quark|cottage/, name: 'Biezpiens', nameEn: 'Cottage cheese', per100g: n(121, 17, 3, 5, 0, 85), unitG: 100, unitLabel: porcija },
  { match: /jogurt|yog/, name: 'Jogurts, dabīgs', nameEn: 'Yoghurt, plain', per100g: n(66, 4.2, 5.5, 3, 0, 140), unitG: 150, unitLabel: trauciņš },
  { match: /\bol(a|as|u|ām|e)\b|\bolu\b|\beggs?\b/, name: 'Olas, vārītas', nameEn: 'Eggs, boiled', per100g: n(156, 12.6, 1.1, 10.6, 0, 50), unitG: 50, unitLabel: gab },
  { match: /bekon|bacon|šķiņķ/, name: 'Bekons, cepts', nameEn: 'Bacon, fried', per100g: n(540, 37, 1.4, 42, 0, 11), unitG: 10, unitLabel: skele },
  { match: /rupjmaiz|maiz|bread/, name: 'Rupjmaize', nameEn: 'Rye bread', per100g: n(229, 6.1, 44, 1.4, 7.5, 40), unitG: 35, unitLabel: skele },
  { match: /banān|banan/, name: 'Banāns', nameEn: 'Banana', per100g: n(89, 1.1, 22.8, 0.3, 2.6, 5), unitG: 120, unitLabel: gab },
  { match: /ābol|\babol|apple/, name: 'Ābols', nameEn: 'Apple', per100g: n(52, 0.3, 14, 0.2, 2.4, 6), unitG: 180, unitLabel: gab },
  { match: /tēj|\bteja|\btea\b/, name: 'Tēja', nameEn: 'Tea', per100g: n(1, 0, 0.2, 0, 0), unitG: 250, unitLabel: tase },
  { match: /pien|milk/, name: 'Piens, 2 %', nameEn: 'Milk, 2%', per100g: n(50, 3.3, 4.8, 2, 0, 120), unitG: 250, unitLabel: glaze },
  { match: /vist|chicken/, name: 'Vistas krūtiņa', nameEn: 'Chicken breast', per100g: n(165, 31, 0, 3.6, 0, 15), unitG: 150, unitLabel: porcija },
  { match: /rīs|\bris[iu]|rice/, name: 'Rīsi, vārīti', nameEn: 'Rice, boiled', per100g: n(130, 2.7, 28, 0.3, 0.4, 10), unitG: 150, unitLabel: porcija },
  { match: /kartupe|potato/, name: 'Kartupeļi, vārīti', nameEn: 'Potatoes, boiled', per100g: n(87, 1.9, 20, 0.1, 1.8, 8), unitG: 150, unitLabel: porcija },
  { match: /salāt|salat|salad/, name: 'Salāti', nameEn: 'Salad', per100g: n(18, 1.2, 3, 0.2, 1.5, 36), unitG: 100, unitLabel: porcija },
  { match: /sier|cheese/, name: 'Siers', nameEn: 'Cheese', per100g: n(350, 25, 1, 27, 0, 800), unitG: 20, unitLabel: skele },
  { match: /sviest|butter/, name: 'Sviests', nameEn: 'Butter', per100g: n(717, 0.9, 0.1, 81, 0, 24), unitG: 10, unitLabel: porcija },
  { match: /lasi|zivs|zivi|salmon|\bfish\b/, name: 'Lasis, cepts', nameEn: 'Salmon, fried', per100g: n(206, 22, 0, 13, 0, 15), unitG: 120, unitLabel: porcija },
  { match: /griķ|buckwheat/, name: 'Griķi, vārīti', nameEn: 'Buckwheat, boiled', per100g: n(92, 3.4, 20, 0.6, 2.7, 7), unitG: 150, unitLabel: porcija },
  { match: /zup|soup/, name: 'Dārzeņu zupa', nameEn: 'Vegetable soup', per100g: n(40, 1.5, 6, 1, 1.5, 25), unitG: 300, unitLabel: porcija },
  { match: /riekst|\bnuts?\b/, name: 'Rieksti', nameEn: 'Nuts', per100g: n(607, 20, 13, 54, 7, 100), unitG: 30, unitLabel: porcija },
  { match: /granol|musli|müsli|muesli/, name: 'Granola', nameEn: 'Granola', per100g: n(470, 10, 60, 20, 7, 60), unitG: 50, unitLabel: porcija },
  { match: /ogas|ogām|mellen|zemen|berr(y|ies)/, name: 'Ogas', nameEn: 'Berries', per100g: n(45, 0.8, 10, 0.3, 3, 20), unitG: 100, unitLabel: porcija },
  { match: /tomāt|tomat/, name: 'Tomāts', nameEn: 'Tomato', per100g: n(18, 0.9, 3.9, 0.2, 1.2, 10), unitG: 120, unitLabel: gab },
  { match: /gurķ|gurk|cuc[au]mber/, name: 'Gurķis', nameEn: 'Cucumber', per100g: n(15, 0.7, 3.6, 0.1, 0.5, 16), unitG: 150, unitLabel: gab },
];

const NUMBER_WORDS: Record<string, number> = {
  pus: 0.5,
  puse: 0.5,
  pusi: 0.5,
  viens: 1,
  viena: 1,
  vienu: 1,
  divi: 2,
  divas: 2,
  trīs: 3,
  četri: 4,
  četras: 4,
  pieci: 5,
  piecas: 5,
  seši: 6,
  sešas: 6,
  half: 0.5,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

/** A number that starts a new food ("2 olas 2 bekons"), not a weight that belongs to the food before it ("vista 150 g"). */
const NEXT_COUNT = /\s+(?=\d+(?:[.,]\d+)?\s*(?!(?:g|gr|grami|gramus|grams?|ml)\b)\p{L})/u;

/**
 * "2 olas un maize" → Olas, vārītas 2 gab. 100 g; Rupjmaize 1 šķēle 35 g
 * (in English: Eggs, boiled 2 pcs; Rye bread 1 slice).
 * A list may be separated by commas, new lines, "un", "+" or just the next count.
 */
export function fakeParseText(text: string, lang: Lang = 'lv'): FoodItemDraft[] {
  // A whole day at once: "Brokastis: … Pusdienas: …". The capture group keeps each meal name
  // in the split, so the pieces alternate: text, name, text, name, text.
  const parts = text.toLowerCase().split(MEAL_NAME);
  const items: FoodItemDraft[] = [];
  for (let p = 0; p < parts.length; p += 2) {
    const name = p === 0 ? null : parts[p - 1]!;
    const meal = name ? (MEAL_STEMS.find(([stem]) => name.startsWith(stem))?.[1] ?? null) : null;
    for (const item of parseList(parts[p]!, lang)) items.push(meal ? { ...item, meal } : item);
  }
  return items;
}

const MEAL_STEMS: [string, MealType][] = [
  ['brokast', 'breakfast'],
  ['breakfast', 'breakfast'],
  ['pusdien', 'lunch'],
  ['lunch', 'lunch'],
  ['vakari', 'dinner'],
  ['dinner', 'dinner'],
  ['supper', 'dinner'],
  ['uzkod', 'snack'],
  ['našķ', 'snack'],
  ['launag', 'snack'],
  ['snack', 'snack'],
];
/** A meal name in any case form ("brokastīs", "pusdienās"), with the colon or dash after it. */
const MEAL_NAME = new RegExp(`(?<!\\p{L})((?:${MEAL_STEMS.map(([s]) => s).join('|')})\\p{L}*)\\s*[:–-]?`, 'u');

function parseList(text: string, lang: Lang): FoodItemDraft[] {
  const chunks = text
    .split(/,|;|\+|\n|\bun\b|\band\b|\bplus\b/)
    .flatMap((c) => c.trim().split(NEXT_COUNT))
    .map((c) => c.trim())
    .filter(Boolean);
  const items: FoodItemDraft[] = [];
  for (const chunk of chunks) {
    const entry = DICT.find((e) => e.match.test(chunk));
    if (!entry) continue;
    let grams: number;
    let portionLabel: string | null;
    const explicit = /(\d+(?:[.,]\d+)?)\s*(g|gr|grami|gramus|grams?|ml)\b/.exec(chunk);
    if (explicit) {
      grams = Number(explicit[1]!.replace(',', '.'));
      portionLabel = null;
    } else {
      const digit = /(\d+(?:[.,]\d+)?)/.exec(chunk);
      const word = chunk.split(/\s+/).find((w) => w in NUMBER_WORDS);
      const count = digit ? Number(digit[1]!.replace(',', '.')) : word ? NUMBER_WORDS[word]! : 1;
      grams = Math.round(entry.unitG * count);
      portionLabel = entry.unitLabel(count, lang);
    }
    items.push({ name: lang === 'lv' ? entry.name : entry.nameEn, grams, per100g: entry.per100g, confidence: 0.8, alternatives: [], portionLabel });
  }
  return items;
}
