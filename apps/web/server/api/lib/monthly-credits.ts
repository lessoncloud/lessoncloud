import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { creditBalance, isPlan, PLANS, type Balance } from '../../../lib/free-credits';
import { ConflictError } from './errors';

type Account = { userId: string; tenantId: string };

// Calendar months use the database clock. The initial grant covers a new Free user's first month.
// A higher plan may top up once on upgrade. Downgrading cannot trigger another refill.
const month = "DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m')";
function coverageCondition(tokens: number) {
  const keys = Object.values(PLANS)
    .filter((plan) => plan.tokens >= tokens)
    .map((plan) => `CONCAT('month:',${month},':${plan.tokens}')`)
    .join(',');
  return `m.user_id=u.id
    AND (m.event_key IN (${keys})${
      tokens === PLANS.free.tokens
        ? ` OR (m.event_key='initial' AND DATE_FORMAT(m.created_at,'%Y-%m')=${month})`
        : ''
    })`;
}

const check = Object.entries(PLANS)
  .map(
    ([code, plan]) =>
      `WHEN '${code}' THEN EXISTS (SELECT 1 FROM credit_transactions m WHERE ${coverageCondition(plan.tokens)})`,
  )
  .join(' ');
const snapshot = `SELECT s.plan_code, s.status, CAST(t.balance_after AS CHAR),
    CASE s.plan_code ${check} ELSE 1 END, DATE_FORMAT(s.period_end, '%Y-%m-%dT%H:%i:%s.000Z')
  FROM users u JOIN subscriptions s ON s.user_id=u.id JOIN credit_transactions t ON t.user_id=u.id
  WHERE u.id=? AND u.tenant_id=? AND u.status='active' ORDER BY t.id DESC LIMIT 1`;

export async function monthlyBalance(account: Account, allowRenewal = true): Promise<Balance> {
  const params = [account.userId, account.tenantId];
  const [result] = await gatewayQuery([{ sql: snapshot, params }]);
  const row = result?.rows?.[0];
  if (!row) throw new ConflictError('Subscription or credit history is missing.');
  const code = String(row[0]);
  if (!isPlan(code)) throw new ConflictError('Unknown subscription.');
  const tokens = PLANS[code].tokens;
  if (!allowRenewal || row[1] !== 'active' || Number(row[3]) === 1)
    return { ...creditBalance(Number(row[2]), code), status: String(row[1]), endsAt: row[4] ? String(row[4]) : null };

  // Recheck under the same user lock as charges and refunds. Even a zero top-up records
  // the month so spending a carried balance cannot cause another allowance to appear.
  await gatewayQuery(
    [
      { sql: 'SELECT id FROM users WHERE id=? AND tenant_id=? FOR UPDATE', params },
      {
        sql: `INSERT INTO credit_transactions (user_id,event_key,event_type,delta,balance_after)
      SELECT u.id, CONCAT('month:',${month},':${tokens}'), 'renewal',
        GREATEST(t.balance_after, ?) - t.balance_after, GREATEST(t.balance_after, ?)
      FROM users u JOIN subscriptions s ON s.user_id=u.id JOIN credit_transactions t ON t.user_id=u.id
      LEFT JOIN credit_transactions m ON ${coverageCondition(tokens)}
      WHERE u.id=? AND u.tenant_id=? AND u.status='active' AND s.status='active' AND s.plan_code=?
        AND m.id IS NULL ORDER BY t.id DESC LIMIT 1`,
        params: [tokens, tokens, ...params, code],
      },
      {
        sql: `UPDATE users u JOIN credit_transactions t ON t.user_id=u.id
      SET u.learning_profile=JSON_SET(COALESCE(u.learning_profile,JSON_OBJECT()),'$.freeCredits',t.balance_after)
      WHERE u.id=? AND u.tenant_id=? AND t.id=(SELECT MAX(h.id) FROM credit_transactions h WHERE h.user_id=u.id)`,
        params,
      },
    ],
    { transaction: true },
  );
  return monthlyBalance(account, false);
}
