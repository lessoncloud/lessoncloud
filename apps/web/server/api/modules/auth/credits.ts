import { randomUUID } from 'node:crypto';
import { recordAudit, withTenant } from '@lessoncloud/db';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import type { AuthPrincipal } from '@lessoncloud/types';
import { creditBalance, FREE_CREDITS, RENEW_AT } from '../../../../lib/free-credits';
import { ConflictError, ForbiddenError } from '../../lib/errors';

export function accountCredits(p: AuthPrincipal, renew = false) {
  if (p.authMethod !== 'jwt' || (renew && p.readOnly)) throw new ForbiddenError();
  return withTenant(p.tenantId, async (db) => {
    const [row] = await db.$queryRaw<{ entry: string; remaining: string; plan: string; state: string }[]>`
      SELECT CAST(t.id AS CHAR) AS entry, CAST(t.balance_after AS CHAR) AS remaining,
        s.plan_code AS plan, s.status AS state
      FROM users u JOIN subscriptions s ON s.user_id=u.id JOIN credit_transactions t ON t.user_id=u.id
      WHERE u.id=${p.userId} AND u.tenant_id=${p.tenantId} AND u.status='active'
      ORDER BY t.id DESC LIMIT 1`;
    if (!row) throw new ConflictError('Subscription or credit history is missing.');
    const balance = creditBalance(Number(row.remaining));
    const free = row.plan === 'free' && row.state === 'active';
    if (!renew) return { ...balance, plan: row.plan === 'free' ? 'Free' : row.plan,
      status: row.state, canRenew: free && balance.canRenew };
    if (!free || !balance.canRenew)
      throw new ConflictError('Free renewal is available at 20,000 credits or fewer.');

    const key = randomUUID();
    const scope = [p.userId, p.tenantId];
    // Serialize renewals per user, then compare the ledger head inside that same transaction.
    const [,insert] = await gatewayQuery([
      { sql: 'SELECT id FROM users WHERE id=? AND tenant_id=? FOR UPDATE', params: scope },
      { sql: `INSERT INTO credit_transactions (user_id,event_key,event_type,delta,balance_after)
          SELECT u.id, ?, 'renewal', ? - t.balance_after, ?
          FROM users u JOIN subscriptions s ON s.user_id=u.id
          JOIN credit_transactions t ON t.user_id=u.id
          WHERE u.id=? AND u.tenant_id=? AND u.status='active' AND s.plan_code='free' AND s.status='active'
            AND t.id=? AND t.balance_after<=?
            AND t.id=(SELECT MAX(h.id) FROM credit_transactions h WHERE h.user_id=u.id)`,
        params: [key, FREE_CREDITS, FREE_CREDITS, ...scope, row.entry, RENEW_AT] },
      { sql: `UPDATE users u JOIN credit_transactions t ON t.user_id=u.id AND t.event_key=?
          SET u.learning_profile=JSON_SET(COALESCE(u.learning_profile, JSON_OBJECT()),
            '$.freeCredits', CAST(? AS UNSIGNED)), u.updated_at=UTC_TIMESTAMP(3)
          WHERE u.id=? AND u.tenant_id=?`, params: [key, FREE_CREDITS, ...scope] },
    ], { transaction: true });
    if (!insert?.affectedRows) throw new ConflictError('Your balance changed. Refresh and try again.');
    const renewed = creditBalance(FREE_CREDITS);
    await recordAudit({
      action: 'credits.renewed', entityType: 'user', entityId: p.userId, actorId: p.userId,
      beforeState: balance, afterState: renewed,
    }, db);
    return { ...renewed, status: row.state };
  });
}
