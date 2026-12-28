import type { FastifyBaseLogger } from 'fastify';

const CACHE_MS = 15 * 60_000;
const FAIL_CACHE_MS = 60_000;
const TIMEOUT_MS = 10_000;
const MAX_CHARS = 8_000_000;
const MAX_ENTRIES = 60;

export type GetPage = (url: string) => Promise<string>;

/**
 * Reads public listing pages. Every page is kept for 15 minutes and shared by all users, so a
 * source sees a handful of requests an hour however many people search. Requests say who we are
 * and carry nothing about the user.
 */
export function pageGetter(fetcher: typeof fetch, now: () => Date, log: FastifyBaseLogger, cache: PageCache): GetPage {
  return (url) => {
    const t = now().getTime();
    const hit = cache.get(url);
    if (hit && t < hit.until) return hit.page;
    const page = (async () => {
      const res = await fetcher(url, { headers: { 'user-agent': 'ZestWell/1.0 (+https://zestwell.app)' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res?.ok) throw new Error(`HTTP ${res?.status ?? 'none'}`);
      const text = await res.text();
      if (text.length > MAX_CHARS) throw new Error('page too large');
      return text;
    })();
    const entry = { until: t + CACHE_MS, page };
    cache.delete(url);
    cache.set(url, entry);
    if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    page.catch((err: unknown) => {
      entry.until = t + FAIL_CACHE_MS;
      log.warn({ listings: { host: new URL(url).hostname, reason: err instanceof Error ? err.message.slice(0, 80) : 'unknown' } }, 'listing source not available');
    });
    return page;
  };
}
export type PageCache = Map<string, { until: number; page: Promise<string> }>;
