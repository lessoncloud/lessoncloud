import 'server-only';
import { featureLabel } from '@/lib/ai-features';
import { maybe, num, read, sql, str } from './db';
import { param, type Search } from './queries';

export const PERIODS = [7, 30, 90] as const;
/** Someone is flagged above both limits: this many credits in 24 hours, and this many times their usual day. */
export const PERSON_LIMIT = { credits: 15_000, times: 5 };
export const TOTAL_LIMIT = { credits: 50_000, times: 3 };
/** The days before the last 24 hours that "usual" is averaged over. */
export const USUAL_DAYS = 28;
const TOP = 25;

/** Charges for AI work, and refunds of work that didn't finish. Grants, top-ups and refills are not AI use. */
const AI = `(t.event_type = 'usage' OR t.event_key LIKE 'refund:%')`;
const since = (days: number) => `t.created_at >= UTC_DATE() - INTERVAL ${days - 1} DAY`;
/** `ai:lesson_writer`, `thumbnail:scene`, or `task:` with the kind of background work. */
const FEATURE = `CASE WHEN t.event_key LIKE 'ai:%' OR t.event_key LIKE 'thumbnail:%' THEN SUBSTRING_INDEX(t.event_key, ':', 2)
  ELSE CONCAT('task:', COALESCE((SELECT k.kind FROM learning_tasks k WHERE k.id = SUBSTRING_INDEX(t.event_key, ':', -1)), 'other')) END`;
const RUNS = `COALESCE(SUM(t.event_type = 'usage'), 0)`;
const CREDITS = 'COALESCE(-SUM(t.delta), 0)';

const DAY = 'UTC_TIMESTAMP(3) - INTERVAL 1 DAY';
const recent = (group: string) => `SELECT ${group ? `${group},` : ''} COALESCE(-SUM(IF(t.created_at > ${DAY}, t.delta, 0)), 0) AS today,
    COALESCE(-SUM(IF(t.created_at > ${DAY}, 0, t.delta)), 0) / ${USUAL_DAYS} AS usual
  FROM credit_transactions t WHERE ${AI} AND t.created_at > UTC_TIMESTAMP(3) - INTERVAL ${USUAL_DAYS + 1} DAY`;
const above = (limit: { credits: number; times: number }) => `x.today >= ${limit.credits} AND x.today >= ${limit.times} * x.usual`;

const unusualStatements = () => [
  sql(`SELECT x.user_id, x.today, x.usual, u.full_name FROM (${recent('t.user_id')} GROUP BY t.user_id) x JOIN users u ON u.id = x.user_id
        WHERE ${above(PERSON_LIMIT)} ORDER BY x.today DESC LIMIT 20`),
  sql(`SELECT x.today, x.usual FROM (${recent('')}) x WHERE ${above(TOTAL_LIMIT)}`),
];

/** For the daily check: how many people, and whether everyone together, used far more AI than usual in the last 24 hours. */
export async function unusualUse(): Promise<{ people: number; total: boolean }> {
  const [people, total] = await read(...unusualStatements());
  return { people: people.length, total: total.length > 0 };
}

export async function aiUsage(search: Search) {
  const asked = Number(param(search, 'days'));
  const days = PERIODS.find((p) => p === asked) ?? 30;
  const [features, plans, people, daily, [totals], unusual, overall] = await read(
    sql(`SELECT t.feature, ${CREDITS} AS credits, ${RUNS} AS runs, COUNT(DISTINCT t.user_id) AS people
           FROM (SELECT t.user_id, t.event_type, t.delta, ${FEATURE} AS feature FROM credit_transactions t WHERE ${AI} AND ${since(days)}) t
          GROUP BY t.feature ORDER BY credits DESC`),
    sql(`SELECT COALESCE(s.plan_code, 'free') AS plan, ${CREDITS} AS credits, COUNT(DISTINCT t.user_id) AS people
           FROM credit_transactions t LEFT JOIN subscriptions s ON s.user_id = t.user_id AND s.status = 'active' WHERE ${AI} AND ${since(days)} GROUP BY 1 ORDER BY credits DESC`),
    sql(`SELECT t.user_id, u.full_name, w.name AS workspace, COALESCE(s.plan_code, 'free') AS plan, ${CREDITS} AS credits, ${RUNS} AS runs
           FROM credit_transactions t JOIN users u ON u.id = t.user_id JOIN tenants w ON w.id = u.tenant_id LEFT JOIN subscriptions s ON s.user_id = u.id AND s.status = 'active'
          WHERE ${AI} AND ${since(days)} GROUP BY t.user_id, u.full_name, w.name, s.plan_code ORDER BY credits DESC, t.user_id LIMIT ${TOP}`),
    sql(`SELECT DATE_FORMAT(t.created_at, '%Y-%m-%d') AS day, ${CREDITS} AS credits FROM credit_transactions t WHERE ${AI} AND ${since(days)} GROUP BY 1`),
    sql(`SELECT ${CREDITS} AS credits, ${RUNS} AS runs, COUNT(DISTINCT t.user_id) AS people,
            (SELECT COALESCE(-SUM(t.delta), 0) FROM credit_transactions t WHERE ${AI} AND t.created_at < UTC_DATE() - INTERVAL ${days - 1} DAY
              AND t.created_at >= UTC_DATE() - INTERVAL ${2 * days - 1} DAY) AS before_credits
           FROM credit_transactions t WHERE ${AI} AND ${since(days)}`),
    ...unusualStatements(),
  );
  const perDay = new Map(daily.map((d) => [str(d.day), num(d.credits)]));
  const today = new Date();
  return {
    days,
    credits: num(totals?.credits),
    runs: num(totals?.runs),
    people: num(totals?.people),
    before: num(totals?.before_credits),
    daily: Array.from({ length: days }, (_, i) => {
      const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (days - 1 - i))).toISOString().slice(0, 10);
      // A refund can be larger than that day's use; a bar can't go below zero.
      return { date, values: [Math.max(0, perDay.get(date) ?? 0)] };
    }),
    features: features.map((f) => ({ key: str(f.feature), label: featureLabel(str(f.feature)), credits: num(f.credits), runs: num(f.runs), people: num(f.people) })),
    plans: plans.map((p) => ({ plan: str(p.plan), credits: num(p.credits), people: num(p.people) })),
    top: people.map((p) => ({ id: str(p.user_id), name: str(p.full_name), workspace: maybe(p.workspace), plan: str(p.plan), credits: num(p.credits), runs: num(p.runs) })),
    unusual: unusual.map((p) => ({ id: str(p.user_id), name: str(p.full_name), today: num(p.today), usual: Math.round(num(p.usual)) })),
    totalUnusual: overall[0] ? { today: num(overall[0].today), usual: Math.round(num(overall[0].usual)) } : null,
  };
}
