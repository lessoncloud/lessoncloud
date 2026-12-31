import { randomUUID } from 'node:crypto';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { z } from 'zod';
import { contactTopics } from '../../../../lib/contact';
import type { ApiEnv } from '../../env';
import { parseBody } from '../../lib/http';
import type { ApiApp } from '../../lib/router';
import { createTurnstile } from '../../lib/turnstile';

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(100).regex(/^[^\r\n]+$/),
  email: z.string().trim().email().max(254),
  topic: z.enum(contactTopics),
  message: z.string().trim().min(10).max(3000),
  turnstileToken: z.string().max(2048).optional(),
}).strict();

export async function contactRoutes(app: ApiApp, { env }: { env: ApiEnv }) {
  const check = createTurnstile({
    secret: env.TURNSTILE_SECRET,
    hostnames: env.TURNSTILE_HOSTNAMES,
    publicOrigin: env.PUBLIC_WEB_ORIGIN,
    production: env.NODE_ENV === 'production',
  });
  app.post('/contact', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { name, email, topic, message, turnstileToken } = parseBody(contactSchema, request.body);
    await check.verify(turnstileToken, 'contact', request.ip);
    // Visitors supply a reply address, never a verified account identity.
    await gatewayQuery([{
      sql: `INSERT INTO feedback (id, feature, kind, page, message, answers, status, created_at)
            VALUES (?, 'contact', 'question', '/contact', ?, ?, 'new', UTC_TIMESTAMP(3))`,
      params: [randomUUID(), message, JSON.stringify({ name, email, topic })],
    }]);
    return reply.code(201).send({ received: true });
  });
}
