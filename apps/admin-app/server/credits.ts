import 'server-only';
import type { GatewayStatement } from '@lessoncloud/db/db-gateway';
import { APPLIED, sql } from './db';

/**
 * Credit changes made by the team. The rules are the web app's (`server/api/lib/credit-ledger.ts`
 * and `monthly-credits.ts`): every write locks the person's row first, and the ledger's last row is
 * the balance. Plan allowances are kept in step with `apps/web/lib/free-credits.ts`.
 */
export const MAX_CREDITS = 1_000_000;
const ALLOWANCE = "CASE s.plan_code WHEN 'pro' THEN 500000 WHEN 'plus' THEN 200000 ELSE 20000 END";
const FREE = 20_000;

/** The balance of `users u`: the ledger's last row, or the free credits before there is one. */
export const BALANCE = `CAST(COALESCE(
  (SELECT h.balance_after FROM credit_transactions h WHERE h.user_id = u.id ORDER BY h.id DESC LIMIT 1),
  CAST(JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile, '$.freeCredits')) AS UNSIGNED), ${FREE}) AS SIGNED)`;

const MONTH = "DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m')";

/**
 * This month's plan top-up raises a balance *to* the allowance, so credits given before it would be
 * swallowed by it. If it is still due it runs first, exactly as it would on the person's next visit.
 */
const dueTopUp = (userId: string, eventId: string) =>
  sql(
    `INSERT IGNORE INTO credit_transactions (user_id, event_key, event_type, delta, balance_after)
     SELECT d.id, CONCAT('month:', ${MONTH}, ':', d.allowance), 'renewal', GREATEST(d.b, d.allowance) - d.b, GREATEST(d.b, d.allowance)
     FROM (SELECT u.id, ${BALANCE} AS b, ${ALLOWANCE} AS allowance FROM users u JOIN subscriptions s ON s.user_id = u.id
       WHERE u.id = ? AND u.status = 'active' AND s.status = 'active' AND s.plan_code IN ('free', 'plus', 'pro')) d
     WHERE EXISTS (SELECT 1 FROM credit_transactions x WHERE x.user_id = d.id)
       AND NOT EXISTS (SELECT 1 FROM credit_transactions m WHERE m.user_id = d.id AND (
         (m.event_key LIKE CONCAT('month:', ${MONTH}, ':%') AND CAST(SUBSTRING_INDEX(m.event_key, ':', -1) AS UNSIGNED) >= d.allowance)
         OR (d.allowance = ${FREE} AND m.event_key = 'initial' AND DATE_FORMAT(m.created_at, '%Y-%m') = ${MONTH})))
       AND ${APPLIED}`,
    [userId, eventId],
  );

/** Adds credits, or removes them down to zero at most. For use inside `commit`. */
export function creditStatements(userId: string, change: number, eventId: string): GatewayStatement[] {
  const amount = Math.abs(change);
  const [key, type, delta] =
    change > 0 ? ['admin-grant', 'grant', 'h.g'] : ['admin-remove', 'adjustment', '-LEAST(h.g, h.b)'];
  return [
    sql('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]),
    dueTopUp(userId, eventId),
    sql(
      `INSERT IGNORE INTO credit_transactions (user_id, event_key, event_type, delta, balance_after)
       SELECT h.id, ?, '${type}', ${delta}, h.b + ${delta}
       FROM (SELECT u.id, ${BALANCE} AS b, CAST(? AS SIGNED) AS g FROM users u WHERE u.id = ? AND u.status = 'active') h WHERE ${APPLIED}`,
      [`${key}:${eventId}`, amount, userId, eventId],
    ),
    sql(
      `UPDATE users u SET u.learning_profile = JSON_SET(COALESCE(u.learning_profile, JSON_OBJECT()), '$.freeCredits', ${BALANCE})
       WHERE u.id = ? AND ${APPLIED}`,
      [userId, eventId],
    ),
  ];
}

const LABELS: Record<string, string> = {
  ai: 'AI answer',
  task: 'Background AI task',
  refund: 'Refund for work that didn’t finish',
  thumbnail: 'Cover picture',
  'publish-reward': 'Lesson published',
  'workshop-reward': 'Academy workshop hosted',
  'passport-reward': 'Pioneer Passport completed',
  'pioneer-welcome': 'Pioneer welcome credits',
  refill: 'Publish & Refill',
  takeback: 'Refill taken back',
  month: 'Monthly top-up',
  initial: 'Free credits',
  'admin-grant': 'Added by the team',
  'admin-remove': 'Removed by the team',
};
export const creditLabel = (key: string) => LABELS[key.split(':')[0]!] ?? 'Adjustment';
