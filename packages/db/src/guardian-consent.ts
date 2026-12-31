/**
 * Consent for students under 18 (`guardian_consents`, migration 19).
 *
 * A student aged 13 to 17 can sign up, but the account stays closed until a parent or guardian agrees
 * through an emailed link. A school confirms consent itself when it invites a student.
 *
 * `users.learning_profile.guardianConsent` repeats the status, so the sign-in check can refuse a closed
 * account without another query; it is always written together with the record. Each decision is also a
 * `platform_events` row without names or addresses: that is the lasting proof, also after erasure.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { gatewayQuery, rowsToObjects, type GatewayParam, type GatewayStatement } from './db-gateway';

export const LINK_DAYS = 30;
/** Emails to a parent or guardian for one account, so a sign-up can't be used to pester someone. */
export const MAX_EMAILS = 5;
export const RESEND_SECONDS = 60;

export const RELATIONSHIPS = { mother: 'Mother', father: 'Father', guardian: 'Legal guardian' } as const;
export type Relationship = keyof typeof RELATIONSHIPS;
export type ConsentStatus = 'waiting' | 'given' | 'refused' | 'withdrawn';
export type ConsentRoute = 'guardian' | 'school' | 'team';

/** Actions of a parent, guardian or school. The actor is the student's or inviter's own account. */
export const CONSENT_EVENT = {
  given: 'platform.consent.given',
  refused: 'platform.consent.refused',
  withdrawn: 'platform.consent.withdrawn',
} as const;

const sql = (text: string, params: GatewayParam[] = []): GatewayStatement => ({ sql: text, params });
export const hashConsentToken = (token: string) => createHash('sha256').update(`guardian-consent:${token}`).digest('hex');

let ready = false;
/** False until migration 19 has been run. */
export async function consentReady(): Promise<boolean> {
  if (ready) return true;
  const [r] = await gatewayQuery([
    sql(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'guardian_consents'`),
  ]);
  return (ready = Number(r?.rows?.[0]?.[0] ?? 0) === 1);
}

/** Repeats the status in the profile. `where` limits it to the change that was just made. */
export const mirrorStatus = (userId: string, status: ConsentStatus, where: string, params: GatewayParam[]) =>
  sql(`UPDATE users SET learning_profile = JSON_SET(COALESCE(learning_profile, JSON_OBJECT()), '$.guardianConsent', ?) WHERE id = ? AND ${where}`, [
    status,
    userId,
    ...params,
  ]);

export type NewLink =
  | { ok: true; token: string; guardianEmail: string }
  | { ok: false; why: 'too_soon' | 'too_many' | 'no_email' | 'not_waiting' };

/**
 * Makes a new link for the parent or guardian, replacing the earlier one, and counts the email.
 * Without `guardianEmail` the address given before is used.
 */
export async function newConsentLink(user: { id: string; tenantId: string }, guardianEmail: string | null, termsVersion: string): Promise<NewLink> {
  const token = randomBytes(32).toString('base64url');
  const [, changed, now] = await gatewayQuery(
    [
      sql(
        `INSERT IGNORE INTO guardian_consents (id, tenant_id, user_id, route, status, guardian_email, terms_version, requested_at)
         SELECT ?, u.tenant_id, u.id, 'guardian', 'waiting', ?, ?, UTC_TIMESTAMP(3) FROM users u
          WHERE u.id = ? AND u.tenant_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile, '$.guardianConsent')) = 'waiting'`,
        [randomUUID(), guardianEmail, termsVersion, user.id, user.tenantId],
      ),
      sql(
        `UPDATE guardian_consents SET guardian_email = COALESCE(?, guardian_email), token_hash = ?, terms_version = ?,
            token_expires_at = UTC_TIMESTAMP(3) + INTERVAL ${LINK_DAYS} DAY, emails_sent = emails_sent + 1, last_email_at = UTC_TIMESTAMP(3)
          WHERE user_id = ? AND route = 'guardian' AND status = 'waiting' AND COALESCE(?, guardian_email) IS NOT NULL AND emails_sent < ${MAX_EMAILS}
            AND (last_email_at IS NULL OR last_email_at < UTC_TIMESTAMP(3) - INTERVAL ${RESEND_SECONDS} SECOND)`,
        [guardianEmail, hashConsentToken(token), termsVersion, user.id, guardianEmail],
      ),
      sql('SELECT status, guardian_email, emails_sent FROM guardian_consents WHERE user_id = ?', [user.id]),
    ],
    { transaction: true },
  );
  const row = rowsToObjects<{ status: string; guardian_email: string | null; emails_sent: number }>(now!)[0];
  if (changed?.affectedRows) return { ok: true, token, guardianEmail: row!.guardian_email! };
  if (!row || row.status !== 'waiting') return { ok: false, why: 'not_waiting' };
  if (!row.guardian_email && !guardianEmail) return { ok: false, why: 'no_email' };
  return { ok: false, why: Number(row.emails_sent) >= MAX_EMAILS ? 'too_many' : 'too_soon' };
}

/** What the waiting student sees. */
export async function myConsent(userId: string) {
  const [r] = await gatewayQuery([sql('SELECT status, guardian_email, emails_sent FROM guardian_consents WHERE user_id = ?', [userId])]);
  const row = rowsToObjects<{ status: ConsentStatus; guardian_email: string | null; emails_sent: number }>(r!)[0];
  return row ? { status: row.status, guardianEmail: row.guardian_email, emailsLeft: Math.max(0, MAX_EMAILS - Number(row.emails_sent)) } : null;
}

export interface ConsentRequest {
  id: string;
  userId: string;
  studentName: string;
  studentEmail: string;
  status: ConsentStatus;
  guardianName: string | null;
  guardianEmail: string;
  decidedAt: string | null;
}

/** The request a link belongs to. An unanswered link stops working after LINK_DAYS; an answered one keeps working, to withdraw. */
export async function consentByToken(token: string): Promise<ConsentRequest | null> {
  const [r] = await gatewayQuery([
    sql(
      `SELECT g.id, g.user_id AS userId, u.full_name AS studentName, u.email AS studentEmail, g.status, g.guardian_name AS guardianName,
              g.guardian_email AS guardianEmail, g.decided_at AS decidedAt
         FROM guardian_consents g JOIN users u ON u.id = g.user_id AND u.status = 'active'
        WHERE g.token_hash = ? AND g.route = 'guardian' AND (g.status <> 'waiting' OR g.token_expires_at > UTC_TIMESTAMP(3))`,
      [hashConsentToken(token)],
    ),
  ]);
  return rowsToObjects<ConsentRequest & Record<string, string | null>>(r!)[0] ?? null;
}

/** Which statuses each answer may follow. A parent who said no, or withdrew, can still say yes later. */
const FROM: Record<'given' | 'refused' | 'withdrawn', readonly ConsentStatus[]> = {
  given: ['waiting', 'refused', 'withdrawn'],
  refused: ['waiting'],
  withdrawn: ['given'],
};

/** Records the parent's or guardian's answer, opens or closes the account, and writes the proof, all or nothing. */
export async function decideConsent(
  request: { id: string; userId: string },
  token: string,
  answer: { status: 'given'; name: string; relationship: Relationship } | { status: 'refused' | 'withdrawn' },
  termsVersion: string,
): Promise<boolean> {
  const event = randomUUID();
  const applied = 'EXISTS (SELECT 1 FROM platform_events applied WHERE applied.id = ?)';
  const given = answer.status === 'given' ? answer : null;
  const from = FROM[answer.status];
  const [first] = await gatewayQuery(
    [
      sql(
        `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at)
         SELECT ?, g.user_id, ?, g.user_id, ?, UTC_TIMESTAMP(3) FROM guardian_consents g
          WHERE g.id = ? AND g.token_hash = ? AND g.status IN (${from.map(() => '?').join(', ')}) LIMIT 1`,
        [
          event,
          CONSENT_EVENT[answer.status],
          JSON.stringify({ route: 'guardian', consentId: request.id, ...(given ? { relationship: given.relationship, termsVersion } : {}) }),
          request.id,
          hashConsentToken(token),
          ...from,
        ],
      ),
      given
        ? sql(
            `UPDATE guardian_consents SET status = 'given', guardian_name = ?, relationship = ?, terms_version = ?, decided_at = UTC_TIMESTAMP(3) WHERE id = ? AND ${applied}`,
            [given.name, given.relationship, termsVersion, request.id, event],
          )
        : sql(`UPDATE guardian_consents SET status = ?, decided_at = UTC_TIMESTAMP(3) WHERE id = ? AND ${applied}`, [answer.status, request.id, event]),
      mirrorStatus(request.userId, answer.status, applied, [event]),
    ],
    { transaction: true },
  );
  return (first?.affectedRows ?? 0) > 0;
}

/** Records that a school confirmed consent when it invited a student. */
export async function schoolConfirmed(invite: { id: string; tenantId: string; invitedBy: string }, termsVersion: string): Promise<void> {
  const id = randomUUID();
  await gatewayQuery(
    [
      // Confirmations of invitations that were cancelled or replaced.
      sql(
        `DELETE FROM guardian_consents WHERE tenant_id = ? AND user_id IS NULL AND invite_id IS NOT NULL AND invite_id NOT IN (SELECT i.id FROM invites i WHERE i.tenant_id = ?)`,
        [invite.tenantId, invite.tenantId],
      ),
      sql(
        `INSERT INTO guardian_consents (id, tenant_id, invite_id, route, status, confirmed_by, terms_version, requested_at, decided_at)
         VALUES (?, ?, ?, 'school', 'given', ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [id, invite.tenantId, invite.id, invite.invitedBy, termsVersion],
      ),
      sql(`INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`, [
        randomUUID(),
        invite.invitedBy,
        CONSENT_EVENT.given,
        invite.id,
        JSON.stringify({ route: 'school', consentId: id, termsVersion }),
      ]),
    ],
    { transaction: true },
  );
}

/** Ties a school's confirmation to the account once the student accepts the invitation. */
export async function schoolStudentJoined(inviteId: string, userId: string): Promise<void> {
  const mine = 'EXISTS (SELECT 1 FROM guardian_consents s WHERE s.invite_id = ?)';
  await gatewayQuery(
    [
      // Someone who left and was invited again: the new confirmation replaces the old one.
      sql(`DELETE FROM guardian_consents WHERE user_id = ? AND NOT (invite_id <=> ?) AND id IN (SELECT id FROM (SELECT g.id FROM guardian_consents g WHERE ${mine}) k)`, [userId, inviteId, inviteId]),
      sql('UPDATE guardian_consents SET user_id = ? WHERE invite_id = ?', [userId, inviteId]),
      mirrorStatus(userId, 'given', mine, [inviteId]),
    ],
    { transaction: true },
  );
}
