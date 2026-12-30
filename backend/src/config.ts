/** Runtime configuration, read once from the environment. Every variable is documented in README.md. */

import { modelsFromEnv, type AiModels } from './ai/models';

export type EmailProvider = 'console' | 'resend';
export type AiProviderName = 'anthropic' | 'fake';

export interface Config {
  nodeEnv: string;
  port: number;
  host: string;
  logLevel: string;
  databaseUrl: string;
  jwtSecret: string;
  publicApiUrl: string;
  publicWebUrl: string;
  appScheme: string;
  /** '*' allows every origin (dev only). */
  corsOrigins: string[] | '*';
  googleClientIds: string[];
  appleBundleIds: string[];
  emailProvider: EmailProvider;
  emailFrom: string;
  resendApiKey: string | null;
  storageDir: string;
  aiProvider: AiProviderName;
  /** Claude model per task; see ai/models.ts. */
  aiModels: AiModels;
  anthropicApiKey: string | null;
  revenuecatWebhookSecret: string | null;
  /** Users may switch Pro on themselves to try it, before payments exist. Off in production unless PRO_TEST=on. */
  proTest: boolean;
  scheduler: boolean;
  /** Read live cinema and event listings. Off by default without a real AI provider (tests, local development). */
  listings: boolean;
  rateLimitMax: number;
  authRateLimitMax: number;
  freeAnalysesPerDay: number;
  /** One account Google Play reviewers sign in to with a code (they cannot open our e-mail link). Null = off. */
  reviewLogin: { email: string; code: string } | null;
}

const list = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const DEV_JWT_SECRET = 'dev-only-jwt-secret-change-me-0123456789abcdef';

export function loadConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Config> = {}): Config {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const production = nodeEnv === 'production';
  const port = Number(env.PORT ?? 3000);

  const jwtSecret = env.JWT_SECRET || (production ? '' : DEV_JWT_SECRET);
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be set to at least 32 characters');

  const cors = env.CORS_ORIGINS?.trim();
  const corsOrigins: string[] | '*' = cors ? (cors === '*' ? '*' : list(cors)) : production ? [] : '*';

  const anthropicApiKey = env.ANTHROPIC_API_KEY?.trim() || null;
  const aiProvider = ((env.AI_PROVIDER || undefined) as AiProviderName | undefined) ?? (anthropicApiKey ? 'anthropic' : 'fake');
  if (aiProvider !== 'anthropic' && aiProvider !== 'fake') throw new Error('AI_PROVIDER must be anthropic or fake');

  const emailProvider = ((env.EMAIL_PROVIDER || undefined) as EmailProvider | undefined) ?? 'console';
  if (emailProvider !== 'console' && emailProvider !== 'resend') throw new Error('EMAIL_PROVIDER must be console or resend');
  if (emailProvider === 'resend' && !env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is required with EMAIL_PROVIDER=resend');

  if (production && !env.DATABASE_URL) throw new Error('DATABASE_URL must be set (on Railway: DATABASE_URL=${{Postgres.DATABASE_URL}})');
  const databaseUrl = env.DATABASE_URL || 'postgres://balanss:balanss@localhost:5432/balanss';
  // Railway sets RAILWAY_PUBLIC_DOMAIN once a public domain is generated, so PUBLIC_API_URL is optional there.
  const reviewEmail = env.REVIEW_EMAIL?.trim().toLowerCase();
  const reviewCode = env.REVIEW_CODE?.trim();
  if (reviewCode && reviewCode.length < 16) throw new Error('REVIEW_CODE must have at least 16 characters');
  const reviewLogin = reviewEmail && reviewCode ? { email: reviewEmail, code: reviewCode } : null;

  const railwayUrl = env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : undefined;

  return {
    nodeEnv,
    port,
    host: env.HOST ?? '0.0.0.0',
    logLevel: env.LOG_LEVEL ?? (production ? 'info' : 'debug'),
    databaseUrl,
    jwtSecret,
    publicApiUrl: (env.PUBLIC_API_URL || railwayUrl || `http://localhost:${port}`).replace(/\/$/, ''),
    publicWebUrl: (env.PUBLIC_WEB_URL || 'https://zestwell.app').replace(/\/$/, ''),
    appScheme: env.APP_SCHEME || 'balanss',
    corsOrigins,
    googleClientIds: list(env.GOOGLE_CLIENT_IDS),
    appleBundleIds: list(env.APPLE_BUNDLE_IDS),
    emailProvider,
    emailFrom: env.EMAIL_FROM ?? 'ZestWell <noreply@zestwell.app>',
    resendApiKey: env.RESEND_API_KEY || null,
    storageDir: env.STORAGE_DIR || './storage',
    aiProvider,
    aiModels: modelsFromEnv(env),
    anthropicApiKey,
    revenuecatWebhookSecret: env.REVENUECAT_WEBHOOK_SECRET || null,
    proTest: env.PRO_TEST ? env.PRO_TEST === 'on' : !production,
    listings: env.LISTINGS ? env.LISTINGS !== 'off' : aiProvider === 'anthropic',
    scheduler: (env.SCHEDULER ?? 'on') !== 'off',
    rateLimitMax: Number(env.RATE_LIMIT_MAX ?? 300),
    authRateLimitMax: Number(env.AUTH_RATE_LIMIT_MAX ?? 20),
    freeAnalysesPerDay: 3,
    reviewLogin,
    ...overrides,
  };
}
