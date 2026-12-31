import 'server-only';
import { ENDING_PLAN, OPEN_PLAN_REQUEST } from '@lessoncloud/db/plan-requests';
import { iso, isoOf, like, maybe, num, read, sql, str } from './db';
import { PAGE_SIZE, pageOf, param, type Search } from './queries';

export const PLAN_VIEWS = ['requests', 'ending', 'paid'] as const;
/** How far ahead the "Ending soon" view looks. */
export const ENDING_DAYS = 30;

const PEOPLE = "JOIN users u ON u.id = s.user_id AND u.status = 'active' JOIN tenants t ON t.id = u.tenant_id";
const REQUESTS = `audit_logs f JOIN subscriptions s ON s.user_id = f.actor_id ${PEOPLE}`;
const SUBSCRIPTIONS = `subscriptions s ${PEOPLE}`;

/** People who asked for a plan (oldest first), plans that end soon, or everyone on a paid plan. */
export async function listPlans(search: Search) {
  const view = PLAN_VIEWS.find((v) => v === param(search, 'show')) ?? 'requests';
  const page = pageOf(search);
  const q = param(search, 'q');
  const from = view === 'requests' ? REQUESTS : SUBSCRIPTIONS;
  const where = `${
    view === 'requests'
      ? OPEN_PLAN_REQUEST
      : view === 'ending'
        ? `${ENDING_PLAN} AND s.period_end <= UTC_TIMESTAMP(3) + INTERVAL ${ENDING_DAYS} DAY`
        : "s.plan_code <> 'free' AND s.status = 'active'"
  }${q ? ' AND (u.full_name LIKE ? OR u.email LIKE ?)' : ''}`;
  const params = q ? [like(q), like(q)] : [];
  const [rows, [totals]] = await read(
    sql(
      `SELECT u.id, u.full_name, u.email, t.name AS workspace, s.plan_code, s.provider, s.provider_subscription_id, s.period_start, s.period_end,
              ${view === 'requests' ? "JSON_UNQUOTE(JSON_EXTRACT(f.after_state, '$.plan')) AS wants, f.created_at AS asked_at" : 'NULL AS wants, NULL AS asked_at'}
         FROM ${from} WHERE ${where}
        ORDER BY ${view === 'requests' ? 'f.created_at' : 's.period_end IS NULL, s.period_end'}, u.id LIMIT ? OFFSET ?`,
      [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
    ),
    sql(`SELECT COUNT(*) AS n FROM ${from} WHERE ${where}`, params),
  );
  const total = num(totals?.n);
  return {
    view,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    items: rows.map((r) => ({
      id: str(r.id),
      name: str(r.full_name),
      email: str(r.email),
      workspace: str(r.workspace),
      plan: str(r.plan_code),
      pioneer: r.provider === 'pioneer',
      /** A payment provider runs this plan, so it can't be changed here. */
      external: !!r.provider_subscription_id || !['', 'manual', 'pioneer'].includes(str(r.provider)),
      startedAt: iso(r.period_start),
      endsAt: iso(r.period_end),
      wants: maybe(r.wants),
      askedAt: r.asked_at ? isoOf(r.asked_at) : null,
    })),
  };
}

/** For the overview: open requests, and plans that end within a week. */
export async function planCounts() {
  const [[a], [b]] = await read(
    sql(`SELECT COUNT(*) AS n FROM ${REQUESTS} WHERE ${OPEN_PLAN_REQUEST}`),
    sql(`SELECT COUNT(*) AS n FROM ${SUBSCRIPTIONS} WHERE ${ENDING_PLAN} AND s.period_end <= UTC_TIMESTAMP(3) + INTERVAL 7 DAY`),
  );
  return { requests: num(a?.n), ending: num(b?.n) };
}
