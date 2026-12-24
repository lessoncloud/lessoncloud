/** Offline deployment configuration check. Prints field names and findings, never values. */
import { readFileSync } from 'node:fs';
const index = process.argv.indexOf('--env-file');
const filename = index >= 0 ? process.argv[index + 1] : '.env.production';
if (!filename) throw new Error('--env-file requires a path');
let file;
try {
  file = readFileSync(filename, 'utf8');
} catch {
  console.error(`Missing ${filename}. Copy .env.example and fill in the production values.`);
  process.exit(1);
}
const env = {};
for (const line of file.split('\n')) {
  const match = line.trim().match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
  if (match) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2').trim();
}
const issues = [],
  disabled = [];
const required = (key) => {
  if (!env[key] || /REPLACE|example\.com/i.test(env[key])) {
    issues.push(`${key}: supply a production value`);
    return false;
  }
  return true;
};
for (const key of [
  'DB_GATEWAY_URL',
  'DB_GATEWAY_ENV',
  'DB_GATEWAY_SECRET',
  'PUBLIC_WEB_ORIGIN',
  'CORS_ORIGINS',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
])
  required(key);
for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'])
  if ((env[key]?.length ?? 0) < 32 || /dev-only|change-me/i.test(env[key] ?? ''))
    issues.push(`${key}: use at least 32 random characters`);
if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET)
  issues.push('JWT secrets: use independent secrets');
if (env.COOKIE_SECURE !== 'true') issues.push('COOKIE_SECURE: must be true');
for (const key of ['PUBLIC_WEB_ORIGIN', 'SKETCHFAB_REDIRECT_URI', 'GOOGLE_REDIRECT_URI']) {
  if (!env[key]) continue;
  try {
    const u = new URL(env[key]);
    if (u.protocol !== 'https:' || ['localhost', '127.0.0.1'].includes(u.hostname))
      throw new Error();
  } catch {
    issues.push(`${key}: requires a public HTTPS URL`);
  }
}
for (const origin of (env.CORS_ORIGINS ?? '').split(',')) {
  try {
    if (new URL(origin).origin !== origin || !origin.startsWith('https://')) throw new Error();
  } catch {
    issues.push('CORS_ORIGINS: use explicit HTTPS origins');
  }
}
if (env.PUBLIC_WEB_ORIGIN && !(env.CORS_ORIGINS ?? '').split(',').includes(env.PUBLIC_WEB_ORIGIN))
  issues.push('CORS_ORIGINS: include PUBLIC_WEB_ORIGIN');
if (env.DB_GATEWAY_ENV !== 'prod') issues.push('DB_GATEWAY_ENV: production must use prod');
if ((env.DB_GATEWAY_SECRET?.length ?? 0) < 32)
  issues.push('DB_GATEWAY_SECRET: use the 64-hex-character prod secret');
try {
  if (new URL(env.DB_GATEWAY_URL).protocol !== 'https:') throw new Error();
} catch {
  issues.push('DB_GATEWAY_URL: requires an HTTPS URL');
}
for (const [prefix, callback] of [
  ['SKETCHFAB', 'SKETCHFAB_REDIRECT_URI'],
  ['GOOGLE', 'GOOGLE_REDIRECT_URI'],
]) {
  const enabled = env[`${prefix}_CLIENT_ID`] || env[`${prefix}_CLIENT_SECRET`];
  if (enabled && (!env[`${prefix}_CLIENT_ID`] || !env[`${prefix}_CLIENT_SECRET`] || !env[callback]))
    issues.push(`${prefix}: configure the complete OAuth application and callback`);
  if (!enabled) disabled.push(`${prefix} OAuth`);
}
if (!env.S3_BUCKET) disabled.push('S3 file uploads');
console.log(
  JSON.stringify(
    {
      ready: issues.length === 0,
      issues,
      disabled,
      checks:
        'Configuration only; verify service health, the gateway, callbacks and browser journeys on the target host.',
    },
    null,
    2,
  ),
);
process.exitCode = issues.length ? 1 : 0;
