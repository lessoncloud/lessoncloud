import { monthlyBalance } from './monthly-credits';
/**
 * The credit ledger (`credit_transactions`): reading a balance, charging AI work and giving credits
 * back. Every write locks the user row first, so concurrent charges never read the same balance.
 * Event keys are unique per user, so a retried charge or refund is a no-op.
 */
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { FREE_CREDITS } from '../../../lib/free-credits';
import { ConflictError } from './errors';

type Who = { userId: string; tenantId: string };
/**
 * Which lesson a charge was for (`credit_transactions.lesson_plan_id`), so publishing can refill
 * exactly what the lesson used. Work that runs before the lesson exists is tagged with its task id
 * and re-tagged with the lesson once it is saved (`tagLessonCharges`).
 */
export type ChargeFor = { lessonPlanId?: string | null };

/** The ledger's latest balance; before any ledger row, the profile's free credits. */
export const HEAD = `COALESCE((SELECT h.balance_after FROM credit_transactions h WHERE h.user_id=u.id
    ORDER BY h.id DESC LIMIT 1),
  CAST(JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile,'$.freeCredits')) AS UNSIGNED), ${FREE_CREDITS})`;

export async function creditBalanceOf({ userId, tenantId }: Who): Promise<number> {
  return (await monthlyBalance({ userId, tenantId })).remaining;
}

/** A number formatter for the locale a person chose in regional settings (English when unset). */
export function localeNumberFormat(language?: string | null, region?: string | null) {
  try {
    const locale = language ? (region ? `${language}-${region}` : language) : region ? `en-${region}` : 'en';
    return new Intl.NumberFormat(locale).format;
  } catch {
    return new Intl.NumberFormat('en').format;
  }
}

/** Reads the person's regional language and region to format numbers in messages to them. */
export async function numberFormatFor({ userId, tenantId }: Who) {
  try {
    const [r] = await gatewayQuery([
      {
        sql: `SELECT JSON_UNQUOTE(JSON_EXTRACT(s.v, '$.language')), JSON_UNQUOTE(JSON_EXTRACT(s.v, '$.region'))
          FROM (SELECT COALESCE(p.regional_settings, JSON_EXTRACT(u.learning_profile, '$.regionalSettings')) AS v
            FROM users u LEFT JOIN user_preferences p ON p.user_id = u.id
            WHERE u.id = ? AND u.tenant_id = ?) s`,
        params: [userId, tenantId],
      },
    ]);
    const [language, region] = (r?.rows?.[0] ?? []) as (string | null)[];
    return localeNumberFormat(language, region);
  } catch {
    return localeNumberFormat();
  }
}

/** Throws a plain-language 409 when the balance can't cover `needed` credits. */
export async function requireCredits(who: Who, needed: number) {
  const balance = await creditBalanceOf(who);
  if (balance >= needed) return balance;
  const n = await numberFormatFor(who);
  throw new ConflictError(
    `This needs about ${n(needed)} credits and you have ${n(balance)}. Review your monthly plan in Settings → Billing.`,
    'INSUFFICIENT_CREDITS',
    { needed, balance },
  );
}

/**
 * Adds a signed amount to the ledger: negative for usage, positive for a refund. A charge never
 * takes the balance below zero (work that already ran is not undone). Returns false when this event
 * was already recorded.
 */
export async function postCredits(
  who: Who,
  key: string,
  type: 'usage' | 'adjustment' | 'grant',
  amount: number,
  { lessonPlanId }: ChargeFor = {},
) {
  if (!Number.isSafeInteger(amount) || amount === 0) return false;
  const scope = [who.userId, who.tenantId];
  const [, insert] = await gatewayQuery(
    [
      { sql: "SELECT id FROM users WHERE id=? AND tenant_id=? AND status='active' FOR UPDATE", params: scope },
      {
        sql: `INSERT IGNORE INTO credit_transactions
            (user_id,event_key,event_type,lesson_plan_id,delta,balance_after)
          SELECT h.id, ?, ?, ?, GREATEST(h.b + ?, 0) - h.b, GREATEST(h.b + ?, 0)
          FROM (SELECT u.id, ${HEAD} AS b FROM users u
            WHERE u.id=? AND u.tenant_id=? AND u.status='active') h`,
        params: [key.slice(0, 128), type, lessonPlanId?.slice(0, 36) ?? null, amount, amount, ...scope],
      },
      {
        sql: `UPDATE users u SET u.learning_profile=JSON_SET(COALESCE(u.learning_profile, JSON_OBJECT()),
            '$.freeCredits', (SELECT t.balance_after FROM credit_transactions t WHERE t.user_id=u.id
              ORDER BY t.id DESC LIMIT 1))
          WHERE u.id=? AND u.tenant_id=? AND EXISTS (SELECT 1 FROM credit_transactions t WHERE t.user_id=u.id)`,
        params: scope,
      },
    ],
    { transaction: true },
  );
  return !!insert?.affectedRows;
}

/** Moves charges tagged with a task (or other placeholder) onto the lesson it produced. */
export async function tagLessonCharges(who: Who, from: string, lessonPlanId: string) {
  if (from === lessonPlanId) return;
  await gatewayQuery([
    {
      sql: `UPDATE credit_transactions t JOIN users u ON u.id = t.user_id
        SET t.lesson_plan_id = ? WHERE t.user_id = ? AND u.tenant_id = ? AND t.lesson_plan_id = ?`,
      params: [lessonPlanId, who.userId, who.tenantId, from],
    },
  ]).catch((e: Error) => console.warn('[credits] tagging failed', from, e.message));
}

/** Charges AI work. A failure to record it is logged, never shown as the work failing. */
export async function chargeCredits(who: Who, key: string, credits: number, chargeFor: ChargeFor = {}) {
  try {
    return await postCredits(who, key, 'usage', -Math.abs(credits), chargeFor);
  } catch (e) {
    console.warn('[credits] charge failed', key, (e as Error).message);
    return false;
  }
}

const FEATURE_LABEL: Record<string, string> = {
  lesson_writer: 'Lesson writing',
  lesson_outline: 'Lesson outline',
  lesson_focus: 'Lesson focus',
  model_plan: 'Model plan',
  home_intent: 'Prompt check',
  studio_markers: '3D marker suggestions',
  studio_marker_ideas: '3D marker suggestions',
  voice: 'Read aloud',
  lesson_picture: 'Lesson picture',
  chat: 'AI answer',
};
export const TASK_LABEL: Record<string, string> = {
  plan_generate: 'Lesson generation',
  image_generate: 'Illustration',
};

/** The latest ledger entries, labelled for people. */
export async function creditHistory({ userId, tenantId }: Who, limit = 30) {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT t.event_key, t.event_type, CAST(t.delta AS CHAR), CAST(t.balance_after AS CHAR),
          DATE_FORMAT(t.created_at, '%Y-%m-%dT%H:%i:%s.000Z'), lt.kind, COALESCE(lp.title, rp.title)
        FROM credit_transactions t JOIN users u ON u.id = t.user_id
        LEFT JOIN lesson_plans lp ON t.event_key LIKE 'refill:%' AND lp.id = t.lesson_plan_id
        LEFT JOIN credit_refills rf ON t.event_key LIKE 'takeback:%' AND rf.id = SUBSTRING(t.event_key, 10)
        LEFT JOIN lesson_plans rp ON rp.id = rf.plan_id
        LEFT JOIN learning_tasks lt ON lt.owner_id = t.user_id
          AND t.event_key IN (CONCAT('task:', lt.id), CONCAT('refund:', lt.id))
        WHERE t.user_id = ? AND u.tenant_id = ?
        ORDER BY t.id DESC LIMIT ${Math.min(Math.max(1, limit), 100)}`,
      params: [userId, tenantId],
    },
  ]);
  return ((r?.rows ?? []) as (string | null)[][]).map(([key, type, delta, balance, at, kind, title]) => {
    const [prefix, feature] = key!.split(':');
    const label =
      prefix === 'ai'
        ? (FEATURE_LABEL[feature!] ?? 'AI answer')
        : prefix === 'task'
          ? (TASK_LABEL[kind ?? ''] ?? 'Background AI task')
          : prefix === 'refund'
            ? `Refund · ${TASK_LABEL[kind ?? ''] ?? 'task that didn’t finish'}`
            : prefix === 'thumbnail'
              ? `Cover picture · ${feature === 'scene' ? 'simulation' : 'lesson'}`
            : prefix === 'publish-reward'
              ? 'Reward · lesson published to Discover'
              : prefix === 'workshop-reward'
                ? 'Reward · Academy workshop hosted'
              : prefix === 'passport-reward'
                ? 'Reward · Pioneer Passport completed'
                : prefix === 'pioneer-welcome'
                  ? 'Welcome to LessonCloud Pioneers'
              : prefix === 'refill'
                ? `Publish & Refill · ${title ?? 'lesson on Discover'}`
                : prefix === 'admin-grant'
                  ? 'Added by the LessonCloud team'
                : prefix === 'admin-remove'
                  ? 'Removed by the LessonCloud team'
                : prefix === 'takeback'
                  ? `Refill taken back · ${title ?? 'lesson left Discover'}`
                  : type === 'renewal'
                ? 'Monthly token top-up'
                : type === 'opening' || key === 'initial'
                  ? 'Free credits'
                  : 'Adjustment';
    return { label, delta: Number(delta), balance: Number(balance), at: at! };
  });
}

