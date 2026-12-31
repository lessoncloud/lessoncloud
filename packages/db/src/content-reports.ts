/**
 * Reports about public lessons and shared simulations or 3D models (`content_reports`, migration 16),
 * and the block that keeps a taken-down simulation from being shared again. Lessons have their own
 * block (`assertPublishAllowed` in the web app's lesson-plans/licensing.ts).
 */
import { gatewayQuery } from './db-gateway';
import type { ReportReason } from './report-reasons';

export const SHARE_TAKEN_DOWN = 'platform.simulation.taken_down';
export const SHARE_ALLOWED = 'platform.simulation.publish_allowed';
/** One item stops collecting reports here: by then it is already at the top of the queue. */
const PER_ITEM = 100;
const PER_REPORTER_A_DAY = 20;

let ready = false;
/** False until migration 16 has been run. */
export async function reportsReady(): Promise<boolean> {
  if (ready) return true;
  const [r] = await gatewayQuery([
    { sql: `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'content_reports'`, params: [] },
  ]);
  return (ready = Number(r?.rows?.[0]?.[0] ?? 0) === 1);
}

export interface NewReport {
  id: string;
  type: 'lesson' | 'simulation' | 'model';
  targetId: string;
  ownerId: string;
  title: string;
  link: string;
  reason: ReportReason;
  details: string | null;
  reporterId: string | null;
  reporterEmail: string | null;
  /** The same for one person each time. Never store the address it was made from. */
  reporterKey: string;
}

/** Saves a report, or updates the one this person already sent. True when it is a new one. */
export async function saveReport(r: NewReport): Promise<boolean> {
  const [saved] = await gatewayQuery([
    {
      sql: `INSERT INTO content_reports (id, target_type, target_id, owner_id, title, link, reason, details, reporter_id, reporter_email, reporter_key, created_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3) FROM DUAL
        WHERE (SELECT COUNT(*) FROM content_reports a WHERE a.target_id = ? AND a.status = 'open') < ${PER_ITEM}
          AND (SELECT COUNT(*) FROM content_reports b WHERE b.reporter_key = ? AND b.created_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY) < ${PER_REPORTER_A_DAY}
        ON DUPLICATE KEY UPDATE reason = VALUES(reason), details = VALUES(details), reporter_email = VALUES(reporter_email)`,
      params: [
        r.id, r.type, r.targetId, r.ownerId, r.title.slice(0, 200), r.link, r.reason, r.details, r.reporterId, r.reporterEmail, r.reporterKey,
        r.targetId, r.reporterKey,
      ],
    },
  ]);
  // MySQL counts 1 for a new row and 2 for a changed one.
  return saved?.affectedRows === 1;
}

/** True while the newest decision of the team about this simulation or model is a take-down. */
export async function sharingBlocked(sourceId: string): Promise<boolean> {
  const [latest] = await gatewayQuery([
    {
      sql: `SELECT action FROM platform_events WHERE target_id = ? AND action IN ('${SHARE_TAKEN_DOWN}', '${SHARE_ALLOWED}') ORDER BY created_at DESC, id DESC LIMIT 1`,
      params: [sourceId],
    },
  ]);
  return latest?.rows?.[0]?.[0] === SHARE_TAKEN_DOWN;
}
