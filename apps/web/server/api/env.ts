import { mssConfig, mssEnvironment } from './lib/mss';
import { s3Configuration } from '@lessoncloud/storage';
/**
 * Environment validation for the API (SRS §9.4).
 *
 * The process refuses to start on a missing or malformed configuration.
 */
import { z } from 'zod';

/**
 * An empty string in the environment means "not configured".
 *
 * `VAR=` is how a blank value is written in a `.env` file, and zod cannot tell it from a real one: an
 * empty string is *present*, so `.optional()` does not apply and `.url()` rejects it. That turns a
 * line an operator believes is inert into a hard boot failure, reported as
 * `GOOGLE_REDIRECT_URI: Invalid url` — a message that names the variable but not the empty assignment that
 * caused it, and the fix ("delete the line") is not guessable from it.
 *
 * It is safe to read empty as absent here because no setting in this file has a meaningful empty
 * value: every one of them either has a default or is an optional integration whose whole contract is
 * "absent means degrade gracefully" (NFR-REL.1).
 */
const blankAsUnset = (value: unknown) => (value === '' ? undefined : value);

/** An optional string, where `VAR=` is the same as not defining `VAR`. */
const optionalString = z.preprocess(blankAsUnset, z.string().optional());

/** An optional URL, where `VAR=` is the same as not defining `VAR`. */
const optionalUrl = z.preprocess(blankAsUnset, z.string().url().optional());

export const envSchema = z.object({
  ...mssEnvironment.shape,
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Comma-separated allow-list for browser calls. */
  CORS_ORIGINS: z
    .string()
    .default(
      'https://localhost,http://localhost:3000,https://localhost:3000,http://localhost:3001,http://localhost:3100,http://localhost:5007,https://localhost:8443',
    )
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    ),

  // --- data tier: cPanel MySQL through the signed PHP gateway ----------------
  DB_GATEWAY_URL: z.string().url(),
  DB_GATEWAY_ENV: z.enum(['prod', 'staging']),
  DB_GATEWAY_SECRET: z.string().min(32),

  // --- auth (FR-2.3) -------------------------------------------------------
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  /**
   * FR-2.3 requires Secure cookies; that is the default. A developer who chooses
   * to browse the plain-http origin locally can set COOKIE_SECURE=false.
   */
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((value) => value !== 'false' && value !== '0'),
  /**
   * Parent domain the sign-in cookies are shared with, e.g. `.lessoncloud.app`, so the Admin app
   * on a subdomain sees the same session. Unset: host-only cookies.
   */
  COOKIE_DOMAIN: z
    .string()
    .regex(/^\.?[a-z0-9-]+(\.[a-z0-9-]+)+$/i, 'COOKIE_DOMAIN must be a domain such as .lessoncloud.app')
    .optional()
    .or(z.literal('').transform(() => undefined)),

  // --- optional integrations (absent => graceful degradation, NFR-REL.1) ---
  /**
   * §4.6 third-party sourcing. All optional: absent means the adapter reports itself offline and
   * returns no results, rather than inventing listings. See `modules/tools/service.ts`.
   */
  /**
   * AI work goes to the `jobs` table and the AI worker on the database PC runs it (the web app has
   * no AI key). `off` stops queuing AI calls; features then use their templates.
   */
  AI_JOBS: z.preprocess(blankAsUnset, z.enum(['on', 'off']).default('on')),
  SKETCHFAB_CLIENT_ID: optionalString,
  SKETCHFAB_CLIENT_SECRET: optionalString,
  SKETCHFAB_REDIRECT_URI: optionalUrl,
  SKETCHFAB_WEB_ORIGIN: optionalUrl,
  /** The headless Blender runner on the Compose network (FR-6.3). */
  /** EoN Reality in real mode; absent means the documented labelled simulation. */
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  GOOGLE_REDIRECT_URI: optionalUrl,

  // --- email (Microsoft Graph, client credentials; app permission Mail.Send) ---
  /** Absent means no email codes: signup skips verification and password reset is unavailable. */
  Microsoft_Graph_API_Tenant_ID: optionalString,
  Microsoft_Graph_API_Client_ID: optionalString,
  Microsoft_Graph_API_Client_Secret: optionalString,
  /** The mailbox codes are sent from. */
  Microsoft_Graph_API_Platform_EMAIL: optionalString,
  /** Reply-to address shown in those emails. */
  Microsoft_Graph_API_SUPPORT_EMAIL: optionalString,
  /** Cloudflare Turnstile. Absent means sign-in and code requests are not challenged. */
  TURNSTILE_SECRET: optionalString,
  /** Hostnames the widget may run on, comma-separated. Unset: PUBLIC_WEB_ORIGIN's host (+ localhost outside production). */
  TURNSTILE_HOSTNAMES: optionalString,
  /** scripts/daily-jobs and the database PC send it as a Bearer token to the scheduled jobs. Unset: no jobs. */
  CRON_SECRET: optionalString,

  // --- uploads (FR-3.1) ----------------------------------------------------
  /**
   * Where an in-flight upload is staged before the `asset-store` worker streams it to
   * S3. Kept out of the database for the file bytes themselves: Postgres holds the
   * CID, never the binary (FR-8.1).
   */
  STAGING_DIR: z.string().default('.staging'),
  LEARNING_TEACHER_DAILY_JOBS: z.coerce.number().int().min(1).max(1000).default(30),
  LEARNING_LEARNER_DAILY_JOBS: z.coerce.number().int().min(1).max(100).default(10),
  /** Conversation turns, outline drafts and annotation suggestions: a pool of their own. */
  LEARNING_TEACHER_DAILY_ASSISTS: z.coerce.number().int().min(1).max(5000).default(300),
  LEARNING_LEARNER_DAILY_ASSISTS: z.coerce.number().int().min(1).max(1000).default(100),
  /** Hard ceiling on total bytes the staging area may hold (NFR-SCAL.3). */
  STAGING_MAX_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(5 * 1024 * 1024 * 1024),

  // --- AI enrichment (FR-7.x, optional) ------------------------------------
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-4-5-20250929'),
  ANTHROPIC_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),

  /** Origin of the separate admin portal, when it isn't the usual one (lib/admin-origin.ts). */
  ADMIN_APP_ORIGIN: optionalUrl,

  /** Public HTTPS origin of the web app. */
  PUBLIC_WEB_ORIGIN: z.string().default('https://localhost'),
});

export type ApiEnv = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  • ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `[api] invalid environment configuration:\n${details}\n` +
        'Check your .env against .env.example (SRS §9.4).',
    );
  }
  mssConfig(parsed.data);
  if (parsed.data.NODE_ENV === 'production') {
    const errors: string[] = [];
    for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
      if (parsed.data[key].length < 32 || /dev-only|change-me|REPLACE/i.test(parsed.data[key]))
        errors.push(`${key} requires a non-placeholder secret of at least 32 characters`);
    }
    if (parsed.data.JWT_ACCESS_SECRET === parsed.data.JWT_REFRESH_SECRET)
      errors.push('JWT access and refresh secrets must differ');
    if (!parsed.data.COOKIE_SECURE) errors.push('COOKIE_SECURE must be true');
    try {
      const origin = new URL(parsed.data.PUBLIC_WEB_ORIGIN);
      if (origin.protocol !== 'https:' || ['localhost', '127.0.0.1'].includes(origin.hostname))
        throw new Error();
      if (!parsed.data.CORS_ORIGINS.includes(origin.origin))
        errors.push('CORS_ORIGINS must include PUBLIC_WEB_ORIGIN');
    } catch {
      errors.push('PUBLIC_WEB_ORIGIN must be a public HTTPS origin');
    }
    try {
      // Without S3 the app still runs; only file uploads are unavailable.
      s3Configuration(source);
    } catch {
      errors.push('S3 configuration is invalid');
    }
    if (errors.length) throw new Error(`[api] production configuration: ${errors.join('; ')}`);
  }
  return parsed.data;
}
