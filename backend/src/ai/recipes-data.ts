import type { AvoidFood, Diet, MealType, Nutrients } from '../../../shared/api';
import type { Lang } from '../../../shared/i18n';

/**
 * Curated meal ideas: the fallback when Claude is off, fails or returns a recipe
 * that breaks the user's preferences. Common Latvian-shop ingredients, ≤ 40 min,
 * realistic per-serving values (rounded, from standard food tables).
 *
 * The table holds the numbers and the Latvian text; `CURATED_RECIPES_EN` below holds the
 * English text by key. Use `curatedText(recipe, lang)` for anything shown to the user.
 *
 * `diets` lists the restricted diets a recipe fits ('any' always fits);
 * `contains` lists the avoid-groups it contains. test/recipes.test.ts checks that
 * both agree with the keyword blacklist in recipes.ts.
 */

export interface CuratedRecipe {
  key: string;
  title: string;
  minutes: number;
  servings: number;
  servingGrams: number;
  mealTypes: MealType[];
  diets: Exclude<Diet, 'any'>[];
  contains: AvoidFood[];
  ingredients: { name: string; amount: string }[];
  steps: string[];
  perServing: Nutrients;
  tags: string[];
}

const n = (kcal: number, proteinG: number, carbsG: number, fatG: number, fibreG: number): Nutrients => ({ kcal, proteinG, carbsG, fatG, fibreG });

export const CURATED_RECIPES: CuratedRecipe[] = [
  {
    key: 'biezpiens-ogas',
    title: 'Biezpiens ar ogām un linsēklām',
    minutes: 5,
    servings: 1,
    servingGrams: 330,
    mealTypes: ['breakfast', 'snack'],
    diets: ['vegetarian', 'pescatarian'],
    contains: ['lactose'],
    ingredients: [
      { name: 'Biezpiens, 5 %', amount: '200 g' },
      { name: 'Saldētas ogas', amount: '100 g' },
      { name: 'Maltas linsēklas', amount: '1 ēd. k.' },
      { name: 'Medus', amount: '1 tējk.' },
    ],
    steps: ['Atkausē ogas mikroviļņu krāsnī vai ņem svaigas.', 'Samaisi biezpienu ar ogām, pārkaisi linsēklas un pārlej medu.'],
    perServing: n(330, 32, 24, 12, 5),
    tags: ['5 min', 'veģetārs', 'bez glutēna'],
  },
  {
    key: 'auzu-putra-abols',
    title: 'Auzu putra ar ābolu un valriekstiem',
    minutes: 10,
    servings: 1,
    servingGrams: 350,
    mealTypes: ['breakfast'],
    diets: ['vegetarian', 'vegan', 'pescatarian'],
    contains: ['gluten', 'nuts'],
    ingredients: [
      { name: 'Auzu pārslas', amount: '60 g' },
      { name: 'Auzu dzēriens', amount: '250 ml' },
      { name: 'Ābols', amount: '1 gab.' },
      { name: 'Valrieksti', amount: '15 g' },
      { name: 'Kanēlis', amount: 'šķipsniņa' },
    ],
    steps: ['Vāri pārslas auzu dzērienā 5 minūtes, maisot.', 'Pievieno sagrieztu ābolu un kanēli, pārkaisi valriekstus.'],
    perServing: n(430, 11, 62, 15, 9),
    tags: ['10 min', 'vegāns'],
  },
  {
    key: 'omlete-spinati',
    title: 'Omlete ar spinātiem un fetu',
    minutes: 15,
    servings: 1,
    servingGrams: 250,
    mealTypes: ['breakfast', 'dinner'],
    diets: ['vegetarian', 'pescatarian'],
    contains: ['eggs', 'lactose'],
    ingredients: [
      { name: 'Olas', amount: '3 gab.' },
      { name: 'Spināti', amount: '60 g' },
      { name: 'Feta siers', amount: '30 g' },
      { name: 'Tomāts', amount: '1 gab.' },
      { name: 'Olīveļļa', amount: '1 tējk.' },
    ],
    steps: ['Saputo olas ar šķipsniņu sāls.', 'Pannā eļļā apcep spinātus 1 minūti, pārlej olas un cep uz lēnas uguns.', 'Pārkaisi sadrupinātu fetu, pasniedz ar tomātu.'],
    perServing: n(390, 26, 7, 28, 2),
    tags: ['15 min', 'veģetārs', 'bez glutēna'],
  },
  {
    key: 'tofu-kultenis',
    title: 'Tofu kultenis ar dārzeņiem',
    minutes: 15,
    servings: 1,
    servingGrams: 300,
    mealTypes: ['breakfast', 'dinner'],
    diets: ['vegetarian', 'vegan', 'pescatarian'],
    contains: [],
    ingredients: [
      { name: 'Tofu', amount: '180 g' },
      { name: 'Paprika', amount: '1 gab.' },
      { name: 'Sīpols', amount: '½ gab.' },
      { name: 'Kurkuma', amount: '½ tējk.' },
      { name: 'Rapšu eļļa', amount: '1 tējk.' },
    ],
    steps: ['Apcep sīpolu un papriku eļļā 3 minūtes.', 'Pievieno sadrupinātu tofu un kurkumu, cep vēl 5 minūtes.'],
    perServing: n(330, 24, 13, 20, 5),
    tags: ['15 min', 'vegāns', 'bez glutēna'],
  },
  {
    key: 'lecu-zupa',
    title: 'Sarkano lēcu zupa ar burkāniem',
    minutes: 30,
    servings: 3,
    servingGrams: 400,
    mealTypes: ['lunch', 'dinner'],
    diets: ['vegetarian', 'vegan', 'pescatarian'],
    contains: [],
    ingredients: [
      { name: 'Sarkanās lēcas', amount: '200 g' },
      { name: 'Burkāni', amount: '2 gab.' },
      { name: 'Sīpols', amount: '1 gab.' },
      { name: 'Tomātu pasta', amount: '2 ēd. k.' },
      { name: 'Dārzeņu buljons', amount: '1 l' },
    ],
    steps: ['Apcep sīpolu, pievieno rīvētus burkānus un tomātu pastu.', 'Pievieno lēcas un buljonu, vāri 20 minūtes.', 'Sablendē daļu zupas biezākai konsistencei.'],
    perServing: n(310, 19, 50, 3, 12),
    tags: ['30 min', 'vegāns', 'bez glutēna'],
  },
  {
    key: 'griki-vista',
    title: 'Griķi ar vistas fileju un gurķu salātiem',
    minutes: 25,
    servings: 2,
    servingGrams: 420,
    mealTypes: ['lunch', 'dinner'],
    diets: [],
    contains: [],
    ingredients: [
      { name: 'Griķi', amount: '140 g' },
      { name: 'Vistas fileja', amount: '300 g' },
      { name: 'Gurķi', amount: '2 gab.' },
      { name: 'Dilles', amount: 'sauja' },
      { name: 'Rapšu eļļa', amount: '1 ēd. k.' },
    ],
    steps: ['Vāri griķus 15 minūtes.', 'Sagriez fileju strēmelēs un apcep eļļā 8–10 minūtes.', 'Sagriez gurķus ar dillēm, pasniedz kopā.'],
    perServing: n(520, 44, 55, 12, 7),
    tags: ['25 min', 'bez glutēna', 'bez laktozes'],
  },
  {
    key: 'lasis-kartupeli',
    title: 'Cepts lasis ar kartupeļiem un brokoļiem',
    minutes: 35,
    servings: 2,
    servingGrams: 430,
    mealTypes: ['lunch', 'dinner'],
    diets: ['pescatarian'],
    contains: ['fish'],
    ingredients: [
      { name: 'Laša fileja', amount: '260 g' },
      { name: 'Kartupeļi', amount: '400 g' },
      { name: 'Brokoļi', amount: '300 g' },
      { name: 'Citrons', amount: '½ gab.' },
      { name: 'Olīveļļa', amount: '1 ēd. k.' },
    ],
    steps: ['Cep kartupeļu daiviņas 200 °C 15 minūtes.', 'Pievieno lasi un brokoļus, apslaki ar eļļu un cep vēl 15 minūtes.', 'Pasniedz ar citrona sulu.'],
    perServing: n(560, 34, 45, 25, 8),
    tags: ['35 min', 'ar zivi', 'bez glutēna'],
  },
  {
    key: 'aunazirnu-sautejums',
    title: 'Aunazirņu un dārzeņu sautējums ar rīsiem',
    minutes: 30,
    servings: 2,
    servingGrams: 450,
    mealTypes: ['lunch', 'dinner'],
    diets: ['vegetarian', 'vegan', 'pescatarian'],
    contains: [],
    ingredients: [
      { name: 'Aunazirņi, konservēti', amount: '400 g' },
      { name: 'Rīsi', amount: '120 g' },
      { name: 'Tomāti, konservēti', amount: '400 g' },
      { name: 'Cukini', amount: '1 gab.' },
      { name: 'Ķiploks', amount: '2 daiviņas' },
    ],
    steps: ['Vāri rīsus.', 'Apcep ķiploku un sagrieztu cukini, pievieno tomātus un noskalotus aunazirņus.', 'Sautē 15 minūtes, pasniedz ar rīsiem.'],
    perServing: n(500, 19, 85, 7, 15),
    tags: ['30 min', 'vegāns', 'bez glutēna'],
  },
  {
    key: 'pupinu-salati',
    title: 'Pupiņu un kukurūzas salāti ar avokado',
    minutes: 15,
    servings: 2,
    servingGrams: 320,
    mealTypes: ['lunch', 'dinner', 'snack'],
    diets: ['vegetarian', 'vegan', 'pescatarian'],
    contains: [],
    ingredients: [
      { name: 'Sarkanās pupiņas, konservētas', amount: '400 g' },
      { name: 'Kukurūza, konservēta', amount: '150 g' },
      { name: 'Avokado', amount: '1 gab.' },
      { name: 'Paprika', amount: '1 gab.' },
      { name: 'Laima', amount: '1 gab.' },
    ],
    steps: ['Noskalo pupiņas un kukurūzu.', 'Sagriez avokado un papriku, samaisi visu ar laimas sulu un šķipsniņu sāls.'],
    perServing: n(430, 16, 50, 16, 16),
    tags: ['15 min', 'vegāns', 'bez glutēna'],
  },
  {
    key: 'titars-darzeni',
    title: 'Tītara fileja ar ceptiem dārzeņiem',
    minutes: 35,
    servings: 2,
    servingGrams: 400,
    mealTypes: ['lunch', 'dinner'],
    diets: [],
    contains: [],
    ingredients: [
      { name: 'Tītara fileja', amount: '300 g' },
      { name: 'Ķirbis vai burkāni', amount: '300 g' },
      { name: 'Sarkanais sīpols', amount: '1 gab.' },
      { name: 'Paprika', amount: '1 gab.' },
      { name: 'Olīveļļa', amount: '1 ēd. k.' },
    ],
    steps: ['Sagriez dārzeņus, apslaki ar eļļu un cep 200 °C 15 minūtes.', 'Pievieno tītara gabaliņus un cep vēl 15 minūtes.'],
    perServing: n(420, 40, 28, 15, 7),
    tags: ['35 min', 'bez glutēna', 'bez laktozes'],
  },
  {
    key: 'menca-zirni',
    title: 'Mencas fileja ar zirnīšu biezeni',
    minutes: 25,
    servings: 2,
    servingGrams: 380,
    mealTypes: ['lunch', 'dinner'],
    diets: ['pescatarian'],
    contains: ['fish'],
    ingredients: [
      { name: 'Mencas fileja', amount: '320 g' },
      { name: 'Zaļie zirnīši, saldēti', amount: '300 g' },
      { name: 'Kartupeļi', amount: '200 g' },
      { name: 'Olīveļļa', amount: '1 ēd. k.' },
      { name: 'Citrons', amount: '½ gab.' },
    ],
    steps: ['Vāri kartupeļus un zirnīšus, sablendē ar eļļu.', 'Cep mencu pannā 3–4 minūtes no katras puses.', 'Pasniedz ar citrona sulu.'],
    perServing: n(410, 38, 36, 9, 10),
    tags: ['25 min', 'ar zivi', 'bez glutēna'],
  },
  {
    key: 'rupjmaize-biezpiens',
    title: 'Rupjmaize ar biezpiena krēmu un redīsiem',
    minutes: 10,
    servings: 1,
    servingGrams: 220,
    mealTypes: ['breakfast', 'snack'],
    diets: ['vegetarian', 'pescatarian'],
    contains: ['lactose', 'gluten'],
    ingredients: [
      { name: 'Rupjmaize', amount: '2 šķēles' },
      { name: 'Biezpiens', amount: '100 g' },
      { name: 'Skābais krējums', amount: '1 ēd. k.' },
      { name: 'Redīsi', amount: '4 gab.' },
      { name: 'Loki', amount: 'sauja' },
    ],
    steps: ['Samaisi biezpienu ar krējumu un sagrieztiem lokiem.', 'Uzziedi uz maizes un uzliec redīsu ripiņas.'],
    perServing: n(300, 18, 36, 8, 7),
    tags: ['10 min', 'veģetārs'],
  },
  {
    key: 'humuss-darzeni',
    title: 'Humuss ar dārzeņu salmiņiem un rupjmaizi',
    minutes: 10,
    servings: 1,
    servingGrams: 250,
    mealTypes: ['snack', 'lunch'],
    diets: ['vegetarian', 'vegan', 'pescatarian'],
    contains: ['gluten'],
    ingredients: [
      { name: 'Humuss', amount: '80 g' },
      { name: 'Burkāns', amount: '1 gab.' },
      { name: 'Gurķis', amount: '½ gab.' },
      { name: 'Rupjmaize', amount: '1 šķēle' },
    ],
    steps: ['Sagriez dārzeņus salmiņos.', 'Pasniedz ar humusu un rupjmaizi.'],
    perServing: n(300, 11, 34, 13, 10),
    tags: ['10 min', 'vegāns'],
  },
  {
    key: 'olas-tomati',
    title: 'Vārītas olas ar tomātiem un rupjmaizi',
    minutes: 12,
    servings: 1,
    servingGrams: 260,
    mealTypes: ['breakfast', 'snack'],
    diets: ['vegetarian', 'pescatarian'],
    contains: ['eggs', 'gluten'],
    ingredients: [
      { name: 'Olas', amount: '2 gab.' },
      { name: 'Tomāti', amount: '2 gab.' },
      { name: 'Rupjmaize', amount: '1 šķēle' },
    ],
    steps: ['Vāri olas 8 minūtes.', 'Pasniedz ar tomātiem un rupjmaizi.'],
    perServing: n(310, 17, 26, 14, 6),
    tags: ['12 min', 'veģetārs', 'bez laktozes'],
  },
  {
    key: 'sojas-jogurts',
    title: 'Sojas jogurts ar ogām un ķirbju sēklām',
    minutes: 5,
    servings: 1,
    servingGrams: 270,
    mealTypes: ['breakfast', 'snack'],
    diets: ['vegetarian', 'vegan', 'pescatarian'],
    contains: [],
    ingredients: [
      { name: 'Sojas jogurts', amount: '200 g' },
      { name: 'Ogas', amount: '80 g' },
      { name: 'Ķirbju sēklas', amount: '20 g' },
    ],
    steps: ['Liec sojas jogurtu bļodā, pievieno ogas un pārkaisi ķirbju sēklas.'],
    perServing: n(260, 14, 20, 13, 6),
    tags: ['5 min', 'vegāns', 'bez glutēna'],
  },
  {
    key: 'aunazirnu-uzkoda',
    title: 'Grauzdēti aunazirņi ar paprikas salmiņiem',
    minutes: 25,
    servings: 2,
    servingGrams: 180,
    mealTypes: ['snack'],
    diets: ['vegetarian', 'vegan', 'pescatarian'],
    contains: [],
    ingredients: [
      { name: 'Aunazirņi, konservēti', amount: '400 g' },
      { name: 'Paprika', amount: '1 gab.' },
      { name: 'Kūpināta paprika (garšviela)', amount: '1 tējk.' },
      { name: 'Olīveļļa', amount: '1 tējk.' },
    ],
    steps: ['Noskalo un nosusini aunazirņus, samaisi ar eļļu un garšvielu.', 'Cep 200 °C 20 minūtes, pasniedz ar paprikas salmiņiem.'],
    perServing: n(230, 10, 30, 7, 9),
    tags: ['25 min', 'vegāns', 'bez glutēna'],
  },
  {
    key: 'cukgala-kaposti',
    title: 'Cūkgaļas fileja ar kāpostu salātiem un kartupeļiem',
    minutes: 30,
    servings: 2,
    servingGrams: 430,
    mealTypes: ['lunch', 'dinner'],
    diets: [],
    contains: ['pork'],
    ingredients: [
      { name: 'Cūkgaļas fileja', amount: '300 g' },
      { name: 'Kartupeļi', amount: '400 g' },
      { name: 'Svaigi kāposti', amount: '250 g' },
      { name: 'Burkāns', amount: '1 gab.' },
      { name: 'Rapšu eļļa', amount: '1 ēd. k.' },
    ],
    steps: ['Vāri kartupeļus.', 'Apcep filejas šķēles 4 minūtes no katras puses.', 'Sarīvē kāpostus ar burkānu, pievieno eļļu un sāli.'],
    perServing: n(530, 38, 42, 21, 8),
    tags: ['30 min', 'bez glutēna', 'bez laktozes'],
  },
];

/** The text of a curated recipe in one language. */
export interface CuratedText {
  title: string;
  ingredients: { name: string; amount: string }[];
  steps: string[];
  tags: string[];
}

/**
 * English text for every curated recipe, by key: same order of ingredients and steps as the
 * Latvian original. test/recipes.test.ts checks that each key has one and that the keyword
 * blacklist finds the same groups in both languages.
 */
export const CURATED_RECIPES_EN: Record<string, CuratedText> = {
  'biezpiens-ogas': {
    title: 'Cottage cheese with berries and flaxseed',
    ingredients: [
      { name: 'Cottage cheese, 5%', amount: '200 g' },
      { name: 'Frozen berries', amount: '100 g' },
      { name: 'Ground flaxseed', amount: '1 tbsp' },
      { name: 'Honey', amount: '1 tsp' },
    ],
    steps: ['Thaw the berries in the microwave, or use fresh ones.', 'Mix the cottage cheese with the berries, sprinkle over the flaxseed and drizzle with the honey.'],
    tags: ['5 min', 'vegetarian', 'gluten-free'],
  },
  'auzu-putra-abols': {
    title: 'Porridge with apple and walnuts',
    ingredients: [
      { name: 'Rolled oats', amount: '60 g' },
      { name: 'Oat drink', amount: '250 ml' },
      { name: 'Apple', amount: '1' },
      { name: 'Walnuts', amount: '15 g' },
      { name: 'Cinnamon', amount: 'a pinch' },
    ],
    steps: ['Simmer the oats in the oat drink for 5 minutes, stirring.', 'Add the chopped apple and the cinnamon, and scatter the walnuts on top.'],
    tags: ['10 min', 'vegan'],
  },
  'omlete-spinati': {
    title: 'Omelette with spinach and feta',
    ingredients: [
      { name: 'Eggs', amount: '3' },
      { name: 'Spinach', amount: '60 g' },
      { name: 'Feta cheese', amount: '30 g' },
      { name: 'Tomato', amount: '1' },
      { name: 'Olive oil', amount: '1 tsp' },
    ],
    steps: ['Beat the eggs with a pinch of salt.', 'Wilt the spinach in the oil for 1 minute, pour in the eggs and cook over a low heat.', 'Crumble the feta on top and serve with the tomato.'],
    tags: ['15 min', 'vegetarian', 'gluten-free'],
  },
  'tofu-kultenis': {
    title: 'Tofu scramble with vegetables',
    ingredients: [
      { name: 'Tofu', amount: '180 g' },
      { name: 'Sweet pepper', amount: '1' },
      { name: 'Onion', amount: '½' },
      { name: 'Turmeric', amount: '½ tsp' },
      { name: 'Rapeseed oil', amount: '1 tsp' },
    ],
    steps: ['Fry the onion and pepper in the oil for 3 minutes.', 'Add the crumbled tofu and the turmeric, and cook for 5 more minutes.'],
    tags: ['15 min', 'vegan', 'gluten-free'],
  },
  'lecu-zupa': {
    title: 'Red lentil soup with carrots',
    ingredients: [
      { name: 'Red lentils', amount: '200 g' },
      { name: 'Carrots', amount: '2' },
      { name: 'Onion', amount: '1' },
      { name: 'Tomato purée', amount: '2 tbsp' },
      { name: 'Vegetable stock', amount: '1 l' },
    ],
    steps: ['Fry the onion, then add the grated carrots and the tomato purée.', 'Add the lentils and stock, and simmer for 20 minutes.', 'Blend part of the soup for a thicker texture.'],
    tags: ['30 min', 'vegan', 'gluten-free'],
  },
  'griki-vista': {
    title: 'Buckwheat with chicken fillet and cucumber salad',
    ingredients: [
      { name: 'Buckwheat', amount: '140 g' },
      { name: 'Chicken fillet', amount: '300 g' },
      { name: 'Cucumbers', amount: '2' },
      { name: 'Dill', amount: 'a handful' },
      { name: 'Rapeseed oil', amount: '1 tbsp' },
    ],
    steps: ['Boil the buckwheat for 15 minutes.', 'Cut the fillet into strips and fry in the oil for 8–10 minutes.', 'Slice the cucumbers, mix with the dill and serve together.'],
    tags: ['25 min', 'gluten-free', 'lactose-free'],
  },
  'lasis-kartupeli': {
    title: 'Baked salmon with potatoes and broccoli',
    ingredients: [
      { name: 'Salmon fillet', amount: '260 g' },
      { name: 'Potatoes', amount: '400 g' },
      { name: 'Broccoli', amount: '300 g' },
      { name: 'Lemon', amount: '½' },
      { name: 'Olive oil', amount: '1 tbsp' },
    ],
    steps: ['Roast the potato wedges at 200 °C for 15 minutes.', 'Add the salmon and broccoli, drizzle with the oil and roast for 15 more minutes.', 'Serve with a squeeze of lemon.'],
    tags: ['35 min', 'with fish', 'gluten-free'],
  },
  'aunazirnu-sautejums': {
    title: 'Chickpea and vegetable stew with rice',
    ingredients: [
      { name: 'Chickpeas, tinned', amount: '400 g' },
      { name: 'Rice', amount: '120 g' },
      { name: 'Tomatoes, tinned', amount: '400 g' },
      { name: 'Courgette', amount: '1' },
      { name: 'Garlic', amount: '2 cloves' },
    ],
    steps: ['Cook the rice.', 'Fry the garlic and the chopped courgette, then add the tomatoes and the rinsed chickpeas.', 'Simmer for 15 minutes and serve with the rice.'],
    tags: ['30 min', 'vegan', 'gluten-free'],
  },
  'pupinu-salati': {
    title: 'Bean and sweetcorn salad with avocado',
    ingredients: [
      { name: 'Red kidney beans, tinned', amount: '400 g' },
      { name: 'Sweetcorn, tinned', amount: '150 g' },
      { name: 'Avocado', amount: '1' },
      { name: 'Sweet pepper', amount: '1' },
      { name: 'Lime', amount: '1' },
    ],
    steps: ['Rinse the beans and the sweetcorn.', 'Chop the avocado and the pepper, then mix everything with the lime juice and a pinch of salt.'],
    tags: ['15 min', 'vegan', 'gluten-free'],
  },
  'titars-darzeni': {
    title: 'Turkey fillet with roasted vegetables',
    ingredients: [
      { name: 'Turkey fillet', amount: '300 g' },
      { name: 'Pumpkin or carrots', amount: '300 g' },
      { name: 'Red onion', amount: '1' },
      { name: 'Sweet pepper', amount: '1' },
      { name: 'Olive oil', amount: '1 tbsp' },
    ],
    steps: ['Chop the vegetables, drizzle with the oil and roast at 200 °C for 15 minutes.', 'Add the turkey pieces and roast for 15 more minutes.'],
    tags: ['35 min', 'gluten-free', 'lactose-free'],
  },
  'menca-zirni': {
    title: 'Cod fillet with pea mash',
    ingredients: [
      { name: 'Cod fillet', amount: '320 g' },
      { name: 'Green peas, frozen', amount: '300 g' },
      { name: 'Potatoes', amount: '200 g' },
      { name: 'Olive oil', amount: '1 tbsp' },
      { name: 'Lemon', amount: '½' },
    ],
    steps: ['Boil the potatoes and peas, then blend with the oil.', 'Fry the cod in a pan for 3–4 minutes on each side.', 'Serve with a squeeze of lemon.'],
    tags: ['25 min', 'with fish', 'gluten-free'],
  },
  'rupjmaize-biezpiens': {
    title: 'Rye bread with cottage cheese spread and radishes',
    ingredients: [
      { name: 'Rye bread', amount: '2 slices' },
      { name: 'Cottage cheese', amount: '100 g' },
      { name: 'Sour cream', amount: '1 tbsp' },
      { name: 'Radishes', amount: '4' },
      { name: 'Spring onions', amount: 'a handful' },
    ],
    steps: ['Mix the cottage cheese with the sour cream and the chopped spring onions.', 'Spread on the bread and top with slices of radish.'],
    tags: ['10 min', 'vegetarian'],
  },
  'humuss-darzeni': {
    title: 'Hummus with vegetable sticks and rye bread',
    ingredients: [
      { name: 'Hummus', amount: '80 g' },
      { name: 'Carrot', amount: '1' },
      { name: 'Cucumber', amount: '½' },
      { name: 'Rye bread', amount: '1 slice' },
    ],
    steps: ['Cut the vegetables into sticks.', 'Serve with the hummus and the rye bread.'],
    tags: ['10 min', 'vegan'],
  },
  'olas-tomati': {
    title: 'Boiled eggs with tomatoes and rye bread',
    ingredients: [
      { name: 'Eggs', amount: '2' },
      { name: 'Tomatoes', amount: '2' },
      { name: 'Rye bread', amount: '1 slice' },
    ],
    steps: ['Boil the eggs for 8 minutes.', 'Serve with the tomatoes and the rye bread.'],
    tags: ['12 min', 'vegetarian', 'lactose-free'],
  },
  'sojas-jogurts': {
    title: 'Soya yoghurt with berries and pumpkin seeds',
    ingredients: [
      { name: 'Soya yoghurt', amount: '200 g' },
      { name: 'Berries', amount: '80 g' },
      { name: 'Pumpkin seeds', amount: '20 g' },
    ],
    steps: ['Spoon the soya yoghurt into a bowl, add the berries and sprinkle the pumpkin seeds on top.'],
    tags: ['5 min', 'vegan', 'gluten-free'],
  },
  'aunazirnu-uzkoda': {
    title: 'Roasted chickpeas with pepper sticks',
    ingredients: [
      { name: 'Chickpeas, tinned', amount: '400 g' },
      { name: 'Sweet pepper', amount: '1' },
      { name: 'Smoked paprika (spice)', amount: '1 tsp' },
      { name: 'Olive oil', amount: '1 tsp' },
    ],
    steps: ['Rinse and dry the chickpeas, then mix with the oil and the spice.', 'Roast at 200 °C for 20 minutes and serve with the pepper sticks.'],
    tags: ['25 min', 'vegan', 'gluten-free'],
  },
  'cukgala-kaposti': {
    title: 'Pork fillet with cabbage salad and potatoes',
    ingredients: [
      { name: 'Pork fillet', amount: '300 g' },
      { name: 'Potatoes', amount: '400 g' },
      { name: 'Fresh cabbage', amount: '250 g' },
      { name: 'Carrot', amount: '1' },
      { name: 'Rapeseed oil', amount: '1 tbsp' },
    ],
    steps: ['Boil the potatoes.', 'Fry slices of the fillet for 4 minutes on each side.', 'Grate the cabbage and carrot, then add the oil and salt.'],
    tags: ['30 min', 'gluten-free', 'lactose-free'],
  },
};

/** Title, ingredients, steps and tags of a curated recipe in the user's language. */
export function curatedText(r: CuratedRecipe, lang: Lang): CuratedText {
  return (lang === 'en' ? CURATED_RECIPES_EN[r.key] : undefined) ?? { title: r.title, ingredients: r.ingredients, steps: r.steps, tags: r.tags };
}
