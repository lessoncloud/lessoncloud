import { codePattern, countCampaign } from '../../lib/campaign';
import { activityReady } from '@lessoncloud/db/activity';
import { gatewayQuery, type GatewayStatement } from '@lessoncloud/db/db-gateway';
import { z } from 'zod';
import { dimensions } from '../../../../lib/acquisition';
import { events } from '../../../../lib/activity';
import { ForbiddenError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import type { ApiApp } from '../../lib/router';

export const batch = z.object({
  account: z.string().uuid(),
  visit: z.string().uuid(),
  seconds: z.number().int().min(0).max(60),
  events: z.array(z.enum(events)).max(20),
}).strict();

export const landingBody = z.object({
  campaign: z.string().regex(codePattern).optional(),
  page: z.enum(dimensions.page), source: z.enum(dimensions.source), channel: z.enum(dimensions.channel),
  device: z.enum(dimensions.device), browser: z.enum(dimensions.browser),
}).strict();

export async function activityRoutes(app: ApiApp) {
  app.post('/activity/landing', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    if (req.headers['sec-fetch-site'] === 'cross-site') throw new ForbiddenError();
    if (req.headers.dnt === '1' || req.headers['sec-gpc'] === '1') return reply.code(204).send();
    const { campaign, ...data } = parseBody(landingBody, req.body);
    const names = Object.entries(data).map(([key,value]) => 'public:' + key + ':' + value);
    if (await activityReady()) await gatewayQuery([{
      sql: `INSERT INTO activity_daily_stats (day,event_name,total) VALUES
            ${names.map(() => '(UTC_DATE(),?,1)').join(',')}
            ON DUPLICATE KEY UPDATE total = total + 1`,
      params: names,
    }]);
    if (campaign) await countCampaign(campaign, 'visit');
    return reply.code(204).send();
  });

  app.post('/activity', {
    preHandler: app.authenticate, config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    const p = req.principal!;
    const input = parseBody(batch, req.body);
    if (input.account !== p.userId || p.authMethod !== 'jwt' || p.readOnly || p.consent ||
        p.roles.includes('Learner') || !p.permissions.includes('learning:manage')) throw new ForbiddenError();
    if (await activityReady()) {
      const writes: GatewayStatement[] = [{
        sql: `INSERT INTO activity_sessions (user_id,visit_id,started_at,last_seen,active_seconds)
              VALUES (?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),?)
              ON DUPLICATE KEY UPDATE active_seconds = active_seconds +
                LEAST(?,GREATEST(0,TIMESTAMPDIFF(SECOND,last_seen,UTC_TIMESTAMP(3)))), last_seen = UTC_TIMESTAMP(3)`,
        params: [p.userId,input.visit,input.seconds,input.seconds],
      }];
      if (input.events.length) writes.push({
        sql: `INSERT INTO activity_events (id,user_id,event_name,created_at) VALUES
              ${input.events.map(() => '(UUID(),?,?,UTC_TIMESTAMP(3))').join(',')}`,
        params: input.events.flatMap((name) => [p.userId,name]),
      });
      await gatewayQuery(writes, { transaction: true });
    }
    return reply.code(204).send();
  });
}
