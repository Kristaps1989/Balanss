import type { FastifyBaseLogger } from 'fastify';

import type { LeisureItem } from '../../../shared/api';
import { pick } from '../../../shared/i18n';
import { genresLabel } from '../../../shared/leisure';
import type { LeisureQuery, LeisureResult } from '../ai/leisure';
import { localClockOf, localNow } from '../lib/time';
import { pageGetter, type PageCache } from './fetcher';
import { COUNTRIES, distanceKm, foldCity, neighbours, PLACES, type City } from './places';
import { SOURCES, type Listing, type Source } from './sources';

/**
 * Films in cinemas and events from the cinemas' and ticket sellers' own public listings: exact
 * times, real links, no AI and no waiting. The AI web search is only the backup for what these
 * do not cover.
 *
 * - `now`:   what was asked for: this city, this genre, this window.
 * - `wider`: the closest thing to it that is really on, with a note saying what differs
 *            (tomorrow, another genre, a town nearby, the coming days).
 */
export interface Listings {
  now(q: LeisureQuery, log: FastifyBaseLogger): Promise<LeisureResult | null>;
  wider(q: LeisureQuery, log: FastifyBaseLogger): Promise<LeisureResult | null>;
  /** A cinema in this city is among the sources: then there is no need to search the web for one. */
  coversCinema(city: string): boolean;
}

const MAX_ITEMS = 6;
const DAY_MS = 86_400_000;
const LOOKAHEAD_DAYS = 14;
const NEAR_EVENTS_KM = 70;
const NEAR_CINEMA_KM = 100;
const UNSUITABLE = /kazino|azartspēl|alkohol|degustācij|striptīz|casino|gambling|strip club|alcohol|erotik|erotisk|(wine|beer|whisky|gin|cocktail) tasting/i;

const GENRE: Record<'movie' | 'event', Record<string, RegExp>> = {
  movie: {
    comedy: /comed|komēdij/i,
    drama: /drama|drāma/i,
    thriller: /thriller|trilleri|crime|detektīv|horror|šausm/i,
    scifi: /sci|fantastik/i,
    animation: /animat|animāc/i,
    documentary: /document|dokument/i,
    romance: /roman/i,
    family: /family|ģimen/i,
  },
  event: {
    concert: /\b(music|lvmusic)\b/i,
    theatre: /\btheatre\b/i,
    exhibition: /muuseum|museum|muzej|izstād|ekspozīcij|exhibition|galerij/i,
    outdoors: /\btak[au]\b|dārz|\bpark[sāu]?\b|brīvdab|pārgājien|ekskursij|garden|trail|outdoor/i,
    sport: /\bsports\b/i,
    family: /\bfamily\b/i,
    talk: /\bseminar\b|lekcij|lecture|\btalk\b/i,
  },
};

const matches = (l: Listing, q: LeisureQuery) => {
  const text = q.kind === 'event' ? `${l.tags} ${l.title} ${l.venue}` : l.tags;
  return q.genres.some((g) => GENRE[q.kind as 'movie' | 'event'][g]?.test(text));
};

/** The same film or show, whatever the language version ("… (in Russian)"). */
const keyOf = (l: Listing) => foldCity((l.original ?? l.title).replace(/\([^)]*\)/g, '')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function listingsFrom(fetcher: typeof fetch, now: () => Date, sources: Source[] = SOURCES): Listings {
  const cache: PageCache = new Map();

  /** Everything the sources have for a city (null = anywhere in the country), from the earliest start on. */
  async function load(q: LeisureQuery, cities: City[], days: number, until: Date, log: FastifyBaseLogger): Promise<Listing[]> {
    const country = PLACES[q.city as City].country;
    const get = pageGetter(fetcher, now, log, cache);
    const use = sources.filter((s) => s.kind === q.kind && s.country === country && (!s.cities || s.cities.some((c) => cities.includes(c))));
    const date = localNow(COUNTRIES[country].timezone, q.earliest).date;
    const got = await Promise.all(
      use.map((s) =>
        s.load({ city: q.city as City, lang: q.lang, genres: q.genres, date, days, until, get }).catch((err: unknown) => {
          log.warn({ listings: { source: s.id, reason: err instanceof Error ? err.message.slice(0, 80) : 'unknown' } }, 'listing source failed');
          return [];
        }),
      ),
    );
    return got
      .flat()
      .filter((l) => cities.includes(l.city) && l.startsAt >= q.earliest && l.startsAt <= until && !UNSUITABLE.test(`${l.title} ${l.venue}`))
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }

  /** Smaller cinemas list no genres; the chains' schedules know the same films. */
  async function withGenres(list: Listing[], q: LeisureQuery, log: FastifyBaseLogger): Promise<Listing[]> {
    if (q.kind !== 'movie' || list.every((l) => l.facts.length)) return list;
    const chains = sources.flatMap((s) => (s.kind === 'movie' && s.cities ? s.cities : [])).filter((c) => PLACES[c].country === PLACES[q.city as City].country);
    const known = new Map<string, Listing>();
    const chainFilms = async (lang: 'en' | 'lv') =>
      (await load({ ...q, lang, earliest: q.now }, [...new Set(chains)], 1, new Date(q.windowEnd.getTime() + DAY_MS), log)).filter((l) => l.facts.length);
    const [mine, local] = await Promise.all([chainFilms(q.lang), q.lang === 'lv' ? [] : chainFilms('lv')]);
    for (const l of mine) known.set(keyOf(l), l).set(keyOf({ ...l, original: null }), l);
    // A ticket site gives the Latvian title only: it leads to the same film in the user's language.
    for (const l of local) if (known.has(keyOf(l))) known.set(keyOf({ ...l, original: null }), known.get(keyOf(l))!);
    return list.map((l) => {
      const same = l.facts.length ? undefined : (known.get(keyOf(l)) ?? known.get(keyOf({ ...l, original: null })));
      return same ? { ...l, tags: `${l.tags} ${same.tags}`, facts: same.facts.slice(0, 2), title: l.original ? l.title : same.title, original: same.original } : l;
    });
  }

  function toResult(list: Listing[], q: LeisureQuery, note: string | null): LeisureResult | null {
    if (!list.length) return null;
    const t = (en: string, lv: string) => pick(q.lang, en, lv);
    const tz = COUNTRIES[PLACES[q.city as City].country].timezone;
    const groups = new Map<string, Listing[]>();
    for (const l of list) groups.set(keyOf(l), [...(groups.get(keyOf(l)) ?? []), l]);
    const items = [...groups.values()].slice(0, MAX_ITEMS).map((g): LeisureItem => {
      const first = g[0]!;
      const day = localNow(tz, first.startsAt).date;
      // Other times that day, by venue: "Also: Forum Cinemas Alfa 16:20, 18:40; …".
      const more = new Map<string, Set<string>>();
      for (const l of g.slice(1)) if (localNow(tz, l.startsAt).date === day) more.set(l.venue, (more.get(l.venue) ?? new Set()).add(localClockOf(l.startsAt.toISOString(), tz)));
      const also = [...more].map(([venue, times]) => `${venue} ${[...times].slice(0, 5).join(', ')}`).join('; ');
      const about = first.facts.length ? first.facts.join(' · ') : q.kind === 'movie' ? t('A screening in the cinema', 'Seanss kinoteātrī') : t('Tickets and details on the event page', 'Biļetes un informācija pasākuma lapā');
      const away = first.city !== q.city && !foldCity(first.venue).includes(foldCity(first.city));
      return {
        id: `${q.kind === 'movie' ? 'cinema' : 'event'}-${Buffer.from(`${keyOf(first)}|${first.startsAt.getTime()}`).toString('base64url').slice(0, 40)}`,
        title: first.title.slice(0, 100),
        subtitle: null,
        description: `${about}.${also ? ` ${t('Also', 'Arī')}: ${also}.` : ''}`,
        startsAt: first.startsAt.toISOString(),
        venue: (away ? `${first.venue}, ${first.city}` : first.venue).slice(0, 80) || null,
        url: first.url,
        provider: q.kind === 'movie' ? 'cinema' : 'event',
      };
    });
    return { items, live: true, ai: false, note };
  }

  const applies = (q: LeisureQuery) => q.city in PLACES && (q.kind === 'event' || (q.kind === 'movie' && q.where === 'cinema'));
  const coversCinema = (city: string) => sources.some((s) => s.kind === 'movie' && s.cities?.includes(city as City));

  return {
    coversCinema,

    async now(q, log) {
      if (!applies(q) || (q.kind === 'movie' && !coversCinema(q.city))) return null;
      const list = await withGenres(await load(q, [q.city as City], 0, q.windowEnd, log), q, log);
      return toResult(list.filter((l) => matches(l, q)), q, null);
    },

    async wider(q, log) {
      if (!applies(q)) return null;
      const t = (en: string, lv: string) => pick(q.lang, en, lv);
      const city = q.city as City;
      const g = genresLabel(q.kind, q.genres, q.lang).toLowerCase();

      if (q.kind === 'movie') {
        const near = coversCinema(city) ? city : neighbours(city).find((c) => coversCinema(c) && distanceKm(city, c) <= NEAR_CINEMA_KM);
        if (!near) return null;
        const list = await withGenres(await load(q, [near], 1, new Date(q.windowEnd.getTime() + DAY_MS), log), q, log);
        const today = list.filter((l) => l.startsAt <= q.windowEnd);
        const tomorrow = list.filter((l) => l.startsAt > q.windowEnd);
        const place = near === city ? '' : t(`We have no cinema listings for ${city} yet, so here is what is on in ${near}. `, `Kinoteātru sarakstu pilsētai ${city} mums vēl nav, tāpēc šeit ir tuvākais: ${near}. `);
        const say = (s: string) => (place + s).trim() || null;
        return (
          toResult(today.filter((l) => matches(l, q)), q, say('')) ??
          toResult(tomorrow.filter((l) => matches(l, q)), q, say(t(`No more screenings for “${g}” today; these are tomorrow.`, `Šodien izvēlei “${g}” seansu vairs nav; šie ir rīt.`))) ??
          toResult(today, q, say(t(`Nothing for “${g}” in the cinema right now. These are still on today.`, `Izvēlei “${g}” kinoteātrī šobrīd nekā nav. Šie seansi vēl ir šodien.`))) ??
          toResult(tomorrow, q, say(t(`No more screenings today. These are on tomorrow.`, `Šodien seansu vairs nav. Šie ir rīt.`)))
        );
      }

      const around = [city, ...neighbours(city).filter((c) => distanceKm(city, c) <= NEAR_EVENTS_KM)];
      const until = new Date(q.windowEnd.getTime() + LOOKAHEAD_DAYS * DAY_MS);
      const all = await load(q, around, LOOKAHEAD_DAYS, until, log);
      const here = all.filter((l) => l.city === city);
      const inWindow = (l: Listing) => l.startsAt <= q.windowEnd;
      const wanted = (l: Listing) => matches(l, q);
      return (
        toResult(all.filter((l) => wanted(l) && inWindow(l)), q, t(`Nothing for “${g}” in ${city} at that time, but there is something nearby.`, `Izvēlei “${g}” šajā laikā pilsētā ${city} nekā nav, bet ir kas netālu.`)) ??
        toResult(here.filter(wanted), q, t(`Nothing for “${g}” at that time. These are coming up next.`, `Izvēlei “${g}” šajā laikā nekā nav. Šie ir tuvākie.`)) ??
        toResult(here.filter(inWindow), q, t(`Nothing for “${g}” at that time. This is what else is on.`, `Izvēlei “${g}” šajā laikā nekā nav. Šeit ir, kas vēl notiek.`)) ??
        toResult(all.filter(wanted), q, t(`Nothing for “${g}” in ${city} yet. These are coming up nearby.`, `Izvēlei “${g}” pilsētā ${city} vēl nekā nav. Šie ir tuvākie apkārtnē.`)) ??
        toResult(all, q, t(`We found nothing for “${g}”. These are coming up in and near ${city}.`, `Izvēlei “${g}” neko neatradām. Šie ir tuvākie pasākumi šeit un apkārtnē.`))
      );
    },
  };
}

/** Local development and tests: no live sources. */
export const noListings: Listings = { now: async () => null, wider: async () => null, coversCinema: () => false };
