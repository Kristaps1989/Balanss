import type { LEISURE_CITIES } from '../../../shared/leisure';

/**
 * Where the app can look for things to do. A new country is: its cities in LEISURE_CITIES,
 * a row here for each of them, and its sources in sources.ts. Nothing else knows about countries.
 */
export type CountryCode = 'LV';
export type City = (typeof LEISURE_CITIES)[number];

export const COUNTRIES: Record<CountryCode, { nameEn: string; timezone: string }> = {
  LV: { nameEn: 'Latvia', timezone: 'Europe/Riga' },
};

export interface Place {
  country: CountryCode;
  lat: number;
  lon: number;
  /** How ticket sites also write this place: its municipality, or close surroundings (folded, see foldCity). */
  aliases: string[];
}

const lv = (lat: number, lon: number, ...aliases: string[]): Place => ({ country: 'LV', lat, lon, aliases });

export const PLACES: Record<City, Place> = {
  Rīga: lv(56.95, 24.11, 'marupes', 'babites', 'adazu', 'kekavas', 'ropazu', 'salaspils'),
  Jūrmala: lv(56.97, 23.77, 'jurmalas'),
  Daugavpils: lv(55.87, 26.54, 'augsdaugavas'),
  Liepāja: lv(56.51, 21.01, 'liepajas', 'grobina', 'dienvidkurzemes'),
  Jelgava: lv(56.65, 23.71, 'jelgavas'),
  Ventspils: lv(57.39, 21.56),
  Rēzekne: lv(56.51, 27.33, 'rezeknes'),
  Valmiera: lv(57.54, 25.42, 'valmieras'),
  Jēkabpils: lv(56.5, 25.87),
  Ogre: lv(56.82, 24.6, 'ogres', 'ikskile'),
  Cēsis: lv(57.31, 25.27, 'cesu'),
  Sigulda: lv(57.15, 24.86, 'siguldas'),
  Tukums: lv(56.97, 23.15, 'tukuma'),
  Kuldīga: lv(56.97, 21.96, 'kuldigas', 'padure'),
  Talsi: lv(57.25, 22.59, 'talsu'),
  Smiltene: lv(57.42, 25.9, 'smiltenes'),
};

/** "Cēsu nov." → "cesu", "Rīga" → "riga": the same place whatever the spelling. */
export const foldCity = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s*(novads|nov\.?|pilseta|city)$/, '')
    .trim();

/** The city of ours that a ticket site's city name stands for, if any. */
export function cityFor(country: string, name: string): City | null {
  const f = foldCity(name);
  for (const [city, p] of Object.entries(PLACES) as [City, Place][]) if (p.country === country && (foldCity(city) === f || p.aliases.includes(f))) return city;
  return null;
}

export function distanceKm(a: City, b: City): number {
  const rad = Math.PI / 180;
  const p = PLACES[a];
  const q = PLACES[b];
  const h = Math.sin(((q.lat - p.lat) * rad) / 2) ** 2 + Math.cos(p.lat * rad) * Math.cos(q.lat * rad) * Math.sin(((q.lon - p.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Other cities of the same country, nearest first. */
export const neighbours = (city: City): City[] =>
  (Object.keys(PLACES) as City[]).filter((c) => c !== city && PLACES[c].country === PLACES[city].country).sort((a, b) => distanceKm(city, a) - distanceKm(city, b));
