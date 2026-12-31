/**
 * Reports about public content, for the admin portal's Reports page.
 *
 *   POST /api/v1/content-reports                          report a public lesson or a shared simulation or model
 *   GET  /api/v1/learning/public-simulations/:id/open     opens a listed simulation by id (admin portal's View)
 *
 * Nobody needs an account to report. A signed-in reporter hears the outcome; anyone else can leave an email.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { reportsReady, saveReport } from '@lessoncloud/db/content-reports';
import { NEEDS_DETAILS, REPORT_REASONS, type ReportReason } from '@lessoncloud/db/report-reasons';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import { AppError, NotFoundError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import { publicSimulation } from '../../lib/public-simulations';
import { alertTeam } from '../../lib/team-alerts';
import { sharedModel } from '../learning-agent/model-shares';
import { isScene } from '../learning-agent/scenes';

const body = z
  .object({
    target: z.union([
      z.object({ lesson: z.string().uuid() }).strict(),
      z.object({ code: z.string().max(200) }).strict(),
    ]),
    reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]]),
    details: z.string().trim().max(2000).default(''),
    email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]).default(''),
  })
  .strict()
  .refine((r) => !NEEDS_DETAILS.includes(r.reason) || r.details.length >= 10, {
    path: ['details'],
    message: 'Tell us a little more, in at least 10 characters.',
  });

export async function reportRoutes(app: ApiApp, { env }: { env: ApiEnv }) {
  app.post(
    '/content-reports',
    { preHandler: app.optionalAuth, bodyLimit: 16_384, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (request) => {
      const input = parseBody(body, request.body);
      const person = request.principal;
      if (!(await reportsReady()))
        // `expose`: the text of a 5xx error is otherwise hidden from the person.
        throw new AppError('Reports can’t be sent here yet. Write to support@lessoncloud.app instead.', {
          statusCode: 503,
          code: 'REPORTS_UNAVAILABLE',
          expose: true,
        });
      const target = 'lesson' in input.target ? await lesson(input.target.lesson) : await shared(input.target.code);
      const isNew = await saveReport({
        ...target,
        id: randomUUID(),
        reason: input.reason,
        details: input.details || null,
        reporterId: person?.userId ?? null,
        reporterEmail: person ? null : input.email || null,
        reporterKey: createHmac('sha256', env.JWT_REFRESH_SECRET)
          .update(`content-report:${person ? person.userId : `ip:${request.ip}`}`)
          .digest('hex'),
      });
      if (isNew) after(() => alertTeam('content_reported'));
      // The same answer either way, so nobody learns whether something was reported before.
      return { received: true };
    },
  );

  async function lesson(id: string) {
    const [r] = await gatewayQuery([
      {
        sql: `SELECT p.title, r.owner_id FROM public_lesson_entries p JOIN lesson_plan_releases r ON r.id = p.id WHERE p.id = ?`,
        params: [id],
      },
    ]);
    const [title, ownerId] = (r?.rows?.[0] ?? []) as string[];
    if (!ownerId) throw new NotFoundError('Public lesson');
    return { type: 'lesson' as const, targetId: id, ownerId, title: title!, link: `/learn/lessons/${id}` };
  }
  async function shared(code: string) {
    const model = await sharedModel(env, code);
    return {
      type: isScene(model) ? ('simulation' as const) : ('model' as const),
      targetId: model.id,
      ownerId: model.ownerId,
      title: model.title,
      link: `/learn/models/${encodeURIComponent(code)}`,
    };
  }

  app.get('/learning/public-simulations/:id/open', async (request, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const found = await publicSimulation(env.JWT_REFRESH_SECRET, id);
    if (!found) throw new NotFoundError('Public simulation');
    return reply.header('Cache-Control', 'no-store').redirect(`/learn/models/${encodeURIComponent(found.code)}`);
  });
}
