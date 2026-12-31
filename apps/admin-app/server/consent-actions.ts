'use server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CONSENT_EVENT, consentReady, mirrorStatus, RELATIONSHIPS, type Relationship } from '@lessoncloud/db/guardian-consent';
import { APPLIED, commit, read, sql, str } from './db';
import { sendTemplateEmail } from './mail';
import { Refused, run, type Result } from './run';

const id = z.string().uuid('That account no longer exists.');
const text = (min: number, message: string) => z.string().trim().min(min, message).max(500);

/** For consent that arrived another way, such as a signed form. Opens the account. Events never carry the parent's name or email. */
export async function recordConsent(input: unknown): Promise<Result> {
  const schema = z
    .object({
      id,
      name: z.string().trim().min(2, 'Enter the parent’s or guardian’s full name.').max(120),
      relationship: z.enum(Object.keys(RELATIONSHIPS) as [Relationship, ...Relationship[]]),
      email: z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid email address.').max(254)]).optional().default(''),
      note: text(10, 'Say how you checked it, in at least 10 characters.'),
    })
    .strict();
  return run({ permission: 'privacy.manage', sensitive: true, schema }, input, async (me, data) => {
    if (!(await consentReady())) throw new Refused('Run migration 19 first.');
    if (data.id === me.userId) throw new Refused('Another administrator must record this for your own account.');
    const [[person]] = await read(
      sql(`SELECT u.email, u.full_name, JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile, '$.guardianConsent')) AS consent FROM users u WHERE u.id = ? AND u.status = 'active'`, [data.id]),
    );
    if (!person) throw new Refused('This account isn’t active.');
    if (data.email && data.email === str(person.email).toLowerCase()) throw new Refused('That is the student’s own email. Enter the parent’s or guardian’s.');
    const done = await commit(
      { actorId: me.userId, action: CONSENT_EVENT.given, targetId: data.id, details: { route: 'team', relationship: data.relationship, note: data.note } },
      { from: 'users u', where: `u.id = ? AND u.status = 'active' AND NOT EXISTS (SELECT 1 FROM guardian_consents g WHERE g.user_id = u.id AND g.status = 'given')`, params: [data.id] },
      (event) => [
        // Any link sent before stops working: the record is now the team's.
        sql(
          `INSERT INTO guardian_consents (id, tenant_id, user_id, route, status, guardian_email, guardian_name, relationship, confirmed_by, note, requested_at, decided_at)
           SELECT ?, u.tenant_id, u.id, 'team', 'given', ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) FROM users u WHERE u.id = ? AND ${APPLIED}
           ON DUPLICATE KEY UPDATE route = 'team', status = 'given', guardian_email = VALUES(guardian_email), guardian_name = VALUES(guardian_name),
             relationship = VALUES(relationship), confirmed_by = VALUES(confirmed_by), note = VALUES(note), terms_version = NULL, decided_at = VALUES(decided_at),
             token_hash = NULL, token_expires_at = NULL`,
          [randomUUID(), data.email || null, data.name, data.relationship, me.userId, data.note, data.id, event],
        ),
        mirrorStatus(data.id, 'given', APPLIED, [event]),
      ],
    );
    if (!done) throw new Refused('Consent is already recorded for this student.');
    if (str(person.consent) && str(person.consent) !== 'given') {
      const told = await sendTemplateEmail('guardian_approved', { email: str(person.email), name: str(person.full_name) });
      return { message: told ? 'Recorded. The account is open and the student was emailed.' : 'Recorded. The account is open, but no email could be sent to the student.' };
    }
    return { message: 'Consent recorded.' };
  });
}

/** For a parent, guardian or school that writes to support instead of using the link. Closes the account at once. */
export async function withdrawConsent(input: unknown): Promise<Result> {
  const schema = z.object({ id, reason: text(5, 'Give a reason of at least 5 characters.') }).strict();
  return run({ permission: 'privacy.manage', sensitive: true, schema }, input, async (me, data) => {
    if (!(await consentReady())) throw new Refused('Run migration 19 first.');
    if (data.id === me.userId) throw new Refused('Another administrator must do this for your own account.');
    const done = await commit(
      { actorId: me.userId, action: CONSENT_EVENT.withdrawn, targetId: data.id, details: { route: 'team', reason: data.reason } },
      { from: 'guardian_consents', where: `user_id = ? AND status = 'given'`, params: [data.id] },
      (event) => [
        sql(`UPDATE guardian_consents SET status = 'withdrawn', decided_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND ${APPLIED}`, [data.id, event]),
        mirrorStatus(data.id, 'withdrawn', APPLIED, [event]),
      ],
    );
    if (!done) throw new Refused('There is no consent to withdraw for this student.');
    return { message: 'Withdrawn. The account is closed.' };
  });
}
