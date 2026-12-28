/**
 * Publishing reminders.
 *
 *   GET /api/v1/notifications/preferences          the signed-in user's reminder setting
 *   PUT /api/v1/notifications/preferences          turn reminders on or off
 *   GET /api/v1/internal/publish-reminders         daily job (Vercel Cron, Bearer CRON_SECRET)
 *
 * The job finds lessons created 1–7 days ago that were never published, and reminds each author
 * once per lesson: in the notification centre and, when email is configured, by one email. An
 * author gets at most one reminder a week, and none when they have turned reminders off.
 */
// The same daily job also releases Publish & Refill credits whose holding period ended.
import { timingSafeEqual } from 'node:crypto';
import { withTenant } from '@lessoncloud/db';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { ForbiddenError, NotFoundError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import { createMailer } from '../../lib/mail';
import { releaseDueRefills } from '../../lib/lesson-refill';
import { pioneerUpkeep } from '../pioneers/routes';
import { sweepAbandonedTasks } from '../learning-hub/tasks';

const BATCH = 40;
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function publishReminderRoutes(app: ApiApp, { env }: { env: ApiEnv }) {
  const auth = { preHandler: app.authenticate };

  app.get('/notifications/preferences', auth, async (request, reply) => {
    const p = request.principal!;
    if (p.authMethod !== 'jwt') throw new ForbiddenError();
    reply.header('Cache-Control', 'private, no-store');
    const [row] = await withTenant(p.tenantId, (db) =>
      db.$queryRaw<{ off: string | null }[]>`
        SELECT JSON_UNQUOTE(JSON_EXTRACT(r.notifications, '$.publishReminders')) AS off
        FROM users u LEFT JOIN user_preferences r ON r.user_id = u.id
        WHERE u.id = ${p.userId} AND u.tenant_id = ${p.tenantId}`,
    );
    return { publishReminders: row?.off !== 'false' };
  });

  app.put('/notifications/preferences', auth, async (request, reply) => {
    const p = request.principal!;
    if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
    const { publishReminders } = parseBody(
      z.object({ publishReminders: z.boolean() }).strict(),
      request.body,
    );
    const value = publishReminders ? 'true' : 'false';
    await withTenant(p.tenantId, (db) => db.$executeRaw`
      INSERT INTO user_preferences (user_id, notifications)
      SELECT u.id, JSON_OBJECT('publishReminders', CAST(${value} AS JSON))
      FROM users u WHERE u.id = ${p.userId} AND u.tenant_id = ${p.tenantId} AND u.status = 'active'
      ON DUPLICATE KEY UPDATE notifications = JSON_SET(
        COALESCE(user_preferences.notifications, JSON_OBJECT()),
        '$.publishReminders', CAST(${value} AS JSON))`);
    reply.header('Cache-Control', 'private, no-store');
    return { publishReminders };
  });

  app.get('/internal/publish-reminders', async (request, reply) => {
    const secret = env.CRON_SECRET;
    const given = Buffer.from(String(request.headers.authorization ?? ''));
    const wanted = Buffer.from(`Bearer ${secret ?? ''}`);
    // Without a configured secret the job does not exist.
    if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted))
      throw new NotFoundError('Route');
    reply.header('Cache-Control', 'no-store');
    // Publish & Refill: give back credits for lessons whose holding period ended.
    const refillsReleased = await releaseDueRefills().catch((e: Error) => {
      console.warn('[credits] daily refill release failed', e.message);
      return 0;
    });
    // Background tasks whose worker vanished: close them and refund every failed task.
    const tasks = await sweepAbandonedTasks().catch((e: Error) => {
      console.warn('[credits] task sweep failed', e.message);
      return null;
    });
    // Pioneers: end free Plus that ran out, flag and remove inactive members.
    const pioneers = await pioneerUpkeep().catch((e: Error) => {
      console.warn('[pioneers] daily upkeep failed', e.message);
      return null;
    });

    // Cross-workspace by design: this job runs for the platform, not for one signed-in user.
    const [found] = await gatewayQuery([
      {
        sql: `SELECT l.id, l.title, l.tenant_id, u.id, u.email, u.full_name,
            JSON_UNQUOTE(JSON_EXTRACT(COALESCE(up.regional_settings, JSON_EXTRACT(u.learning_profile, '$.regionalSettings')), '$.language')),
            JSON_UNQUOTE(JSON_EXTRACT(COALESCE(up.regional_settings, JSON_EXTRACT(u.learning_profile, '$.regionalSettings')), '$.region'))
          FROM lesson_plans l
          JOIN users u ON u.id = l.owner_id AND u.tenant_id = l.tenant_id AND u.status = 'active'
          LEFT JOIN user_preferences up ON up.user_id = u.id
          WHERE l.created_at BETWEEN UTC_TIMESTAMP() - INTERVAL 7 DAY AND UTC_TIMESTAMP() - INTERVAL 1 DAY
            AND NOT EXISTS (SELECT 1 FROM lesson_plan_releases r WHERE r.plan_id = l.id AND r.reviewed = 1)
            AND IFNULL(JSON_UNQUOTE(JSON_EXTRACT(up.notifications, '$.publishReminders')), 'true') <> 'false'
            AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = u.id
              AND n.type = 'lesson.publish_reminder'
              AND (n.created_at > UTC_TIMESTAMP() - INTERVAL 7 DAY
                OR JSON_UNQUOTE(JSON_EXTRACT(n.payload, '$.planId')) = l.id))
          ORDER BY l.created_at ASC
          LIMIT ${BATCH * 3}`,
      },
    ]);
    const seen = new Set<string>();
    const due = (found?.rows ?? [])
      .map((r) => {
        const [planId, title, tenantId, userId, email, name] = r as string[];
        return { planId: planId!, title: title!, tenantId: tenantId!, userId: userId!, email, name };
      })
      .filter((r) => !seen.has(r.userId) && seen.add(r.userId))
      .slice(0, BATCH);

    const mailer = createMailer(env);
    const origin = env.PUBLIC_WEB_ORIGIN.replace(/\/$/, '');
    let emailed = 0;
    for (const lesson of due) {
      const href = `/workspace/drafts/${lesson.planId}?publish=1`;
      // The notification is also the record that this lesson was reminded about.
      await withTenant(lesson.tenantId, (db) =>
        db.notification.create({
          data: {
            tenantId: lesson.tenantId,
            userId: lesson.userId,
            type: 'lesson.publish_reminder',
            payload: {
              planId: lesson.planId,
              title: `“${lesson.title}” is ready to publish`,
              body: 'Publish it to Discover so anyone can open it, and get back the credits it used.',
              href,
            },
          },
        }),
      );
      if (!mailer.configured || !lesson.email) continue;
      const link = `${origin}${href}`;
      const settings = `${origin}/workspace/notifications`;
      const hello = lesson.name ? `Hi ${lesson.name.split(' ')[0]},` : 'Hi,';
      try {
        await mailer.send({
          to: lesson.email,
          subject: `Your lesson “${lesson.title}” is ready to publish`,
          text: `${hello}\n\nYour lesson “${lesson.title}” is saved as a draft. Publish it to Discover so students and other teachers can open it, and get back the credits it used to build.\n\nPublish now: ${link}\n\nDon't want these reminders? Turn them off in Notifications: ${settings}\n`,
          html: `<p>${escapeHtml(hello)}</p>
<p>Your lesson <strong>${escapeHtml(lesson.title)}</strong> is saved as a draft. Publish it to Discover so students and other teachers can open it, and get back the credits it used to build.</p>
<p><a href="${escapeHtml(link)}">Publish your lesson</a></p>
<p style="color:#667085;font-size:13px">Don't want these reminders? <a href="${escapeHtml(settings)}">Turn them off in Notifications</a>.</p>`,
        });
        emailed++;
      } catch (e) {
        console.warn('[publish-reminders] email failed', lesson.planId, (e as Error).message);
      }
    }
    return { reminded: due.length, emailed, refillsReleased, pioneers, tasks };
  });
}
