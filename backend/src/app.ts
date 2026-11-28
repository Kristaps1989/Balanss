import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from 'fastify';

import { users } from './db/schema';
import type { AppDeps } from './deps';
import { AppError, unauthorized } from './errors';
import { authRoutes } from './routes/auth';
import { copyRoutes } from './routes/copy';
import { dayRoutes } from './routes/day';
import { healthRoutes } from './routes/health';
import { insightRoutes } from './routes/insights';
import { leisureRoutes } from './routes/leisure';
import { mealRoutes } from './routes/meals';
import { magicLinkPage } from './routes/magic-link-page';
import { meRoutes } from './routes/me';
import { publicRoutes } from './routes/public';
import { pushRoutes } from './routes/push';
import { verifyAccessToken } from './services/auth';
import { clearGeneratedCopy } from './services/copy';
import { syncLang } from './services/lang';
import { renderNotFound, siteHosts, siteRoutes } from './site/routes';

declare module 'fastify' {
  interface FastifyInstance {
    deps: AppDeps;
  }
  interface FastifyRequest {
    userId: string;
  }
}

/** Never log secrets, e-mails or health values: mask tokens in URLs and redact sensitive fields. */
function safeUrl(url: string): string {
  return url
    .replace(/\/exports\/[^/?]+/, '/exports/[token]')
    .replace(/\/foods\/barcode\/[^/?]+/, '/foods/barcode/[ean]')
    .replace(/\?.*$/, (q) => (q.includes('sig=') || q.includes('token=') ? '?[redacted]' : q));
}

export const LOG_REDACT = [
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'email',
  '*.email',
  'token',
  '*.token',
  '*.refreshToken',
  '*.accessToken',
  '*.idToken',
  '*.identityToken',
  '*.devToken',
];

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config } = deps;
  const app = Fastify({
    logger: {
      level: config.logLevel,
      redact: { paths: LOG_REDACT, censor: '[redacted]' },
      serializers: {
        req: (req: FastifyRequest) => ({ method: req.method, url: safeUrl(req.url), reqId: req.id }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    },
    bodyLimit: 1024 * 1024,
    trustProxy: true,
  });

  app.decorate('deps', deps);
  app.decorateRequest('userId', '');

  // JSON bodies; an empty body counts as {} so body-less POSTs work with any client.
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (!text.trim()) return done(null, {});
    try {
      done(null, JSON.parse(text));
    } catch {
      done(new AppError(400, 'invalid_json', 'Request body is not valid JSON'), undefined);
    }
  });

  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    origin: config.corsOrigins === '*' ? true : config.corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  });
  await app.register(rateLimit, {
    global: true,
    max: config.rateLimitMax,
    timeWindow: '1 minute',
    errorResponseBuilder: (_req, ctx) => ({ statusCode: 429, code: 'rate_limited', message: `Too many requests; retry in ${ctx.after}` }),
  });

  app.setErrorHandler((err: FastifyError | AppError, req, reply) => {
    if (err instanceof AppError) return reply.status(err.status).send({ error: { code: err.code, message: err.message } });
    const status = err.statusCode ?? 500;
    if (status === 429) return reply.status(429).send({ error: { code: 'rate_limited', message: err.message } });
    if (status === 413) return reply.status(413).send({ error: { code: 'payload_too_large', message: 'Request body is too large' } });
    if (err.validation) return reply.status(400).send({ error: { code: 'validation_error', message: err.message } });
    if (status < 500) return reply.status(status).send({ error: { code: 'bad_request', message: err.message } });
    req.log.error({ err: { name: err.name, message: err.message, stack: err.stack } }, 'unhandled error');
    return reply.status(500).send({ error: { code: 'internal_error', message: 'Something went wrong' } });
  });
  const site = siteHosts(config.publicWebUrl);
  const notFoundPage = renderNotFound(config.publicWebUrl);
  app.setNotFoundHandler((req, reply) => {
    if (req.hostname === site.host) return reply.status(404).header('Content-Type', 'text/html; charset=utf-8').send(notFoundPage);
    return reply.status(404).send({ error: { code: 'not_found', message: 'Route not found' } });
  });

  // Liveness + readiness. Reports which providers are configured (never their keys) so a deploy can be checked from a browser.
  app.get('/health', { config: { rateLimit: false } }, async (_req, reply) => {
    let db = true;
    try {
      await deps.db.execute(sql`select 1`);
    } catch {
      db = false;
    }
    return reply.status(db ? 200 : 503).send({
      ok: db,
      db,
      ai: config.aiProvider,
      email: deps.email.kind,
      env: config.nodeEnv,
    });
  });
  await app.register(magicLinkPage);
  await app.register(siteRoutes);

  await app.register(
    async (v1) => {
      await v1.register(authRoutes, { prefix: '/auth' });
      await v1.register(publicRoutes);
      await v1.register(async (secured) => {
        secured.addHook('onRequest', async (req) => {
          const header = req.headers.authorization;
          if (!header?.startsWith('Bearer ')) throw unauthorized();
          req.userId = await verifyAccessToken(config, header.slice(7).trim());
          await touchActive(deps.db, req.userId);
          // Texts written in the old language would otherwise stay on screen until tomorrow.
          if (await syncLang(deps.db, req.userId, req.headers['accept-language'])) await clearGeneratedCopy(deps.db, req.userId, deps.now());
        });
        await secured.register(meRoutes);
        await secured.register(dayRoutes);
        await secured.register(mealRoutes);
        await secured.register(healthRoutes);
        await secured.register(copyRoutes);
        await secured.register(insightRoutes);
        await secured.register(pushRoutes);
        await secured.register(leisureRoutes);
      });
    },
    { prefix: '/v1' },
  );

  return app;
}

/** Marks the user active (at most once an hour) so the scheduler can tell ignored reminders apart. */
async function touchActive(db: AppDeps['db'], userId: string) {
  await db
    .update(users)
    .set({ lastActiveAt: sql`now()` })
    .where(and(eq(users.id, userId), or(isNull(users.lastActiveAt), lt(users.lastActiveAt, sql`now() - interval '1 hour'`))));
}
