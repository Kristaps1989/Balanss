import { addDays } from '../../../shared/dates';
import type { Lang } from '../../../shared/i18n';
import { zonedTime } from '../lib/time';
import type { GetPage } from './fetcher';
import { cityFor, COUNTRIES, type City, type CountryCode } from './places';

/** One screening or event, as a source states it. */
export interface Listing {
  title: string;
  /** Original title of a film; ties the same film together across cinemas. */
  original: string | null;
  /** Words and category keys the genre is recognised by (any language). */
  tags: string;
  /** Short facts to show: genres, length, language. */
  facts: string[];
  startsAt: Date;
  venue: string;
  city: City;
  url: string;
}

export interface SourceQuery {
  city: City;
  lang: Lang;
  /** Genre keys from LEISURE_GENRES. */
  genres: string[];
  /** Local date to start from, and how many days to look ahead (0 = that day only). */
  date: string;
  days: number;
  until: Date;
  get: GetPage;
}

export interface Source {
  id: string;
  country: CountryCode;
  kind: 'movie' | 'event';
  /** Cities it covers; null = it may have something anywhere in the country. */
  cities: City[] | null;
  load(q: SourceQuery): Promise<Listing[]>;
}

// ---------------------------------------------------------------- helpers

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
const textOf = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const validDate = (s: string | undefined | null) => {
  const d = s ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

// ---------------------------------------------------------------- Forum Cinemas, Apollo Kino

interface MarkusShow {
  start: string;
  title: string;
  original: string;
  genres: string;
  minutes: string;
  theatre: string;
  url: string;
  spoken: string;
  subtitles: string[];
  type: string;
}

/** The cinema chains' public schedule: the same fields as XML (Forum Cinemas) or JSON (Apollo Kino). */
export function parseMarkus(body: string): MarkusShow[] {
  if (/^\uFEFF?\s*\{/.test(body)) {
    const shows = (JSON.parse(body.replace(/^\uFEFF/, '')) as { Shows?: Record<string, unknown>[] }).Shows ?? [];
    const str = (v: unknown) => (v == null ? '' : String(v));
    const lang = (v: unknown) => str((v as { Name?: string } | null)?.Name);
    return shows.map((s) => ({
      start: str(s.dttmShowStartUTC),
      title: str(s.Title),
      original: str(s.OriginalTitle),
      genres: str(s.Genres),
      minutes: str(s.LengthInMinutes),
      theatre: str(s.Theatre),
      url: str(s.EventURL),
      spoken: lang(s.SpokenLanguage),
      subtitles: [lang(s.SubtitleLanguage1), lang(s.SubtitleLanguage2)].filter(Boolean),
      type: str(s.EventType),
    }));
  }
  return [...body.matchAll(/<Show>([\s\S]*?)<\/Show>/g)].map(([, x]) => {
    const f = (tag: string) => decodeEntities(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(x!)?.[1]?.trim() ?? '');
    const lang = (tag: string) => decodeEntities(new RegExp(`<${tag}>\\s*<Name>([^<]*)`).exec(x!)?.[1] ?? '');
    return {
      start: f('dttmShowStartUTC'),
      title: f('Title'),
      original: f('OriginalTitle'),
      genres: f('Genres'),
      minutes: f('LengthInMinutes'),
      theatre: f('Theatre'),
      url: f('EventURL'),
      spoken: lang('SpokenLanguage'),
      subtitles: [lang('SubtitleLanguage1'), lang('SubtitleLanguage2')].filter(Boolean),
      type: f('EventType'),
    };
  });
}

function markusSource(id: string, base: string, cities: City[]): Source {
  return {
    id,
    country: 'LV',
    kind: 'movie',
    cities,
    async load(q) {
      const dates = Array.from({ length: Math.min(q.days, 1) + 1 }, (_, i) => addDays(q.date, i));
      const [today, ...later] = dates.map((d) => q.get(`${base}${q.lang === 'en' ? '/eng' : ''}/xml/Schedule/?dt=${d.split('-').reverse().join('.')}`));
      // Tomorrow's page failing must not hide what is on today.
      const pages = [await today!, ...(await Promise.all(later.map((p) => p.catch(() => ''))))];
      return pages.flatMap(parseMarkus).flatMap((s): Listing[] => {
        const startsAt = validDate(s.start);
        if (!startsAt || !s.title || !s.url || (s.type && s.type !== 'Movie')) return [];
        const minutes = Number(s.minutes);
        return [
          {
            title: s.title,
            original: s.original || null,
            tags: s.genres,
            facts: [
              s.genres.replace(/ filma\b/gi, ''),
              minutes > 0 ? `${minutes} min` : '',
              s.spoken && s.subtitles.length ? `${s.spoken} (${q.lang === 'en' ? 'subtitles' : 'subtitri'}: ${s.subtitles.join(', ')})` : s.spoken,
            ].filter(Boolean),
            startsAt,
            venue: s.theatre,
            city: cities[0]!,
            url: s.url.replace(/^http:/, 'https:'),
          },
        ];
      });
    },
  };
}

// ---------------------------------------------------------------- Cinamon

/** Cinamon's schedule page lists today's screenings only. */
export function parseCinamon(html: string, origin: string): { time: string; title: string; original: string | null; url: string }[] {
  return html
    .split(/class="schedule__row"/)
    .slice(1)
    .flatMap((row) => {
      const time = /class="schedule__time">\s*(\d{1,2}:\d{2})/.exec(row)?.[1];
      const href = /<a href="([^"]+)"/.exec(row)?.[1];
      const name = /class="schedule__film__name">([\s\S]*?)<\/div>/.exec(row)?.[1];
      if (!time || !href || !name) return [];
      const original = /<\/h2>\s*<span>\s*\/([\s\S]*?)<\/span>/.exec(row)?.[1];
      return [{ time: time.padStart(5, '0'), title: textOf(name), original: original ? textOf(original) : null, url: new URL(decodeEntities(href), origin).toString() }];
    });
}

const cinamonLiepaja: Source = {
  id: 'cinamon-liepaja',
  country: 'LV',
  kind: 'movie',
  cities: ['Liepāja'],
  async load(q) {
    const origin = 'https://cinamonkino.com';
    const html = await q.get(`${origin}/balle/${q.lang === 'en' ? 'schedule/en' : 'saraksts/lv'}`);
    return parseCinamon(html, origin).map((s) => ({
      title: s.title,
      original: s.original,
      tags: '',
      facts: [],
      startsAt: zonedTime(q.date, s.time, COUNTRIES.LV.timezone),
      venue: 'Cinamon Balle',
      city: 'Liepāja',
      url: s.url,
    }));
  },
};

// ---------------------------------------------------------------- Biļešu Serviss (the same platform serves piletilevi.ee and bilietai.lt)

interface TicketEvent {
  id: string;
  slug: string;
  name: string;
  start: string;
  end: string | null;
  status: string | null;
  categories: { key: string; name: string }[];
  venue: string;
  city: string;
  country: string;
}

/**
 * The events a listing page was rendered from. The page carries them as one flat JSON array in
 * which every number inside an object points at another entry.
 */
export function parseTicketPage(html: string): TicketEvent[] {
  const json = /id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!json) throw new Error('no event data in page');
  const all = JSON.parse(json) as unknown[];
  const at = (i: unknown): unknown => (typeof i === 'number' && i >= 0 ? all[i] : null);
  const str = (i: unknown) => {
    const v = at(i);
    return typeof v === 'string' ? v : null;
  };
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  const out: TicketEvent[] = [];
  for (const entry of all) {
    const e = obj(entry);
    if (!e || !('eventStartAt' in e) || !('sluggedName' in e) || !('categories' in e)) continue;
    const venue = obj(at(e.venue));
    const [id, slug, name, start] = [str(e.id), str(e.sluggedName), str(e.name), str(e.eventStartAt)];
    if (!venue || !id || !slug || !name || !start) continue;
    const cats = at(e.categories);
    out.push({
      id,
      slug,
      name,
      start,
      end: str(e.eventEndAt),
      status: str(e.status),
      categories: (Array.isArray(cats) ? cats : []).flatMap((c) => {
        const o = obj(at(c));
        return o ? [{ key: str(o.key) ?? '', name: str(o.name) ?? '' }] : [];
      }),
      venue: str(venue.name) ?? '',
      city: str(venue.city) ?? '',
      country: str(venue.country) ?? '',
    });
  }
  return out;
}

/** Gift cards, season tickets, transfers and online events are not something to go to tonight. */
const NOT_AN_EVENT = /dāvan|abonement|gift card|season ticket|shuttle|eribuss|tiešsaist|\bonline\b|konsultācij/i;
const DAY_MS = 86_400_000;
const MAX_PAGES = 5;

/** Site section per genre; 'visi' (everything, by date) is what finds events in the smaller towns. */
const SECTION: Record<string, string[]> = {
  concert: ['muzika'],
  theatre: ['teatris'],
  sport: ['sports'],
  family: ['gimene'],
  exhibition: ['gimene'],
  outdoors: ['gimene', 'festivali'],
  talk: ['seminars'],
};

function ticketSource(kind: 'movie' | 'event'): Source {
  const base = 'https://www.bilesuserviss.lv';
  return {
    id: `bilesuserviss-${kind}`,
    country: 'LV',
    kind,
    cities: kind === 'movie' ? ['Sigulda', 'Talsi'] : null,
    async load(q) {
      const section = async (name: string): Promise<TicketEvent[]> => {
        const events: TicketEvent[] = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
          // A later page that fails must not lose the earlier ones.
          const batch = await q.get(`${base}/biletes/${name}${page > 1 ? `?page=${page}` : ''}`).then(parseTicketPage).catch((err) => {
            if (page === 1) throw err;
            return [];
          });
          const known = new Set(events.map((e) => e.id));
          const fresh = batch.filter((e) => !known.has(e.id));
          events.push(...fresh);
          // Pages are in date order: stop once past the window (or when nothing new comes).
          if (!fresh.length || fresh.some((e) => new Date(e.start) > q.until && !NOT_AN_EVENT.test(e.name))) break;
        }
        return events;
      };
      const names = kind === 'movie' ? ['kino'] : [...new Set(['visi', ...q.genres.flatMap((g) => SECTION[g] ?? [])])];
      const got = await Promise.allSettled(names.map(section));
      if (got.every((r) => r.status === 'rejected')) throw new Error('no section could be read');
      const seen = new Set<string>();
      return got
        .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
        .flatMap((e): Listing[] => {
          const startsAt = validDate(e.start);
          const end = validDate(e.end);
          const city = cityFor(e.country, e.city);
          const cinema = e.categories.some((c) => c.key === 'cinema');
          if (seen.has(e.id) || !startsAt || !city || cinema !== (kind === 'movie')) return [];
          seen.add(e.id);
          if ((e.status && e.status !== 'ON_SALE') || e.categories.some((c) => c.key === 'gift_card') || NOT_AN_EVENT.test(`${e.name} ${e.venue}`)) return [];
          if (end && end.getTime() - startsAt.getTime() > DAY_MS) return []; // a pass or a season, not one evening
          return [
            {
              title: e.name,
              original: null,
              tags: e.categories.map((c) => `${c.key} ${c.name}`).join(' '),
              facts: [],
              startsAt,
              venue: e.venue,
              city,
              url: `${base}${q.lang === 'en' ? '/en/tickets' : '/biletes'}/${e.id}/${e.slug}`,
            },
          ];
        });
    },
  };
}

export const SOURCES: Source[] = [
  markusSource('forum-cinemas', 'https://www.forumcinemas.lv', ['Rīga']),
  markusSource('apollo-kino', 'https://www.apollokino.lv', ['Rīga']),
  cinamonLiepaja,
  ticketSource('movie'),
  ticketSource('event'),
];
