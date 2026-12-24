import { recordAudit, withTenant } from '@lessoncloud/db';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';

/** Feedback from the top bar, kept in the workspace's audit trail where admins can read it. */
const feedback = z
  .object({
    mood: z.enum(['love', 'ok', 'problem', 'idea']).default('ok'),
    message: z.string().trim().min(3).max(2000),
    page: z.string().max(300).optional(),
  })
  .strict();

export async function feedbackRoutes(app: ApiApp): Promise<void> {
  app.post(
    '/feedback',
    { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request) => {
      const p = request.principal!;
      const input = feedback.parse(request.body);
      const saved = await withTenant(p.tenantId, () =>
        recordAudit({
          action: 'feedback.submitted',
          entityType: 'feedback',
          actorId: p.userId,
          afterState: { mood: input.mood, message: input.message, page: input.page ?? null },
          requestId: request.id,
        }),
      );
      return { id: saved.id };
    },
  );
}
