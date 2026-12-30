import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';

import type { FoodItemDraft, MealType } from '../../../shared/api';
import { pick, type Lang } from '../../../shared/i18n';
import { callStructured, logAiFailure, type ClaudeClient } from './claude';
import { fakeAnalyzeMeal, fakeParseText } from './fake-food';
import type { AiModels } from './models';

// Schema sent to the model (no refinements: structured outputs support a JSON-schema subset).
const NutrientsSchema = z.object({
  kcal: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
  fibreG: z.number(),
  calciumMg: z.number(),
});

const FoodItemsSchema = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      grams: z.number(),
      per100g: NutrientsSchema,
      confidence: z.number(),
      alternatives: z.array(z.object({ label: z.string(), grams: z.number(), per100g: NutrientsSchema })),
      portionLabel: z.string().nullable(),
    }),
  ),
});

/** Text entry: each food may also carry the meal the user named for it (a whole day written at once). */
const ParsedItemsSchema = z.object({
  items: z.array(FoodItemsSchema.shape.items.element.extend({ meal: z.enum(['breakfast', 'lunch', 'snack', 'dinner']).nullable() })),
});

/** A typed list can be long (a whole day: four meals of several things each). */
const MAX_ITEMS = 30;

const round1 = (x: number) => Math.round(x * 10) / 10;
const clampNutrients = (v: z.infer<typeof NutrientsSchema>) => ({
  kcal: Math.max(0, Math.min(900, Math.round(v.kcal))),
  proteinG: Math.max(0, Math.min(100, round1(v.proteinG))),
  carbsG: Math.max(0, Math.min(100, round1(v.carbsG))),
  fatG: Math.max(0, Math.min(100, round1(v.fatG))),
  fibreG: Math.max(0, Math.min(100, round1(v.fibreG))),
  calciumMg: Math.max(0, Math.min(2000, Math.round(v.calciumMg))),
});

/** Second, domain-level validation of the model's output: clamp ranges, keep alternatives only for unsure items. */
export function sanitizeItems(raw: (z.infer<typeof FoodItemsSchema>['items'][number] & { meal?: MealType | null })[]): FoodItemDraft[] {
  return raw
    .filter((i) => i.name.trim().length > 0 && i.grams >= 0 && i.grams <= 3000)
    .slice(0, MAX_ITEMS)
    .map((i) => {
      const confidence = Math.max(0, Math.min(1, i.confidence));
      return {
        name: i.name.trim().slice(0, 80),
        grams: Math.round(i.grams),
        per100g: clampNutrients(i.per100g),
        confidence: Math.round(confidence * 100) / 100,
        alternatives:
          confidence < 0.6
            ? i.alternatives.slice(0, 3).map((a) => ({
                label: a.label.trim().slice(0, 60),
                grams: Math.max(0, Math.round(a.grams)),
                per100g: clampNutrients(a.per100g),
              }))
            : [],
        portionLabel: i.portionLabel?.trim() ? i.portionLabel.trim().slice(0, 40) : null,
        ...(i.meal ? { meal: i.meal } : {}),
      };
    });
}

export const ANALYZE_SYSTEM = `You are the food-recognition step of ZestWell, a Latvian nutrition app. You receive one photo of a meal and return the foods on it as structured data.

Rules:
- Identify each distinct food or drink that is visible (e.g. "Vistas krūtiņa", "Rīsi, vārīti", "Salāti", "Mērce"). Do not merge separate components; do not list garnish that weighs under 5 g.
- Estimate the grams of each item from its visible volume, using the plate (a standard dinner plate is about 26 cm), bowl, glass or cutlery as a size reference. Cooked weight as served.
- Give nutrients per 100 g of the item as served (kcal, proteinG, carbsG, fatG, fibreG, calciumMg), using standard food-composition tables (e.g. USDA FoodData Central, Fineli, the Latvian food composition data). Use one decimal for grams of macronutrients, whole kcal and whole mg of calcium. Calcium is an estimate from the food type (dairy, cheese, leafy greens, tofu, sardines and fortified drinks are the main sources); use 0 only when the food has essentially none.
- "name" is the Latvian name of the food, short, capitalised, in the style "Rīsi, vārīti", "Auzu putra ar ogām", "Rupjmaize".
- "confidence" is 0..1: how sure you are about both the identity and the amount. Sauces, dressings, oils and mixed dishes are usually below 0.6.
- For items with confidence below 0.6, give up to 3 "alternatives" the user can pick instead (e.g. for a sauce: "Jogurta mērce", "Majonēze"), each with grams and per-100 g nutrients, and always include a "none" option such as "Bez mērces" with 0 g and zero nutrients. For items with confidence 0.6 or above, "alternatives" is an empty list.
- "portionLabel" is a short Latvian unit description when natural ("2 gab.", "1 šķēle", "1 glāze"), otherwise null.
- If the image does not show food or drink, return an empty "items" list.
- Never add health advice or commentary; return only the data.`;

export const PARSE_SYSTEM = `You are the text-entry step of ZestWell, a Latvian nutrition app. The user describes what they ate, usually as a quick list of several foods: "2 olas, 2 bekona šķēles, gurķis, kakao". Return each food as structured data.

Rules:
- The text is mostly Latvian, but may be English or Russian, mixed, typed quickly, without diacritics, misspelled ("cucamber", "bekons", "jaica") or dictated. Read through the typos and work out the food that was meant.
- Foods are separated by commas, new lines, "un", "ar", "+", or only by spaces ("2 olas 2 bekons gurķis kakao"). Return one item per distinct food, in the order written. "2 olas un maize" is two items: eggs (2 pieces) and bread (1 slice). A list may hold up to 30 foods; return all of them.
- The user may write a whole day at once and name the meals: "Brokastīs putra un kafija. Pusdienās zupa, maize. Vakariņās vista ar rīsiem". "meal" is the meal the user named for that food: "breakfast" (brokastis, no rīta), "lunch" (pusdienas), "snack" (uzkodas, našķis, launags, between meals) or "dinner" (vakariņas, vakarā). A meal name applies to every food after it until the next meal name. Use null when the user named no meal for the food; never guess the meal from the kind of food.
- Never drop a food because it is unusual or you are unsure: give your best match with a lower "confidence". A composed dish named as one thing ("kafija ar pienu", "siera maize", "cēzara salāti") stays one item.
- "name" is always the Latvian name, short and capitalised, whatever language the user wrote in: "Olas, vārītas", "Bekons, cepts", "Gurķis", "Kakao ar pienu", "Rupjmaize", "Biezpiens".
- Convert quantities to grams using typical Latvian portions: 1 egg 50 g, 1 slice of rye bread 35 g, 1 slice of fried bacon 10 g, 1 cucumber 150 g, 1 glass 250 ml, 1 cup of coffee or cocoa 200 ml, 1 portion of porridge 250 g, 1 teaspoon 5 g, 1 tablespoon 15 g. A number before a food is a count of pieces or portions ("2 bacons" is 2 slices). If no quantity is given, assume one typical portion.
- If the preparation is not given, assume the most common one (eggs boiled, bacon fried, cocoa made with milk).
- "portionLabel" repeats the user's unit in Latvian ("2 gab.", "1 šķēle", "1 glāze"), or null when the user gave grams.
- Nutrients per 100 g from standard food-composition tables; whole kcal, one decimal for grams, whole mg of calcium (calciumMg; dairy, cheese, leafy greens and fortified drinks are the main sources).
- "confidence" 0..1; alternatives only for items below 0.6 (up to 3, with grams and per-100 g nutrients), otherwise an empty list.
- Ignore words that are not food. If nothing is food, return an empty "items" list.`;

export const PANTRY_SYSTEM = `You are the pantry step of ZestWell, a Latvian nutrition app. The user photographs the inside of their fridge or kitchen shelf so the app can suggest food ideas that need no shopping. Return the food products you can actually see.

Rules:
- One entry per distinct product, Latvian, lower case, short, plural where natural: "olas", "piens", "biezpiens", "burkāni", "auzu pārslas", "vistas fileja".
- Only what is clearly visible. If you are unsure what a package is, leave it out rather than guess. Do not list brands, non-food items, cleaning products or medicines.
- At most 30 entries. If the image shows no food, return an empty "items" list.
- Return only the data.`;

// English output: the same rules, with English names and labels. One stable text per language (prompt-cached).

export const ANALYZE_SYSTEM_EN = `You are the food-recognition step of ZestWell, a nutrition app. You receive one photo of a meal and return the foods on it as structured data.

Rules:
- Identify each distinct food or drink that is visible (e.g. "Chicken breast", "Rice, boiled", "Salad", "Sauce"). Do not merge separate components; do not list garnish that weighs under 5 g.
- Estimate the grams of each item from its visible volume, using the plate (a standard dinner plate is about 26 cm), bowl, glass or cutlery as a size reference. Cooked weight as served.
- Give nutrients per 100 g of the item as served (kcal, proteinG, carbsG, fatG, fibreG, calciumMg), using standard food-composition tables (e.g. USDA FoodData Central, Fineli, the Latvian food composition data). Use one decimal for grams of macronutrients, whole kcal and whole mg of calcium. Calcium is an estimate from the food type (dairy, cheese, leafy greens, tofu, sardines and fortified drinks are the main sources); use 0 only when the food has essentially none.
- "name" is the English name of the food, short, capitalised, in the style "Rice, boiled", "Porridge with berries", "Rye bread". Write it in English even when the dish or the packaging is Latvian.
- "confidence" is 0..1: how sure you are about both the identity and the amount. Sauces, dressings, oils and mixed dishes are usually below 0.6.
- For items with confidence below 0.6, give up to 3 "alternatives" the user can pick instead (e.g. for a sauce: "Yoghurt sauce", "Mayonnaise"), each with an English "label", grams and per-100 g nutrients, and always include a "none" option such as "No sauce" with 0 g and zero nutrients. For items with confidence 0.6 or above, "alternatives" is an empty list.
- "portionLabel" is a short English unit description when natural ("2 pcs", "1 slice", "1 glass"), otherwise null.
- If the image does not show food or drink, return an empty "items" list.
- Never add health advice or commentary; return only the data.`;

export const PARSE_SYSTEM_EN = `You are the text-entry step of ZestWell, a nutrition app. The user describes what they ate, usually as a quick list of several foods: "2 eggs, 2 slices of bacon, cucumber, cocoa". Return each food as structured data.

Rules:
- The text may be English, Latvian or Russian, mixed, typed quickly, without diacritics, misspelled ("cucamber", "bekons", "jaica") or dictated. Read through the typos and work out the food that was meant.
- Foods are separated by commas, new lines, "and", "with", "un", "ar", "+", or only by spaces ("2 eggs 2 bacon cucumber cocoa"). Return one item per distinct food, in the order written. "2 eggs and bread" is two items: eggs (2 pieces) and bread (1 slice). A list may hold up to 30 foods; return all of them.
- The user may write a whole day at once and name the meals: "Breakfast: porridge and coffee. Lunch: soup, bread. For dinner chicken with rice". "meal" is the meal the user named for that food: "breakfast" (in the morning, brokastis), "lunch" (pusdienas), "snack" (between meals, uzkodas) or "dinner" (supper, in the evening, vakariņas). A meal name applies to every food after it until the next meal name. Use null when the user named no meal for the food; never guess the meal from the kind of food.
- Never drop a food because it is unusual or you are unsure: give your best match with a lower "confidence". A composed dish named as one thing ("coffee with milk", "cheese sandwich", "caesar salad") stays one item.
- "name" is always the English name, short and capitalised, whatever language the user wrote in: "Eggs, boiled", "Bacon, fried", "Cucumber", "Cocoa with milk", "Rye bread", "Cottage cheese".
- Convert quantities to grams using typical Latvian portions: 1 egg 50 g, 1 slice of rye bread 35 g, 1 slice of fried bacon 10 g, 1 cucumber 150 g, 1 glass 250 ml, 1 cup of coffee or cocoa 200 ml, 1 portion of porridge 250 g, 1 teaspoon 5 g, 1 tablespoon 15 g. A number before a food is a count of pieces or portions ("2 bacons" is 2 slices). If no quantity is given, assume one typical portion.
- If the preparation is not given, assume the most common one (eggs boiled, bacon fried, cocoa made with milk).
- "portionLabel" repeats the user's unit in English ("2 pcs", "1 slice", "1 glass"), or null when the user gave grams.
- Nutrients per 100 g from standard food-composition tables; whole kcal, one decimal for grams, whole mg of calcium (calciumMg; dairy, cheese, leafy greens and fortified drinks are the main sources).
- "confidence" 0..1; alternatives only for items below 0.6 (up to 3, each with an English "label", grams and per-100 g nutrients), otherwise an empty list.
- Ignore words that are not food. If nothing is food, return an empty "items" list.`;

export const PANTRY_SYSTEM_EN = `You are the pantry step of ZestWell, a nutrition app. The user photographs the inside of their fridge or kitchen shelf so the app can suggest food ideas that need no shopping. Return the food products you can actually see.

Rules:
- One entry per distinct product, English, lower case, short, plural where natural: "eggs", "milk", "cottage cheese", "carrots", "oats", "chicken fillet". Write it in English even when the label on the package is Latvian.
- Only what is clearly visible. If you are unsure what a package is, leave it out rather than guess. Do not list brands, non-food items, cleaning products or medicines.
- At most 30 entries. If the image shows no food, return an empty "items" list.
- Return only the data.`;

const SYSTEM: Record<'analyze' | 'parse' | 'pantry', Record<Lang, string>> = {
  analyze: { lv: ANALYZE_SYSTEM, en: ANALYZE_SYSTEM_EN },
  parse: { lv: PARSE_SYSTEM, en: PARSE_SYSTEM_EN },
  pantry: { lv: PANTRY_SYSTEM, en: PANTRY_SYSTEM_EN },
};

const PantrySchema = z.object({ items: z.array(z.string()) });

/** Normalise an ingredient list: trimmed, lower case, unique, at most 40 entries of 40 characters. */
export function cleanPantryItems(items: string[]): string[] {
  const out: string[] = [];
  for (const raw of items) {
    const v = raw.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40);
    if (v && !out.includes(v)) out.push(v);
  }
  return out.slice(0, 40);
}

/**
 * `lang` is the language of the names and labels in the result (the user's app language).
 * Routes always pass `user.lang`; it is optional only so that older call sites keep the
 * Latvian output they had.
 */
export interface FoodAi {
  analyzeMeal(imageBase64: string, mediaType: 'image/jpeg' | 'image/png' | 'image/webp', log: FastifyBaseLogger, lang?: Lang): Promise<FoodItemDraft[]>;
  parseText(text: string, log: FastifyBaseLogger, lang?: Lang): Promise<FoodItemDraft[]>;
  /** Fridge photo → ingredient names. Empty on failure (never a guessed list). */
  scanPantry(imageBase64: string, mediaType: 'image/jpeg' | 'image/png' | 'image/webp', log: FastifyBaseLogger, lang?: Lang): Promise<string[]>;
}

export const FAKE_PANTRY = ['olas', 'piens', 'auzu pārslas', 'āboli', 'burkāni', 'siers'];
export const FAKE_PANTRY_EN = ['eggs', 'milk', 'oats', 'apples', 'carrots', 'cheese'];

export const fakeFoodAi: FoodAi = {
  analyzeMeal: async (_image, _type, _log, lang = 'lv') => fakeAnalyzeMeal(lang),
  parseText: async (text, _log, lang = 'lv') => fakeParseText(text, lang),
  scanPantry: async (_image, _type, _log, lang = 'lv') => (lang === 'lv' ? FAKE_PANTRY : FAKE_PANTRY_EN),
};

export function claudeFoodAi(client: ClaudeClient, models: Pick<AiModels, 'photo' | 'text' | 'pantry'>): FoodAi {
  return {
    async analyzeMeal(imageBase64, mediaType, log, lang = 'lv') {
      try {
        const out = await callStructured(client, models.photo, log, {
          route: 'meals.analyze',
          system: SYSTEM.analyze[lang],
          effort: 'medium',
          schema: FoodItemsSchema,
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageBase64 } },
            { type: 'text', text: pick(lang, 'Analyse this meal.', 'Analysē šo maltīti.') },
          ],
        });
        return sanitizeItems(out.items);
      } catch (err) {
        logAiFailure(log, 'meals.analyze', err);
        return fakeAnalyzeMeal(lang);
      }
    },
    async parseText(text, log, lang = 'lv') {
      try {
        const out = await callStructured(client, models.text, log, {
          route: 'meals.parse-text',
          system: SYSTEM.parse[lang],
          effort: 'low',
          maxTokens: 8000,
          schema: ParsedItemsSchema,
          content: `<user_text>${text}</user_text>`,
        });
        return sanitizeItems(out.items);
      } catch (err) {
        logAiFailure(log, 'meals.parse-text', err);
        return fakeParseText(text, lang);
      }
    },
    async scanPantry(imageBase64, mediaType, log, lang = 'lv') {
      try {
        const out = await callStructured(client, models.pantry, log, {
          route: 'pantry.scan',
          system: SYSTEM.pantry[lang],
          effort: 'low',
          maxTokens: 4000,
          schema: PantrySchema,
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageBase64 } },
            { type: 'text', text: pick(lang, 'What can you see in this fridge or on this shelf?', 'Kas ir redzams šajā ledusskapī vai plauktā?') },
          ],
        });
        return cleanPantryItems(out.items).slice(0, 30);
      } catch (err) {
        logAiFailure(log, 'pantry.scan', err);
        return [];
      }
    },
  };
}
