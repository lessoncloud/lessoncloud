'use server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { approvalsReady } from '@lessoncloud/db/admin-approvals';
import { schedulingReady } from '@lessoncloud/db/announcements';
import { dateTime } from '@/lib/format';
import { changes, requestApproval } from './approvals';
import { APPLIED, commit, eventStatement, sql, transaction } from './db';
import { AUDIENCES, type Audience } from './queries';
import { Refused, run, type Result } from './run';

const YEAR = 366 * 86_400_000;

export async function scheduleAnnouncement(input: unknown): Promise<Result> {
  const schema = z
    .object({
      title: z.string().trim().min(3, 'Write a title of at least 3 characters.').max(120),
      body: z.string().trim().min(5, 'Write a message of at least 5 characters.').max(1000),
      audience: z.enum(Object.keys(AUDIENCES) as [Audience, ...Audience[]]),
      sendAt: z.string().datetime('Choose a date and time.'),
    })
    .strict();
  return run({ permission: 'announcements.manage', sensitive: true, schema }, input, async (me, data) => {
    if (!(await schedulingReady())) throw new Refused('Run database migration 22 to schedule announcements.');
    const wait = Date.parse(data.sendAt) - Date.now();
    if (wait <= 0) throw new Refused('Choose a time in the future.');
    if (wait > YEAR) throw new Refused('Choose a time within a year.');
    if (data.audience === 'everyone' && (await approvalsReady()))
      return { message: await requestApproval(me, { action: 'announcement', subject: 'everyone', payload: data, reason: null }) };
    const id = randomUUID();
    const event = randomUUID();
    await transaction([
      eventStatement({ actorId: me.userId, action: 'platform.announcement.scheduled', targetId: id, details: data }, event),
      changes.announcement(id, data, event, { createdBy: me.userId, approvedBy: null }),
    ]);
    return { message: `Scheduled for ${dateTime(data.sendAt)}.` };
  });
}

export async function cancelScheduled(input: unknown): Promise<Result> {
  return run({ permission: 'announcements.manage', sensitive: true, schema: z.object({ id: z.string().uuid() }).strict() }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.announcement.unscheduled', targetId: data.id },
      { from: 'scheduled_announcements s', where: "s.id = ? AND s.status = 'scheduled'", params: [data.id] },
      (event) => [sql(`UPDATE scheduled_announcements SET status = 'cancelled', closed_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'scheduled' AND ${APPLIED}`, [data.id, event])],
    );
    if (!done) throw new Refused('It was already sent or cancelled. Reload the page.');
    return { message: 'Cancelled. It won’t be sent.' };
  });
}
