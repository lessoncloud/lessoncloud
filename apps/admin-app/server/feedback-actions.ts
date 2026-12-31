'use server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { feedbackCasesReady } from '@lessoncloud/db/feedback-cases';
import type { GatewayStatement } from '@lessoncloud/db/db-gateway';
import { APPLIED, commit, json, read, sql, str } from './db';
import { sendTemplateEmail } from './mail';
import { UNRESOLVED } from './queries';
import { Refused, run, type Result } from './run';

const id = z.string().uuid('That item no longer exists.');
const onlyId = z.object({ id }).strict();
const IS_FEEDBACK = `f.id = ? AND f.action = 'feedback.submitted'`;

async function needsTables() {
  if (!(await feedbackCasesReady())) throw new Refused('Run migration 20 first.');
}

/** What is written stays in `feedback_messages`; the audit log only says that it was written. */
const message = (feedbackId: string, kind: 'reply' | 'note', authorId: string, body: string, eventId: string): GatewayStatement =>
  sql(
    `INSERT INTO feedback_messages (id, feedback_id, kind, author_id, body, created_at) SELECT ?, ?, ?, ?, ?, UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}`,
    [randomUUID(), feedbackId, kind, authorId, body, eventId],
  );

export async function resolveFeedback(input: unknown): Promise<Result> {
  return run({ permission: 'feedback.manage', schema: onlyId }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.feedback.resolved', targetId: data.id },
      { from: 'audit_logs f', where: `${IS_FEEDBACK} AND ${UNRESOLVED}`, params: [data.id] },
      () => [],
    );
    if (!done) throw new Refused('This feedback was already resolved.');
    return { message: 'Marked as resolved.' };
  });
}

/** Sets who looks after it and how urgent it is. */
export async function assignFeedback(input: unknown): Promise<Result> {
  const schema = z.object({ id, owner: id.or(z.literal('')), priority: z.enum(['high', 'normal', 'low']) }).strict();
  return run({ permission: 'feedback.manage', schema }, input, async (me, data) => {
    await needsTables();
    const owner = data.owner || null;
    const done = await commit(
      { actorId: me.userId, action: 'platform.feedback.assigned', targetId: data.id, details: { ownerId: owner, priority: data.priority } },
      {
        from: 'audit_logs f',
        where: `${IS_FEEDBACK} AND (? IS NULL OR EXISTS (SELECT 1 FROM platform_access a JOIN users u ON u.id = a.user_id WHERE a.user_id = ? AND a.revoked_at IS NULL AND u.status = 'active'))`,
        params: [data.id, owner, owner],
      },
      (event) => [
        sql(
          `INSERT INTO feedback_cases (feedback_id, owner_id, priority, updated_at) SELECT ?, ?, ?, UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}
             ON DUPLICATE KEY UPDATE owner_id = ?, priority = ?, updated_at = UTC_TIMESTAMP(3)`,
          [data.id, owner, data.priority, event, owner, data.priority],
        ),
      ],
    );
    if (!done) throw new Refused('That person is no longer on the admin team. Choose someone else.');
    return { message: 'Saved.' };
  });
}

/** Seen only in this portal. */
export async function addFeedbackNote(input: unknown): Promise<Result> {
  const schema = z.object({ id, body: z.string().trim().min(2, 'Write a note first.').max(2000) }).strict();
  return run({ permission: 'feedback.manage', schema }, input, async (me, data) => {
    await needsTables();
    const done = await commit(
      { actorId: me.userId, action: 'platform.feedback.noted', targetId: data.id },
      { from: 'audit_logs f', where: IS_FEEDBACK, params: [data.id] },
      (event) => [message(data.id, 'note', me.userId, data.body, event)],
    );
    if (!done) throw new Refused('This feedback no longer exists.');
    return { message: 'Note added.' };
  });
}

/** Answers the person in their notifications and by email. Whoever answers first looks after it. */
export async function replyToFeedback(input: unknown): Promise<Result> {
  const schema = z
    .object({ id, body: z.string().trim().min(5, 'Write a reply of at least 5 characters.').max(2000), after: z.enum(['resolve', 'keep']) })
    .strict();
  return run({ permission: 'feedback.manage', sensitive: true, schema }, input, async (me, data) => {
    await needsTables();
    const [[row]] = await read(sql(`SELECT f.actor_id, f.after_state FROM audit_logs f WHERE ${IS_FEEDBACK}`, [data.id]));
    const personId = str(row?.actor_id);
    const done = await commit(
      { actorId: me.userId, action: 'platform.feedback.replied', targetId: data.id },
      { from: 'audit_logs f JOIN users u ON u.id = f.actor_id', where: `${IS_FEEDBACK} AND u.status = 'active'`, params: [data.id] },
      (event) => [
        message(data.id, 'reply', me.userId, data.body, event),
        sql(
          `INSERT IGNORE INTO feedback_cases (feedback_id, owner_id, updated_at) SELECT ?, ?, UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}`,
          [data.id, me.userId, event],
        ),
        sql(
          `UPDATE feedback_cases SET owner_id = ?, updated_at = UTC_TIMESTAMP(3) WHERE feedback_id = ? AND ${APPLIED}
             AND (owner_id IS NULL OR owner_id NOT IN (SELECT a.user_id FROM platform_access a WHERE a.revoked_at IS NULL))`,
          [me.userId, data.id, event],
        ),
        sql(
          `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
           SELECT UUID(), u.tenant_id, u.id, 'platform.message', ?, UTC_TIMESTAMP(3) FROM users u WHERE u.id = ? AND ${APPLIED}`,
          [JSON.stringify({ title: 'A reply to your feedback', body: data.body }), personId, event],
        ),
        ...(data.after === 'resolve'
          ? [
              sql(
                `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at)
                 SELECT ?, ?, 'platform.feedback.resolved', f.id, '{}', UTC_TIMESTAMP(3) FROM audit_logs f WHERE ${IS_FEEDBACK} AND ${UNRESOLVED} AND ${APPLIED}`,
                [randomUUID(), me.userId, data.id, event],
              ),
            ]
          : []),
      ],
    );
    if (!done) throw new Refused('This person’s account is closed or suspended, so they can’t receive a reply.');
    const said = json(row?.after_state).message;
    const emailed = await sendTemplateEmail('feedback_reply', { userId: personId }, { reply: data.body, feedback: typeof said === 'string' ? said : '' });
    return { message: emailed ? 'Reply sent, in LessonCloud and by email.' : 'Reply sent to their LessonCloud notifications.' };
  });
}
