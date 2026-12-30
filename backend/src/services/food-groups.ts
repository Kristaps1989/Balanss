import type { FoodGroup } from '../../../shared/api';

/**
 * Sorts a food into a group by its name, for the report. Names come from photos, text and barcodes
 * in Latvian or English, so this looks for word beginnings and makes no other claim: a name it does
 * not know lands in "dishes" ("Dishes and other").
 *
 * The order matters. What decides the food comes first: "Vistas zupa" is a soup and not chicken,
 * "Proteīna batoniņš" a snack and not protein, "Banana bread" bread and not fruit.
 */
const RULES: [FoodGroup, string][] = [
  // "Oat milk", "auzu dzēriens" before oats and milk.
  ['drinks', '(auzu|sojas|mandeļu|rīsu|zirņu|kokosriekstu) (pien|dzērien)|(oat|soya?|almond|rice|pea|coconut) (milk|drink)'],
  ['drinks', 'kafij|tēja|ūden|sula|smūtij|limonād|kakao|kvas|alus|vīns|kokteil|kapučīno|coffee|tea(?!\\p{L})|water(?!m)|juice|smoothie|lemonade|latte|cappuccino|espresso|americano|cocoa|cola|beer|wine|shake'],
  ['dishes', 'zupa|sautējum|sacepum|plov|pica|lazanj|burger|sviestmaiz|kebab|suši|pelme|karij|ragū|rosol|mērc|kečup|soup|stew|casserole|pizza|lasagn|sandwich|wrap|sushi|dumpling|curry|sauce|dressing|ketchup'],
  ['snacks', 'šokolād|konfekt|vafel|cepum|čips|batoniņ|saldējum|kūk|kēks|rauš|ievārījum|džem|medus|cukur|corny|popkorn|zefīr|marmelād|bulciņ|dessert|desert|chocolate|cand(y|ies)|sweets|cookie|biscuit|waffle|crisps|chips|bar(?!\\p{L})|cake|ice cream|jam(?!\\p{L})|honey|sugar|popcorn|pastry|donut|doughnut|croissant'],
  ['fats', 'riekst|zemesriekst|valriekst|mandel|makadām|pistāc|sviest|eļļ|avokado|pesto|sēkl|olīv|majonēz|nuts?(?!\\p{L})|peanut|walnut|hazelnut|almond|macadamia|cashew|pistachio|butter(?!nut)|oil(?!\\p{L})|avocado|seed|olive|mayo'],
  ['dairy', 'pien|jogurt|kefīr|biezpien|sier|krējum|lakto|burrat|mocarel|parmez|feta|rikot|milk|yogh?urt|kefir|cheese|cottage|cream|skyr|quark|curd|mozzarella|parmesan|ricotta'],
  ['grains', 'maiz|rupjmaiz|baltmaiz|griķ|rīsi|graud|gudrie graud|pilngraud|granol|musl|putra|auz|makaron|spaget|nūdel|milti|kartupe|bulgur|kuskus|kvinoj|čabat|grauzdiņ|tortilj|pārsl|bread|toast|buckwheat|rice|oat|porridge|pasta|spaghetti|noodle|potato|cereal|granola|muesli|couscous|quinoa|ciabatta|bagel|tortilla|flour|grain|wholegrain|rye'],
  ['protein', 'vista|vistu|cūk|liellop|tītar|gaļ|šķiņķ|bekon|desa|desiņ|cīsiņ|kotlet|karbonād|steik|fileja|ziv|lasi|laša|menc|siļķ|reņģ|tunc|līdak|skumbr|forel|garnel|ola(?!\\p{L})|olas|olu(?!\\p{L})|omlet|pupiņ|zirņ|lēc|tofu|hummus|humus|proteīn|chicken|pork|beef|turkey|meat|ham(?!\\p{L})|bacon|sausage|steak|fillet|fish|salmon|cod(?!\\p{L})|herring|tuna|pike|mackerel|trout|shrimp|prawn|egg(?!plant)|omelet|bean|lentil|chickpea|pea(?!r|\\p{L}*c)|protein'],
  ['fruit', 'ābol|banān|ogas|ogu|mellen|rozīn|bumbier|apelsīn|mandarīn|vīnog|zemen|aven|kivi|citron|mango|ananas|plūm|ķirš|persik|melon|arbūz|augļ|apple|pineapple|banana|berr|blueberr|strawberr|raspberr|raisin|pear|orange|grape|lemon|plum|cherr|peach|watermelon|fruit|dates?(?!\\p{L})'],
  ['vegetables', 'dārzeņ|burkān|kāpost|puķkāpost|gurķ|tomāt|spināt|kabač|brokoļ|sīpol|loci|salāt|paprik|biet|ķirb|sēn|redīs|seler|kukurūz|vegetable|carrot|cabbage|cauliflower|cucumber|tomato|spinach|courgette|zucchini|broccoli|onion|salad|lettuce|pepper|beet|pumpkin|mushroom|radish|celery|corn|eggplant|aubergine|kale'],
];

const COMPILED = RULES.map(([group, stems]) => [group, new RegExp(`(?<!\\p{L})(${stems})`, 'iu')] as const);

const match = (name: string): FoodGroup | null => COMPILED.find(([, re]) => re.test(name))?.[0] ?? null;

export function foodGroup(name: string): FoodGroup {
  // What comes after "ar" / "with" is a side: "Jogurts ar granolu" is yoghurt.
  const head = name.split(/\s(?:ar|with|un|and)\s/i)[0]!;
  return match(head) ?? match(name) ?? 'dishes';
}

/** "Griķi, vārīti" and "Griķi (vārīti)" are one food; the detail after the comma is dropped. */
export function foodName(name: string): string {
  const base = name.split(/[,(]/)[0]!.replace(/\s+/g, ' ').trim();
  return base || name.trim();
}
