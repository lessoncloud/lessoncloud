'use server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { erasureBlocker, privacyReady, WAIT_DAYS } from '@lessoncloud/db/privacy';
import { dateOnly } from '@/lib/format';
import { PRIVACY_KINDS, type PrivacyKind } from '@/lib/privacy';
import { APPLIED, commit, read, sql, stamp, str } from './db';
import { sendTemplateEmail } from './mail';
import { accountsOf } from './privacy';
import { Refused, run, type Result } from './run';

/** Audit events name the request, never the person: they outlive the person's data. */
const id = z.string().uuid('That request no longer exists.');
const text = (max: number) => z.string().trim().max(max);

export async function logPrivacyRequest(input: unknown): Promise<Result<{ id: string }>> {
  const schema = z
    .object({
      email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254),
      kind: z.enum(Object.keys(PRIVACY_KINDS) as [PrivacyKind, ...PrivacyKind[]]),
      received: z.coerce.date({ message: 'Enter the date the request arrived.' }),
      details: text(4000).optional().default(''),
    })
    .strict();
  return run({ permission: 'privacy.manage', schema }, input, async (me, data) => {
    if (!(await privacyReady())) throw new Refused('Run migration 15 first.');
    const age = Date.now() - data.received.getTime();
    if (age < -86_400_000 || age > 366 * 86_400_000) throw new Refused('Enter a date in the last year.');
    const request = randomUUID();
    const done = await commit(
      { actorId: me.userId, action: 'platform.privacy.logged', targetId: request, details: { kind: data.kind } },
      {
        from: 'DUAL',
        where: `NOT EXISTS (SELECT 1 FROM privacy_requests WHERE email = ? AND kind = ? AND status IN ('open', 'scheduled', 'erasing'))`,
        params: [data.email, data.kind],
      },
      (event) => [
        sql(
          `INSERT INTO privacy_requests (id, kind, email, details, received_at, handled_by) SELECT ?, ?, ?, ?, ?, ? FROM DUAL WHERE ${APPLIED}`,
          [request, data.kind, data.email, data.details || null, stamp(new Date(Math.min(data.received.getTime(), Date.now()))), me.userId, event],
        ),
      ],
    );
    if (!done) throw new Refused('There is already an open request of this kind from this address.');
    return { message: 'Request logged.', data: { id: request } };
  });
}

/** Starts the wait before an account is erased. The web app's daily job does the erasing. */
export async function scheduleErasure(input: unknown): Promise<Result> {
  return run({ permission: 'privacy.manage', sensitive: true, schema: z.object({ id }).strict() }, input, async (me, data) => {
    const [[request], accounts] = [
      (await read(sql(`SELECT p.email, (SELECT u.full_name FROM users u WHERE u.email = p.email LIMIT 1) AS name FROM privacy_requests p WHERE p.id = ? AND p.kind = 'erasure' AND p.status = 'open'`, [data.id])))[0],
      await accountsOf(data.id),
    ];
    if (!request) throw new Refused('This request is no longer open.');
    if (accounts.includes(me.userId)) throw new Refused('Another administrator must close your own account.');
    const blocker = await erasureBlocker(accounts);
    if (blocker) throw new Refused(blocker);
    const when = new Date(Date.now() + WAIT_DAYS * 86_400_000);
    const done = await commit(
      { actorId: me.userId, action: 'platform.privacy.scheduled', targetId: data.id, details: { accounts: accounts.length, on: when.toISOString().slice(0, 10) } },
      { from: 'privacy_requests', where: `id = ? AND kind = 'erasure' AND status = 'open'`, params: [data.id] },
      (event) => [
        sql(
          `UPDATE privacy_requests SET status = 'scheduled', account_ids = ?, scheduled_for = ?, handled_by = ? WHERE id = ? AND ${APPLIED}`,
          [JSON.stringify(accounts), stamp(when), me.userId, data.id, event],
        ),
      ],
    );
    if (!done) throw new Refused('This request is no longer open.');
    const told = await sendTemplateEmail('privacy_closing', { email: str(request.email), name: str(request.name) || null }, { closingDate: dateOnly(when.toISOString()) });
    return { message: told ? 'Scheduled. The person was emailed.' : 'Scheduled, but no email could be sent. Write to the person yourself.' };
  });
}

export async function cancelErasure(input: unknown): Promise<Result> {
  const schema = z.object({ id, outcome: text(1000).min(5, 'Say why in at least 5 characters.') }).strict();
  return run({ permission: 'privacy.manage', sensitive: true, schema }, input, async (me, data) => {
    const [[request]] = await read(
      sql('SELECT p.email, (SELECT u.full_name FROM users u WHERE u.email = p.email LIMIT 1) AS name FROM privacy_requests p WHERE p.id = ?', [data.id]),
    );
    const done = await commit(
      { actorId: me.userId, action: 'platform.privacy.cancelled', targetId: data.id },
      { from: 'privacy_requests', where: `id = ? AND status = 'scheduled'`, params: [data.id] },
      (event) => [
        sql(
          `UPDATE privacy_requests SET status = 'cancelled', finished_at = UTC_TIMESTAMP(3), handled_by = ?, outcome = ? WHERE id = ? AND status = 'scheduled' AND ${APPLIED}`,
          [me.userId, data.outcome, data.id, event],
        ),
      ],
    );
    if (!done) throw new Refused('Too late to cancel: the account is being closed or is already closed.');
    const told = await sendTemplateEmail('privacy_kept_open', { email: str(request?.email), name: str(request?.name) || null });
    return { message: told ? 'Cancelled. The person was emailed.' : 'Cancelled, but no email could be sent. Write to the person yourself.' };
  });
}

/** For requests answered by writing to the person. */
export async function closePrivacyRequest(input: unknown): Promise<Result> {
  const schema = z
    .object({ id, status: z.enum(['done', 'declined']), outcome: text(1000).min(5, 'Say what you did in at least 5 characters.') })
    .strict();
  return run({ permission: 'privacy.manage', schema }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.privacy.closed', targetId: data.id, details: { result: data.status } },
      { from: 'privacy_requests', where: `id = ? AND status = 'open'`, params: [data.id] },
      (event) => [
        sql(
          `UPDATE privacy_requests SET status = ?, finished_at = UTC_TIMESTAMP(3), handled_by = ?, outcome = ? WHERE id = ? AND ${APPLIED}`,
          [data.status, me.userId, data.outcome, data.id, event],
        ),
      ],
    );
    if (!done) throw new Refused('This request is no longer open.');
    return { message: 'Request closed.' };
  });
}

/** Confirms who is asking before a person's data is downloaded (app/api/privacy/export). */
export async function preparePrivacyExport(): Promise<Result> {
  return run({ permission: 'privacy.manage', sensitive: true, schema: z.undefined(), refresh: false }, undefined, async () => undefined);
}
