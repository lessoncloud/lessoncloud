/**
 * One-time email codes: signup verification, password reset and password change.
 *
 * Six digits, valid for ten minutes, five wrong guesses per code, one live code per email and
 * purpose. Only an HMAC of the code is stored, keyed by a server secret, so a database read alone
 * cannot recover a code. A code is consumed by a conditional update, so two requests racing with
 * the same code cannot both succeed.
 */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { withPlatform } from '@lessoncloud/db';
import { ConflictError, RateLimitError, ValidationError } from '../../lib/errors';
import type { Mailer } from '../../lib/mail';

export type EmailCodePurpose = 'signup' | 'password_reset' | 'password_change';

const TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const RESEND_AFTER_MS = 60_000;
const MAX_PER_HOUR = 5;

const COPY: Record<EmailCodePurpose, { subject: string; lead: string }> = {
  signup: {
    subject: 'Your LessonCloud verification code',
    lead: 'Use this code to finish creating your LessonCloud account.',
  },
  password_reset: {
    subject: 'Your LessonCloud password reset code',
    lead: 'Use this code to reset your LessonCloud password.',
  },
  password_change: {
    subject: 'Your LessonCloud password change code',
    lead: 'Use this code to change your LessonCloud password.',
  },
};

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function createEmailCodes(options: { secret: string; mailer: Mailer }) {
  const key = createHmac('sha256', options.secret).update('lessoncloud:email-code:v1').digest();
  const hash = (email: string, purpose: EmailCodePurpose, code: string) =>
    createHmac('sha256', key).update(`${purpose}\n${email}\n${code}`).digest('hex');

  /** Creates a code, replaces any earlier one and emails it. */
  async function send(email: string, purpose: EmailCodePurpose): Promise<void> {
    const now = Date.now();
    const recent = await withPlatform((db) =>
      db.emailCode.findMany({
        where: { email, purpose, createdAt: { gt: new Date(now - 3_600_000) } },
        select: { createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
    );
    const last = recent[0]?.createdAt.getTime();
    if (last && now - last < RESEND_AFTER_MS)
      throw new RateLimitError(Math.ceil((RESEND_AFTER_MS - (now - last)) / 1000));
    if (recent.length >= MAX_PER_HOUR) {
      const oldest = recent[recent.length - 1]!.createdAt.getTime();
      throw new RateLimitError(Math.ceil((oldest + 3_600_000 - now) / 1000));
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await withPlatform(async (db) => {
      await db.emailCode.updateMany({
        where: { email, purpose, consumedAt: null },
        data: { consumedAt: new Date(now) },
      });
      await db.emailCode.create({
        data: {
          email,
          purpose,
          codeHash: hash(email, purpose, code),
          expiresAt: new Date(now + TTL_MS),
        },
      });
      // Codes older than a day serve no purpose; keep the table small.
      await db.emailCode.deleteMany({ where: { createdAt: { lt: new Date(now - 86_400_000) } } });
    });

    const copy = COPY[purpose];
    await options.mailer.send({
      to: email,
      subject: copy.subject,
      text: `${copy.lead}\n\n${code}\n\nThe code expires in 10 minutes. If you did not ask for it, you can ignore this email.`,
      html: `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1a1a2e">
<p style="font-size:18px;font-weight:600;margin:0 0 16px">LessonCloud</p>
<p style="margin:0 0 16px">${escape(copy.lead)}</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:0 0 16px">${code}</p>
<p style="color:#555;margin:0">The code expires in 10 minutes. If you did not ask for it, you can ignore this email.</p>
</div>`,
    });
  }

  /** Checks and consumes a code. Throws on a wrong, expired or used code. */
  async function consume(email: string, purpose: EmailCodePurpose, code: string): Promise<void> {
    const invalid = () =>
      new ValidationError('That code is wrong or has expired. Request a new one.', {
        code: 'EMAIL_CODE_INVALID',
      });
    if (!/^\d{6}$/.test(code)) throw invalid();
    const row = await withPlatform((db) =>
      db.emailCode.findFirst({
        where: { email, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
      }),
    );
    if (!row) throw invalid();
    if (row.attempts >= MAX_ATTEMPTS)
      throw new ConflictError('Too many wrong codes. Request a new one.', 'EMAIL_CODE_LOCKED');
    const expected = Buffer.from(row.codeHash, 'hex');
    const actual = Buffer.from(hash(email, purpose, code), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      await withPlatform((db) =>
        db.emailCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } }),
      );
      throw invalid();
    }
    const claimed = await withPlatform((db) =>
      db.emailCode.updateMany({
        where: { id: row.id, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
    );
    if (claimed.count !== 1) throw invalid();
  }

  return { enabled: options.mailer.configured, send, consume };
}

export type EmailCodes = ReturnType<typeof createEmailCodes>;
