/** Aggregate current shared lesson releases. Private learner material never enters this report. */
import { withTenant } from '@lessoncloud/db';
import type { ApiApp } from '@/server/api/lib/router';
export async function analyticsRoutes(app: ApiApp) {
  app.get(
    '/analytics/cohort',
    { preHandler: app.requirePermission('audit:view') },
    async (request) => {
      const tenantId = request.principal!.tenantId;
      return withTenant(tenantId, async (db) => {
        const rows = await db.$queryRaw<
          { releaseId: string; sessions: bigint; sections: bigint; latest: Date }[]
        >`
        SELECT s.release_id AS releaseId, COUNT(*) AS sessions,
          CAST(SUM(CASE WHEN JSON_TYPE(JSON_EXTRACT(s.state,'$.completed'))='ARRAY' THEN JSON_LENGTH(s.state,'$.completed') ELSE 0 END) AS SIGNED) AS sections,
          MAX(s.updated_at) AS latest
        FROM lesson_studies s JOIN lesson_plan_releases r ON r.id=s.release_id
        WHERE s.tenant_id=${tenantId} AND r.tenant_id=${tenantId}
          AND r.reviewed=1 AND r.visibility IN ('institution','public')
        GROUP BY s.release_id ORDER BY MAX(s.updated_at) DESC`;
        const [publishedReleases, releases] = await Promise.all([
          db.lessonPlanRelease.count({
            where: { reviewed: true, visibility: { in: ['institution', 'public'] } },
          }),
          db.lessonPlanRelease.findMany({
            where: { id: { in: rows.slice(0, 50).map((r) => r.releaseId) } },
            select: { id: true, definition: true },
          }),
        ]);
        const titles = new Map(
          releases.map((r) => [
            r.id,
            (r.definition as { title?: string }).title ?? 'Shared lesson',
          ]),
        );
        return {
          generatedAt: new Date().toISOString(),
          totals: {
            publishedReleases,
            studySessions: rows.reduce((n, r) => n + Number(r.sessions), 0),
            completedSections: rows.reduce((n, r) => n + Number(r.sections), 0),
          },
          lessons: rows.slice(0, 50).map((r) => ({
            releaseId: r.releaseId,
            title: titles.get(r.releaseId) ?? 'Shared lesson',
            sessions: Number(r.sessions),
            completedSections: Number(r.sections),
            lastStudiedAt: r.latest.toISOString(),
          })),
        };
      });
    },
  );
}
