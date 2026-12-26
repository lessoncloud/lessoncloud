import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export function base32(bytes: Uint8Array): string {
  let bits = 0,
    value = 0,
    out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function fromBase32(text: string): Buffer {
  const bytes: number[] = [];
  let bits = 0,
    value = 0;
  for (const char of text) {
    const digit = ALPHABET.indexOf(char);
    if (digit < 0) throw new Error('Invalid authenticator secret');
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(bytes);
}

export const newTotpSecret = () => base32(randomBytes(20));

/** RFC 6238: SHA-1, 6 digits, 30-second steps. */
export function totp(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const offset = mac[19]! & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** The time step a code belongs to (one step of clock drift either way), or null. */
export function totpStep(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const step = Math.floor(now / 30_000);
  let found: number | null = null;
  for (const candidate of [step - 1, step, step + 1]) {
    if (candidate >= 0 && timingSafeEqual(Buffer.from(totp(secret, candidate)), Buffer.from(code)))
      found = candidate;
  }
  return found;
}

/** Ten one-use codes, 80 bits each, written as four groups of four. */
export function newRecoveryCodes(): string[] {
  return Array.from({ length: 10 }, () => base32(randomBytes(10)).match(/.{4}/g)!.join('-'));
}
export const normalizeRecoveryCode = (code: string) => code.toUpperCase().replace(/[^A-Z2-7]/g, '');
export const hashRecoveryCode = (code: string) => digest(normalizeRecoveryCode(code));

/** AES-256-GCM with a separate key per purpose, so one sealed value cannot stand in for another. */
export function sealer(secret: string, purpose: string) {
  const key = createHmac('sha256', secret).update(`lessoncloud-admin:${purpose}`).digest();
  return {
    seal(value: unknown): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
    },
    open(value: string | null | undefined): unknown {
      if (!value || value.length > 4096) return null;
      try {
        const bytes = Buffer.from(value, 'base64url');
        const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12), {
          authTagLength: 16,
        });
        decipher.setAuthTag(bytes.subarray(12, 28));
        return JSON.parse(
          Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'),
        );
      } catch {
        return null;
      }
    },
  };
}

/**
 * A session cookie is `<token>.<mac>`. The MAC lets a forged cookie be refused without a database
 * query; the token itself is only valid while its hash is in `platform_console_sessions`.
 */
const macOf = (secret: string, token: string) =>
  createHmac('sha256', secret).update(`lessoncloud-admin:session:${token}`).digest('hex');

export function newSessionToken(secret: string): { cookie: string; tokenHash: string } {
  const token = randomBytes(32).toString('hex');
  return { cookie: `${token}.${macOf(secret, token)}`, tokenHash: digest(token) };
}

export function readSessionToken(secret: string, cookie: string | undefined): string | null {
  const match = /^([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(cookie ?? '');
  if (!match) return null;
  const expected = macOf(secret, match[1]!);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(match[2]!)) ? digest(match[1]!) : null;
}
