import pino from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LeisureResponse } from '../../shared/api';
import { LEISURE_CITIES } from '../../shared/leisure';
import { fakeAi } from '../src/ai';
import { curatedResult, type LeisureQuery } from '../src/ai/leisure';
import { listingsFrom } from '../src/listings';
import { cityFor, neighbours, PLACES } from '../src/listings/places';
import { parseCinamon, parseMarkus, parseTicketPage } from '../src/listings/sources';
import { leisureWindow } from '../src/services/leisure';
import { authed, loginByEmail, makeApp, resetDb, type TestContext } from './helpers';

const log = pino({ level: 'silent' });
// Monday 28 December 2026, 15:03 in Riga (UTC+2): the moment of the bug report.
const NOW = new Date('2026-12-28T13:03:00Z');

type Show = { t: string; title: string; original: string; genres: string; theatre?: string; id?: number };
const xml = (shows: Show[]) =>
  `<?xml version="1.0"?><Schedule><Shows>${shows
    .map(
      (s) => `<Show><dttmShowStart>x</dttmShowStart><dttmShowStartUTC>${s.t}</dttmShowStartUTC><Title>${s.title}</Title><OriginalTitle>${s.original}</OriginalTitle>
      <LengthInMinutes>98</LengthInMinutes><EventType>Movie</EventType><Genres>${s.genres}</Genres><Theatre>${s.theatre ?? 'Forum Cinemas Alfa'}</Theatre>
      <EventURL>http://www.forumcinemas.lv/event/${s.id ?? 304695}/title/x/</EventURL><SpokenLanguage><Name>English</Name></SpokenLanguage><SubtitleLanguage1><Name>Latvian</Name></SubtitleLanguage1></Show>`,
    )
    .join('')}</Shows></Schedule>`;
const json = (shows: Show[]) =>
  JSON.stringify({
    Shows: shows.map((s) => ({ dttmShowStartUTC: s.t, Title: s.title, OriginalTitle: s.original, Genres: s.genres, LengthInMinutes: 118, EventType: 'Movie', Theatre: s.theatre ?? 'Apollo Kino Akropole', EventURL: 'https://www.apollokino.lv/event/304120', SpokenLanguage: { Name: 'English' }, SubtitleLanguage1: null })),
  });

type Ev = { id: string; name: string; start: string; end?: string; cats: string[]; venue: string; city: string; country?: string; status?: string };
/** The flat array the ticket site embeds: every number points at another entry. */
function ticketPage(events: Ev[]): string {
  const all: unknown[] = [];
  const put = (v: unknown) => all.push(v) - 1;
  for (const e of events) {
    put({
      id: put(e.id),
      name: put(e.name),
      sluggedName: put('slug'),
      status: put(e.status ?? 'ON_SALE'),
      eventStartAt: put(e.start),
      eventEndAt: put(e.end ?? e.start),
      categories: put(e.cats.map((c) => put({ key: put(c), name: put(c) }))),
      venue: put({ name: put(e.venue), city: put(e.city), country: put(e.country ?? 'LV') }),
    });
  }
  return `<html><script type="application/json" id="__NUXT_DATA__">${JSON.stringify(all)}</script></html>`;
}
const cinamonRow = (time: string, href: string, name: string, original = '') =>
  `<div class="schedule__row" data-v-1><div class="schedule__time"> ${time} </div> <div class="schedule__film"><h2 class="h2"><a href="${href}"><div class="schedule__film__name"> ${name} </div></a></h2> ${original ? `<span> /${original} </span>` : '<!---->'}</div></div>`;

/** Sites by URL fragment; anything else is down. */
const site = (pages: Record<string, string>) =>
  vi.fn(async (url: string | URL | Request) => {
    const hit = Object.entries(pages).find(([k]) => String(url).includes(k));
    return hit ? new Response(hit[1]) : new Response('', { status: 503 });
  });
const query = (over: Partial<LeisureQuery>, now = NOW): LeisureQuery => {
  const when = over.when ?? 'today';
  return { kind: 'movie', genres: ['comedy'], where: over.kind === 'event' ? null : 'cinema', when, city: 'Rīga', now, ...leisureWindow('Europe/Riga', now, when), lang: 'en', ...over };
};
const make = (pages: Record<string, string>, now = NOW) => {
  const fetcher = site(pages);
  return { fetcher, l: listingsFrom(fetcher as unknown as typeof fetch, () => now) };
};

const COMEDY: Show = { t: '2026-12-28T16:20:00Z', title: 'Wicker &amp; Co', original: 'Wicker', genres: 'Comedy, Drama' };

describe('places', () => {
  it('knows every city the app offers, and how ticket sites write them', () => {
    expect(Object.keys(PLACES).sort()).toEqual([...LEISURE_CITIES].sort());
    expect(cityFor('LV', 'Cēsu nov.')).toBe('Cēsis');
    expect(cityFor('LV', 'Riga')).toBe('Rīga');
    expect(cityFor('LV', 'Mārupes novads')).toBe('Rīga');
    expect(cityFor('EE', 'Rīga')).toBeNull();
    expect(cityFor('EE', 'Tallinn')).toBeNull();
    expect(cityFor('LV', '')).toBeNull();
    expect(neighbours('Cēsis').slice(0, 2)).toEqual(['Valmiera', 'Sigulda']);
  });
});

describe('source formats', () => {
  it('reads the cinema schedule as XML and as JSON', () => {
    expect(parseMarkus(xml([COMEDY]))[0]).toMatchObject({ title: 'Wicker & Co', original: 'Wicker', genres: 'Comedy, Drama', theatre: 'Forum Cinemas Alfa', spoken: 'English', subtitles: ['Latvian'] });
    expect(parseMarkus(`\uFEFF${json([COMEDY])}`)[0]).toMatchObject({ original: 'Wicker', theatre: 'Apollo Kino Akropole', spoken: 'English', subtitles: [] });
    expect(parseMarkus('<html>maintenance</html>')).toEqual([]);
  });
  it('reads Cinamon rows', () => {
    expect(parseCinamon(`<x>${cinamonRow('9:40', '/balle/film/a/en?date=1&amp;b=2', 'A &amp; B', 'Orig')}`, 'https://cinamonkino.com')).toEqual([
      { time: '09:40', title: 'A & B', original: 'Orig', url: 'https://cinamonkino.com/balle/film/a/en?date=1&b=2' },
    ]);
  });
  it('reads ticket pages, and says so when the page has changed', () => {
    expect(parseTicketPage(ticketPage([{ id: 'A', name: 'N', start: NOW.toISOString(), cats: ['music'], venue: 'V', city: 'Rīga' }]))[0]).toMatchObject({ id: 'A', name: 'N', city: 'Rīga', country: 'LV', categories: [{ key: 'music' }] });
    expect(() => parseTicketPage('<html></html>')).toThrow();
  });
});

describe('cinema', () => {
  it('shows what is on in the cinema: same film once, other times by venue, links to the film', async () => {
    const { l } = make({
      'forumcinemas.lv/eng': xml([{ ...COMEDY, t: '2026-12-28T12:00:00Z' }, COMEDY, { ...COMEDY, t: '2026-12-28T18:20:00Z' }, { ...COMEDY, title: 'Dune', original: 'Dune', genres: 'Sci Fi' }]),
      'apollokino.lv/eng': json([{ ...COMEDY, t: '2026-12-28T17:00:00Z' }]),
    });
    const r = (await l.now(query({}), log))!;
    expect(r).toMatchObject({ live: true, ai: false, note: null });
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ title: 'Wicker & Co', startsAt: '2026-12-28T16:20:00.000Z', venue: 'Forum Cinemas Alfa', provider: 'cinema', url: 'https://www.forumcinemas.lv/event/304695/title/x/' });
    expect(r.items[0]!.description).toBe('Comedy, Drama · 98 min · English (subtitles: Latvian). Also: Apollo Kino Akropole 19:00; Forum Cinemas Alfa 20:20.');
  });
  it('one chain being down does not hide the other', async () => {
    const { l } = make({ 'apollokino.lv/eng': json([COMEDY]) });
    expect((await l.now(query({}), log))!.items).toHaveLength(1);
  });
  it('nothing in the genre: tomorrow first, then other films still on in the cinema; never another place', async () => {
    const tomorrow = { ...COMEDY, t: '2026-12-29T16:20:00Z' };
    const other = { ...COMEDY, title: 'Dune', original: 'Dune', genres: 'Sci Fi' };
    const a = make({ 'dt=29.12.2026': xml([tomorrow]), 'forumcinemas.lv/eng/xml/Schedule/?dt=28': xml([other]) }).l;
    expect(await a.now(query({}), log)).toBeNull();
    const r = (await a.wider(query({}), log))!;
    expect(r.items.map((i) => i.startsAt)).toEqual(['2026-12-29T16:20:00.000Z']);
    expect(r.note).toMatch(/tomorrow/);
    const b = (await make({ 'dt=28.12.2026': xml([other]) }).l.wider(query({}), log))!;
    expect(b.items.map((i) => i.title)).toEqual(['Dune']);
    expect(b.note).toMatch(/Nothing for “comedy”/);
  });
  it('small-town cinemas get their genres from the chains, also by the Latvian title', async () => {
    const chains = { 'forumcinemas.lv/eng': xml([{ ...COMEDY, title: 'Wicker' }]), 'forumcinemas.lv/xml': xml([{ ...COMEDY, title: 'Klūgu vīrs' }]) };
    const liepaja = make({ ...chains, 'balle/schedule/en': cinamonRow('22:10', '/balle/film/wicker/en', 'Wicker') + cinamonRow('19:00', '/balle/film/x/en', 'Unknown film') }).l;
    const r = (await liepaja.now(query({ city: 'Liepāja' }), log))!;
    expect(r.items.map((i) => [i.title, i.startsAt, i.venue])).toEqual([['Wicker', '2026-12-28T20:10:00.000Z', 'Cinamon Balle']]);
    const talsi = make({ ...chains, 'biletes/kino': ticketPage([{ id: 'K1', name: 'Klūgu vīrs', start: '2026-12-28T18:00:00Z', cats: ['cinema'], venue: 'Kino Auseklis, Talsi', city: 'Talsi' }]) }).l;
    expect((await talsi.now(query({ city: 'Talsi' }), log))!.items[0]).toMatchObject({ title: 'Wicker', venue: 'Kino Auseklis, Talsi', url: 'https://www.bilesuserviss.lv/en/tickets/K1/slug' });
  });
  it('a town without listings gets the nearest cinema, named; far from any, nothing', async () => {
    const { l } = make({ 'biletes/kino': ticketPage([{ id: 'K1', name: 'Filma', start: '2026-12-28T18:00:00Z', cats: ['cinema'], venue: 'KINO LORA', city: 'Sigulda' }]) });
    expect(l.coversCinema('Valmiera')).toBe(false);
    expect(await l.now(query({ city: 'Valmiera' }), log)).toBeNull();
    const r = (await l.wider(query({ city: 'Valmiera', lang: 'lv' }), log))!;
    expect(r.note).toContain('Sigulda');
    expect(r.items[0]!.venue).toBe('KINO LORA, Sigulda');
    expect(await l.wider(query({ city: 'Rēzekne' }), log)).toBeNull();
  });
});

describe('events', () => {
  const ev = (over: Partial<Ev>): Ev => ({ id: 'E1', name: 'Koncerts', start: '2026-12-28T17:00:00Z', cats: ['music'], venue: 'VEF', city: 'Rīga', ...over });
  it('keeps real events of the genre in the city and window', async () => {
    const { l } = make({
      'biletes/muzika': ticketPage([
        ev({}),
        ev({ id: 'past', name: 'Past', start: '2026-12-28T12:00:00Z' }),
        ev({ id: 'ee', name: 'Tallinn', city: 'Tallinn', country: 'EE' }),
        ev({ id: 'gift', name: 'Dāvanu karte' }),
        ev({ id: 'pass', name: 'Three-day pass', end: '2026-12-31T17:00:00Z' }),
        ev({ id: 'sold', name: 'Sold out', status: 'SOLD_OUT' }),
        ev({ id: 'wine', name: 'Wine tasting' }),
        ev({ id: 'film', name: 'Film', cats: ['cinema'] }),
        ev({ id: 'late', name: 'Next week', start: '2027-01-04T17:00:00Z' }),
      ]),
      'biletes/visi': ticketPage([ev({}), ev({ id: 'sport', name: 'Spēle', cats: ['sports'] })]),
    });
    const r = (await l.now(query({ kind: 'event', genres: ['concert'] }), log))!;
    expect(r.items.map((i) => i.title)).toEqual(['Koncerts']);
    expect(r.items[0]).toMatchObject({ provider: 'event', url: 'https://www.bilesuserviss.lv/en/tickets/E1/slug', venue: 'VEF' });
  });
  it('nothing here: nearby in the same window, then what comes next, each said plainly', async () => {
    const q = query({ kind: 'event', genres: ['concert'], city: 'Cēsis' });
    const near = make({ 'biletes/visi': ticketPage([ev({ city: 'Valmiera', venue: 'Kultūras centrs' }), ev({ id: 'far', city: 'Liepāja' })]) }).l;
    expect(await near.now(q, log)).toBeNull();
    const r = (await near.wider(q, log))!;
    expect(r.items.map((i) => i.venue)).toEqual(['Kultūras centrs, Valmiera']);
    expect(r.note).toMatch(/nearby/);
    const next = make({ 'biletes/visi': ticketPage([ev({ city: 'Cēsu nov.', start: '2027-01-04T17:00:00Z' })]) }).l;
    expect((await next.wider(q, log))!.note).toMatch(/coming up next/);
    expect(await make({}).l.wider(q, log)).toBeNull();
  });
  it('reads on until the window is covered, and shares pages between users', async () => {
    const { l, fetcher } = make({ 'visi?page=2': ticketPage([ev({ id: 'p2', name: 'Otrā', start: '2027-01-02T17:00:00Z' }), ev({ id: 'x', start: '2027-01-09T17:00:00Z' })]), 'biletes/visi': ticketPage([ev({})]) });
    const q = query({ kind: 'event', genres: ['concert'], when: 'weekend' });
    expect((await l.now(q, log))!.items.map((i) => i.title)).toEqual(['Otrā']);
    const calls = fetcher.mock.calls.length;
    await l.now(q, log);
    expect(fetcher.mock.calls.length).toBe(calls);
    expect(JSON.stringify(fetcher.mock.calls)).not.toMatch(/page=3/);
  });
});

describe('no live source at all', () => {
  it('a cinema search never answers with old films to stream', () => {
    const r = curatedResult(query({ city: 'Rēzekne' }), 'unavailable');
    expect(r.items.map((i) => i.title)).toEqual(['See what is on in your nearest cinema']);
    expect(JSON.stringify(r)).not.toMatch(/Go3|Limuzīns/);
  });
});

describe('route', () => {
  let ctx: TestContext;
  const ai = fakeAi();
  const suggest = vi.spyOn(ai.leisure, 'suggest');
  beforeAll(async () => {
    const { l } = make({ 'forumcinemas.lv': xml([{ ...COMEDY, title: 'Dune', original: 'Dune', genres: 'Sci Fi' }]) });
    ctx = await makeApp({ now: () => NOW, ai, listings: l });
  });
  afterAll(() => ctx.app.close());
  beforeEach(async () => {
    suggest.mockClear();
    await resetDb();
  });

  it('answers from the listings without AI; the AI is asked only for what they do not cover', async () => {
    const call = authed(ctx.app, (await loginByEmail(ctx.app, 'ilze@example.lv')).accessToken);
    await call({ method: 'PUT', url: '/v1/me/city', payload: { city: 'Rīga' } });
    const post = async (payload: object) => (await call({ method: 'POST', url: '/v1/leisure/suggest', payload })).json() as LeisureResponse;
    const direct = await post({ kind: 'movie', genres: ['scifi'], where: 'cinema' });
    expect(direct).toMatchObject({ live: true, ai: false, note: null });
    const other = await post({ kind: 'movie', genres: ['comedy'], where: 'cinema' });
    expect(other.items.map((i) => i.title)).toEqual(['Dune']);
    expect(other.note).toBeTruthy();
    expect(suggest).not.toHaveBeenCalled();
    await post({ kind: 'movie', genres: ['comedy'], where: 'go3' });
    await post({ kind: 'event', genres: ['concert'] });
    expect(suggest).toHaveBeenCalledTimes(2);
  });
});
