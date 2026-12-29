/**
 * What happens around publishing a lesson: links students can open (credits: lib/lesson-refill.ts),
 * and what the author sees afterwards (who opened, studied and finished it).
 */
import { appOrigin, processEmailEnv, sendTemplateEmail } from '../../lib/emails';
import { createHmac, randomUUID } from 'node:crypto';
import { recordAudit, withTenant, type TenantClient } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import { digest } from './service';

/**
 * A link's secret is derived from its id with a server key, so the author can see the same link
 * again later. Only its hash is stored, as before; older random links still open but can't be re-shown.
 */
const shareSecret = (key: string, shareId: string) =>
  createHmac('sha256', key).update(`lesson-share:${shareId}`).digest('hex').slice(0, 48);
const shareCode = (tenantId: string, shareId: string, secret: string) =>
  `${tenantId}.${shareId}.${secret}`;

export async function createLessonShare(p: AuthPrincipal, releaseId: string, key: string) {
  const id = randomUUID(),
    secret = shareSecret(key, id);
  await withTenant(p.tenantId, async (db) => {
    await db.lessonShare.create({
      data: { id, tenantId: p.tenantId, ownerId: p.userId, releaseId, tokenHash: digest(secret) },
    });
    await recordAudit(
      { action: 'lesson.shared', entityType: 'lesson-release', entityId: releaseId, actorId: p.userId },
      db,
    );
  });
  return { shareId: id, code: shareCode(p.tenantId, id, secret) };
}

/** Active links on a release, with the code for every link that can be shown again. */
export async function lessonShares(p: AuthPrincipal, releaseId: string, key: string) {
  const rows = await withTenant(p.tenantId, (db) =>
    db.lessonShare.findMany({
      where: { releaseId, ownerId: p.userId },
      select: { id: true, tokenHash: true, revokedAt: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
  );
  return rows.map(({ tokenHash, ...row }) => {
    const secret = shareSecret(key, row.id);
    return {
      ...row,
      code: !row.revokedAt && digest(secret) === tokenHash ? shareCode(p.tenantId, row.id, secret) : null,
    };
  });
}

/** The release's showable link, creating one when it has none. */
export async function ensureLessonShare(p: AuthPrincipal, releaseId: string, key: string) {
  const live = (await lessonShares(p, releaseId, key)).find((s) => s.code);
  return live ? { shareId: live.id, code: live.code! } : createLessonShare(p, releaseId, key);
}

/** How many people opened, studied and finished any published version of the lesson. */
export async function lessonImpact(p: AuthPrincipal, planId: string) {
  return withTenant(p.tenantId, async (db) => {
    // Raw SQL bypasses the tenant filter: every row is scoped to this author's lesson.
    const [studies] = await db.$queryRaw<{ learners: bigint; finished: bigint | null }[]>`
      SELECT COUNT(*) AS learners,
        SUM(JSON_LENGTH(s.state, '$.completed') >= JSON_LENGTH(r.definition, '$.sections')) AS finished
      FROM lesson_studies s JOIN lesson_plan_releases r ON r.id = s.release_id
      WHERE r.plan_id = ${planId} AND r.tenant_id = ${p.tenantId} AND r.owner_id = ${p.userId}
        AND r.reviewed = 1 AND s.owner_id <> r.owner_id`;
    // Learners keep their grant in their own workspace, so this counts across workspaces.
    const [opened] = await db.$queryRaw<{ opened: bigint }[]>`
      SELECT COUNT(DISTINCT g.owner_id) AS opened
      FROM lesson_grants g JOIN lesson_plan_releases r ON r.id = g.release_id
      WHERE r.plan_id = ${planId} AND r.tenant_id = ${p.tenantId} AND r.owner_id = ${p.userId}
        AND g.owner_id <> r.owner_id`;
    const learners = Number(studies?.learners ?? 0);
    return {
      opened: Math.max(Number(opened?.opened ?? 0), learners),
      learners,
      finished: Number(studies?.finished ?? 0),
    };
  });
}

/** Tells the author when the first learner finishes one of their lessons. */
export async function noteFirstCompletion(
  db: TenantClient,
  release: { tenantId: string; ownerId: string; planId: string; definition: unknown },
  learnerId: string,
) {
  if (learnerId === release.ownerId) return;
  const [earlier] = await db.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*) AS n FROM lesson_studies s JOIN lesson_plan_releases r ON r.id = s.release_id
    WHERE r.plan_id = ${release.planId} AND r.tenant_id = ${release.tenantId}
      AND s.owner_id <> r.owner_id AND s.owner_id <> ${learnerId}
      AND JSON_LENGTH(s.state, '$.completed') >= JSON_LENGTH(r.definition, '$.sections')`;
  if (Number(earlier?.n ?? 0) > 0) return;
  const [notified] = await db.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*) AS n FROM notifications
    WHERE tenant_id = ${release.tenantId} AND user_id = ${release.ownerId}
      AND type = 'lesson.first_completion'
      AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$.planId')) = ${release.planId}`;
  if (Number(notified?.n ?? 0) > 0) return;
  const title = (release.definition as { title?: string }).title ?? 'your lesson';
  await db.notification.create({
    data: {
      tenantId: release.tenantId,
      userId: release.ownerId,
      type: 'lesson.first_completion',
      payload: {
        planId: release.planId,
        title: `A learner finished “${title}”`,
        body: 'Your first learner completed every section. See who studied it in Review & share.',
        href: `/workspace/drafts/${release.planId}`,
      },
    },
  });
  await sendTemplateEmail(processEmailEnv(), 'lesson_first_completion', { userId: release.ownerId }, {
    lessonTitle: title,
    lessonUrl: `${appOrigin(processEmailEnv())}/workspace/drafts/${release.planId}`,
  });
}
