import 'server-only';
/** Records who looked at people's data, and the regular review of who may open this portal. */
import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import type { AdminSession } from './auth';
import { iso, maybe, num, read, sql, str } from './db';

/** Someone who keeps a page open or comes back to it within an hour is recorded once. */
const VIEW_GAP_MINUTES = 60;
export const REVIEW_DAYS = 90;
/** Admin access that hasn't been used for this long is worth a question in the review. */
export const UNUSED_DAYS = 60;

type View = 'platform.user.viewed' | 'platform.workspace.viewed' | 'platform.feedback.viewed';

/** Runs after the page is sent, so looking someone up isn't slower for being recorded. */
export function recordView(me: AdminSession, action: View, targetId: string): void {
  if (targetId === me.userId) return;
  after(() =>
    read(
      sql(
        `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at)
         SELECT ?, ?, ?, ?, '{}', UTC_TIMESTAMP(3) FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM platform_events v
           WHERE v.created_at > UTC_TIMESTAMP(3) - INTERVAL ${VIEW_GAP_MINUTES} MINUTE AND v.actor_id = ? AND v.action = ? AND v.target_id = ?)`,
        [randomUUID(), me.userId, action, targetId, me.userId, action, targetId],
      ),
    ).catch((error: unknown) => console.error('[audit] a view was not recorded:', error)),
  );
}

export async function lastAccessReview(): Promise<{ at: string | null; by: string | null; due: boolean }> {
  const [[row]] = await read(
    sql(`SELECT e.created_at, u.full_name, e.created_at < UTC_TIMESTAMP(3) - INTERVAL ${REVIEW_DAYS} DAY AS old
           FROM platform_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.action = 'platform.access.reviewed' ORDER BY e.created_at DESC LIMIT 1`),
  );
  return { at: iso(row?.created_at), by: maybe(row?.full_name), due: !row || num(row.old) === 1 };
}

/** Who has access and as what. The review is refused if this changed since the page was opened. */
export const teamFingerprint = (people: readonly { id: string; role: string }[]) =>
  people.map((p) => `${p.id}:${p.role}`).sort().join(',');

export async function currentTeam(): Promise<{ id: string; role: string }[]> {
  const [rows] = await read(sql('SELECT user_id, role FROM platform_access WHERE revoked_at IS NULL'));
  return rows.map((r) => ({ id: str(r.user_id), role: str(r.role) }));
}
