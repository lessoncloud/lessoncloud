import 'server-only';
import { VIEW_ACTIONS } from '@/lib/format';
import type { GatewayParam } from '@lessoncloud/db/db-gateway';
import { iso, isoOf, json, like, maybe, num, read, sql, str, type Row } from './db';
import { BALANCE, creditLabel } from './credits';
import { env } from './env';
import { ERASED_DOMAIN } from '@lessoncloud/db/privacy';
import { DAILY_JOB_DONE, DAILY_JOB_LATE_HOURS } from '@lessoncloud/db/team-alerts';

export const PAGE_SIZE = 25;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = (value: string) => UUID.test(value);

export type Search = Record<string, string | string[] | undefined>;
/** One search-parameter value, trimmed and bounded. */
export const param = (search: Search, key: string) => {
  const value = search[key];
  return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 120) ?? '';
};
export const pageOf = (search: Search) =>
  Math.min(10_000, Math.max(1, Number.parseInt(param(search, 'page'), 10) || 1));
const oneOf = <T extends string>(value: string, allowed: readonly T[]) =>
  allowed.includes(value as T) ? (value as T) : null;

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
}

class Where {
  private readonly parts: string[] = [];
  readonly params: GatewayParam[] = [];
  add(text: string, ...params: GatewayParam[]) {
    this.parts.push(text);
    this.params.push(...params);
  }
  toString() {
    return this.parts.length ? `WHERE ${this.parts.join(' AND ')}` : '';
  }
}

async function paged<T>(
  input: { select: string; from: string; where: Where; order: string; page: number },
  map: (row: Row) => T,
): Promise<Page<T>> {
  const [rows, totals] = await read(
    sql(`SELECT ${input.select} FROM ${input.from} ${input.where} ORDER BY ${input.order} LIMIT ? OFFSET ?`, [
      ...input.where.params,
      PAGE_SIZE,
      (input.page - 1) * PAGE_SIZE,
    ]),
    sql(`SELECT COUNT(*) AS n FROM ${input.from} ${input.where}`, input.where.params),
  );
  const total = num(totals![0]?.n);
  return { items: rows!.map(map), total, page: input.page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

// ------------------------------------------------------------------ overview

const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);

function series(rows: Row[], days: number, keys: string[]) {
  const found = new Map(rows.map((row) => [str(row.d), row]));
  return Array.from({ length: days }, (_, index) => {
    const date = day(days - 1 - index);
    return { date, values: keys.map((key) => num(found.get(date)?.[key])) };
  });
}

/** Queue health, read by the overview, jobs and system pages. */
const QUEUE = sql(
  `SELECT CAST(COALESCE(SUM(status = 'queued'), 0) AS SIGNED) AS queued, CAST(COALESCE(SUM(status = 'active'), 0) AS SIGNED) AS active,
          CAST(COALESCE(SUM(status = 'failed' AND finished_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY), 0) AS SIGNED) AS failed,
          CAST(COALESCE(SUM(status = 'completed' AND finished_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY), 0) AS SIGNED) AS completed,
          CAST(COALESCE(SUM(status = 'queued' AND created_at < UTC_TIMESTAMP(3) - INTERVAL 1 DAY), 0) AS SIGNED) AS stale,
          TIMESTAMPDIFF(SECOND, MIN(IF(status = 'queued', created_at, NULL)), UTC_TIMESTAMP(3)) AS oldest,
          MAX(started_at) AS last_claim
     FROM jobs`,
);
export interface QueueHealth {
  queued: number;
  active: number;
  failed: number;
  completed: number;
  stale: number;
  oldestSeconds: number | null;
  lastClaim: string | null;
  /** Work has waited over two minutes and nothing has been picked up in that time. */
  stalled: boolean;
}
function queueHealth(row: Row | undefined): QueueHealth {
  const oldestSeconds = row?.oldest === null || row?.oldest === undefined ? null : num(row.oldest);
  const lastClaim = iso(row?.last_claim);
  return {
    queued: num(row?.queued),
    active: num(row?.active),
    failed: num(row?.failed),
    completed: num(row?.completed),
    stale: num(row?.stale),
    oldestSeconds,
    lastClaim,
    stalled:
      oldestSeconds !== null && oldestSeconds > 120 && (!lastClaim || Date.now() - Date.parse(lastClaim) > 120_000),
  };
}

const VIEWS = VIEW_ACTIONS.map((action) => `'${action}'`).join(', ');
const EVENT_SELECT = `e.id, e.action, e.target_id, e.details, e.created_at, e.actor_id, actor.full_name AS actor_name,
  COALESCE(target_user.full_name, target_tenant.name) AS target_name,
  CASE WHEN target_user.id IS NOT NULL THEN 'user' WHEN target_tenant.id IS NOT NULL THEN 'workspace' END AS target_kind`;
const EVENT_FROM = `platform_events e LEFT JOIN users actor ON actor.id = e.actor_id
  LEFT JOIN users target_user ON target_user.id = e.target_id LEFT JOIN tenants target_tenant ON target_tenant.id = e.target_id`;

export interface PlatformEvent {
  id: string;
  action: string;
  actor: string | null;
  targetId: string | null;
  targetName: string | null;
  targetKind: 'user' | 'workspace' | null;
  details: Record<string, unknown>;
  createdAt: string;
}
const toEvent = (row: Row): PlatformEvent => ({
  id: str(row.id),
  action: str(row.action),
  actor: maybe(row.actor_name),
  targetId: maybe(row.target_id),
  targetName: maybe(row.target_name),
  targetKind: maybe(row.target_kind) as PlatformEvent['targetKind'],
  details: json(row.details),
  createdAt: isoOf(row.created_at),
});

/** Feedback, as `f`, that nobody has resolved. */
export const UNRESOLVED = `NOT EXISTS (SELECT 1 FROM platform_events r WHERE r.action = 'platform.feedback.resolved' AND r.target_id = f.id)`;

/** When the web app's daily job last finished, and whether it is overdue. */
function dailyJob(value: Row[string] | undefined) {
  const at = iso(value);
  return { at, late: !at || Date.now() - Date.parse(at) > DAILY_JOB_LATE_HOURS * 3_600_000 };
}

export async function overview() {
  const [[totals], signups, jobs, [queue], [attention], events] = await read(
    sql(`SELECT
      (SELECT COUNT(*) FROM users WHERE status = 'active') AS accounts,
      (SELECT COUNT(*) FROM users WHERE created_at > UTC_TIMESTAMP(3) - INTERVAL 7 DAY) AS accounts_new,
      (SELECT COUNT(DISTINCT user_id) FROM sessions WHERE created_at > UTC_TIMESTAMP(3) - INTERVAL 7 DAY) AS people_active,
      (SELECT COUNT(*) FROM tenants WHERE kind = 'organization') AS institutions,
      (SELECT COUNT(*) FROM tenants WHERE kind = 'personal') AS personal,
      (SELECT COUNT(*) FROM lesson_plans) AS lessons,
      (SELECT COUNT(*) FROM lesson_plans WHERE created_at > UTC_TIMESTAMP(3) - INTERVAL 7 DAY) AS lessons_new,
      (SELECT COUNT(*) FROM public_lesson_entries) AS public_lessons`),
    sql(`SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, COUNT(*) AS n FROM users
          WHERE created_at >= UTC_DATE() - INTERVAL 29 DAY GROUP BY d`),
    sql(`SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, CAST(SUM(status = 'completed') AS SIGNED) AS completed,
                CAST(SUM(status = 'failed') AS SIGNED) AS failed
           FROM jobs WHERE created_at >= UTC_DATE() - INTERVAL 13 DAY GROUP BY d`),
    QUEUE,
    sql(`SELECT
      (SELECT COUNT(*) FROM feedback WHERE feature = 'contact' AND status = 'new') AS contacts,
      (SELECT COUNT(*) FROM audit_logs f WHERE f.action = 'feedback.submitted' AND ${UNRESOLVED}) AS feedback,
      (SELECT COUNT(*) FROM pioneers WHERE status = 'applied') AS pioneers,
      (SELECT COUNT(*) FROM platform_events WHERE action = 'platform.signin.failed' AND created_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY) AS failed_signins,
      (SELECT COUNT(*) FROM platform_access WHERE revoked_at IS NULL AND secret_cipher IS NULL) AS unenrolled,
      (SELECT COUNT(*) FROM platform_access WHERE revoked_at IS NULL AND role = 'PlatformAdmin' AND secret_cipher IS NOT NULL) AS admins,
      (SELECT MAX(created_at) FROM platform_events WHERE action = '${DAILY_JOB_DONE}') AS daily_job`),
    sql(`SELECT ${EVENT_SELECT} FROM ${EVENT_FROM} WHERE e.action NOT LIKE 'platform.sign%' AND e.action NOT IN ('platform.alert.sent', '${DAILY_JOB_DONE}', ${VIEWS}) ORDER BY e.created_at DESC LIMIT 6`),
  );
  return {
    accounts: num(totals?.accounts),
    accountsNew: num(totals?.accounts_new),
    peopleActive: num(totals?.people_active),
    institutions: num(totals?.institutions),
    personal: num(totals?.personal),
    lessons: num(totals?.lessons),
    lessonsNew: num(totals?.lessons_new),
    publicLessons: num(totals?.public_lessons),
    signups: series(signups!, 30, ['n']),
    jobs: series(jobs!, 14, ['completed', 'failed']),
    queue: queueHealth(queue),
    contacts: num(attention?.contacts),
    feedback: num(attention?.feedback),
    pioneers: num(attention?.pioneers),
    failedSignins: num(attention?.failed_signins),
    unenrolled: num(attention?.unenrolled),
    admins: num(attention?.admins),
    dailyJob: dailyJob(attention?.daily_job),
    events: events!.map(toEvent),
  };
}

// ---------------------------------------------------------------- workspaces

export interface WorkspaceRow {
  id: string;
  name: string;
  slug: string;
  kind: string;
  status: string;
  members: number;
  lessons: number;
  createdAt: string;
}

export function listWorkspaces(search: Search) {
  const where = new Where();
  const q = param(search, 'q');
  if (q) where.add('(t.name LIKE ? OR t.slug LIKE ? OR t.id = ?)', like(q), like(q), q);
  const kind = oneOf(param(search, 'kind'), ['organization', 'personal']);
  if (kind) where.add('t.kind = ?', kind);
  const status = oneOf(param(search, 'status'), ['active', 'suspended']);
  if (status) where.add('t.status = ?', status);
  return paged<WorkspaceRow>(
    {
      select: `t.id, t.name, t.slug, t.kind, t.status, t.created_at,
        (SELECT COUNT(*) FROM users u WHERE u.tenant_id = t.id) AS members,
        (SELECT COUNT(*) FROM lesson_plans l WHERE l.tenant_id = t.id) AS lessons`,
      from: 'tenants t',
      where,
      order: orderOf(search, { name: 't.name', members: 'members', lessons: 'lessons', created: 't.created_at' }, '-created', 't.id'),
      page: pageOf(search),
    },
    (row) => ({
      id: str(row.id),
      name: str(row.name),
      slug: str(row.slug),
      kind: str(row.kind),
      status: str(row.status),
      members: num(row.members),
      lessons: num(row.lessons),
      createdAt: isoOf(row.created_at),
    }),
  );
}

export interface ActivityRow {
  id: string;
  action: string;
  actor: string | null;
  workspaceId: string | null;
  workspace: string | null;
  entityType: string;
  entityId: string | null;
  createdAt: string;
}
const ACTIVITY_SELECT =
  'a.id, a.action, COALESCE(u.full_name, a.actor_label) AS actor, a.tenant_id, t.name AS workspace, a.entity_type, a.entity_id, a.created_at';
const ACTIVITY_FROM = 'audit_logs a LEFT JOIN users u ON u.id = a.actor_id LEFT JOIN tenants t ON t.id = a.tenant_id';
const toActivity = (row: Row): ActivityRow => ({
  id: str(row.id),
  action: str(row.action),
  actor: maybe(row.actor),
  workspaceId: maybe(row.tenant_id),
  workspace: maybe(row.workspace),
  entityType: str(row.entity_type),
  entityId: maybe(row.entity_id),
  createdAt: isoOf(row.created_at),
});

export async function getWorkspace(id: string) {
  if (!isId(id)) return null;
  const [[tenant], members, invites, [usage], activity] = await read(
    sql('SELECT id, name, slug, kind, status, suspended_at, suspended_reason, created_at FROM tenants WHERE id = ?', [id]),
    sql(
      `SELECT u.id, u.full_name, u.email, u.status, u.last_login_at, r.name AS role
         FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id LEFT JOIN roles r ON r.id = ur.role_id
        WHERE u.tenant_id = ? ORDER BY u.full_name, u.id LIMIT 200`,
      [id],
    ),
    sql(
      `SELECT id, email, role, expires_at, expires_at < UTC_TIMESTAMP(3) AS expired FROM invites
        WHERE tenant_id = ? AND accepted_at IS NULL ORDER BY created_at DESC LIMIT 50`,
      [id],
    ),
    sql(
      `SELECT (SELECT COUNT(*) FROM users WHERE tenant_id = ?) AS members,
              (SELECT COUNT(*) FROM lesson_plans WHERE tenant_id = ?) AS lessons,
              (SELECT COUNT(*) FROM public_lesson_entries WHERE tenant_id = ?) AS public_lessons,
              (SELECT COUNT(*) FROM learning_sources WHERE tenant_id = ?) AS files,
              (SELECT COUNT(*) FROM jobs WHERE tenant_id = ? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY) AS jobs`,
      [id, id, id, id, id],
    ),
    sql(`SELECT ${ACTIVITY_SELECT} FROM ${ACTIVITY_FROM} WHERE a.tenant_id = ? ORDER BY a.created_at DESC LIMIT 10`, [id]),
  );
  if (!tenant) return null;
  return {
    id: str(tenant.id),
    name: str(tenant.name),
    slug: str(tenant.slug),
    kind: str(tenant.kind),
    status: str(tenant.status),
    suspendedAt: iso(tenant.suspended_at),
    suspendedReason: maybe(tenant.suspended_reason),
    createdAt: isoOf(tenant.created_at),
    members: members!.map((row) => ({
      id: str(row.id),
      name: str(row.full_name),
      email: str(row.email),
      status: str(row.status),
      role: maybe(row.role),
      lastLoginAt: iso(row.last_login_at),
    })),
    invites: invites!.map((row) => ({
      id: str(row.id),
      email: str(row.email),
      role: str(row.role),
      expiresAt: isoOf(row.expires_at),
      expired: num(row.expired) === 1,
    })),
    usage: {
      members: num(usage?.members),
      lessons: num(usage?.lessons),
      publicLessons: num(usage?.public_lessons),
      files: num(usage?.files),
      jobs: num(usage?.jobs),
    },
    activity: activity!.map(toActivity),
  };
}

// ------------------------------------------------------------------ accounts

export interface AccountRow {
  id: string;
  name: string;
  email: string;
  status: string;
  role: string | null;
  workspaceId: string;
  workspace: string;
  platformRole: string | null;
  plan: string | null;
  credits: number;
  lastLoginAt: string | null;
  createdAt: string;
}
const ACCOUNT_SELECT = `u.id, u.full_name, u.email, u.status, u.last_login_at, u.created_at, u.tenant_id, t.name AS workspace,
  r.name AS role, a.role AS platform_role, (SELECT s.plan_code FROM subscriptions s WHERE s.user_id = u.id) AS plan_code, ${BALANCE} AS credits`;
const ACCOUNT_FROM = `users u JOIN tenants t ON t.id = u.tenant_id
  LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id LEFT JOIN roles r ON r.id = ur.role_id
  LEFT JOIN platform_access a ON a.user_id = u.id AND a.revoked_at IS NULL`;
const toAccount = (row: Row): AccountRow => ({
  id: str(row.id),
  name: str(row.full_name),
  email: str(row.email),
  status: str(row.status),
  role: maybe(row.role),
  workspaceId: str(row.tenant_id),
  workspace: str(row.workspace),
  platformRole: maybe(row.platform_role),
  plan: maybe(row.plan_code),
  credits: num(row.credits),
  lastLoginAt: iso(row.last_login_at),
  createdAt: isoOf(row.created_at),
});

function accountFilter(search: Search) {
  const where = new Where();
  // Accounts whose owners asked for them to be closed no longer identify anyone.
  where.add('u.email NOT LIKE ?', `%${ERASED_DOMAIN}`);
  const q = param(search, 'q');
  if (q) where.add('(u.email LIKE ? OR u.full_name LIKE ? OR u.id = ?)', like(q), like(q), q);
  const status = oneOf(param(search, 'status'), ['active', 'suspended', 'invited']);
  if (status) where.add('u.status = ?', status);
  const role = oneOf(param(search, 'role'), ['TenantAdmin', 'Creator', 'Assessor', 'Developer', 'Viewer', 'Learner', 'SuperAdmin']);
  if (role) where.add('r.name = ?', role);
  const plan = oneOf(param(search, 'plan'), ['free', 'plus', 'pro']);
  if (plan) where.add('EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.plan_code = ?)', plan);
  return where;
}

/** `?sort=credits`, or `-credits` for the largest first. Only the columns given here can be asked for. */
function orderOf(search: Search, columns: Record<string, string>, usual: string, tie: string) {
  const asked = param(search, 'sort') || usual;
  const column = (name: string) => (Object.hasOwn(columns, name) ? columns[name]! : null);
  const chosen = column(asked.replace(/^-/, '')) ? asked : usual;
  return `${column(chosen.replace(/^-/, ''))} ${chosen.startsWith('-') ? 'DESC' : 'ASC'}, ${tie}`;
}

export function listAccounts(search: Search) {
  const columns = { name: 'u.full_name', workspace: 't.name', credits: 'credits', seen: 'u.last_login_at', joined: 'u.created_at' };
  return paged<AccountRow>(
    { select: ACCOUNT_SELECT, from: ACCOUNT_FROM, where: accountFilter(search), order: orderOf(search, columns, '-joined', 'u.id'), page: pageOf(search) },
    toAccount,
  );
}

/** Every account that matches the filters, read in parts so that no single answer is too large. */
export async function accountExport(search: Search) {
  const where = accountFilter(search);
  const PART = 2000;
  const rows: Row[] = [];
  for (let last = ''; ; last = str(rows.at(-1)!.id)) {
    const [part] = await read(
      sql(`SELECT ${ACCOUNT_SELECT} FROM ${ACCOUNT_FROM} ${where} AND u.id > ? ORDER BY u.id LIMIT ${PART}`, [...where.params, last]),
    );
    rows.push(...part);
    if (part.length < PART) break;
  }
  const people = rows.map(toAccount).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const when = (at: string | null) => (at ? at.slice(0, 16).replace('T', ' ') : '');
  return {
    header: ['Name', 'Email', 'Workspace', 'Role', 'Plan', 'Credits', 'Status', 'Last sign-in (UTC)', 'Joined (UTC)', 'Account ID'],
    rows: people.map((a) => [a.name, a.email, a.workspace, a.role ?? '', a.plan ?? '', a.credits, a.status, when(a.lastLoginAt), when(a.createdAt), a.id]),
  };
}

export async function getAccount(id: string) {
  if (!isId(id)) return null;
  const [[row], others, sessions, [usage], activity, ledger, [spent]] = await read(
    sql(
      `SELECT ${ACCOUNT_SELECT}, t.kind AS workspace_kind, t.status AS workspace_status, u.password_hash IS NOT NULL AS has_password,
              u.google_id IS NOT NULL AS has_google, a.secret_cipher IS NOT NULL AS enrolled,
              (SELECT s.period_end FROM subscriptions s WHERE s.user_id = u.id) AS plan_ends FROM ${ACCOUNT_FROM} WHERE u.id = ?`,
      [id],
    ),
    sql(
      `SELECT o.id, t.name AS workspace, o.status, r.name AS role FROM users me JOIN users o ON o.email = me.email AND o.id <> me.id
         JOIN tenants t ON t.id = o.tenant_id LEFT JOIN user_roles ur ON ur.user_id = o.id AND ur.tenant_id = o.tenant_id
         LEFT JOIN roles r ON r.id = ur.role_id WHERE me.id = ? ORDER BY o.created_at LIMIT 20`,
      [id],
    ),
    sql(
      `SELECT id, user_agent, ip_address, created_at, last_used_at, expires_at FROM sessions
        WHERE user_id = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3) ORDER BY created_at DESC LIMIT 20`,
      [id],
    ),
    sql(
      `SELECT (SELECT COUNT(*) FROM lesson_plans WHERE owner_id = ?) AS lessons, (SELECT COUNT(*) FROM learning_sources WHERE owner_id = ?) AS files,
              (SELECT COUNT(*) FROM learning_tasks WHERE owner_id = ? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY) AS tasks`,
      [id, id, id],
    ),
    sql(`SELECT ${ACTIVITY_SELECT} FROM ${ACTIVITY_FROM} WHERE a.actor_id = ? ORDER BY a.created_at DESC LIMIT 12`, [id]),
    sql(
      `SELECT c.id, c.event_key, c.delta, c.balance_after, c.created_at, p.full_name AS actor, JSON_UNQUOTE(JSON_EXTRACT(e.details, '$.reason')) AS reason
         FROM credit_transactions c LEFT JOIN platform_events e ON c.event_key IN (CONCAT('admin-grant:', e.id), CONCAT('admin-remove:', e.id))
           AND e.target_id = c.user_id
         LEFT JOIN users p ON p.id = e.actor_id WHERE c.user_id = ? ORDER BY c.id DESC LIMIT 20`,
      [id],
    ),
    sql(
      `SELECT CAST(COALESCE(-SUM(delta), 0) AS SIGNED) AS n FROM credit_transactions
        WHERE user_id = ? AND event_type = 'usage' AND created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY`,
      [id],
    ),
  );
  if (!row) return null;
  return {
    ...toAccount(row),
    planEndsAt: iso(row.plan_ends),
    creditsUsed: num(spent?.n),
    ledger: ledger!.map((c) => ({
      id: str(c.id),
      label: creditLabel(str(c.event_key)),
      delta: num(c.delta),
      balance: num(c.balance_after),
      actor: maybe(c.actor),
      reason: maybe(c.reason),
      at: isoOf(c.created_at),
    })),
    erased: str(row.email).endsWith(ERASED_DOMAIN),
    workspaceKind: str(row.workspace_kind),
    workspaceStatus: str(row.workspace_status),
    hasPassword: num(row.has_password) === 1,
    hasGoogle: num(row.has_google) === 1,
    enrolled: num(row.enrolled) === 1,
    others: others!.map((o) => ({
      id: str(o.id),
      workspace: str(o.workspace),
      status: str(o.status),
      role: maybe(o.role),
    })),
    sessions: sessions!.map((s) => ({
      id: str(s.id),
      agent: maybe(s.user_agent),
      ip: maybe(s.ip_address),
      createdAt: isoOf(s.created_at),
      lastUsedAt: iso(s.last_used_at),
    })),
    usage: { lessons: num(usage?.lessons), files: num(usage?.files), tasks: num(usage?.tasks) },
    activity: activity!.map(toActivity),
  };
}

// ------------------------------------------------------------ public lessons

export function listLessons(search: Search) {
  const where = new Where();
  const q = param(search, 'q');
  if (q) where.add('(p.title LIKE ? OR p.summary LIKE ? OR p.author_label LIKE ?)', like(q), like(q), like(q));
  return paged(
    {
      select: `p.id, p.title, p.summary, p.audience, p.duration_minutes, p.author_label, p.created_at, p.tenant_id, t.name AS workspace,
               rel.owner_id, (SELECT COUNT(*) FROM lesson_grants g WHERE g.release_id = p.id) AS opens`,
      from: 'public_lesson_entries p LEFT JOIN tenants t ON t.id = p.tenant_id LEFT JOIN lesson_plan_releases rel ON rel.id = p.id',
      where,
      order: 'p.created_at DESC, p.id',
      page: pageOf(search),
    },
    (row) => ({
      id: str(row.id),
      title: str(row.title),
      summary: str(row.summary),
      audience: str(row.audience),
      minutes: num(row.duration_minutes),
      author: str(row.author_label),
      authorId: maybe(row.owner_id),
      workspaceId: str(row.tenant_id),
      workspace: maybe(row.workspace),
      saves: num(row.opens),
      createdAt: isoOf(row.created_at),
      url: `${env().webOrigin}/learn/lessons/${str(row.id)}`,
    }),
  );
}

/**
 * A lesson is blocked while the newest of these two events on any of its versions is a take-down.
 * The web app checks the same rule before publishing (`assertPublishAllowed` in lesson-plans/licensing.ts).
 */
export const LESSON_TAKEN_DOWN = 'platform.lesson.taken_down';
export const LESSON_ALLOWED = 'platform.lesson.publish_allowed';
export const TAKEN_DOWN_FROM = 'platform_events e JOIN lesson_plan_releases rel ON rel.id = e.target_id';
export const STILL_TAKEN_DOWN = `e.action = '${LESSON_TAKEN_DOWN}' AND NOT EXISTS (
  SELECT 1 FROM platform_events n JOIN lesson_plan_releases nr ON nr.id = n.target_id
   WHERE nr.plan_id = rel.plan_id AND n.action IN ('${LESSON_TAKEN_DOWN}', '${LESSON_ALLOWED}')
     AND (n.created_at > e.created_at OR (n.created_at = e.created_at AND n.id > e.id)))`;

export function listTakenDown(search: Search) {
  const where = new Where();
  where.add(STILL_TAKEN_DOWN);
  const q = param(search, 'q');
  if (q) where.add("(JSON_UNQUOTE(JSON_EXTRACT(e.details, '$.title')) LIKE ? OR u.full_name LIKE ?)", like(q), like(q));
  return paged(
    {
      select: 'e.target_id, e.details, e.created_at, rel.owner_id, u.full_name, a.full_name AS actor',
      from: `${TAKEN_DOWN_FROM} LEFT JOIN users u ON u.id = rel.owner_id LEFT JOIN users a ON a.id = e.actor_id`,
      where,
      order: 'e.created_at DESC, e.id',
      page: pageOf(search),
    },
    (row) => {
      const details = json(row.details);
      return {
        id: str(row.target_id),
        title: String(details.title ?? 'Untitled lesson'),
        reason: String(details.reason ?? ''),
        author: maybe(row.full_name) ?? 'Unknown',
        authorId: str(row.owner_id),
        by: maybe(row.actor),
        at: isoOf(row.created_at),
      };
    },
  );
}

// ---------------------------------------------------------------------- jobs

export const JOB_STATUSES = ['queued', 'active', 'completed', 'failed', 'delayed'] as const;
export const JOB_QUEUES = ['learning', 'ai_enrichment', 'notify'] as const;

export async function listJobs(search: Search) {
  const where = new Where();
  const status = oneOf(param(search, 'status'), JOB_STATUSES);
  if (status) where.add('j.status = ?', status);
  const queue = oneOf(param(search, 'queue'), JOB_QUEUES);
  if (queue) where.add('j.queue = ?', queue);
  const workspace = param(search, 'workspace');
  if (isId(workspace)) where.add('j.tenant_id = ?', workspace);
  const [jobs, [[queueRow]]] = await Promise.all([
    paged(
      {
        // The payload holds people's prompts, so only the kind of work is ever read from it.
        select: `j.id, j.queue, j.status, j.entity_type, JSON_UNQUOTE(JSON_EXTRACT(j.payload, '$.type')) AS type, k.kind AS task_kind, j.error,
                 j.attempts, j.max_attempts, j.created_at, j.started_at, j.finished_at, TIMESTAMPDIFF(SECOND, j.started_at, j.finished_at) AS took,
                 j.tenant_id, t.name AS workspace`,
        from: `jobs j LEFT JOIN tenants t ON t.id = j.tenant_id
               LEFT JOIN learning_tasks k ON j.entity_type = 'learning_task' AND k.id = j.entity_id`,
        where,
        order: 'j.created_at DESC, j.id',
        page: pageOf(search),
      },
      (row) => ({
        id: str(row.id),
        queue: str(row.queue),
        status: str(row.status),
        type: maybe(row.task_kind) ?? maybe(row.type) ?? maybe(row.entity_type) ?? 'job',
        // A web request waits for an AI call and gives up on it, so running it later helps no one.
        retryable: row.status === 'failed' && row.entity_type === 'learning_task',
        error: maybe(row.error),
        attempts: num(row.attempts),
        maxAttempts: num(row.max_attempts),
        createdAt: isoOf(row.created_at),
        seconds: row.took === null ? null : num(row.took),
        workspaceId: str(row.tenant_id),
        workspace: maybe(row.workspace),
      }),
    ),
    read(QUEUE),
  ]);
  return { jobs, queue: queueHealth(queueRow) };
}

// ------------------------------------------------------------------ feedback

export function listContacts(search: Search) {
  const where = new Where();
  where.add("f.feature = 'contact'");
  const status = param(search, 'status');
  if (status !== 'all') where.add('f.status = ?', status === 'resolved' ? 'seen' : 'new');
  const q = param(search, 'q');
  if (q) where.add('(f.message LIKE ? OR CAST(f.answers AS CHAR) LIKE ?)', like(q), like(q));
  return paged({
    select: 'f.id, f.message, CAST(f.answers AS CHAR) AS sender, f.status, f.created_at, f.updated_at',
    from: 'feedback f', where, page: pageOf(search), order: 'f.created_at DESC, f.id',
  }, (row) => {
    const sender = json(row.sender);
    return {
      id: str(row.id), name: String(sender.name ?? ''), email: String(sender.email ?? ''),
      topic: String(sender.topic ?? 'General question'), message: str(row.message),
      createdAt: isoOf(row.created_at), resolvedAt: row.status === 'seen' ? iso(row.updated_at) : null,
    };
  });
}

// ------------------------------------------------------------- announcements

export const AUDIENCES = {
  everyone: 'Everyone',
  institutions: 'People in institutions',
  individuals: 'People with personal workspaces',
} as const;
export type Audience = keyof typeof AUDIENCES;

export async function announcements() {
  const [rows, [counts]] = await read(
    sql(`SELECT e.id, e.target_id, e.details, e.created_at, u.full_name,
           EXISTS (SELECT 1 FROM platform_events w WHERE w.action = 'platform.announcement.withdrawn' AND w.target_id = e.target_id) AS withdrawn
         FROM platform_events e LEFT JOIN users u ON u.id = e.actor_id
         WHERE e.action = 'platform.announcement.sent' ORDER BY e.created_at DESC LIMIT 50`),
    sql(`SELECT COUNT(*) AS everyone, CAST(COALESCE(SUM(t.kind = 'organization'), 0) AS SIGNED) AS institutions,
           CAST(COALESCE(SUM(t.kind = 'personal'), 0) AS SIGNED) AS individuals
         FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE u.status = 'active' AND t.status = 'active'`),
  );
  return {
    recipients: {
      everyone: num(counts?.everyone),
      institutions: num(counts?.institutions),
      individuals: num(counts?.individuals),
    } satisfies Record<Audience, number>,
    items: rows!.map((row) => {
      const details = json(row.details);
      return {
        id: str(row.target_id),
        title: String(details.title ?? ''),
        body: String(details.body ?? ''),
        audience: AUDIENCES[details.audience as Audience] ?? 'Everyone',
        by: maybe(row.full_name),
        sentAt: isoOf(row.created_at),
        withdrawn: num(row.withdrawn) === 1,
      };
    }),
  };
}

// --------------------------------------------------------------------- audit

function auditWhere(search: Search, alias: string) {
  const where = new Where();
  const action = param(search, 'action');
  if (/^[\w.-]{1,100}$/.test(action)) where.add(`${alias}.action = ?`, action);
  const from = param(search, 'from'),
    to = param(search, 'to');
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) where.add(`${alias}.created_at >= ?`, from);
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) where.add(`${alias}.created_at < DATE_ADD(?, INTERVAL 1 DAY)`, to);
  return where;
}

function eventWhere(search: Search) {
  const where = auditWhere(search, 'e');
  const views = param(search, 'source') === 'views';
  if (views || !param(search, 'action')) where.add(`e.action ${views ? '' : 'NOT '}IN (${VIEWS})`);
  return where;
}

export function listEvents(search: Search) {
  return paged(
    { select: EVENT_SELECT, from: EVENT_FROM, where: eventWhere(search), order: 'e.created_at DESC, e.id', page: pageOf(search) },
    toEvent,
  );
}

export async function listActivity(search: Search) {
  const where = auditWhere(search, 'a');
  const workspace = param(search, 'workspace');
  if (isId(workspace)) where.add('a.tenant_id = ?', workspace);
  const [page, [actions]] = await Promise.all([
    paged(
      { select: ACTIVITY_SELECT, from: ACTIVITY_FROM, where, order: 'a.created_at DESC, a.id', page: pageOf(search) },
      toActivity,
    ),
    read(sql('SELECT DISTINCT action FROM audit_logs ORDER BY action LIMIT 200')),
  ]);
  return { page, actions: actions!.map((row) => str(row.action)) };
}

export const EXPORT_LIMIT = 5000;
export async function exportRows(search: Search): Promise<{ header: string[]; rows: unknown[][] }> {
  if (param(search, 'source') === 'workspaces') {
    const where = auditWhere(search, 'a');
    const workspace = param(search, 'workspace');
    if (isId(workspace)) where.add('a.tenant_id = ?', workspace);
    const [rows] = await read(
      sql(`SELECT ${ACTIVITY_SELECT} FROM ${ACTIVITY_FROM} ${where} ORDER BY a.created_at DESC LIMIT ${EXPORT_LIMIT}`, where.params),
    );
    return {
      header: ['Time (UTC)', 'Action', 'Person', 'Workspace', 'Workspace ID', 'Item type', 'Item ID'],
      rows: rows!.map(toActivity).map((r) => [r.createdAt, r.action, r.actor, r.workspace, r.workspaceId, r.entityType, r.entityId]),
    };
  }
  const where = eventWhere(search);
  const [rows] = await read(
    sql(`SELECT ${EVENT_SELECT} FROM ${EVENT_FROM} ${where} ORDER BY e.created_at DESC LIMIT ${EXPORT_LIMIT}`, where.params),
  );
  return {
    header: ['Time (UTC)', 'Action', 'Administrator', 'Target', 'Target ID', 'Details'],
    rows: rows!.map(toEvent).map((r) => [r.createdAt, r.action, r.actor, r.targetName, r.targetId, JSON.stringify(r.details)]),
  };
}

// ---------------------------------------------------------------------- team

export async function team() {
  const [rows] = await read(
    sql(`SELECT a.user_id, a.role, a.secret_cipher IS NOT NULL AS enrolled, JSON_LENGTH(a.recovery_hashes) AS codes, a.created_at,
           a.updated_at < UTC_TIMESTAMP(3) - INTERVAL 72 HOUR AS stale, u.full_name, u.email, u.status,
           (SELECT COUNT(*) FROM platform_console_sessions s WHERE s.user_id = a.user_id AND s.expires_at > UTC_TIMESTAMP(3)) AS sessions,
           (SELECT MAX(e.created_at) FROM platform_events e WHERE e.actor_id = a.user_id
              AND e.action IN ('platform.signin.succeeded', 'platform.mfa.recovery_used', 'platform.mfa.enrolled')) AS last_seen
         FROM platform_access a JOIN users u ON u.id = a.user_id WHERE a.revoked_at IS NULL ORDER BY a.role, u.full_name`),
  );
  return rows!.map((row) => ({
    id: str(row.user_id),
    name: str(row.full_name),
    email: str(row.email),
    status: str(row.status),
    role: str(row.role),
    enrolled: num(row.enrolled) === 1,
    setupExpired: num(row.enrolled) === 0 && num(row.stale) === 1,
    recoveryCodes: num(row.codes),
    sessions: num(row.sessions),
    lastSeen: iso(row.last_seen),
    grantedAt: isoOf(row.created_at),
  }));
}

export async function myAccess(userId: string) {
  const [[access], sessions, signins] = await read(
    sql('SELECT JSON_LENGTH(recovery_hashes) AS codes FROM platform_access WHERE user_id = ?', [userId]),
    sql(
      `SELECT s.token_hash, s.created_at, s.expires_at,
              (SELECT e.details FROM platform_events e WHERE e.actor_id = s.user_id AND e.created_at >= s.created_at - INTERVAL 5 SECOND
                  AND JSON_UNQUOTE(JSON_EXTRACT(e.details, '$.session')) = LEFT(s.token_hash, 16) LIMIT 1) AS details
         FROM platform_console_sessions s WHERE s.user_id = ? AND s.expires_at > UTC_TIMESTAMP(3) ORDER BY s.created_at DESC`,
      [userId],
    ),
    sql(
      `SELECT id, action, details, created_at FROM platform_events WHERE actor_id = ? AND action IN
        ('platform.signin.succeeded', 'platform.signin.failed', 'platform.mfa.recovery_used', 'platform.mfa.enrolled')
        ORDER BY created_at DESC LIMIT 10`,
      [userId],
    ),
  );
  return {
    recoveryCodes: num(access?.codes),
    sessions: sessions!.map((row) => ({
      tokenHash: str(row.token_hash),
      createdAt: isoOf(row.created_at),
      details: json(row.details),
    })),
    signins: signins!.map((row) => ({
      id: str(row.id),
      action: str(row.action),
      details: json(row.details),
      createdAt: isoOf(row.created_at),
    })),
  };
}

// -------------------------------------------------------------------- system

export async function systemStatus() {
  const web = (async () => {
    const started = Date.now();
    try {
      const response = await fetch(`${env().webOrigin}/api/v1/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      const body = (await response.json()) as {
        status?: string;
        version?: string;
        dependencies?: Record<string, { status?: string }>;
      };
      return {
        ok: body.status === 'ok',
        reachable: true,
        version: body.version ?? null,
        ms: Date.now() - started,
        dependencies: Object.entries(body.dependencies ?? {}).map(([name, d]) => ({ name, status: d.status ?? 'unknown' })),
      };
    } catch {
      return { ok: false, reachable: false, version: null, ms: Date.now() - started, dependencies: [] };
    }
  })();
  const started = Date.now();
  const [[version], tables, [queue], [daily], alerts] = await read(
    sql('SELECT VERSION() AS v'),
    sql(`SELECT table_name AS name, table_rows AS n, data_length + index_length AS size FROM information_schema.tables
          WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY size DESC`),
    QUEUE,
    sql(`SELECT MAX(created_at) AS at FROM platform_events WHERE action = '${DAILY_JOB_DONE}'`),
    sql(`SELECT id, details, created_at FROM platform_events WHERE action = 'platform.alert.sent' ORDER BY created_at DESC LIMIT 5`),
  );
  const ms = Date.now() - started;
  const sizes = tables!.map((row) => ({ name: str(row.name), rows: num(row.n), bytes: num(row.size) }));
  return {
    database: { version: str(version?.v), ms, bytes: sizes.reduce((sum, t) => sum + t.bytes, 0), tables: sizes },
    queue: queueHealth(queue),
    dailyJob: dailyJob(daily?.at),
    alerts: alerts.map((row) => ({ id: str(row.id), title: String(json(row.details).title ?? 'Alert'), at: isoOf(row.created_at) })),
    web: await web,
  };
}

// -------------------------------------------------------------------- search

export async function searchEverything(term: string, accounts: boolean, content: boolean) {
  const match = like(term);
  const [workspaces, lessons, people] = await read(
    sql('SELECT id, name, kind FROM tenants WHERE name LIKE ? OR slug LIKE ? OR id = ? ORDER BY created_at DESC LIMIT 5', [match, match, term]),
    sql('SELECT id, title, author_label FROM public_lesson_entries WHERE title LIKE ? AND ? = 1 ORDER BY created_at DESC LIMIT 5', [match, content ? 1 : 0]),
    ...(accounts
      ? [sql('SELECT u.id, u.full_name, u.email, t.name AS workspace FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE u.email LIKE ? OR u.full_name LIKE ? OR u.id = ? ORDER BY u.created_at DESC LIMIT 6', [match, match, term])]
      : []),
  );
  return {
    people: (people ?? []).map((r) => ({ id: str(r.id), name: str(r.full_name), detail: `${str(r.email)} · ${str(r.workspace)}` })),
    workspaces: workspaces!.map((r) => ({
      id: str(r.id),
      name: str(r.name),
      detail: r.kind === 'personal' ? 'Personal workspace' : 'Institution',
    })),
    lessons: lessons!.map((r) => ({ id: str(r.id), name: str(r.title), detail: `By ${str(r.author_label)}` })),
  };
}

// ------------------------------------------------------------------ pioneers

export const PIONEER_STATUSES = ['applied', 'approved', 'flagged', 'declined', 'removed', 'all'] as const;
const PIONEER_FROM = `pioneers pi JOIN users u ON u.id = pi.user_id LEFT JOIN tenants t ON t.id = u.tenant_id
  LEFT JOIN teacher_profiles tp ON tp.user_id = pi.user_id LEFT JOIN subscriptions s ON s.user_id = pi.user_id`;
const PUBLIC_LESSONS_OF = `(SELECT COUNT(DISTINCT r.plan_id) FROM lesson_plan_releases r
  WHERE r.owner_id = pi.user_id AND r.reviewed = 1 AND r.visibility = 'public')`;
const list = (value: unknown) => {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

/** Applications and members, newest applications first; members by number. */
export function listPioneers(search: Search) {
  const where = new Where();
  const status = oneOf(param(search, 'status'), PIONEER_STATUSES) ?? 'applied';
  if (status === 'flagged') where.add("pi.status = 'approved' AND pi.flagged_at IS NOT NULL");
  else if (status !== 'all') where.add('pi.status = ?', status);
  const q = param(search, 'q');
  if (q) where.add('(u.full_name LIKE ? OR u.email LIKE ? OR tp.city LIKE ? OR tp.school LIKE ?)', like(q), like(q), like(q), like(q));
  return paged(
    {
      select: `pi.user_id, pi.status, pi.number, pi.motivation, pi.applied_at, pi.decided_at, pi.decision_note,
        pi.plus_until, pi.last_active_at, pi.flagged_at, u.full_name, u.email, t.name AS workspace, s.plan_code,
        tp.role, tp.institution, tp.country, tp.region, tp.city, tp.school, tp.board, tp.board_other, tp.grades,
        tp.subjects, tp.class_size, tp.basics_done_at, tp.passport_done_at, ${PUBLIC_LESSONS_OF} AS public_lessons`,
      from: PIONEER_FROM,
      where,
      order: status === 'approved' || status === 'flagged' ? 'pi.number, pi.user_id' : 'pi.applied_at DESC, pi.user_id',
      page: pageOf(search),
    },
    (row) => ({
      id: str(row.user_id),
      status: str(row.status),
      number: row.number === null ? null : num(row.number),
      motivation: str(row.motivation),
      appliedAt: isoOf(row.applied_at),
      decidedAt: iso(row.decided_at),
      note: maybe(row.decision_note),
      plusUntil: iso(row.plus_until),
      lastActiveAt: iso(row.last_active_at),
      flaggedAt: iso(row.flagged_at),
      name: maybe(row.full_name),
      email: str(row.email),
      workspace: maybe(row.workspace),
      plan: str(row.plan_code) || 'free',
      role: maybe(row.role),
      institution: maybe(row.institution),
      place: [row.city, row.region, row.country].filter(Boolean).map(String).join(', '),
      school: maybe(row.school),
      board: row.board === 'other' ? maybe(row.board_other) ?? 'Other' : maybe(row.board),
      grades: list(row.grades),
      subjects: list(row.subjects),
      classSize: maybe(row.class_size),
      passport: !!row.passport_done_at,
      publicLessons: num(row.public_lessons),
    }),
  );
}

/** Counts for the top of the page and who teaches where. */
export async function pioneerInsights() {
  const [counts, cities, boards, sizes, subjects, institutions] = await read(
    sql(`SELECT CAST(COALESCE(SUM(status = 'applied'), 0) AS SIGNED) AS applied,
        CAST(COALESCE(SUM(status = 'approved'), 0) AS SIGNED) AS approved,
        CAST(COALESCE(SUM(status = 'approved' AND flagged_at IS NOT NULL), 0) AS SIGNED) AS flagged,
        (SELECT COUNT(*) FROM teacher_profiles WHERE basics_done_at IS NOT NULL) AS profiles
      FROM pioneers`),
    sql(`SELECT CONCAT(tp.city, ', ', tp.country) AS label, COUNT(*) AS n FROM teacher_profiles tp
      WHERE tp.city IS NOT NULL GROUP BY tp.city, tp.country ORDER BY n DESC LIMIT 8`),
    sql(`SELECT tp.board AS label, COUNT(*) AS n FROM teacher_profiles tp WHERE tp.board IS NOT NULL
      GROUP BY tp.board ORDER BY n DESC LIMIT 8`),
    sql(`SELECT tp.class_size AS label, COUNT(*) AS n FROM teacher_profiles tp WHERE tp.class_size IS NOT NULL
      GROUP BY tp.class_size ORDER BY n DESC`),
    sql(`SELECT j.subject AS label, COUNT(*) AS n FROM teacher_profiles tp,
      JSON_TABLE(tp.subjects, '$[*]' COLUMNS (subject VARCHAR(40) PATH '$')) j GROUP BY j.subject ORDER BY n DESC LIMIT 8`),
    sql(`SELECT tp.institution AS label, COUNT(*) AS n FROM teacher_profiles tp WHERE tp.institution IS NOT NULL
      GROUP BY tp.institution ORDER BY n DESC`),
  );
  const pairs = (rows: Row[] | undefined) => (rows ?? []).map((r) => ({ label: str(r.label), n: num(r.n) }));
  const c = counts?.[0];
  return {
    applied: num(c?.applied),
    approved: num(c?.approved),
    flagged: num(c?.flagged),
    profiles: num(c?.profiles),
    cities: pairs(cities),
    boards: pairs(boards),
    sizes: pairs(sizes),
    subjects: pairs(subjects),
    institutions: pairs(institutions),
  };
}

/** Every teaching profile, with Pioneer status, for the CSV download. */
export async function pioneerExport() {
  const [rows] = await read(
    sql(`SELECT u.full_name, u.email, t.name AS workspace, COALESCE(pi.status, '') AS status, pi.number,
        tp.role, tp.institution, tp.country, tp.region, tp.city, tp.school, tp.board, tp.board_other, tp.grades,
        tp.subjects, tp.class_size, tp.sections, tp.languages, tp.years_teaching, tp.devices, tp.internet, tp.heard_from,
        tp.research_opt_in, tp.created_at
      FROM teacher_profiles tp JOIN users u ON u.id = tp.user_id LEFT JOIN tenants t ON t.id = u.tenant_id
      LEFT JOIN pioneers pi ON pi.user_id = tp.user_id ORDER BY tp.created_at`),
  );
  const header = ['Name', 'Email', 'Workspace', 'Pioneer status', 'Pioneer number', 'Role', 'Teaches at', 'Country',
    'Region', 'City', 'School, college or university', 'Board or syllabus', 'Grades', 'Subjects', 'Class size', 'Sections', 'Languages', 'Years teaching', 'Devices',
    'Internet', 'Heard from', 'Research opt-in', 'Profile created'];
  return {
    header,
    rows: (rows ?? []).map((r) => [
      str(r.full_name), str(r.email), str(r.workspace), str(r.status), str(r.number), str(r.role), str(r.institution),
      str(r.country),
      str(r.region), str(r.city), str(r.school), r.board === 'other' ? str(r.board_other) || 'other' : str(r.board),
      list(r.grades).join(' '), list(r.subjects).join(' '), str(r.class_size), str(r.sections),
      list(r.languages).join(' '), str(r.years_teaching), list(r.devices).join(' '), str(r.internet),
      str(r.heard_from), num(r.research_opt_in) ? 'yes' : 'no', str(r.created_at),
    ]),
  };
}

// ------------------------------------------------- email templates

export interface EmailEdit {
  key: string;
  subject: string | null;
  heading: string | null;
  body: string | null;
  buttonLabel: string | null;
  note: string | null;
  enabled: boolean | null;
  updatedAt: string | null;
  by: string | null;
}

/** Admin edits by template key. `ready` is false until migration 11 adds the table. */
export async function emailTemplateEdits(): Promise<{ ready: boolean; edits: Record<string, EmailEdit> }> {
  try {
    const [rows] = await read(
      sql(`SELECT e.template_key, e.subject, e.heading, e.body, e.button_label, e.note, e.enabled, e.updated_at, u.full_name
           FROM email_templates e LEFT JOIN users u ON u.id = e.updated_by`),
    );
    const edits: Record<string, EmailEdit> = {};
    for (const r of rows ?? [])
      edits[str(r.template_key)] = {
        key: str(r.template_key),
        subject: maybe(r.subject),
        heading: maybe(r.heading),
        body: maybe(r.body),
        buttonLabel: maybe(r.button_label),
        note: r.note === null || r.note === undefined ? null : str(r.note),
        enabled: r.enabled === null || r.enabled === undefined ? null : num(r.enabled) === 1,
        updatedAt: iso(r.updated_at),
        by: maybe(r.full_name),
      };
    return { ready: true, edits };
  } catch (error) {
    if (/email_templates/.test((error as Error).message)) return { ready: false, edits: {} };
    throw error;
  }
}
