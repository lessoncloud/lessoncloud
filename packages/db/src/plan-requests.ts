/**
 * Requests for a paid plan, and the end of plans the team activated by hand. There is no payment
 * provider: people ask on the pricing page, an administrator agrees payment and activates the plan
 * for some months, and the web app's daily job reminds the person and then moves them to Free.
 *
 * A request is a `plan.requested` audit record. It is open until the team changes or renews that
 * person's plan, or closes the request, so nothing has to be kept in step.
 */
import { randomUUID } from 'node:crypto';
import { gatewayQuery, type GatewayParam, type GatewayStatement } from './db-gateway';

const NOBODY = '00000000-0000-0000-0000-000000000000';
export const PLAN_CHANGED = 'platform.user.plan_changed';
export const PLAN_RENEWED = 'platform.user.plan_renewed';
export const PLAN_REQUEST_CLOSED = 'platform.plan_request.closed';
export const PLAN_ENDED = 'platform.user.plan_ended';
/** How long before the end people are reminded, once. */
export const PLAN_REMINDER_DAYS = 7;

/** The newest unanswered request of a person, where `f` is `audit_logs`. */
export const OPEN_PLAN_REQUEST = `f.action = 'plan.requested'
  AND NOT EXISTS (SELECT 1 FROM platform_events r WHERE r.target_id = f.actor_id AND r.created_at >= f.created_at
    AND r.action IN ('${PLAN_CHANGED}', '${PLAN_RENEWED}', '${PLAN_REQUEST_CLOSED}'))
  AND NOT EXISTS (SELECT 1 FROM audit_logs n WHERE n.actor_id = f.actor_id AND n.action = 'plan.requested'
    AND (n.created_at > f.created_at OR (n.created_at = f.created_at AND n.id > f.id)))`;
/** Plans that end by themselves: activated by the team, with an end date. Pioneers' free Plus ends elsewhere. */
export const ENDING_PLAN = "s.provider = 'manual' AND s.plan_code <> 'free' AND s.period_end IS NOT NULL";

const sql = (text: string, params: GatewayParam[] = []): GatewayStatement => ({ sql: text, params });
const REQUESTED = "JSON_UNQUOTE(JSON_EXTRACT(f.after_state, '$.plan'))";

/** `new`, `open` when the same request is already waiting, or `have` when they already have the plan without an end date. */
export async function savePlanRequest(who: { userId: string; tenantId: string }, plan: 'plus' | 'pro'): Promise<'new' | 'open' | 'have'> {
  const wanted = "u.id = ? AND u.tenant_id = ? AND u.status = 'active' AND (s.plan_code <> ? OR s.period_end IS NOT NULL)";
  const params = [who.userId, who.tenantId, plan];
  const [allowed, saved] = await gatewayQuery([
    sql(`SELECT 1 FROM users u JOIN subscriptions s ON s.user_id = u.id WHERE ${wanted}`, params),
    sql(
      `INSERT INTO audit_logs (id, tenant_id, actor_id, action, entity_type, entity_id, after_state, created_at)
       SELECT ?, u.tenant_id, u.id, 'plan.requested', 'subscription', u.id, JSON_OBJECT('plan', ?), UTC_TIMESTAMP(3)
         FROM users u JOIN subscriptions s ON s.user_id = u.id
        WHERE ${wanted} AND NOT EXISTS (SELECT 1 FROM audit_logs f WHERE f.actor_id = u.id AND ${OPEN_PLAN_REQUEST} AND ${REQUESTED} = ?)`,
      [randomUUID(), plan, ...params, plan],
    ),
  ]);
  if (!allowed?.rows?.length) return 'have';
  return saved?.affectedRows ? 'new' : 'open';
}

export interface PlanNotice {
  userId: string;
  plan: string;
  endDate: string;
}
const planName = (code: unknown) => String(code).replace(/^./, (c) => c.toUpperCase());
/** "31 Jan 2027", from a MySQL date. */
export const planDate = (value: unknown) =>
  new Date(`${String(value).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

async function due(where: string): Promise<(PlanNotice & { at: string })[]> {
  const [r] = await gatewayQuery([
    sql(`SELECT s.user_id, s.plan_code, DATE_FORMAT(s.period_end, '%Y-%m-%d %H:%i:%s.%f') FROM subscriptions s WHERE ${ENDING_PLAN} AND ${where} LIMIT 500`),
  ]);
  return ((r?.rows ?? []) as string[][]).map(([userId, plan, at]) => ({ userId: userId!, plan: planName(plan), endDate: planDate(at), at: at! }));
}

const notify = (type: string, payload: Record<string, string>, where: string, params: GatewayParam[]) =>
  sql(
    `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
     SELECT UUID(), u.tenant_id, u.id, '${type}', ?, UTC_TIMESTAMP(3) FROM users u WHERE u.status = 'active' AND ${where}`,
    [JSON.stringify(payload), ...params],
  );

/** Tells people whose plan ends within a week, once for each end date. Returns who was told. */
export async function remindEndingPlans(): Promise<PlanNotice[]> {
  const told: PlanNotice[] = [];
  for (const p of await due(
    `s.period_end > UTC_TIMESTAMP(3) AND s.period_end <= UTC_TIMESTAMP(3) + INTERVAL ${PLAN_REMINDER_DAYS} DAY
      AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = s.user_id AND n.type = 'plan.ending'
        AND JSON_UNQUOTE(JSON_EXTRACT(n.payload, '$.endsAt')) = DATE_FORMAT(s.period_end, '%Y-%m-%d %H:%i:%s.%f'))`,
  )) {
    const [r] = await gatewayQuery([
      notify(
        'plan.ending',
        { title: `Your ${p.plan} plan ends on ${p.endDate}`, body: 'Request a renewal to keep it. Otherwise you move to the Free plan.', href: '/pricing', endsAt: p.at },
        `u.id = ? AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = u.id AND n.type = 'plan.ending' AND JSON_UNQUOTE(JSON_EXTRACT(n.payload, '$.endsAt')) = ?)`,
        [p.userId, p.at],
      ),
    ]);
    if (r?.affectedRows) told.push(p);
  }
  return told;
}

/** Moves people whose plan ran out to Free. Their credits and lessons stay. Returns who was moved. */
export async function endDuePlans(): Promise<PlanNotice[]> {
  const ended: PlanNotice[] = [];
  for (const p of await due('s.period_end <= UTC_TIMESTAMP(3)')) {
    const id = randomUUID();
    const applied = 'EXISTS (SELECT 1 FROM platform_events e WHERE e.id = ?)';
    // The event is written only if the plan is still due, and everything else needs the event.
    const [first] = await gatewayQuery(
      [
        sql(
          `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at)
           SELECT ?, '${NOBODY}', '${PLAN_ENDED}', s.user_id, JSON_OBJECT('plan', s.plan_code), UTC_TIMESTAMP(3) FROM subscriptions s
            WHERE s.user_id = ? AND ${ENDING_PLAN} AND s.period_end <= UTC_TIMESTAMP(3)`,
          [id, p.userId],
        ),
        notify(
          'plan.ended',
          { title: `Your ${p.plan} plan has ended`, body: 'You’re on the Free plan now. Your lessons and remaining tokens are still here.', href: '/pricing' },
          `u.id = ? AND ${applied}`,
          [p.userId, id],
        ),
        sql(
          `UPDATE subscriptions SET plan_code = 'free', provider = NULL, period_start = UTC_TIMESTAMP(3), period_end = NULL WHERE user_id = ? AND ${applied}`,
          [p.userId, id],
        ),
      ],
      { transaction: true },
    );
    if (first?.affectedRows) ended.push(p);
  }
  return ended;
}
