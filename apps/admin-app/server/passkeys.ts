import 'server-only';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { headers } from 'next/headers';
import { z } from 'zod';
import { digest, hashRecoveryCode, newRecoveryCodes } from '@/lib/crypto';
import { device } from '@/lib/device';
import {
  AuthError,
  box,
  dropCookie,
  getCookie,
  hasAuthenticator,
  markFresh,
  openSession,
  passkeyOnlyCipher,
  readPending,
  requestIp,
  reserveAttempt,
  setCookie,
  type AdminSession,
} from './auth';
import { APPLIED, commit, iso, isoOf, json, num, read, sql, str, transaction, type Row } from './db';
import { env } from './env';

/**
 * Passkeys (WebAuthn). One is enough to sign in: it proves the device is there, and the device
 * checks the fingerprint, face or PIN (`userVerification: 'required'`). The browser ties each one
 * to this portal's own address, so a look-alike site cannot use it.
 *
 * A passkey belongs to the setup it was added under (`access_hash`), so resetting someone's second
 * step or removing their access also ends their passkeys. It also belongs to one address (`site`):
 * localhost and the live portal can share a database, but never a passkey.
 */
const CHALLENGE_MS = 5 * 60_000;
const LIMIT = 10;
const UNKNOWN = 'That passkey isn’t registered for an administrator account here.';
const TIMED_OUT = 'That took too long. Try again.';

type Purpose = 'signin' | 'confirm' | 'setup' | 'add';

export const passkeyAnswer = z
  .object({
    id: z.string().min(1).max(1400),
    rawId: z.string().min(1).max(1400),
    type: z.literal('public-key'),
    response: z.record(z.unknown()),
  })
  .passthrough();
export type PasskeyAnswer = z.infer<typeof passkeyAnswer>;

/** False until database migrations 02 and 14 have been run; the portal then works without passkeys. */
let known: { ready: boolean; until: number } | undefined;
export async function passkeysReady(): Promise<boolean> {
  if (known && known.until > Date.now()) return known.ready;
  const [[row]] = await read(
    sql(
      "SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'platform_passkeys' AND column_name = 'site'",
    ),
  );
  const ready = num(row?.n) === 1;
  known = { ready, until: ready ? Infinity : Date.now() + 60_000 };
  return ready;
}
async function needReady() {
  if (!(await passkeysReady())) throw new AuthError('Passkeys aren’t switched on for this database yet.');
}

const site = () => ({ origin: env().origin, id: new URL(env().origin).hostname });
const transportsOf = (row: Row) => {
  const list = json(row.transports).list;
  return (Array.isArray(list) ? list : []) as AuthenticatorTransportFuture[];
};

// ---------------------------------------------------------------- challenges

async function keepChallenge(challenge: string, purpose: Purpose, userId?: string) {
  const issued = Date.now();
  await setCookie(
    'passkey',
    box('passkey').seal({ challenge, purpose, userId, issued }),
    CHALLENGE_MS,
    'strict',
  );
}

async function takeChallenge(purpose: Purpose) {
  const saved = box('passkey').open(await getCookie('passkey')) as {
    challenge?: string;
    purpose?: string;
    userId?: string;
    issued?: number;
  } | null;
  await dropCookie('passkey');
  if (!saved?.challenge || saved.purpose !== purpose || (saved.issued ?? 0) + CHALLENGE_MS < Date.now())
    throw new AuthError(TIMED_OUT);
  return { challenge: saved.challenge, userId: saved.userId, issued: saved.issued! };
}

// ----------------------------------------------------------- using a passkey

/** Someone's passkeys that work at this address. */
async function passkeysOf(userId: string): Promise<Row[]> {
  if (!(await passkeysReady())) return [];
  const [rows] = await read(
    sql(
      `SELECT p.id, p.credential_id, p.transports, p.name, p.backed_up, p.created_at, p.last_used_at, p.access_hash, a.secret_cipher
         FROM platform_passkeys p JOIN platform_access a ON a.user_id = p.user_id
        WHERE p.user_id = ? AND p.site = ? AND a.revoked_at IS NULL ORDER BY p.created_at`,
      [userId, site().id],
    ),
  );
  return rows.filter((row) => row.secret_cipher && row.access_hash === digest(str(row.secret_cipher)));
}

async function askForPasskey(purpose: Purpose, userId?: string) {
  await needReady();
  const mine = userId ? await passkeysOf(userId) : [];
  if (userId && !mine.length) throw new AuthError('You have no passkey here yet.');
  const options = await generateAuthenticationOptions({
    rpID: site().id,
    userVerification: 'required',
    timeout: CHALLENGE_MS,
    // Left out before we know who it is: the browser then offers the passkeys it has for this site.
    ...(userId
      ? { allowCredentials: mine.map((row) => ({ id: str(row.credential_id), transports: transportsOf(row) })) }
      : {}),
  });
  await keepChallenge(options.challenge, purpose, userId);
  return options;
}

/** Checks a signed challenge and uses it up. Returns the person the passkey belongs to. */
async function checkPasskey(purpose: Purpose, answer: PasskeyAnswer): Promise<Row> {
  await needReady();
  const { challenge, userId, issued } = await takeChallenge(purpose);
  const id = digest(answer.id);
  const [[row]] = await read(
    sql(
      `SELECT p.credential_id, p.public_key, p.counter, p.transports, p.access_hash,
              u.id, u.email, u.password_hash, u.google_id, a.secret_cipher
         FROM platform_passkeys p JOIN platform_access a ON a.user_id = p.user_id
         JOIN users u ON u.id = a.user_id JOIN tenants t ON t.id = u.tenant_id
        WHERE p.id = ? AND a.revoked_at IS NULL AND a.secret_cipher IS NOT NULL
          AND u.status = 'active' AND t.status = 'active'`,
      [id],
    ),
  );
  if (!row || row.access_hash !== digest(str(row.secret_cipher)) || (userId && row.id !== userId))
    throw new AuthError(UNKNOWN);
  const result = await verifyAuthenticationResponse({
    response: answer as unknown as AuthenticationResponseJSON,
    expectedChallenge: challenge,
    expectedOrigin: site().origin,
    expectedRPID: site().id,
    requireUserVerification: true,
    credential: {
      id: str(row.credential_id),
      publicKey: new Uint8Array(Buffer.from(str(row.public_key), 'base64url')),
      counter: num(row.counter),
      transports: transportsOf(row),
    },
  }).catch(() => null);
  if (!result?.verified) throw new AuthError('That passkey couldn’t be checked. Try again.');
  const [used] = await transaction([
    sql(
      `UPDATE platform_passkeys SET counter = ?, last_challenge_ms = ?, last_used_at = UTC_TIMESTAMP(3)
        WHERE id = ? AND last_challenge_ms < ?`,
      [result.authenticationInfo.newCounter, issued, id, issued],
    ),
  ]);
  if (!used?.affectedRows) throw new AuthError('That passkey answer was already used. Try again.');
  return row;
}

/** Before a password: any administrator's passkey. After one: only that person's. */
export async function startPasskeySignIn() {
  const pending = await readPending();
  return askForPasskey('signin', pending?.secretCipher ? pending.userId : undefined);
}

export async function finishPasskeySignIn(answer: PasskeyAnswer): Promise<void> {
  const forget = await reserveAttempt({ key: `passkey:${await requestIp()}`, stage: 'passkey', accountLimit: 30 });
  const person = await checkPasskey('signin', answer);
  await openSession(person, forget(), 'platform.signin.succeeded', { via: 'passkey' });
}

export async function confirmMethods(me: { userId: string }) {
  const [passkeys, [[row]]] = await Promise.all([
    passkeysOf(me.userId),
    read(sql('SELECT secret_cipher FROM platform_access WHERE user_id = ?', [me.userId])),
  ]);
  return { passkey: passkeys.length > 0, authenticator: hasAuthenticator(str(row?.secret_cipher)) };
}

export const startPasskeyStepUp = (me: AdminSession) => askForPasskey('confirm', me.userId);

export async function finishPasskeyStepUp(me: AdminSession, answer: PasskeyAnswer): Promise<void> {
  const person = await checkPasskey('confirm', answer);
  if (person.id !== me.userId) throw new AuthError(UNKNOWN);
  await markFresh(me.tokenHash);
}

// ---------------------------------------------------------- adding a passkey

async function askForNewPasskey(purpose: Purpose, person: { userId: string; email: string; name: string }) {
  await needReady();
  const mine = await passkeysOf(person.userId);
  if (mine.length >= LIMIT) throw new AuthError(`You can have up to ${LIMIT} passkeys. Remove one first.`);
  const options = await generateRegistrationOptions({
    rpName: 'LessonCloud Admin',
    rpID: site().id,
    userName: person.email,
    // Never empty: Windows then leaves the field out of what it sends to a phone (the QR code way),
    // and phones asked without it ended with "There was a problem saving your passkey".
    userDisplayName: person.name.trim() || person.email,
    // The authenticator stores this, so it is a hash, not the account id.
    userID: new Uint8Array(Buffer.from(digest(`passkey:${person.userId}`), 'hex')),
    attestationType: 'none',
    timeout: CHALLENGE_MS,
    excludeCredentials: mine.map((row) => ({ id: str(row.credential_id), transports: transportsOf(row) })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  await keepChallenge(options.challenge, purpose, person.userId);
  return options;
}

/** Checks a new passkey. Returns the statement that stores it, which does so only while `cipher` is current. */
async function checkNewPasskey(purpose: Purpose, userId: string, answer: PasskeyAnswer) {
  await needReady();
  const saved = await takeChallenge(purpose);
  if (saved.userId !== userId) throw new AuthError(TIMED_OUT);
  const result = await verifyRegistrationResponse({
    response: answer as unknown as RegistrationResponseJSON,
    expectedChallenge: saved.challenge,
    expectedOrigin: site().origin,
    expectedRPID: site().id,
    requireUserVerification: true,
  }).catch(() => null);
  if (!result?.verified) throw new AuthError('That passkey couldn’t be checked. Try again.');
  const { credential, credentialBackedUp } = result.registrationInfo;
  const name = device((await headers()).get('user-agent')).slice(0, 80);
  return {
    name,
    store: (cipher: string, when = '1 = 1', params: string[] = []) =>
      sql(
        `INSERT INTO platform_passkeys (id, user_id, access_hash, site, credential_id, public_key, counter, transports, name, backed_up, last_challenge_ms, created_at)
         SELECT ?, a.user_id, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3) FROM platform_access a
          WHERE a.user_id = ? AND a.secret_cipher = ? AND a.revoked_at IS NULL AND ${when}`,
        [
          digest(credential.id),
          digest(cipher),
          site().id,
          credential.id,
          Buffer.from(credential.publicKey).toString('base64url'),
          credential.counter,
          JSON.stringify({ list: credential.transports ?? [] }),
          name,
          credentialBackedUp ? 1 : 0,
          saved.issued,
          userId,
          cipher,
          ...params,
        ],
      ),
  };
}

const pendingSetup = async () => {
  const pending = await readPending();
  if (!pending) throw new AuthError('Your sign-in timed out. Start again.');
  if (pending.secretCipher) throw new AuthError('Your access is already set up.');
  if (pending.enrollExpired)
    throw new AuthError('This access was never set up in time. Ask an administrator to renew it.');
  return pending;
};

/** First sign-in: a passkey instead of an authenticator app. */
export async function startPasskeySetup() {
  return askForNewPasskey('setup', await pendingSetup());
}

export async function finishPasskeySetup(answer: PasskeyAnswer): Promise<{ recoveryCodes: string[] }> {
  const pending = await pendingSetup();
  const forget = await reserveAttempt({
    key: `code:${pending.userId}`,
    actorId: pending.userId,
    stage: 'passkey',
    email: pending.email,
    accountLimit: 10,
  });
  const passkey = await checkNewPasskey('setup', pending.userId, answer);
  const cipher = passkeyOnlyCipher();
  const recoveryCodes = newRecoveryCodes();
  const [, stored] = await transaction([
    sql(
      `UPDATE platform_access SET secret_cipher = ?, pending_cipher = NULL, recovery_hashes = ?, updated_at = UTC_TIMESTAMP(3)
        WHERE user_id = ? AND revoked_at IS NULL AND secret_cipher IS NULL`,
      [cipher, JSON.stringify(recoveryCodes.map(hashRecoveryCode)), pending.userId],
    ),
    passkey.store(cipher),
    // Left over from before a reset. They stopped working then.
    sql('DELETE FROM platform_passkeys WHERE user_id = ? AND access_hash <> ?', [pending.userId, digest(cipher)]),
  ]);
  if (!stored?.affectedRows) throw new AuthError('This setup was replaced by a newer one. Start again.');
  await openSession({ ...pending.row, secret_cipher: cipher }, forget(), 'platform.mfa.enrolled', { via: 'passkey' });
  return { recoveryCodes };
}

/** Another passkey, for someone who is signed in. */
export const startAdd = (me: AdminSession) => askForNewPasskey('add', me);

export async function finishAdd(me: AdminSession, answer: PasskeyAnswer): Promise<void> {
  const passkey = await checkNewPasskey('add', me.userId, answer);
  const [[row]] = await read(
    sql('SELECT secret_cipher FROM platform_access WHERE user_id = ? AND revoked_at IS NULL', [me.userId]),
  );
  const cipher = str(row?.secret_cipher);
  const done = await commit(
    { actorId: me.userId, action: 'platform.passkey.added', targetId: me.userId, details: { name: passkey.name } },
    {
      from: 'platform_access a',
      where: `a.user_id = ? AND a.secret_cipher = ? AND a.revoked_at IS NULL
        AND (SELECT COUNT(*) FROM platform_passkeys p WHERE p.user_id = a.user_id AND p.access_hash = ? AND p.site = ?) < ${LIMIT}`,
      params: [me.userId, cipher, digest(cipher), site().id],
    },
    (event) => [passkey.store(cipher, APPLIED, [event])],
  );
  if (!done) throw new AuthError('The passkey wasn’t added. Sign in again, then try once more.');
}

// ----------------------------------------------------------------- my access

export async function deletePasskey(me: AdminSession, id: string): Promise<void> {
  await needReady();
  const [[row]] = await read(
    sql('SELECT secret_cipher FROM platform_access WHERE user_id = ? AND revoked_at IS NULL', [me.userId]),
  );
  const cipher = str(row?.secret_cipher);
  const done = await commit(
    { actorId: me.userId, action: 'platform.passkey.removed', targetId: me.userId },
    {
      from: 'platform_passkeys k',
      // Without an authenticator app, the last passkey stays: nothing else could confirm changes.
      where: `k.id = ? AND k.user_id = ? AND (SELECT COUNT(*) FROM platform_passkeys p WHERE p.user_id = ? AND p.access_hash = ? AND p.site = ?) > ?`,
      params: [id, me.userId, me.userId, digest(cipher), site().id, hasAuthenticator(cipher) ? 0 : 1],
    },
    (event) => [
      sql(`DELETE FROM platform_passkeys WHERE id = ? AND user_id = ? AND ${APPLIED}`, [id, me.userId, event]),
      // It may be gone because a device was lost, so nothing it opened stays open.
      sql(`DELETE FROM platform_console_sessions WHERE user_id = ? AND token_hash <> ? AND ${APPLIED}`, [me.userId, me.tokenHash, event]),
    ],
  );
  if (!done) throw new AuthError('This is your only way to sign in, or it was already removed. Add another passkey first.');
}

/** Null while passkeys are not switched on for this database. */
export async function myPasskeys(userId: string) {
  if (!(await passkeysReady())) return null;
  return (await passkeysOf(userId)).map((row) => ({
    id: str(row.id),
    name: str(row.name),
    synced: num(row.backed_up) === 1,
    createdAt: isoOf(row.created_at),
    lastUsedAt: iso(row.last_used_at),
  }));
}
