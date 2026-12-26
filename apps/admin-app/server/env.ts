import 'server-only';
import { z } from 'zod';

const blank = (value: unknown) => (value === '' ? undefined : value);
const text = z.preprocess(blank, z.string().optional());

const schema = z.object({
  /** This app's own origin, e.g. https://admin.lessoncloud.app. */
  ADMIN_APP_ORIGIN: z.preprocess(blank, z.string().url().default('http://localhost:3001')),
  /** Encrypts authenticator secrets and signs cookies. Used by no other app. */
  ADMIN_AUTH_SECRET: text,
  JWT_REFRESH_SECRET: text,
  ADMIN_IP_ALLOWLIST: text,
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  PUBLIC_WEB_ORIGIN: z.preprocess(blank, z.string().url().default('http://localhost:3000')),
  DB_GATEWAY_ENV: z.enum(['prod', 'staging']),
});

export interface AdminEnv {
  origin: string;
  secure: boolean;
  secret: string;
  allowlist: string | undefined;
  google: { clientId: string; clientSecret: string } | null;
  webOrigin: string;
  database: 'prod' | 'staging';
}

let cached: AdminEnv | undefined;

export function env(): AdminEnv {
  if (cached) return cached;
  const value = schema.parse(process.env);
  const origin = new URL(value.ADMIN_APP_ORIGIN);
  const local = ['localhost', '127.0.0.1'].includes(origin.hostname);
  const problems: string[] = [];
  if (origin.protocol !== 'https:' && !local) problems.push('ADMIN_APP_ORIGIN must use https');
  // Local development may borrow an existing secret; a deployed portal must have its own.
  const secret = value.ADMIN_AUTH_SECRET ?? (local ? value.JWT_REFRESH_SECRET : undefined);
  if (!secret || secret.length < (local ? 16 : 32))
    problems.push('ADMIN_AUTH_SECRET must be at least 32 random characters');
  if (!local && secret && secret === value.JWT_REFRESH_SECRET)
    problems.push('ADMIN_AUTH_SECRET must differ from JWT_REFRESH_SECRET');
  if (problems.length) throw new Error(`[admin] configuration: ${problems.join('; ')}`);
  return (cached = {
    origin: origin.origin,
    secure: origin.protocol === 'https:',
    secret: secret!,
    allowlist: value.ADMIN_IP_ALLOWLIST,
    google:
      value.GOOGLE_CLIENT_ID && value.GOOGLE_CLIENT_SECRET
        ? { clientId: value.GOOGLE_CLIENT_ID, clientSecret: value.GOOGLE_CLIENT_SECRET }
        : null,
    webOrigin: new URL(value.PUBLIC_WEB_ORIGIN).origin,
    database: value.DB_GATEWAY_ENV,
  });
}
