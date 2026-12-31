import 'server-only';
import { randomBytes, randomUUID } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { cache } from 'react';
import { verifyPassword } from '@lessoncloud/db/password';
import {
  digest,
  hashRecoveryCode,
  newRecoveryCodes,
  newSessionToken,
  newTotpSecret,
  readSessionToken,
  sealer,
  totpStep,
} from '@/lib/crypto';
import { LESSONCLOUD_ACCESS_COOKIE, verifyAccessToken } from '@/lib/lessoncloud-token';
import { clientIp, ipAllowed } from '@/lib/ip';
import { can, isPlatformRole, type Permission, type PlatformRole } from '@/lib/permissions';
import { eventStatement, isoOf, num, read, sql, stamp, str, transaction, type Row } from './db';
import { env } from './env';
import { alertTeam } from './mail';

const IDLE_MS = 30 * 60_000;
const ABSOLUTE_MS = 8 * 3_600_000;
/** After this long, a sensitive action asks for a fresh authenticator code. */
const FRESH_MS = 10 * 60_000;
const PENDING_MS = 10 * 60_000;
/** A grant nobody has set up stops working, so an old grant plus a leaked password is not enough. */
export const ENROLL_WINDOW_HOURS = 72;
const NOBODY = '00000000-0000-0000-0000-000000000000';
/** Any valid cost-12 hash: an unknown email takes as long to refuse as a known one. It never signs anyone in. */
const DUMMY_HASH = '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';

export class AuthError extends Error {}

export interface AdminSession {
  userId: string;
  tenantId: string;
  email: string;
  name: string;
  role: PlatformRole;
  tokenHash: string;
  expiresAt: string;
}

const names = () => {
  // `__Host-` cookies must be Secure and cannot be set by, or sent to, any other subdomain.
  const prefix = env().secure ? '__Host-' : '';
  return {
    session: `${prefix}lc_admin`,
    pending: `${prefix}lc_admin_pending`,
    fresh: `${prefix}lc_admin_fresh`,
    google: `${prefix}lc_admin_google`,
    passkey: `${prefix}lc_admin_passkey`,
  };
};

export async function setCookie(
  name: keyof ReturnType<typeof names>,
  value: string,
  maxAgeMs: number,
  sameSite: 'lax' | 'strict' = 'lax',
) {
  (await cookies()).set(names()[name], value, {
    httpOnly: true,
    secure: env().secure,
    sameSite,
    path: '/',
    maxAge: Math.floor(maxAgeMs / 1000),
  });
}
export const dropCookie = (name: keyof ReturnType<typeof names>) => setCookie(name, '', 0);
export const getCookie = async (name: keyof ReturnType<typeof names>) =>
  (await cookies()).get(names()[name])?.value;

export const requestIp = async () => clientIp(await headers());

export const box = (purpose: 'mfa' | 'pending' | 'fresh' | 'google' | 'passkey') => sealer(env().secret, purpose);

/** Changing the password, Google link or second step ends every admin session at once. */
const credentialHash = (row: Row) =>
  digest(`admin-app:${str(row.password_hash)}:${str(row.google_id)}:${str(row.secret_cipher)}`);

// ------------------------------------------------------------------- sessions

const loadSession = cache(async (): Promise<AdminSession | null> => {
  if (!ipAllowed(env().allowlist, await requestIp())) return null;
  const tokenHash = readSessionToken(env().secret, await getCookie('session'));
  if (!tokenHash) return null;
  const [[row]] = await read(
    sql(
      `SELECT s.user_id, s.credential_hash, s.expires_at, s.created_at, a.role, a.secret_cipher,
              u.tenant_id, u.email, u.full_name, u.password_hash, u.google_id
         FROM platform_console_sessions s
         JOIN platform_access a ON a.user_id = s.user_id
         JOIN users u ON u.id = s.user_id
         JOIN tenants t ON t.id = u.tenant_id
        WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3)
          AND a.revoked_at IS NULL AND a.secret_cipher IS NOT NULL
          AND u.status = 'active' AND t.status = 'active'`,
      [tokenHash],
    ),
  );
  if (!row || row.credential_hash !== credentialHash(row) || !isPlatformRole(row.role)) return null;
  const hardStop = Date.parse(isoOf(row.created_at)) + ABSOLUTE_MS;
  if (Date.now() >= hardStop) return null;
  const expiresAt = Date.parse(isoOf(row.expires_at));
  // Slide the idle limit, but at most once every five minutes.
  if (expiresAt - Date.now() < IDLE_MS - 5 * 60_000 && expiresAt < hardStop) {
    const next = new Date(Math.min(Date.now() + IDLE_MS, hardStop));
    after(() =>
      read(
        sql(
          'UPDATE platform_console_sessions SET expires_at = ? WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP(3)',
          [stamp(next), tokenHash],
        ),
      ).catch(() => undefined),
    );
  }
  return {
    userId: str(row.user_id),
    tenantId: str(row.tenant_id),
    email: str(row.email),
    name: str(row.full_name),
    role: row.role,
    tokenHash,
    expiresAt: new Date(expiresAt).toISOString(),
  };
});

export const currentSession = loadSession;

export async function requireSession(permission?: Permission): Promise<AdminSession> {
  const session = await loadSession();
  if (!session) redirect('/sign-in?reason=ended');
  if (permission && !can(session.role, permission)) redirect('/no-access');
  return session;
}

/**
 * Checks access and loads a page's data at the same time, to save a gateway round trip. The data is
 * returned only if the check passes, and loading never starts without a correctly signed cookie.
 */
export async function secured<T>(
  permission: Permission,
  load: () => Promise<T>,
): Promise<[AdminSession, T]> {
  if (!readSessionToken(env().secret, await getCookie('session'))) redirect('/sign-in');
  const data = load().then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  const session = await requireSession(permission);
  const result = await data;
  if ('error' in result) throw result.error;
  return [session, result.value];
}

export async function signOut(): Promise<void> {
  const session = await loadSession();
  if (session)
    await transaction([
      sql('DELETE FROM platform_console_sessions WHERE token_hash = ?', [session.tokenHash]),
      eventStatement({ actorId: session.userId, action: 'platform.signout', targetId: session.userId }),
    ]);
  await Promise.all([dropCookie('session'), dropCookie('fresh'), dropCookie('pending')]);
}

// ----------------------------------------------------------- attempt limiting

const maskEmail = (email: string) => email.replace(/^(.).*(@.*)$/, '$1***$2').slice(0, 120);

/**
 * Counts an attempt before checking it, so many parallel guesses cannot slip past the limit.
 * Returns how to forget the attempt once it turns out to be genuine. The count lives in the
 * database because serverless instances share no memory.
 */
export async function reserveAttempt(input: {
  key: string;
  actorId?: string;
  stage: 'password' | 'google' | 'code' | 'passkey';
  email?: string;
  accountLimit: number;
}): Promise<() => ReturnType<typeof sql>> {
  const ip = await requestIp();
  const key = digest(input.key).slice(0, 32);
  const id = randomUUID();
  const results = await transaction([
    eventStatement(
      {
        actorId: input.actorId ?? NOBODY,
        action: 'platform.signin.failed',
        details: { ip, key, stage: input.stage, ...(input.email ? { email: maskEmail(input.email) } : {}) },
      },
      id,
    ),
    sql(
      `SELECT CAST(COALESCE(SUM(k = ? AND i = ?), 0) AS SIGNED) AS pair, CAST(COALESCE(SUM(k = ?), 0) AS SIGNED) AS account,
              CAST(COALESCE(SUM(i = ?), 0) AS SIGNED) AS address, COUNT(*) AS everyone
         FROM (SELECT JSON_UNQUOTE(JSON_EXTRACT(details, '$.key')) AS k, JSON_UNQUOTE(JSON_EXTRACT(details, '$.ip')) AS i
                 FROM platform_events
                WHERE created_at > UTC_TIMESTAMP(3) - INTERVAL 15 MINUTE AND action = 'platform.signin.failed') recent`,
      [key, ip, key, ip],
    ),
  ]);
  const [pair, account, address, everyone] = (results[1]?.rows?.[0] ?? []).map(Number);
  const forget = () => sql('DELETE FROM platform_events WHERE id = ?', [id]);
  if (pair! > 5 || account! > input.accountLimit || address! > 20) {
    // A refused attempt is not kept: it must not extend the wait or fill the table.
    await read(forget());
    after(() => alertTeam('admin_signin'));
    throw new AuthError('Too many attempts. Wait 15 minutes, then try again.');
  }
  // Guesses spread over many people and addresses block nobody, but the team should know.
  if (everyone! > 15) after(() => alertTeam('admin_signin'));
  return forget;
}

// ------------------------------------------------------- step 1: who are you?

const CANDIDATE = `SELECT u.id, u.email, u.password_hash, u.google_id
   FROM platform_access a JOIN users u ON u.id = a.user_id JOIN tenants t ON t.id = u.tenant_id
  WHERE a.revoked_at IS NULL AND u.status = 'active' AND t.status = 'active'`;

async function startPending(userId: string, via: 'password' | 'google' | 'lessoncloud') {
  await setCookie('pending', box('pending').seal({ userId, via, exp: Date.now() + PENDING_MS }), PENDING_MS);
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const address = email.trim().toLowerCase();
  const forget = await reserveAttempt({ key: `password:${address}`, stage: 'password', email: address, accountLimit: 30 });
  const [rows] = await read(sql(`${CANDIDATE} AND u.email = ? ORDER BY a.created_at LIMIT 5`, [address]));
  let match: Row | undefined;
  for (const row of rows.length ? rows : [null]) {
    const ok = await verifyPassword(password, (row?.password_hash as string | null) ?? DUMMY_HASH);
    if (ok && row?.password_hash) match ??= row;
  }
  if (!match) throw new AuthError('That email and password don’t match an administrator account.');
  await read(forget());
  await startPending(str(match.id), 'password');
}

/**
 * The person signed in on lessoncloud.app, read from the shared access cookie (COOKIE_DOMAIN on
 * the web app), when they also hold admin access. Only replaces the password or Google step:
 * the authenticator code or passkey is still asked for.
 */
export const lessoncloudUser = cache(async (): Promise<{ userId: string; email: string } | null> => {
  const secret = env().lessoncloudSecret;
  if (!secret || !ipAllowed(env().allowlist, await requestIp())) return null;
  const claims = verifyAccessToken((await cookies()).get(LESSONCLOUD_ACCESS_COOKIE)?.value, secret);
  if (!claims) return null;
  const [[row]] = await read(sql(`${CANDIDATE} AND u.id = ? LIMIT 1`, [claims.sub]));
  return row ? { userId: str(row.id), email: str(row.email) } : null;
});

export async function signInWithLessonCloud(): Promise<void> {
  const user = await lessoncloudUser();
  if (!user) throw new AuthError('Your LessonCloud sign-in has ended, or that account has no admin access.');
  await startPending(user.userId, 'lessoncloud');
}

const googleRedirect = () => `${env().origin}/api/auth/google/callback`;

export async function googleStart(): Promise<string> {
  const google = env().google;
  if (!google) throw new AuthError('Google sign-in is not set up for this portal.');
  const state = randomBytes(24).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  await setCookie('google', box('google').seal({ state, verifier, exp: Date.now() + PENDING_MS }), PENDING_MS);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: google.clientId,
    redirect_uri: googleRedirect(),
    response_type: 'code',
    scope: 'openid email',
    state,
    code_challenge: Buffer.from(digest(verifier), 'hex').toString('base64url'),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return url.toString();
}

export async function googleFinish(code: string | null, state: string | null): Promise<void> {
  const google = env().google;
  const saved = box('google').open(await getCookie('google')) as {
    state?: string;
    verifier?: string;
    exp?: number;
  } | null;
  await dropCookie('google');
  if (!google || !code || !state || !saved?.verifier || saved.state !== state || (saved.exp ?? 0) < Date.now())
    throw new AuthError('Google sign-in was not completed. Try again.');
  const forget = await reserveAttempt({ key: `google:${await requestIp()}`, stage: 'google', accountLimit: 30 });
  const token = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: google.clientId,
      client_secret: google.clientSecret,
      redirect_uri: googleRedirect(),
      grant_type: 'authorization_code',
      code_verifier: saved.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const { access_token: access } = (token.ok ? await token.json() : {}) as { access_token?: string };
  if (!access) throw new AuthError('Google did not accept the sign-in. Try again.');
  const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { authorization: `Bearer ${access}` },
    signal: AbortSignal.timeout(10_000),
  });
  const profile = (info.ok ? await info.json() : {}) as { sub?: string; email_verified?: boolean };
  if (!profile.sub || profile.email_verified !== true)
    throw new AuthError('Google did not confirm a verified email address.');
  // Matched on Google's permanent account id, never on the email alone.
  const [[row]] = await read(
    sql(`${CANDIDATE} AND u.google_id = ? ORDER BY a.created_at LIMIT 1`, [profile.sub]),
  );
  if (!row) throw new AuthError('That Google account isn’t an administrator account.');
  await read(forget());
  await startPending(str(row.id), 'google');
}

// ---------------------------------------------------- step 2: prove it is you

export interface Pending {
  userId: string;
  email: string;
  name: string;
  via: string;
  secretCipher: string | null;
  pendingCipher: string | null;
  enrollExpired: boolean;
  row: Row;
}

export const readPending = cache(async (): Promise<Pending | null> => {
  const saved = box('pending').open(await getCookie('pending')) as {
    userId?: string;
    via?: string;
    exp?: number;
  } | null;
  if (!saved?.userId || (saved.exp ?? 0) < Date.now()) return null;
  const [[row]] = await read(
    sql(
      `SELECT u.id, u.email, u.full_name, u.password_hash, u.google_id, a.secret_cipher, a.pending_cipher,
              a.updated_at < UTC_TIMESTAMP(3) - INTERVAL ${ENROLL_WINDOW_HOURS} HOUR AS stale
         FROM platform_access a JOIN users u ON u.id = a.user_id JOIN tenants t ON t.id = u.tenant_id
        WHERE a.user_id = ? AND a.revoked_at IS NULL AND u.status = 'active' AND t.status = 'active'`,
      [saved.userId],
    ),
  );
  if (!row) return null;
  return {
    userId: str(row.id),
    email: str(row.email),
    name: str(row.full_name),
    via: saved.via ?? 'password',
    secretCipher: row.secret_cipher as string | null,
    pendingCipher: row.pending_cipher as string | null,
    enrollExpired: !row.secret_cipher && num(row.stale) === 1,
    row,
  };
});

export const cancelPending = () => dropCookie('pending');

export async function startEnrollment(): Promise<{ secret: string; uri: string }> {
  const pending = await readPending();
  if (!pending) throw new AuthError('Your sign-in timed out. Start again.');
  if (pending.secretCipher) throw new AuthError('An authenticator is already set up.');
  if (pending.enrollExpired)
    throw new AuthError('This access was never set up in time. Ask an administrator to renew it.');
  const secret = newTotpSecret();
  // `updated_at` is left alone on purpose: it marks when access was given.
  await read(
    sql('UPDATE platform_access SET pending_cipher = ? WHERE user_id = ? AND secret_cipher IS NULL', [
      box('mfa').seal({ secret }),
      pending.userId,
    ]),
  );
  const label = encodeURIComponent(`LessonCloud Admin:${pending.email}`);
  return {
    secret,
    uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('LessonCloud Admin')}&algorithm=SHA1&digits=6&period=30`,
  };
}

/**
 * `secret_cipher` marks that someone has finished setup. It holds their authenticator secret, or
 * `{ passkey }` when they set up with a passkey and have no authenticator app.
 */
const openCipher = (cipher: string | null) =>
  box('mfa').open(cipher) as { secret?: string; passkey?: string } | null;
const secretOf = (cipher: string | null) => {
  const secret = openCipher(cipher)?.secret;
  return typeof secret === 'string' ? secret : null;
};
export const hasAuthenticator = (cipher: string | null) => secretOf(cipher) !== null;
export const passkeyOnlyCipher = () => box('mfa').seal({ passkey: randomUUID() });

/** Uses up a code: each authenticator step and each recovery code works once. */
async function consumeCode(userId: string, cipher: string, code: string): Promise<'code' | 'recovery' | null> {
  // Null when it was set up at another address of the portal, such as localhost, which has its own key.
  const opened = openCipher(cipher);
  const step = opened?.secret ? totpStep(opened.secret, code.replace(/\s/g, '')) : null;
  if (step !== null) {
    const [result] = await transaction([
      sql(
        'UPDATE platform_access SET last_totp_step = ? WHERE user_id = ? AND secret_cipher = ? AND last_totp_step < ?',
        [step, userId, cipher, step],
      ),
    ]);
    if (!result?.affectedRows) throw new AuthError('That code was already used. Wait for the next one.');
    return 'code';
  }
  const hash = hashRecoveryCode(code);
  const [result] = await transaction([
    sql(
      `UPDATE platform_access
          SET recovery_hashes = JSON_REMOVE(recovery_hashes, JSON_UNQUOTE(JSON_SEARCH(recovery_hashes, 'one', ?)))
        WHERE user_id = ? AND secret_cipher = ? AND JSON_SEARCH(recovery_hashes, 'one', ?) IS NOT NULL`,
      [hash, userId, cipher, hash],
    ),
  ]);
  if (result?.affectedRows) return 'recovery';
  if (!opened)
    throw new AuthError('Your sign-in was set up at another address of this portal. Use a recovery code here, or sign in there.');
  return null;
}

export async function finishSignIn(code: string): Promise<{ recoveryCodes: string[] }> {
  const pending = await readPending();
  if (!pending) throw new AuthError('Your sign-in timed out. Start again.');
  const forget = await reserveAttempt({
    key: `code:${pending.userId}`,
    actorId: pending.userId,
    stage: 'code',
    email: pending.email,
    accountLimit: 10,
  });
  let cipher = pending.secretCipher;
  let recoveryCodes: string[] = [];
  let action = 'platform.signin.succeeded';
  if (cipher) {
    const used = await consumeCode(pending.userId, cipher, code);
    if (!used) throw new AuthError('That code isn’t right. Check your authenticator and try again.');
    if (used === 'recovery') action = 'platform.mfa.recovery_used';
  } else {
    const secret = pending.enrollExpired ? null : secretOf(pending.pendingCipher);
    const step = secret ? totpStep(secret, code.replace(/\s/g, '')) : null;
    if (step === null) throw new AuthError('That code isn’t right. Check your authenticator and try again.');
    cipher = pending.pendingCipher!;
    recoveryCodes = newRecoveryCodes();
    action = 'platform.mfa.enrolled';
    const [result] = await transaction([
      sql(
        `UPDATE platform_access SET secret_cipher = pending_cipher, pending_cipher = NULL, recovery_hashes = ?,
                last_totp_step = ?, updated_at = UTC_TIMESTAMP(3)
          WHERE user_id = ? AND revoked_at IS NULL AND secret_cipher IS NULL AND pending_cipher = ?`,
        [JSON.stringify(recoveryCodes.map(hashRecoveryCode)), step, pending.userId, cipher],
      ),
    ]);
    if (!result?.affectedRows) throw new AuthError('This setup was replaced by a newer one. Start again.');
  }
  await openSession({ ...pending.row, secret_cipher: cipher }, forget(), action, { via: pending.via });
  return { recoveryCodes };
}

/** Signs in the person in `row`, once everything about them has been checked. */
export async function openSession(
  row: Row,
  forget: ReturnType<typeof sql>,
  action: string,
  details: Record<string, unknown>,
): Promise<void> {
  const userId = str(row.id);
  const { cookie, tokenHash } = newSessionToken(env().secret);
  const agent = ((await headers()).get('user-agent') ?? '').slice(0, 200);
  await transaction([
    forget,
    sql('DELETE FROM platform_console_sessions WHERE expires_at < UTC_TIMESTAMP(3)'),
    sql(
      `INSERT INTO platform_console_sessions (token_hash, user_id, credential_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))`,
      [
        tokenHash,
        userId,
        credentialHash(row),
        stamp(new Date(Date.now() + IDLE_MS)),
      ],
    ),
    eventStatement({
      actorId: userId,
      action,
      targetId: userId,
      details: { ip: await requestIp(), agent, ...details, session: tokenHash.slice(0, 16) },
    }),
  ]);
  await setCookie('session', cookie, ABSOLUTE_MS);
  await markFresh(tokenHash);
  await dropCookie('pending');
}

// ------------------------------------------- step-up for sensitive actions

export const markFresh = (tokenHash: string) =>
  setCookie('fresh', box('fresh').seal({ tokenHash, exp: Date.now() + FRESH_MS }), FRESH_MS, 'strict');

export async function isFresh(session: AdminSession): Promise<boolean> {
  const saved = box('fresh').open(await getCookie('fresh')) as { tokenHash?: string; exp?: number } | null;
  return saved?.tokenHash === session.tokenHash && (saved.exp ?? 0) > Date.now();
}

export async function stepUp(session: AdminSession, code: string): Promise<void> {
  const forget = await reserveAttempt({
    key: `code:${session.userId}`,
    actorId: session.userId,
    stage: 'code',
    email: session.email,
    accountLimit: 10,
  });
  const [[row]] = await read(
    sql('SELECT secret_cipher FROM platform_access WHERE user_id = ? AND revoked_at IS NULL', [session.userId]),
  );
  // Recovery codes are for getting back in, not for everyday confirmation.
  if (!row?.secret_cipher || !/^\d{6}$/.test(code) || !(await consumeCode(session.userId, str(row.secret_cipher), code)))
    throw new AuthError('That code isn’t right. Check your authenticator and try again.');
  await read(forget());
  await markFresh(session.tokenHash);
}

