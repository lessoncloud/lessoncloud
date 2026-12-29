/**
 * Publish & Refill. A lesson that is public on Discover earns back the credits its AI work used.
 *
 * - Publishing creates a pending refill (`credit_refills`) for the credits the lesson used that no
 *   pending or released refill covers yet. It is held for REFILL_HOLD_DAYS, then released.
 * - Leaving Discover (Only me, link, institution, deleting the lesson) cancels a pending refill and
 *   takes a released one back. What the balance can't cover is owed (`credit_debts`) and paid from
 *   the next refills.
 * - Free accounts can receive at most FREE_REFILL_MONTHLY_CAP credits of refills a month.
 *
 * Every write locks the user row (as all ledger writes do) and is safe to run twice: status
 * conditions and unique ledger keys (`refill:<id>`, `takeback:<id>`) make a retry a no-op.
 */
import { appOrigin, processEmailEnv, sendTemplateEmail } from './emails';
import { randomUUID } from 'node:crypto';
import { recordAudit, withTenant } from '@lessoncloud/db';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import type { AuthPrincipal } from '@lessoncloud/types';
import { FREE_CREDITS, FREE_REFILL_MONTHLY_CAP, REFILL_HOLD_DAYS } from '../../../lib/free-credits';
import { numberFormatFor } from './credit-ledger';
import { monthlyBalance } from './monthly-credits';

type Who = { userId: string; tenantId: string };

const LOCK = "SELECT id FROM users WHERE id=? AND tenant_id=? AND status='active' FOR UPDATE";
/** The latest balance of user `u`. */
const HEAD = `COALESCE((SELECT h.balance_after FROM credit_transactions h WHERE h.user_id=u.id
    ORDER BY h.id DESC LIMIT 1),
  CAST(JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile,'$.freeCredits')) AS UNSIGNED), ${FREE_CREDITS})`;
const SYNC_PROFILE = `UPDATE users u SET u.learning_profile=JSON_SET(COALESCE(u.learning_profile, JSON_OBJECT()),
    '$.freeCredits', (SELECT t.balance_after FROM credit_transactions t WHERE t.user_id=u.id
      ORDER BY t.id DESC LIMIT 1))
  WHERE u.id=? AND u.tenant_id=? AND EXISTS (SELECT 1 FROM credit_transactions t WHERE t.user_id=u.id)`;

/**
 * Credits the lesson's AI work used, less refunds: charges tagged with the lesson or with a task
 * that worked on it, and (for charges made before tagging) the fixed charge of any such task.
 */
const TASKS_OF = `SELECT t.id FROM learning_tasks t WHERE t.owner_id = ?
  AND ? IN (JSON_UNQUOTE(JSON_EXTRACT(t.result, '$.planId')), JSON_UNQUOTE(JSON_EXTRACT(t.input, '$.planId')),
    JSON_UNQUOTE(JSON_EXTRACT(t.input, '$.context.plan.id')))`;
const CONSUMED = `(SELECT GREATEST(COALESCE(-SUM(c.delta), 0), 0) FROM credit_transactions c
  WHERE c.user_id = ? AND c.event_type IN ('usage', 'adjustment')
    AND c.event_key NOT LIKE 'takeback:%'
    AND (c.lesson_plan_id = ? OR c.lesson_plan_id IN (${TASKS_OF})
      OR c.event_key IN (SELECT CONCAT('task:', x.id) FROM (${TASKS_OF}) x)
      OR c.event_key IN (SELECT CONCAT('refund:', x.id) FROM (${TASKS_OF}) x)))`;
const consumedParams = (u: string, plan: string) => [u, plan, u, plan, u, plan, u, plan];
/**
 * Credits already given back for the lesson: pending or released refills, and the flat reward an
 * earlier version paid for publishing it, so nothing is paid twice.
 */
const COVERED = `(SELECT COALESCE(SUM(r.amount), 0) FROM credit_refills r
    WHERE r.user_id = ? AND r.plan_id = ? AND r.status IN ('pending', 'released'))
  + (SELECT COALESCE(SUM(g.delta), 0) FROM credit_transactions g
    WHERE g.user_id = ? AND g.event_key = CONCAT('publish-reward:', ?))`;
const coveredParams = (u: string, plan: string) => [u, plan, u, plan];
/** What a Free account may still receive this month; others are not capped. Params: userId, userId. */
const CAP_LEFT = `(SELECT CASE WHEN COALESCE((SELECT s.plan_code FROM subscriptions s WHERE s.user_id = ?
      LIMIT 1), 'free') = 'free'
    THEN GREATEST(${FREE_REFILL_MONTHLY_CAP} - (SELECT COALESCE(SUM(m.amount), 0) FROM credit_refills m
      WHERE m.user_id = ? AND m.status IN ('pending', 'released')
        AND m.created_at >= DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-01')), 0)
    ELSE 9007199254740991 END)`;

/** Whether any reviewed version of the lesson is public on Discover now. */
async function isPublic(who: Who, planId: string) {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT EXISTS (SELECT 1 FROM lesson_plan_releases r WHERE r.plan_id = ? AND r.owner_id = ?
        AND r.tenant_id = ? AND r.reviewed = 1 AND r.visibility = 'public')`,
      params: [planId, who.userId, who.tenantId],
    },
  ]);
  return Number(r?.rows?.[0]?.[0] ?? 0) === 1;
}

/** A refill as the author sees it. */
export type LessonRefill = {
  /** Credits the lesson's AI work used. */
  used: number;
  /** Credits on their way (pending) and when they arrive. */
  pending: number;
  releaseAt: string | null;
  /** Credits already given back for this lesson. */
  released: number;
};

/** What the lesson used and how much of it is refilled, for the publish dialog. */
export async function lessonRefill(who: Who, planId: string): Promise<LessonRefill> {
  const [used, refills] = await gatewayQuery([
    {
      sql: `SELECT CAST(${CONSUMED} AS CHAR),
        CAST((SELECT COALESCE(SUM(g.delta), 0) FROM credit_transactions g
          WHERE g.user_id = ? AND g.event_key = CONCAT('publish-reward:', ?)) AS CHAR)`,
      params: [...consumedParams(who.userId, planId), who.userId, planId],
    },
    {
      sql: `SELECT r.status, CAST(SUM(r.amount) AS CHAR),
          DATE_FORMAT(MAX(r.release_at), '%Y-%m-%dT%H:%i:%s.000Z')
        FROM credit_refills r JOIN users u ON u.id = r.user_id
        WHERE r.user_id = ? AND u.tenant_id = ? AND r.plan_id = ? AND r.status IN ('pending', 'released')
        GROUP BY r.status`,
      params: [who.userId, who.tenantId, planId],
    },
  ]);
  // The flat reward an earlier version paid counts as already refilled.
  const out: LessonRefill = {
    used: Number(used?.rows?.[0]?.[0] ?? 0),
    pending: 0,
    releaseAt: null,
    released: Number(used?.rows?.[0]?.[1] ?? 0),
  };
  for (const [status, amount, at] of (refills?.rows ?? []) as string[][]) {
    if (status === 'pending') Object.assign(out, { pending: Number(amount), releaseAt: at });
    else out.released += Number(amount);
  }
  return out;
}

/**
 * Starts a refill for what the lesson used that isn't covered yet. Returns the new refill, or null
 * when there is nothing (left) to refill.
 */
async function startRefill(p: AuthPrincipal, planId: string, title: string) {
  await monthlyBalance(p);
  const id = randomUUID();
  const scope = [p.userId, p.tenantId];
  const [, , created] = await gatewayQuery(
    [
      { sql: LOCK, params: scope },
      {
        sql: `INSERT INTO credit_refills (id, user_id, plan_id, amount, release_at)
          SELECT ?, ?, ?, x.amount, UTC_TIMESTAMP(3) + INTERVAL ${REFILL_HOLD_DAYS} DAY
          FROM (SELECT LEAST(GREATEST(${CONSUMED} - ${COVERED}, 0), ${CAP_LEFT}) AS amount) x
          WHERE x.amount > 0`,
        params: [
          id,
          p.userId,
          planId,
          ...consumedParams(p.userId, planId),
          ...coveredParams(p.userId, planId),
          p.userId,
          p.userId,
        ],
      },
      {
        sql: `SELECT CAST(amount AS CHAR), DATE_FORMAT(release_at, '%Y-%m-%dT%H:%i:%s.000Z')
          FROM credit_refills WHERE id = ?`,
        params: [id],
      },
    ],
    { transaction: true },
  );
  const row = created?.rows?.[0] as string[] | undefined;
  if (!row) return null;
  const credits = Number(row[0]),
    releaseAt = row[1]!;
  const n = await numberFormatFor(p);
  await withTenant(p.tenantId, async (db) => {
    await db.notification.create({
      data: {
        tenantId: p.tenantId,
        userId: p.userId,
        type: 'lesson.refill_pending',
        payload: {
          planId,
          title: `${n(credits)} credits are on their way`,
          body: `Thanks for sharing “${title}” on Discover. The credits it used come back in ${REFILL_HOLD_DAYS} days, while it stays public.`,
          href: `/workspace/drafts/${planId}`,
        },
      },
    });
    await recordAudit(
      {
        action: 'credits.refill_started',
        entityType: 'lesson-plan',
        entityId: planId,
        actorId: p.userId,
        afterState: { refillId: id, credits, releaseAt },
      },
      db,
    );
  });
  await sendTemplateEmail(processEmailEnv(), 'lesson_published', { userId: p.userId }, {
    lessonTitle: title,
    lessonUrl: `${appOrigin(processEmailEnv())}/workspace/drafts/${planId}`,
    credits: n(credits),
    holdDays: REFILL_HOLD_DAYS,
  });
  return { credits, releaseAt };
}

/** Takes one released refill back, owing what the balance can't cover. Returns credits taken. */
async function takeBack(who: Who, refillId: string) {
  const scope = [who.userId, who.tenantId];
  const [, , taken] = await gatewayQuery(
    [
      { sql: LOCK, params: scope },
      // Owe first, from the balance before the take-back; only while the refill is still released.
      {
        sql: `INSERT INTO credit_debts (user_id, owed)
          SELECT r.user_id, r.amount - LEAST(h.b, r.amount)
          FROM credit_refills r JOIN (SELECT u.id, ${HEAD} AS b FROM users u WHERE u.id = ?) h ON h.id = r.user_id
          WHERE r.id = ? AND r.user_id = ? AND r.status = 'released' AND r.amount > h.b
        ON DUPLICATE KEY UPDATE owed = owed + VALUES(owed)`,
        params: [who.userId, refillId, who.userId],
      },
      {
        sql: `INSERT IGNORE INTO credit_transactions (user_id, event_key, event_type, delta, balance_after)
          SELECT r.user_id, CONCAT('takeback:', r.id), 'adjustment', -LEAST(h.b, r.amount), h.b - LEAST(h.b, r.amount)
          FROM credit_refills r JOIN (SELECT u.id, ${HEAD} AS b FROM users u WHERE u.id = ?) h ON h.id = r.user_id
          WHERE r.id = ? AND r.user_id = ? AND r.status = 'released'`,
        params: [who.userId, refillId, who.userId],
      },
      {
        sql: `UPDATE credit_refills SET status = 'taken_back', closed_at = UTC_TIMESTAMP(3)
          WHERE id = ? AND user_id = ? AND status = 'released'`,
        params: [refillId, who.userId],
      },
      { sql: SYNC_PROFILE, params: scope },
    ],
    { transaction: true },
  );
  return taken?.affectedRows ? refillId : null;
}

/** The lesson left Discover: cancel pending refills, take released ones back. */
export async function withdrawLessonRefills(p: AuthPrincipal, planId: string, title?: string) {
  const [cancelled, released] = await gatewayQuery([
    {
      sql: `UPDATE credit_refills SET status = 'cancelled', closed_at = UTC_TIMESTAMP(3)
        WHERE user_id = ? AND plan_id = ? AND status = 'pending'`,
      params: [p.userId, planId],
    },
    {
      sql: `SELECT id, CAST(amount AS CHAR) FROM credit_refills
        WHERE user_id = ? AND plan_id = ? AND status = 'released'`,
      params: [p.userId, planId],
    },
  ]);
  let takenBack = 0;
  for (const [id, amount] of (released?.rows ?? []) as string[][])
    if (await takeBack(p, id!)) takenBack += Number(amount);
  if (!cancelled?.affectedRows && !takenBack) return null;
  const n = await numberFormatFor(p);
  if (takenBack)
    await sendTemplateEmail(processEmailEnv(), 'refill_taken_back', { userId: p.userId }, {
      lessonTitle: title ?? 'Your lesson',
      lessonUrl: `${appOrigin(processEmailEnv())}/workspace/drafts/${planId}`,
      credits: n(takenBack),
    });
  await withTenant(p.tenantId, async (db) => {
    if (takenBack)
      await db.notification.create({
        data: {
          tenantId: p.tenantId,
          userId: p.userId,
          type: 'lesson.refill_taken_back',
          payload: {
            planId,
            title: `${n(takenBack)} refilled credits were taken back`,
            body: `“${title ?? 'Your lesson'}” is no longer public on Discover. Publish it again to earn them back.`,
            href: `/workspace/drafts/${planId}`,
          },
        },
      });
    await recordAudit(
      {
        action: 'credits.refill_withdrawn',
        entityType: 'lesson-plan',
        entityId: planId,
        actorId: p.userId,
        afterState: { cancelled: cancelled?.affectedRows ?? 0, takenBack },
      },
      db,
    );
  });
  return { cancelled: cancelled?.affectedRows ?? 0, takenBack };
}

/**
 * Call after any change to who can open a lesson. Public on Discover starts a refill for what isn't
 * covered; anything else withdraws. Never throws: credits must not block publishing.
 */
export async function syncLessonRefill(p: AuthPrincipal, planId: string, title: string) {
  if (p.authMethod !== 'jwt' || p.readOnly) return null;
  try {
    if (await isPublic(p, planId)) return { started: await startRefill(p, planId, title) };
    await withdrawLessonRefills(p, planId, title);
    return null;
  } catch (e) {
    console.warn('[credits] refill sync failed', planId, (e as Error).message);
    return null;
  }
}

/** Releases one due refill, paying what is owed first. */
async function release(userId: string, tenantId: string, refillId: string) {
  const scope = [userId, tenantId];
  const [, granted] = await gatewayQuery(
    [
      { sql: LOCK, params: scope },
      {
        sql: `INSERT IGNORE INTO credit_transactions
            (user_id, event_key, event_type, lesson_plan_id, delta, balance_after)
          SELECT r.user_id, CONCAT('refill:', r.id), 'grant', r.plan_id,
            r.amount - LEAST(COALESCE(d.owed, 0), r.amount),
            h.b + r.amount - LEAST(COALESCE(d.owed, 0), r.amount)
          FROM credit_refills r JOIN (SELECT u.id, ${HEAD} AS b FROM users u WHERE u.id = ?) h ON h.id = r.user_id
          LEFT JOIN credit_debts d ON d.user_id = r.user_id
          WHERE r.id = ? AND r.user_id = ? AND r.status = 'pending' AND r.release_at <= UTC_TIMESTAMP(3)`,
        params: [userId, refillId, userId],
      },
      {
        sql: `UPDATE credit_debts d JOIN credit_refills r ON r.user_id = d.user_id
          SET d.owed = d.owed - LEAST(d.owed, r.amount)
          WHERE r.id = ? AND r.user_id = ? AND r.status = 'pending' AND r.release_at <= UTC_TIMESTAMP(3)`,
        params: [refillId, userId],
      },
      {
        sql: `UPDATE credit_refills SET status = 'released', released_at = UTC_TIMESTAMP(3)
          WHERE id = ? AND user_id = ? AND status = 'pending' AND release_at <= UTC_TIMESTAMP(3)`,
        params: [refillId, userId],
      },
      { sql: SYNC_PROFILE, params: scope },
    ],
    { transaction: true },
  );
  return !!granted?.affectedRows;
}

/**
 * Releases refills whose hold has ended, for one person (when they look at their credits) or for
 * everyone (the daily job). A lesson that is no longer public has its refill cancelled instead.
 */
export async function releaseDueRefills(who?: Who, limit = 200) {
  const [due] = await gatewayQuery([
    {
      sql: `SELECT r.id, r.user_id, u.tenant_id, EXISTS (SELECT 1 FROM lesson_plan_releases l
            WHERE l.plan_id = r.plan_id AND l.owner_id = r.user_id AND l.reviewed = 1
              AND l.visibility = 'public'),
          CAST(r.amount AS CHAR),
          (SELECT p.title FROM lesson_plans p WHERE p.id = r.plan_id)
        FROM credit_refills r JOIN users u ON u.id = r.user_id AND u.status = 'active'
        WHERE r.status = 'pending' AND r.release_at <= UTC_TIMESTAMP(3)
          ${who ? 'AND r.user_id = ? AND u.tenant_id = ?' : ''}
        ORDER BY r.release_at LIMIT ${Math.min(Math.max(1, limit), 500)}`,
      params: who ? [who.userId, who.tenantId] : [],
    },
  ]);
  let released = 0;
  for (const [id, userId, tenantId, stillPublic, amount, title] of (due?.rows ?? []) as string[][]) {
    try {
      if (Number(stillPublic) !== 1) {
        await gatewayQuery([
          {
            sql: `UPDATE credit_refills SET status = 'cancelled', closed_at = UTC_TIMESTAMP(3)
              WHERE id = ? AND status = 'pending'`,
            params: [id!],
          },
        ]);
        continue;
      }
      if (await release(userId!, tenantId!, id!)) {
        released++;
        await sendTemplateEmail(processEmailEnv(), 'refill_released', { userId: userId! }, {
          lessonTitle: title ?? 'Your lesson',
          credits: Number(amount).toLocaleString('en-US'),
        });
      }
    } catch (e) {
      console.warn('[credits] refill release failed', id, (e as Error).message);
    }
  }
  return released;
}
