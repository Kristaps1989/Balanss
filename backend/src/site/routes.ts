import type { FastifyPluginAsync, FastifyReply } from 'fastify';

import { SITE_FONTS } from './fonts';
import { FONT_WEIGHTS, faviconSvg, layout } from './layout';
import { PAGES, alternates, notFoundBody } from './pages';

/**
 * Public website on the web domain (PUBLIC_WEB_URL, e.g. https://zestwell.app). The same Railway
 * service answers on api.zestwell.app and zestwell.app; these routes match only the web host, so
 * the API keeps its JSON 404s.
 */
export function siteHosts(webUrl: string): { host: string } {
  return { host: new URL(webUrl).hostname };
}

/** Our own CSP for the static pages: no scripts at all, inline styles and inline SVG, fonts from this host only. */
const CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function html(reply: FastifyReply, body: string, status = 200) {
  return reply
    .status(status)
    .header('Content-Type', 'text/html; charset=utf-8')
    .header('Cache-Control', 'public, max-age=600')
    .header('Content-Security-Policy', CSP)
    .send(body);
}

/** English, with a link to both home pages: an unknown path does not say which language the visitor reads. */
export function renderNotFound(webUrl: string): string {
  return layout({ lang: 'en', title: 'Page not found', description: 'This page was not found.', path: '/404', body: notFoundBody(), webUrl });
}

export const siteRoutes: FastifyPluginAsync = async (app) => {
  const webUrl = app.deps.config.publicWebUrl;
  const { host } = siteHosts(webUrl);
  const onSite = { constraints: { host } };

  for (const page of PAGES) {
    const rendered = layout({
      lang: page.lang,
      title: page.title,
      description: page.description,
      path: page.path,
      alternates: alternates(page),
      home: page.key === 'home',
      body: page.body(),
      webUrl,
    });
    app.get(page.path, onSite, async (_req, reply) => html(reply, rendered));
  }

  for (const weight of FONT_WEIGHTS) {
    const font = Buffer.from(SITE_FONTS[weight], 'base64');
    app.get(`/fonts/manrope-${weight}.woff2`, onSite, async (_req, reply) =>
      reply.header('Content-Type', 'font/woff2').header('Cache-Control', 'public, max-age=31536000, immutable').send(font),
    );
  }

  const favicon = faviconSvg();
  app.get('/favicon.svg', onSite, async (_req, reply) =>
    reply.header('Content-Type', 'image/svg+xml').header('Cache-Control', 'public, max-age=86400').send(favicon),
  );
  app.get('/favicon.ico', onSite, async (_req, reply) => reply.redirect('/favicon.svg', 301));
  app.get('/robots.txt', onSite, async (_req, reply) =>
    reply.header('Content-Type', 'text/plain; charset=utf-8').send(`User-agent: *\nAllow: /\nSitemap: ${webUrl}/sitemap.xml\n`),
  );
  // Every page of both languages, each with its translations (hreflang), as search engines expect.
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${PAGES.map(
    (p) => {
      const alt = alternates(p);
      const links = [
        ['en', alt.en],
        ['lv', alt.lv],
        ['x-default', alt.en],
      ].map(([hreflang, path]) => `<xhtml:link rel="alternate" hreflang="${hreflang}" href="${webUrl}${path}"/>`);
      return `  <url><loc>${webUrl}${p.path}</loc>${links.join('')}</url>`;
    },
  ).join('\n')}\n</urlset>\n`;
  app.get('/sitemap.xml', onSite, async (_req, reply) => reply.header('Content-Type', 'application/xml; charset=utf-8').send(sitemap));
};
