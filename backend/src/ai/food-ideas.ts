import type { FoodPreferences } from '../../../shared/api';
import type { Lang } from '../../../shared/i18n';

/**
 * Food words used inside template copy, chosen so a template never suggests
 * something the user's diet or avoid-list excludes (e.g. no "biezpiens" for a
 * vegan user, no "rieksti" with a nut allergy). Default preferences keep the
 * original prototype wording. Latvian needs two cases of some words; the
 * English fields carry one form that fits the English sentence around it.
 */

const has = (p: FoodPreferences, a: FoodPreferences['avoid'][number]) => p.avoid.includes(a);
const noDairy = (p: FoodPreferences) => p.diet === 'vegan' || has(p, 'lactose');
const noEggs = (p: FoodPreferences) => p.diet === 'vegan' || has(p, 'eggs');
const noFish = (p: FoodPreferences) => p.diet === 'vegan' || p.diet === 'vegetarian' || has(p, 'fish');
const noMeat = (p: FoodPreferences) => p.diet !== 'any';

export interface FoodIdeas {
  /** Nominative: "biezpiens vai jogurts" (+18 g). */
  proteinEvening: string;
  /** Accusative: "jogurtu vai biezpienu". */
  proteinEveningAcc: string;
  proteinEveningGrams: number;
  /** "sauja riekstu" (+6 g). */
  proteinSnack: string;
  /** Novelty idea (accusative): "lēcu salātus ar fetu". */
  proteinNovelty: string;
  /** Neutral list: "olas, biezpiens vai zivs". */
  proteinList: string;
  /** Plan fibre step: "rupjmaizes šķēle vakariņās (+3 g)". */
  fibreStep: string;
  /** Novelty fibre recipe (accusative): "lēcu zupu ar ciedru riekstiem". */
  fibreNovelty: string;
  /** Neutral fibre list: "dārzeņi, pākšaugi vai rupjmaize". */
  fibreList: string;
  /** Novelty trends idea: "pākšaugiem vai zivi". */
  dinnerNovelty: string;
  /** Portable breakfast idea (accusative): "jogurtu ar pārslām". */
  breakfastToGo: string;
}

export function foodIdeas(p: FoodPreferences, lang: Lang): FoodIdeas {
  const dairy = !noDairy(p);
  const gluten = !has(p, 'gluten');
  const nuts = !has(p, 'nuts');
  const en = lang === 'en';

  const list: string[] = [];
  if (!noEggs(p)) list.push(en ? 'eggs' : 'olas');
  if (dairy) list.push(en ? 'cottage cheese' : 'biezpiens');
  if (!noFish(p)) list.push(en ? 'fish' : 'zivs');
  if (list.length < 3) list.push(en ? 'beans' : 'pupiņas');
  if (list.length < 3) list.push('tofu');
  if (list.length < 3) list.push(en ? 'lentils' : 'lēcas');
  const proteinList = `${list.slice(0, -1).join(', ')} ${en ? 'or' : 'vai'} ${list.at(-1)}`;

  if (en) {
    return {
      proteinEvening: dairy ? 'cottage cheese or yoghurt' : p.diet === 'vegan' ? 'tofu or soya yoghurt' : noEggs(p) ? 'beans or tofu' : 'eggs or beans',
      proteinEveningAcc: dairy ? 'yoghurt or cottage cheese' : p.diet === 'vegan' ? 'tofu or beans' : noEggs(p) ? 'beans or tofu' : 'an egg or beans',
      proteinEveningGrams: dairy ? 18 : 15,
      proteinSnack: nuts ? 'a handful of nuts' : 'a handful of pumpkin seeds',
      proteinNovelty: dairy ? 'lentil salad with feta' : 'lentil salad with tofu',
      proteinList,
      fibreStep: gluten ? 'a slice of rye bread with dinner (+3 g)' : 'a handful of buckwheat with dinner (+3 g)',
      fibreNovelty: nuts ? 'lentil soup with pine nuts' : 'lentil soup with pumpkin seeds',
      fibreList: gluten ? 'vegetables, pulses or rye bread' : 'vegetables, pulses or buckwheat',
      dinnerNovelty: noFish(p) ? (noMeat(p) ? 'pulses or tofu' : 'pulses') : 'pulses or fish',
      breakfastToGo: dairy ? (gluten ? 'yoghurt with oats' : 'yoghurt with berries') : 'soya yoghurt with berries',
    };
  }

  return {
    proteinEvening: dairy ? 'biezpiens vai jogurts' : p.diet === 'vegan' ? 'tofu vai sojas jogurts' : noEggs(p) ? 'pupiņas vai tofu' : 'olas vai pupiņas',
    proteinEveningAcc: dairy ? 'jogurtu vai biezpienu' : p.diet === 'vegan' ? 'tofu vai pupiņas' : noEggs(p) ? 'pupiņas vai tofu' : 'olu vai pupiņas',
    proteinEveningGrams: dairy ? 18 : 15,
    proteinSnack: nuts ? 'sauja riekstu' : 'sauja ķirbju sēklu',
    proteinNovelty: dairy ? 'lēcu salātus ar fetu' : 'lēcu salātus ar tofu',
    proteinList,
    fibreStep: gluten ? 'rupjmaizes šķēle vakariņās (+3 g)' : 'sauja griķu vakariņās (+3 g)',
    fibreNovelty: nuts ? 'lēcu zupu ar ciedru riekstiem' : 'lēcu zupu ar ķirbju sēklām',
    fibreList: gluten ? 'dārzeņi, pākšaugi vai rupjmaize' : 'dārzeņi, pākšaugi vai griķi',
    dinnerNovelty: noFish(p) ? (noMeat(p) ? 'pākšaugiem vai tofu' : 'pākšaugiem') : 'pākšaugiem vai zivi',
    breakfastToGo: dairy ? (gluten ? 'jogurtu ar pārslām' : 'jogurtu ar ogām') : 'sojas jogurtu ar ogām',
  };
}
