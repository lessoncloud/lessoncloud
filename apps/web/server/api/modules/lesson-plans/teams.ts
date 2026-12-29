import { createHash, randomBytes } from 'node:crypto';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { z } from 'zod';
import type { ApiApp } from '../../lib/router';
import { ConflictError, ForbiddenError } from '../../lib/errors';
import { parseBody } from '../../lib/http';
import type { TeamList } from '../../../../lib/teaching-teams';

const name = z.string().trim().min(1).max(100);
const id = z.string().uuid();
const edit = z.object({ owner: id, revision: z.number().int().positive() });
const change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), name }),
  z.object({ action: z.literal('invite') }),
  z.object({
    action: z.literal('join'),
    code: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{40}$/),
  }),
  z.object({ action: z.literal('remove'), owner: id, member: id }),
  edit.extend({
    action: z.literal('save'),
    title: name,
    notes: z.string().trim().min(1).max(4000),
    index: z.number().int().min(0).max(99).optional(),
  }),
]);

const hash = (code: string) => createHash('sha256').update(code).digest('hex');
const path = (id: string) => `$."${id}"`;
const host = `JOIN subscriptions s ON s.user_id=t.owner_id AND s.plan_code='pro' AND s.status='active'
  JOIN users h ON h.id=t.owner_id AND h.status='active'`;
const membership = "(t.owner_id=? OR JSON_CONTAINS_PATH(t.members,'one',?))";

async function ready() {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT COUNT(*) FROM information_schema.tables
    WHERE table_schema=DATABASE() AND table_name='teaching_teams'`,
    },
  ]);
  return Number(r?.rows?.[0]?.[0]) === 1;
}

export function teamRoutes(app: ApiApp) {
  const auth = { preHandler: app.authenticate };
  app.get('/learning/teams', auth, async (req, reply): Promise<TeamList> => {
    reply.header('Cache-Control', 'no-store');
    const p = req.principal!;
    if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
    if (!(await ready())) return { ready: false, canHost: false, teams: [] };
    const [account, rows] = await gatewayQuery([
      {
        sql: `SELECT s.plan_code FROM subscriptions s JOIN users u ON u.id=s.user_id
        WHERE u.id=? AND u.tenant_id=? AND u.status='active' AND s.status='active'`,
        params: [p.userId, p.tenantId],
      },
      {
        sql: `SELECT t.owner_id,t.name,t.revision,CAST(t.members AS CHAR),CAST(t.drafts AS CHAR)
        FROM teaching_teams t ${host} WHERE ${membership} ORDER BY t.name`,
        params: [p.userId, path(p.userId)],
      },
    ]);
    return {
      ready: true,
      canHost: account?.rows?.[0]?.[0] === 'pro',
      teams: (rows?.rows ?? []).map(([owner, name, revision, members, drafts]) => ({
        owner: String(owner),
        name: String(name),
        revision: Number(revision),
        members: JSON.parse(String(members)),
        drafts: JSON.parse(String(drafts)),
      })),
    };
  });

  app.post(
    '/learning/teams',
    { ...auth, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req, reply) => {
      reply.header('Cache-Control', 'no-store');
      const p = req.principal!;
      if (p.authMethod !== 'jwt' || p.readOnly) throw new ForbiddenError();
      const input = parseBody(change, req.body);
      if (!(await ready())) throw new ConflictError('Teaching teams are not enabled yet.');
      const user = p.userId;
      const scope = [user, p.tenantId];
      let sql: string;
      let params: (string | number)[];
      let code: string | undefined;
      switch (input.action) {
        case 'create':
          sql = `INSERT IGNORE INTO teaching_teams(owner_id,name,members,drafts)
          SELECT u.id,?,JSON_OBJECT(),JSON_ARRAY() FROM users u JOIN subscriptions s ON s.user_id=u.id
          WHERE u.id=? AND u.tenant_id=? AND u.status='active' AND s.plan_code='pro' AND s.status='active'`;
          params = [input.name, ...scope];
          break;
        case 'invite':
          code = randomBytes(20).toString('hex');
          sql = `UPDATE teaching_teams t ${host} SET t.invite_hash=?,t.invite_until=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 48 HOUR)
          WHERE h.id=? AND h.tenant_id=?`;
          params = [hash(code), ...scope];
          break;
        case 'join':
          sql = `UPDATE teaching_teams t ${host} JOIN users u ON u.id=? AND u.tenant_id=? AND u.status='active'
          SET t.members=JSON_SET(t.members,?,u.full_name),t.invite_hash=NULL,t.invite_until=NULL
          WHERE t.invite_hash=? AND t.invite_until>UTC_TIMESTAMP() AND NOT ${membership}`;
          params = [...scope, path(user), hash(input.code), user, path(user)];
          break;
        case 'remove':
          if (user !== input.owner && user !== input.member) throw new ForbiddenError();
          sql = `UPDATE teaching_teams t SET t.members=JSON_REMOVE(t.members,?),t.invite_hash=NULL,t.invite_until=NULL
          WHERE t.owner_id=? AND JSON_CONTAINS_PATH(t.members,'one',?)`;
          params = [path(input.member), input.owner, path(input.member)];
          break;
        case 'save': {
          const index = input.index;
          const draft = "JSON_OBJECT('title',?,'notes',?,'author',u.full_name)";
          sql = `UPDATE teaching_teams t ${host} JOIN users u ON u.id=? AND u.tenant_id=? AND u.status='active'
          SET t.drafts=${index === undefined ? `JSON_ARRAY_APPEND(t.drafts,'$',${draft})` : `JSON_REPLACE(t.drafts,'$[${index}]',${draft})`},
          t.revision=t.revision+1 WHERE t.owner_id=? AND t.revision=? AND ${membership}
          AND JSON_LENGTH(t.drafts) ${index === undefined ? '<100' : `>${index}`}`;
          params = [...scope, input.title, input.notes, input.owner, input.revision, user, path(user)];
          break;
        }
      }
      const [r] = await gatewayQuery([{ sql, params }]);
      if (!r?.affectedRows)
        throw new ConflictError(
          input.action === 'join'
            ? 'This invitation expired, was used, or you already belong to the team.'
            : 'The team or your access changed. Refresh before trying again.',
        );
      return { code };
    },
  );
}
