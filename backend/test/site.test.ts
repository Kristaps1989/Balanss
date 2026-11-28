import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ANDROID_RELEASE } from '../src/site/download';
import { OWNER, POLICY_DATE, ownerLine } from '../src/site/owner';
import { PAGES, alternates } from '../src/site/pages';
import { makeApp } from './helpers';

const WEB = 'zestwell.app';
const ORIGIN = `https://${WEB}`;

const EN_PATHS = ['/', '/privacy', '/terms', '/delete-account', '/support'];
/** /lv is new; the other four are linked from released app versions and store listings and must stay Latvian. */
const LV_PATHS = ['/lv', '/privatums', '/noteikumi', '/dzest-kontu', '/atbalsts'];
/** Same page in the other language. */
const COUNTERPART: Record<string, string> = Object.fromEntries(EN_PATHS.flatMap((en, i) => [[en, LV_PATHS[i]!], [LV_PATHS[i]!, en]]));

/** The page without URLs, so the repository name in the download link does not count as page text. */
const withoutUrls = (html: string) => html.replace(/https?:\/\/[^\s"'<>]+/g, '');
/** Site-internal links of a page (`href="/…"`), without the shared assets. */
const internalLinks = (html: string) =>
  [...html.matchAll(/<a [^>]*href="(\/[^"#]*)"[^>]*>/g)].map((m) => ({ href: m[1]!, tag: m[0] })).filter((l) => !l.href.startsWith('/fonts/'));

describe('public website (zestwell.app)', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    ({ app } = await makeApp({ config: { publicWebUrl: ORIGIN } }));
  });
  afterAll(() => app.close());

  const get = (url: string, host = WEB) => app.inject({ url, headers: { host } });

  it('names the controller; registration details appear only once they exist', () => {
    expect(OWNER.company).toBe('Zestwell');
    expect(ownerLine('lv')).toEqual(OWNER.regNo ? expect.stringContaining(OWNER.regNo) : 'Zestwell (reģistrācija procesā)');
    expect(ownerLine('en')).toEqual(OWNER.regNo ? expect.stringContaining(OWNER.regNo) : 'Zestwell (registration in progress)');
    for (const v of Object.values(OWNER)) expect(String(v)).not.toMatch(/TODO/);
  });

  it('has every page in both languages at the decided paths', () => {
    expect(PAGES.filter((p) => p.lang === 'en').map((p) => p.path)).toEqual(EN_PATHS);
    expect(PAGES.filter((p) => p.lang === 'lv').map((p) => p.path)).toEqual(LV_PATHS);
    for (const page of PAGES) expect(alternates(page)[page.lang]).toBe(page.path);
  });

  it.each(PAGES.filter((p) => p.lang === 'lv').map((p) => [p.path, p.title]))('serves %s as Latvian HTML without scripts', async (url, title) => {
    const res = await get(url);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.body).toContain('<html lang="lv">');
    expect(res.body).toContain(title);
    expect(res.body).not.toMatch(/<script/i);
  });

  it.each(PAGES.filter((p) => p.lang === 'en').map((p) => [p.path, p.title]))('serves %s as English HTML without scripts', async (url, title) => {
    const res = await get(url);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.body).toContain('<html lang="en">');
    expect(res.body).toContain(title);
    expect(res.body).not.toMatch(/<script/i);
    // No Latvian left behind in an English page, apart from the link to the Latvian version.
    expect(res.body.replace(/<a [^>]*lang="lv"[^>]*>.*?<\/a>/g, '').replace(/Datu valsts inspekcija|Patērētāju tiesību aizsardzības centrs/g, '')).not.toMatch(/[āčēģīķļņšūž]/i);
  });

  it.each([...EN_PATHS, ...LV_PATHS])('%s links to the same page in the other language and declares hreflang alternates', async (url) => {
    const body = (await get(url)).body;
    const lang = EN_PATHS.includes(url) ? 'en' : 'lv';
    const other = lang === 'en' ? 'lv' : 'en';
    const en = lang === 'en' ? url : COUNTERPART[url]!;
    const lv = lang === 'lv' ? url : COUNTERPART[url]!;

    expect(body).toContain(`<link rel="canonical" href="${ORIGIN}${url}">`);
    expect(body).toContain(`<link rel="alternate" hreflang="en" href="${ORIGIN}${en}">`);
    expect(body).toContain(`<link rel="alternate" hreflang="lv" href="${ORIGIN}${lv}">`);
    expect(body).toContain(`<link rel="alternate" hreflang="x-default" href="${ORIGIN}${en}">`);

    // A plain link in the header and one in the footer, both to the counterpart.
    const switches = internalLinks(body).filter((l) => l.tag.includes(`hreflang="${other}"`) && l.tag.includes('class="lang"'));
    expect(switches.map((l) => l.href)).toEqual([COUNTERPART[url], COUNTERPART[url]]);

    // Every other internal link stays within the page's language.
    const own = lang === 'en' ? EN_PATHS : LV_PATHS;
    for (const link of internalLinks(body)) {
      if (link.tag.includes(`hreflang="${other}"`)) continue;
      expect(own, `${link.href} on ${url}`).toContain(link.href);
    }
  });

  it('no page shows the old working name', async () => {
    for (const url of [...EN_PATHS, ...LV_PATHS, '/nav-tadas']) {
      const body = (await get(url)).body;
      expect(withoutUrls(body), url).not.toMatch(/balanss/i);
    }
    // The download link itself (a real repository URL) is still there.
    expect((await get('/')).body).toContain(ANDROID_RELEASE.url);
  });

  it('privacy policy names the controller, contact, AI provider, EU hosting and the supervisory authority', async () => {
    const body = (await get('/privatums')).body;
    for (const text of [ownerLine('lv'), OWNER.email, 'Anthropic', 'Railway', 'Datu valsts inspekcij', '30 dienas', 'Health Connect', POLICY_DATE.lv]) {
      expect(body).toContain(text);
    }
    const en = (await get('/privacy')).body;
    for (const text of [ownerLine('en'), OWNER.email, 'Anthropic', 'Railway', 'Data State Inspectorate', '30 days', 'Health Connect', POLICY_DATE.en]) {
      expect(en).toContain(text);
    }
  });

  it('privacy policy lists the app language among the account data, in both languages', async () => {
    expect((await get('/privatums')).body).toContain('lietotnes valoda (angļu vai latviešu)');
    expect((await get('/privacy')).body).toContain('app language (English or Latvian)');
  });

  it('English privacy policy and terms say the Latvian original prevails; the Latvian ones carry no such note', async () => {
    for (const [en, lv] of [
      ['/privacy', '/privatums'],
      ['/terms', '/noteikumi'],
    ] as const) {
      const body = (await get(en)).body;
      expect(body).toContain('is the original and prevails if the two differ');
      expect(body).toMatch(new RegExp(`<a href="${lv}"[^>]*>Latvian version</a>`));
      expect(body).toContain(`In effect from ${POLICY_DATE.en}.`);
      const original = (await get(lv)).body;
      expect(original).toContain(`Spēkā no ${POLICY_DATE.lv}.`);
      expect(original).not.toMatch(/prevails|noteicoš/);
    }
  });

  it('account deletion page explains the in-app path and the e-mail route (Google Play data deletion URL)', async () => {
    const body = (await get('/dzest-kontu')).body;
    expect(body).toContain('Dzēst visus datus un kontu');
    expect(body).toContain(`mailto:${OWNER.email}`);
    const en = (await get('/delete-account')).body;
    expect(en).toContain('Delete all data and account');
    expect(en).toContain(`mailto:${OWNER.email}`);
  });

  it.each(['/', '/lv'])('home page %s offers the Android download with version and checksum', async (url) => {
    const body = (await get(url)).body;
    expect(body).toContain(`href="${ANDROID_RELEASE.url}"`);
    expect(body).toContain(ANDROID_RELEASE.version);
    expect(ANDROID_RELEASE.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(body).toContain(ANDROID_RELEASE.sha256);
  });

  it('home page follows the language: English at /, Latvian at /lv', async () => {
    const en = (await get('/')).body;
    expect(en).toContain('Your day at a glance.');
    expect(en).toContain('Download the Android app');
    expect(en).toContain('6,430');
    const lv = (await get('/lv')).body;
    expect(lv).toContain('Tava diena vienā skatā.');
    expect(lv).toContain('Lejupielādēt Android lietotni');
    expect(lv).toContain('6 430');
    expect(lv).toContain('agrāka ZestWell testa versija');
  });

  it('serves favicon, robots.txt and a sitemap with every page of both languages', async () => {
    expect((await get('/favicon.svg')).headers['content-type']).toContain('image/svg+xml');
    expect((await get('/robots.txt')).body).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    const sitemap = (await get('/sitemap.xml')).body;
    for (const path of [...EN_PATHS, ...LV_PATHS]) expect(sitemap).toContain(`<loc>${ORIGIN}${path}</loc>`);
    expect(sitemap.match(/<loc>/g)).toHaveLength(EN_PATHS.length + LV_PATHS.length);
  });

  it('unknown pages on the website get an English HTML 404 with a link to both homes; the API host keeps JSON', async () => {
    const page = await get('/nav-tadas');
    expect(page.statusCode).toBe(404);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.body).toContain('<html lang="en">');
    expect(page.body).toContain('Page not found');
    expect(page.body).toMatch(/<main>[\s\S]*<a href="\/"[\s\S]*<a href="\/lv"[\s\S]*<\/main>/);
    expect(page.body).not.toContain('rel="canonical"');
    const api = await get('/nav-tadas', 'api.zestwell.app');
    expect(api.statusCode).toBe(404);
    expect(api.json()).toMatchObject({ error: { code: 'not_found' } });
  });

  it('pages are not served on the API host', async () => {
    for (const url of ['/privatums', '/privacy', '/lv']) {
      expect((await get(url, 'api.zestwell.app')).statusCode).toBe(404);
    }
  });
});
