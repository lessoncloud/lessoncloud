import 'server-only';
import { ERASED_DOMAIN } from '@lessoncloud/db/privacy';
import { PLAN_CHANGED } from '@lessoncloud/db/plan-requests';
import { cohorts, institutionHealth, WEEKS } from '@/lib/analytics';
import { iso, isoOf, num, read, sql, str } from './db';
import { param, type Search } from './queries';

export const PERIODS = [7, 30, 90] as const;
/** The most institutions listed. */
export const INSTITUTIONS = 100;

/**
 * Everyone but the admin team and closed accounts, as `u`. Using LessonCloud means having it open
 * while signed in: the browser's sign-in is renewed as a new `sessions` row every few minutes, and
 * those rows are kept, so they are the record of the days someone was here.
 */
export const PEOPLE = `u.email NOT LIKE '%${ERASED_DOMAIN}' AND NOT EXISTS (SELECT 1 FROM platform_access pa WHERE pa.user_id = u.id AND pa.revoked_at IS NULL)`;
const LEARNER = `EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND ur.tenant_id = u.tenant_id AND r.name = 'Learner')`;
export const TEACHERS = `${PEOPLE} AND NOT ${LEARNER}`;
const PAID = "s.plan_code <> 'free' AND s.status = 'active' AND COALESCE(s.provider, '') <> 'pioneer'";
const yes = (condition: string) => `CAST(COALESCE(SUM(${condition}), 0) AS SIGNED)`;
const MONDAY = (column: string) => `DATE(${column}) - INTERVAL WEEKDAY(${column}) DAY`;

export async function analytics(search: Search) {
  const asked = Number(param(search, 'days'));
  const days = PERIODS.find((p) => p === asked) ?? 30;
  const start = `UTC_DATE() - INTERVAL ${days - 1} DAY`;
  const before = `UTC_DATE() - INTERVAL ${2 * days - 1} DAY`;
  const firstWeek = `${MONDAY('UTC_DATE()')} - INTERVAL ${WEEKS - 1} WEEK`;
  const now = Date.now();

  const [[totals], [seen], daily, [steps], sizes, returns, [plans], institutions] = await read(
    sql(`SELECT COUNT(*) AS everyone, ${yes(`u.created_at >= ${start}`)} AS joined, ${yes(`u.created_at >= ${before} AND u.created_at < ${start}`)} AS joined_before FROM users u WHERE ${PEOPLE}`),
    sql(`SELECT COUNT(DISTINCT IF(v.created_at >= ${start}, v.user_id, NULL)) AS active, COUNT(DISTINCT IF(v.created_at < ${start}, v.user_id, NULL)) AS active_before
           FROM sessions v JOIN users u ON u.id = v.user_id WHERE v.created_at >= ${before} AND ${PEOPLE}`),
    sql(`SELECT DATE_FORMAT(v.created_at, '%Y-%m-%d') AS day, COUNT(DISTINCT v.user_id) AS n
           FROM sessions v JOIN users u ON u.id = v.user_id WHERE v.created_at >= ${start} AND ${PEOPLE} GROUP BY 1`),
    sql(`SELECT COUNT(*) AS joined, ${yes('x.lesson IS NOT NULL')} AS lesson, ${yes('x.lesson <= x.created_at + INTERVAL 7 DAY')} AS soon,
                ${yes('x.lesson IS NOT NULL AND x.returned')} AS returned, ${yes('x.lesson IS NOT NULL AND x.returned AND x.released')} AS released
           FROM (SELECT u.created_at, (SELECT MIN(l.created_at) FROM lesson_plans l WHERE l.owner_id = u.id) AS lesson,
                        EXISTS (SELECT 1 FROM sessions v WHERE v.user_id = u.id AND v.created_at >= DATE(u.created_at) + INTERVAL 1 DAY) AS returned,
                        EXISTS (SELECT 1 FROM lesson_plan_releases p WHERE p.owner_id = u.id) AS released
                   FROM users u WHERE u.created_at >= ${start} AND ${TEACHERS}) x`),
    sql(`SELECT DATE_FORMAT(${MONDAY('u.created_at')}, '%Y-%m-%d') AS week, COUNT(*) AS n FROM users u WHERE u.created_at >= ${firstWeek} AND ${PEOPLE} GROUP BY 1`),
    sql(`SELECT x.week, x.after_weeks, COUNT(DISTINCT x.id) AS n
           FROM (SELECT u.id, DATE_FORMAT(${MONDAY('u.created_at')}, '%Y-%m-%d') AS week, FLOOR(DATEDIFF(v.created_at, ${MONDAY('u.created_at')}) / 7) AS after_weeks
                   FROM users u JOIN sessions v ON v.user_id = u.id WHERE u.created_at >= ${firstWeek} AND ${PEOPLE}) x
          GROUP BY x.week, x.after_weeks`),
    sql(
      `SELECT COUNT(*) AS teachers, ${yes(`EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND ${PAID})`)} AS paid,
              ${yes("EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.plan_code <> 'free' AND s.status = 'active' AND s.provider = 'pioneer')")} AS pioneers,
              ${yes(`EXISTS (SELECT 1 FROM audit_logs q WHERE q.actor_id = u.id AND q.action = 'plan.requested' AND q.created_at >= ${start})`)} AS asked,
              ${yes(`EXISTS (SELECT 1 FROM platform_events e WHERE e.target_id = u.id AND e.action = ? AND e.created_at >= ${start} AND JSON_UNQUOTE(JSON_EXTRACT(e.details, '$.plan')) <> 'free')`)} AS moved
         FROM users u WHERE ${TEACHERS}`,
      [PLAN_CHANGED],
    ),
    sql(`SELECT t.id, t.name, t.status, t.created_at, (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.id AND u.status <> 'suspended' AND ${PEOPLE}) AS members,
                COALESCE(v.active, 0) AS active, v.last_seen, (SELECT COUNT(*) FROM lesson_plans l WHERE l.tenant_id = t.id AND l.created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY) AS lessons,
                (SELECT CAST(COALESCE(-SUM(c.delta), 0) AS SIGNED) FROM credit_transactions c JOIN users u ON u.id = c.user_id
                  WHERE u.tenant_id = t.id AND c.event_type = 'usage' AND c.created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY) AS credits
           FROM tenants t LEFT JOIN (SELECT v.tenant_id, MAX(v.created_at) AS last_seen, COUNT(DISTINCT IF(v.created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY, v.user_id, NULL)) AS active
                  FROM sessions v JOIN users u ON u.id = v.user_id WHERE ${PEOPLE} GROUP BY v.tenant_id) v ON v.tenant_id = t.id
          WHERE t.kind = 'organization' ORDER BY active DESC, v.last_seen DESC, t.name LIMIT ${INSTITUTIONS}`),
  );

  const perDay = new Map(daily.map((d) => [str(d.day), num(d.n)]));
  return {
    days,
    everyone: num(totals?.everyone),
    joined: num(totals?.joined),
    joinedBefore: num(totals?.joined_before),
    active: num(seen?.active),
    activeBefore: num(seen?.active_before),
    daily: Array.from({ length: days }, (_, i) => {
      const date = new Date(now - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
      return { date, values: [perDay.get(date) ?? 0] };
    }),
    steps: { joined: num(steps?.joined), lesson: num(steps?.lesson), soon: num(steps?.soon), returned: num(steps?.returned), released: num(steps?.released) },
    cohorts: cohorts(
      sizes.map((s) => ({ week: str(s.week), n: num(s.n) })),
      returns.map((r) => ({ week: str(r.week), after: num(r.after_weeks), n: num(r.n) })),
      now,
    ),
    plans: { teachers: num(plans?.teachers), paid: num(plans?.paid), pioneers: num(plans?.pioneers), asked: num(plans?.asked), moved: num(plans?.moved) },
    institutions: institutions.map((t) => {
      const item = {
        id: str(t.id), name: str(t.name), status: str(t.status), createdAt: isoOf(t.created_at), members: num(t.members),
        active: num(t.active), lessons: num(t.lessons), credits: num(t.credits), lastSeen: iso(t.last_seen),
      };
      return { ...item, health: institutionHealth(item, now) };
    }),
  };
}
