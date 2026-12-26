/**
 * The credit ledger (`credit_transactions`): reading a balance, charging AI work and giving credits
 * back. Every write locks the user row first, so concurrent charges never read the same balance.
 * Event keys are unique per user, so a retried charge or refund is a no-op.
 */
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { FREE_CREDITS } from '../../../lib/free-credits';
import { ConflictError } from './errors';

type Who = { userId: string; tenantId: string };

/** The ledger's latest balance; before any ledger row, the profile's free credits. */
const HEAD = `COALESCE((SELECT h.balance_after FROM credit_transactions h WHERE h.user_id=u.id
    ORDER BY h.id DESC LIMIT 1),
  CAST(JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile,'$.freeCredits')) AS UNSIGNED), ${FREE_CREDITS})`;

export async function creditBalanceOf({ userId, tenantId }: Who): Promise<number> {
  const [r] = await gatewayQuery([
    { sql: `SELECT CAST(${HEAD} AS CHAR) FROM users u WHERE u.id=? AND u.tenant_id=?`, params: [userId, tenantId] },
  ]);
  const value = r?.rows?.[0]?.[0];
  return value === undefined ? 0 : Number(value);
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
    `This needs about ${n(needed)} credits and you have ${n(balance)}. Renew your free credits in Settings → Billing, then try again.`,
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
  type: 'usage' | 'adjustment',
  amount: number,
) {
  if (!Number.isSafeInteger(amount) || amount === 0) return false;
  const scope = [who.userId, who.tenantId];
  const [, insert] = await gatewayQuery(
    [
      { sql: "SELECT id FROM users WHERE id=? AND tenant_id=? AND status='active' FOR UPDATE", params: scope },
      {
        sql: `INSERT IGNORE INTO credit_transactions (user_id,event_key,event_type,delta,balance_after)
          SELECT h.id, ?, ?, GREATEST(h.b + ?, 0) - h.b, GREATEST(h.b + ?, 0)
          FROM (SELECT u.id, ${HEAD} AS b FROM users u
            WHERE u.id=? AND u.tenant_id=? AND u.status='active') h`,
        params: [key.slice(0, 128), type, amount, amount, ...scope],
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

/** Charges AI work. A failure to record it is logged, never shown as the work failing. */
export async function chargeCredits(who: Who, key: string, credits: number) {
  try {
    return await postCredits(who, key, 'usage', -Math.abs(credits));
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
  chat: 'AI answer',
};
const TASK_LABEL: Record<string, string> = {
  plan_generate: 'Lesson generation',
  image_generate: 'Illustration',
};

/** The latest ledger entries, labelled for people. */
export async function creditHistory({ userId, tenantId }: Who, limit = 30) {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT t.event_key, t.event_type, CAST(t.delta AS CHAR), CAST(t.balance_after AS CHAR),
          DATE_FORMAT(t.created_at, '%Y-%m-%dT%H:%i:%s.000Z'), lt.kind
        FROM credit_transactions t JOIN users u ON u.id = t.user_id
        LEFT JOIN learning_tasks lt ON lt.owner_id = t.user_id
          AND t.event_key IN (CONCAT('task:', lt.id), CONCAT('refund:', lt.id))
        WHERE t.user_id = ? AND u.tenant_id = ?
        ORDER BY t.id DESC LIMIT ${Math.min(Math.max(1, limit), 100)}`,
      params: [userId, tenantId],
    },
  ]);
  return ((r?.rows ?? []) as string[][]).map(([key, type, delta, balance, at, kind]) => {
    const [prefix, feature] = key!.split(':');
    const label =
      prefix === 'ai'
        ? (FEATURE_LABEL[feature!] ?? 'AI answer')
        : prefix === 'task'
          ? (TASK_LABEL[kind ?? ''] ?? 'Background AI task')
          : prefix === 'refund'
            ? `Refund · ${TASK_LABEL[kind ?? ''] ?? 'task that didn’t finish'}`
            : prefix === 'publish-reward'
              ? 'Reward · lesson published to Discover'
              : type === 'renewal'
                ? 'Free credits renewed'
                : type === 'opening' || key === 'initial'
                  ? 'Free credits'
                  : 'Adjustment';
    return { label, delta: Number(delta), balance: Number(balance), at: at! };
  });
}

