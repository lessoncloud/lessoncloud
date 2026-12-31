'use server';
import { z } from 'zod';
import { reportsReady, SHARE_ALLOWED, SHARE_TAKEN_DOWN } from '@lessoncloud/db/content-reports';
import { APPLIED, commit, read, sql, str, workspaceAudit } from './db';
import { isLive, resolveReports, SHARE_BLOCKED, SHARE_BLOCKED_FROM } from './reports';
import { Refused, run, type Result } from './run';

const id = z.string().uuid('That item no longer exists.');
const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500);
const withReason = z.object({ id, reason }).strict();

const tell = (userId: string, type: string, payload: Record<string, unknown>, eventId: string) =>
  sql(
    `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
     SELECT UUID(), u.tenant_id, u.id, ?, ?, UTC_TIMESTAMP(3) FROM users u WHERE u.id = ? AND ${APPLIED}`,
    [type, JSON.stringify(payload), userId, eventId],
  );

/** Turns off a simulation's or 3D model's public link and listing. Its author can't share it again until allowSharing. */
export async function takeDownSimulation(input: unknown): Promise<Result> {
  return run({ permission: 'content.moderate', sensitive: true, schema: withReason }, input, async (me, data) => {
    const [[item]] = await read(sql('SELECT title, owner_id, tenant_id FROM learning_sources WHERE id = ?', [data.id]));
    if (!item) throw new Refused('This is no longer shared.');
    const title = str(item.title);
    const reports = await reportsReady();
    const done = await commit(
      { actorId: me.userId, action: SHARE_TAKEN_DOWN, targetId: data.id, details: { title, reason: data.reason } },
      { from: 'learning_sources', where: `id = ? AND JSON_EXTRACT(metadata, '$.shareNonce') IS NOT NULL`, params: [data.id] },
      (event) => [
        sql(`UPDATE learning_sources SET metadata = JSON_REMOVE(metadata, '$.shareNonce', '$.listed') WHERE id = ? AND ${APPLIED}`, [data.id, event]),
        ...resolveReports(reports, { sql: '?', params: [data.id] }, 'removed', me.userId, event),
        workspaceAudit(event, {
          tenantId: str(item.tenant_id),
          action: 'simulation.sharing_stopped',
          entityType: 'learning-source',
          entityId: data.id,
          after: { reason: data.reason },
        }),
        tell(str(item.owner_id), 'simulation.taken_down', {
          title: `“${title}” is no longer public`,
          body: `The LessonCloud team turned off its public link and listing, and it can’t be shared again without their approval. You can still use it privately. Reason: ${data.reason}`,
        }, event),
      ],
    );
    if (!done) throw new Refused('This is no longer shared.');
    return { message: 'Taken down. Its author was notified.' };
  });
}

export async function allowSharing(input: unknown): Promise<Result> {
  return run({ permission: 'content.moderate', sensitive: true, schema: withReason }, input, async (me, data) => {
    const [[item]] = await read(sql('SELECT title, owner_id FROM learning_sources WHERE id = ?', [data.id]));
    const title = str(item?.title);
    const done =
      item &&
      (await commit(
        { actorId: me.userId, action: SHARE_ALLOWED, targetId: data.id, details: { title, reason: data.reason } },
        { from: SHARE_BLOCKED_FROM, where: `e.target_id = ? AND ${SHARE_BLOCKED}`, params: [data.id] },
        (event) => [
          tell(str(item.owner_id), 'simulation.publish_allowed', {
            title: `You can share “${title}” again`,
            body: 'The LessonCloud team reviewed it. It stays private until you share it.',
          }, event),
        ],
      ));
    if (!done) throw new Refused('This isn’t blocked.');
    return { message: 'The author can share it again, and was notified.' };
  });
}

/** Closes the open reports about an item without changing it. */
export async function dismissReports(input: unknown): Promise<Result> {
  return run({ permission: 'content.moderate', schema: withReason }, input, async (me, data) => {
    if (!(await reportsReady())) throw new Refused('Run migration 16 first.');
    const outcome = (await isLive(data.id)) ? 'dismissed' : 'gone';
    const done = await commit(
      { actorId: me.userId, action: 'platform.report.dismissed', targetId: data.id, details: { reason: data.reason } },
      { from: 'content_reports', where: `target_id = ? AND status = 'open'`, params: [data.id] },
      (event) => resolveReports(true, { sql: '?', params: [data.id] }, outcome, me.userId, event),
    );
    if (!done) throw new Refused('These reports are already closed.');
    return { message: 'Reports closed. Signed-in reporters were notified.' };
  });
}
