import type { EventWhen, LeisureKind, MovieWhere } from './api';
import type { Lang, Loc } from './i18n';

/** Cities offered for free-time suggestions (the user picks one; no GPS). */
export const LEISURE_CITIES = [
  'Rīga',
  'Jūrmala',
  'Daugavpils',
  'Liepāja',
  'Jelgava',
  'Ventspils',
  'Rēzekne',
  'Valmiera',
  'Jēkabpils',
  'Ogre',
  'Cēsis',
  'Sigulda',
  'Tukums',
  'Kuldīga',
  'Talsi',
  'Smiltene',
] as const;

export const LEISURE_KINDS: { key: LeisureKind; label: Loc }[] = [
  { key: 'movie', label: { en: 'Film', lv: 'Filma' } },
  { key: 'book', label: { en: 'Book', lv: 'Grāmata' } },
  { key: 'event', label: { en: 'Event', lv: 'Pasākums' } },
];

/** Genre keys → labels in both languages, per kind. Resolve with `label[lang]` (app: `loc(label)`). */
export const LEISURE_GENRES: Record<LeisureKind, { key: string; label: Loc }[]> = {
  movie: [
    { key: 'comedy', label: { en: 'Comedy', lv: 'Komēdija' } },
    { key: 'drama', label: { en: 'Drama', lv: 'Drāma' } },
    { key: 'thriller', label: { en: 'Thriller', lv: 'Trilleris' } },
    { key: 'scifi', label: { en: 'Sci-fi', lv: 'Fantastika' } },
    { key: 'animation', label: { en: 'Animation', lv: 'Animācija' } },
    { key: 'documentary', label: { en: 'Documentary', lv: 'Dokumentālā' } },
    { key: 'romance', label: { en: 'Romance', lv: 'Romantika' } },
    { key: 'family', label: { en: 'Family', lv: 'Ģimenei' } },
  ],
  book: [
    { key: 'novel', label: { en: 'Novel', lv: 'Romāns' } },
    { key: 'crime', label: { en: 'Crime', lv: 'Detektīvs' } },
    { key: 'fantasy', label: { en: 'Fantasy', lv: 'Fantāzija' } },
    { key: 'biography', label: { en: 'Biography', lv: 'Biogrāfija' } },
    { key: 'science', label: { en: 'Popular science', lv: 'Populārzinātne' } },
    { key: 'latvian', label: { en: 'Latvian authors', lv: 'Latviešu autori' } },
    { key: 'poetry', label: { en: 'Poetry', lv: 'Dzeja' } },
  ],
  event: [
    { key: 'concert', label: { en: 'Concert', lv: 'Koncerts' } },
    { key: 'theatre', label: { en: 'Theatre', lv: 'Teātris' } },
    { key: 'exhibition', label: { en: 'Exhibition', lv: 'Izstāde' } },
    { key: 'outdoors', label: { en: 'Outdoors', lv: 'Ārā, dabā' } },
    { key: 'sport', label: { en: 'Sport', lv: 'Sports' } },
    { key: 'family', label: { en: 'Family', lv: 'Ģimenei' } },
    { key: 'talk', label: { en: 'Talk', lv: 'Lekcija' } },
  ],
};

export const MOVIE_WHERE: { key: MovieWhere; label: Loc }[] = [
  { key: 'cinema', label: { en: 'In the cinema', lv: 'Kinoteātrī' } },
  { key: 'go3', label: { en: 'Go3', lv: 'Go3' } },
  { key: 'any', label: { en: 'Anywhere', lv: 'Jebkur' } },
];

export const EVENT_WHEN: { key: EventWhen; label: Loc }[] = [
  { key: 'today', label: { en: 'Today', lv: 'Šodien' } },
  { key: 'weekend', label: { en: 'At the weekend', lv: 'Nedēļas nogalē' } },
];

export const genreLabel = (kind: LeisureKind, key: string, lang: Lang) => LEISURE_GENRES[kind].find((g) => g.key === key)?.label[lang] ?? key;

/** Several genres in one phrase: "Comedy or drama" / "Komēdija vai drāma". */
export function genresLabel(kind: LeisureKind, keys: readonly string[], lang: Lang): string {
  const names = keys.map((k, i) => (i === 0 ? genreLabel(kind, k, lang) : genreLabel(kind, k, lang).toLowerCase()));
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} ${lang === 'lv' ? 'vai' : 'or'} ${names[names.length - 1]}`;
}

/** Daily per-user limit for live searches (each one costs a web search). */
export const LEISURE_DAILY_LIMIT = 15;
