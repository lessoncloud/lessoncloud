'use server';
import { z } from 'zod';
import { OPEN_PLAN_REQUEST, planDate, PLAN_CHANGED, PLAN_RENEWED, PLAN_REQUEST_CLOSED } from '@lessoncloud/db/plan-requests';
import { APPLIED, commit, iso, read, sql } from './db';
import { sendTemplateEmail } from './mail';
import { Refused, run, type Result } from './run';

const id = z.string().uuid('That account no longer exists.');
const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500);
const MONTHS = ['1', '3', '6', '12', 'none'] as const;
const months = z.enum(MONTHS, { message: 'Choose how long the plan lasts.' });

const tell = (userId: string, type: string, payload: Record<string, unknown>, eventId: string) =>
  sql(
    `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
     SELECT UUID(), u.tenant_id, u.id, ?, ?, UTC_TIMESTAMP(3) FROM users u WHERE u.id = ? AND ${APPLIED}`,
    [type, JSON.stringify(payload), userId, eventId],
  );

/** Plans the team runs by hand, a Pioneer's free Plus included. Never a payment provider's contract. */
const OURS = `s.user_id = ? AND u.status = 'active' AND s.status = 'active'
  AND (s.provider IS NULL OR s.provider IN ('manual', 'pioneer')) AND s.provider_subscription_id IS NULL`;

async function inform(userId: string, plan: string) {
  const [[row]] = await read(sql('SELECT period_end FROM subscriptions WHERE user_id = ?', [userId]));
  const ends = iso(row?.period_end);
  const planEnds = ends ? `It runs until ${planDate(ends)}.` : '';
  await sendTemplateEmail('plan_changed', { userId }, { plan, planEnds });
  return ends ? ` It ends on ${planDate(ends)}.` : '';
}
const nameOf = (plan: string) => plan.replace(/^./, (c) => c.toUpperCase());
const billing = '/workspace/settings?section=billing';

/** Moves someone to another plan from today. Free has no end date. */
export async function changePlan(input: unknown): Promise<Result> {
  const schema = z.object({ id, plan: z.enum(['free', 'plus', 'pro']), months, reason }).strict();
  return run({ permission: 'plans.manage', sensitive: true, schema }, input, async (me, data) => {
    if (data.id === me.userId) throw new Refused('Another administrator must change your plan.');
    const lasts = data.plan === 'free' ? 'none' : data.months;
    const done = await commit(
      { actorId: me.userId, action: PLAN_CHANGED, targetId: data.id, details: { plan: data.plan, months: lasts, reason: data.reason } },
      { from: 'subscriptions s JOIN users u ON u.id = s.user_id', where: `${OURS} AND s.plan_code <> ?`, params: [data.id, data.plan] },
      (event) => [
        sql(
          `UPDATE subscriptions SET plan_code = ?, provider = 'manual', period_start = UTC_TIMESTAMP(3),
             period_end = ${lasts === 'none' ? 'NULL' : `UTC_TIMESTAMP(3) + INTERVAL ${lasts} MONTH`} WHERE user_id = ? AND ${APPLIED}`,
          [data.plan, data.id, event],
        ),
        tell(data.id, 'plan.changed', { title: `You’re on the ${nameOf(data.plan)} plan`, body: 'The LessonCloud team changed your plan. See the details in your settings.', href: billing }, event),
      ],
    );
    if (!done) throw new Refused('Nothing changed. Check that the account is active, not run by a payment provider, and on a different plan.');
    return { message: `Plan changed to ${nameOf(data.plan)}.${await inform(data.id, nameOf(data.plan))}` };
  });
}

/** Keeps the plan and moves its end date: months are added to the time that is left. */
export async function renewPlan(input: unknown): Promise<Result> {
  const schema = z.object({ id, months, reason }).strict();
  return run({ permission: 'plans.manage', sensitive: true, schema }, input, async (me, data) => {
    if (data.id === me.userId) throw new Refused('Another administrator must change your plan.');
    const done = await commit(
      { actorId: me.userId, action: PLAN_RENEWED, targetId: data.id, details: { months: data.months, reason: data.reason } },
      {
        from: 'subscriptions s JOIN users u ON u.id = s.user_id',
        where: `${OURS} AND s.plan_code <> 'free'${data.months === 'none' ? ' AND s.period_end IS NOT NULL' : ''}`,
        params: [data.id],
      },
      (event) => [
        sql(
          `UPDATE subscriptions SET provider = 'manual',
             period_end = ${data.months === 'none' ? 'NULL' : `GREATEST(COALESCE(period_end, UTC_TIMESTAMP(3)), UTC_TIMESTAMP(3)) + INTERVAL ${data.months} MONTH`}
           WHERE user_id = ? AND ${APPLIED}`,
          [data.id, event],
        ),
        tell(data.id, 'plan.changed', { title: 'Your plan was renewed', body: 'See how long it lasts in your settings.', href: billing }, event),
      ],
    );
    if (!done) throw new Refused('Nothing changed. The account must be active, on a paid plan, and not run by a payment provider.');
    const [[row]] = await read(sql('SELECT plan_code FROM subscriptions WHERE user_id = ?', [data.id]));
    const plan = nameOf(String(row?.plan_code ?? ''));
    return { message: `${plan} renewed.${(await inform(data.id, plan)) || ' It has no end date.'}` };
  });
}

/** Closes a request without changing the plan. The person is told only if there is a message for them. */
export async function closePlanRequest(input: unknown): Promise<Result> {
  const schema = z.object({ id, reason, note: z.string().trim().max(500).optional().default('') }).strict();
  return run({ permission: 'plans.manage', schema }, input, async (me, data) => {
    const title = 'About your plan request';
    const done = await commit(
      { actorId: me.userId, action: PLAN_REQUEST_CLOSED, targetId: data.id, details: { reason: data.reason, note: data.note || null } },
      { from: 'audit_logs f', where: `f.actor_id = ? AND ${OPEN_PLAN_REQUEST}`, params: [data.id] },
      (event) => (data.note ? [tell(data.id, 'platform.message', { title, body: data.note }, event)] : []),
    );
    if (!done) throw new Refused('This request was already answered.');
    if (data.note) await sendTemplateEmail('team_message', { userId: data.id }, { title, message: data.note });
    return { message: data.note ? 'Request closed, and your message was sent.' : 'Request closed. The person wasn’t notified.' };
  });
}
