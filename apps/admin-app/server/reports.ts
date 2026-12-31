import 'server-only';
import { reportsReady, SHARE_ALLOWED, SHARE_TAKEN_DOWN } from '@lessoncloud/db/content-reports';
import { REPORT_REASONS, type ReportReason } from '@lessoncloud/db/report-reasons';
import type { GatewayParam, GatewayStatement } from '@lessoncloud/db/db-gateway';
import { APPLIED, iso, isoOf, json, like, maybe, num, read, sql, str } from './db';
import { env } from './env';
import { PAGE_SIZE, pageOf, param, type Search } from './queries';

/**
 * What people can still reach: the lesson's current public version, which has another id once its
 * author publishes again, or the shared simulation itself. Null when it is out of public view.
 */
const LIVE_ID = `COALESCE(
  (SELECT MAX(p.id) FROM lesson_plan_releases t JOIN lesson_plan_releases r ON r.plan_id = t.plan_id JOIN public_lesson_entries p ON p.id = r.id WHERE t.id = c.target_id),
  (SELECT s.id FROM learning_sources s WHERE s.id = c.target_id AND JSON_EXTRACT(s.metadata, '$.shareNonce') IS NOT NULL))`;
const LISTED = `EXISTS (SELECT 1 FROM learning_sources s WHERE s.id = c.target_id AND s.storage_path = 'scene:json' AND JSON_EXTRACT(s.metadata, '$.listed') IS NOT NULL)`;
/** A listed simulation opens by id, so it still opens after its author makes a new link. */
const simulationUrl = (id: string) => `${env().webOrigin}/api/v1/learning/public-simulations/${id}/open`;

export async function listReports(search: Search) {
  const page = pageOf(search);
  const closed = param(search, 'show') === 'closed';
  if (!(await reportsReady())) return { ready: false, closed, items: [], total: 0, page, pages: 1 };
  const q = param(search, 'q');
  const where = `c.status ${closed ? '<>' : '='} 'open'${q ? ' AND c.title LIKE ?' : ''}`;
  const params = q ? [like(q)] : [];
  // Reports handled together were one decision.
  const group = 'c.target_type, c.target_id, c.status, c.handled_at';
  const [groups, [totals]] = await read(
    sql(
      `SELECT ${group}, MAX(c.title) AS title, MAX(c.link) AS link, MAX(c.owner_id) AS owner_id, MAX(u.full_name) AS author, MAX(h.full_name) AS handler,
              COUNT(*) AS n, MIN(c.created_at) AS first_at, ${LIVE_ID} AS live_id, ${LISTED} AS listed
         FROM content_reports c LEFT JOIN users u ON u.id = c.owner_id LEFT JOIN users h ON h.id = c.handled_by
        WHERE ${where} GROUP BY ${group} ORDER BY ${closed ? 'c.handled_at DESC' : `MAX(c.reason = 'unsafe') DESC, COUNT(*) DESC, MIN(c.created_at)`}, c.target_id LIMIT ? OFFSET ?`,
      [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
    ),
    sql(`SELECT COUNT(*) AS n FROM (SELECT 1 FROM content_reports c WHERE ${where} GROUP BY ${group}) g`, params),
  );
  const targets = [...new Set(groups.map((g) => str(g.target_id)))];
  const owners = [...new Set(groups.map((g) => str(g.owner_id)).filter(Boolean))];
  const marks = (list: string[]) => list.map(() => '?').join(', ');
  const [reports, earlier] = targets.length
    ? await read(
        sql(
          `SELECT c.id, c.target_id, c.status, c.handled_at, c.reason, c.details, c.reporter_id, c.reporter_email, r.full_name AS reporter, c.created_at
             FROM content_reports c LEFT JOIN users r ON r.id = c.reporter_id
            WHERE c.target_id IN (${marks(targets)}) AND c.status ${closed ? '<>' : '='} 'open' ORDER BY c.created_at DESC LIMIT 500`,
          targets,
        ),
        sql(
          `SELECT owner_id, COUNT(DISTINCT target_id) AS n FROM content_reports WHERE status = 'removed' AND owner_id IN (${marks(owners.length ? owners : [''])}) GROUP BY owner_id`,
          owners.length ? owners : [''],
        ),
      )
    : [[], []];
  const removed = new Map(earlier.map((row) => [str(row.owner_id), num(row.n)]));
  const total = num(totals?.n);
  return {
    ready: true,
    closed,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    items: groups.map((g) => ({
      type: str(g.target_type) as 'lesson' | 'simulation' | 'model',
      id: str(g.target_id),
      status: str(g.status),
      title: maybe(g.title) ?? 'Untitled',
      url: !g.live_id
        ? null
        : g.target_type === 'lesson'
          ? `${env().webOrigin}/learn/lessons/${str(g.live_id)}`
          : num(g.listed)
            ? simulationUrl(str(g.target_id))
            : g.link && env().webOrigin + str(g.link),
      author: maybe(g.author),
      authorId: maybe(g.owner_id),
      earlierRemovals: closed ? 0 : (removed.get(str(g.owner_id)) ?? 0),
      count: num(g.n),
      firstAt: isoOf(g.first_at),
      handledAt: iso(g.handled_at),
      handledBy: maybe(g.handler),
      liveId: maybe(g.live_id),
      reports: reports
        .filter((r) => r.target_id === g.target_id && r.status === g.status && r.handled_at === g.handled_at)
        .map((r) => ({
          id: str(r.id),
          reason: REPORT_REASONS[str(r.reason) as ReportReason] ?? str(r.reason),
          details: maybe(r.details),
          reporter: maybe(r.reporter),
          reporterId: maybe(r.reporter_id),
          email: maybe(r.reporter_email),
          at: isoOf(r.created_at),
        })),
    })),
  };
}
export type ReportedItem = Awaited<ReturnType<typeof listReports>>['items'][number];

/** Whether people can still reach a reported item. */
export async function isLive(targetId: string): Promise<boolean> {
  const [[row]] = await read(sql(`SELECT ${LIVE_ID} AS id FROM (SELECT ? AS target_id) c`, [targetId]));
  return Boolean(row?.id);
}

/**
 * Closes the open reports about some items and tells signed-in reporters. For use inside `commit`.
 * `ready` is `reportsReady()`: without the table there is nothing to close.
 * `ids` is SQL giving the item ids, so a lesson's reports on every version close together.
 */
export function resolveReports(
  ready: boolean,
  ids: { sql: string; params: GatewayParam[] },
  outcome: 'removed' | 'dismissed' | 'gone',
  actorId: string,
  eventId: string,
): GatewayStatement[] {
  if (!ready) return [];
  const [title, text] =
    outcome === 'removed'
      ? ['We acted on your report', 'was removed from public view. Thank you for helping to keep LessonCloud safe.']
      : outcome === 'gone'
        ? ['We reviewed your report', 'is no longer public. Thank you for telling us.']
        : ['We reviewed your report', 'stays available, because our team found that it follows our rules. Thank you for telling us.'];
  return [
    sql(
      `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
       SELECT UUID(), u.tenant_id, u.id, 'report.reviewed', JSON_OBJECT('title', ?, 'body', CONCAT('“', COALESCE(c.title, 'The item'), '” ', ?)), UTC_TIMESTAMP(3)
         FROM content_reports c JOIN users u ON u.id = c.reporter_id AND u.status = 'active'
        WHERE c.status = 'open' AND c.target_id IN (${ids.sql}) AND ${APPLIED}`,
      [title!, text!, ...ids.params, eventId],
    ),
    sql(
      `UPDATE content_reports SET status = ?, handled_by = ?, handled_at = UTC_TIMESTAMP(3), reporter_key = NULL
        WHERE status = 'open' AND target_id IN (${ids.sql}) AND ${APPLIED}`,
      [outcome === 'removed' ? 'removed' : 'dismissed', actorId, ...ids.params, eventId],
    ),
  ];
}

export async function openReports(): Promise<number> {
  if (!(await reportsReady())) return 0;
  const [[row]] = await read(sql(`SELECT COUNT(DISTINCT target_id) AS n FROM content_reports WHERE status = 'open'`));
  return num(row?.n);
}

// ------------------------------------------------------------- simulations

/** The newest decision about a simulation or 3D model is a take-down (the web app's `sharingBlocked`). */
export const SHARE_BLOCKED = `e.action = '${SHARE_TAKEN_DOWN}' AND NOT EXISTS (SELECT 1 FROM platform_events n WHERE n.target_id = e.target_id
  AND n.action IN ('${SHARE_TAKEN_DOWN}', '${SHARE_ALLOWED}') AND (n.created_at > e.created_at OR (n.created_at = e.created_at AND n.id > e.id)))`;
export const SHARE_BLOCKED_FROM = 'platform_events e JOIN learning_sources s ON s.id = e.target_id';

/** Simulations anyone can find in the galleries, or the ones the team took down. */
export async function listSimulations(search: Search, blocked: boolean) {
  const page = pageOf(search);
  const q = param(search, 'q');
  const from = `${blocked ? SHARE_BLOCKED_FROM : 'learning_sources s'} LEFT JOIN users u ON u.id = s.owner_id${blocked ? ' LEFT JOIN users a ON a.id = e.actor_id' : ''}`;
  const where =
    (blocked
      ? SHARE_BLOCKED
      : `s.storage_path = 'scene:json' AND s.status = 'ready' AND JSON_EXTRACT(s.metadata, '$.listed') IS NOT NULL AND JSON_EXTRACT(s.metadata, '$.shareNonce') IS NOT NULL`) +
    (q ? ' AND (s.title LIKE ? OR u.full_name LIKE ?)' : '');
  const params = q ? [like(q), like(q)] : [];
  const [rows, [totals]] = await read(
    sql(
      `SELECT s.id, s.title, s.owner_id, u.full_name AS author, ${blocked ? 'e.details, e.created_at AS at, a.full_name AS actor' : `NULL AS details, JSON_UNQUOTE(JSON_EXTRACT(s.metadata, '$.listed')) AS at, NULL AS actor`}
         FROM ${from} WHERE ${where} ORDER BY at DESC, s.id LIMIT ? OFFSET ?`,
      [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
    ),
    sql(`SELECT COUNT(*) AS n FROM ${from} WHERE ${where}`, params),
  );
  const total = num(totals?.n);
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    items: rows.map((row) => ({
      id: str(row.id),
      title: str(row.title),
      author: maybe(row.author) ?? 'Unknown',
      authorId: str(row.owner_id),
      // A listing date is already ISO text; an event's date comes from MySQL.
      at: blocked ? isoOf(row.at) : new Date(Date.parse(str(row.at)) || 0).toISOString(),
      reason: String(json(row.details).reason ?? ''),
      by: maybe(row.actor),
      url: simulationUrl(str(row.id)),
    })),
  };
}
