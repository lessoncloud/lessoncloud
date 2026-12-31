/**
 * The protected copy of the admin audit log: `lc_audit.platform_events` (migration 18).
 *
 * MySQL itself copies each event with a trigger, and the gateway's database user may only read the
 * copy. So neither app, nor anyone holding the gateway's secret, can change or delete it. Comparing
 * the two shows any event that was deleted, changed or added around the trigger. The copy leaves out
 * free text and names (`$.reason`, `$.email` …) and keeps a hash of the full details instead, so
 * erasing someone's data never has to touch it.
 */
import { gatewayQuery, rowsToObjects } from './db-gateway';

/** Not copied: blocked sign-in attempts and unsent alerts are removed again by design. */
const NOT_COPIED = "'platform.signin.failed', 'platform.alert.sent'";
/** The same list as in migration 18's trigger. */
const KEPT = "JSON_REMOVE(e.details, '$.reason', '$.note', '$.title', '$.body', '$.email', '$.name', '$.administrator', '$.ip', '$.agent', '$.session')";
const MISSING = 'SELECT 1 FROM platform_events e WHERE e.id = c.id';
const CHANGED = `(NOT (c.actor_id <=> e.actor_id AND c.action <=> e.action AND c.target_id <=> e.target_id AND c.created_at <=> e.created_at AND c.details <=> ${KEPT})
  OR (c.details_hash <> SHA2(CAST(e.details AS CHAR CHARACTER SET utf8mb4), 256)
    AND NOT EXISTS (SELECT 1 FROM lc_audit.platform_events x WHERE x.action = 'platform.privacy.erased' AND x.created_at >= c.created_at)))`;

let ready = false;
export async function auditCopyReady(): Promise<boolean> {
  if (ready) return true;
  const [r] = await gatewayQuery([
    { sql: `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'lc_audit' AND table_name = 'platform_events'`, params: [] },
  ]);
  return (ready = Number(r?.rows?.[0]?.[0] ?? 0) === 1);
}

export interface AuditDifference {
  problem: 'deleted' | 'changed' | 'not_copied';
  id: string;
  action: string;
  actor: string | null;
  at: string;
}
export interface AuditCheck {
  copied: number;
  differences: AuditDifference[];
}
/** At most this many differences are listed; one is already enough to look into. */
export const DIFFERENCES_SHOWN = 50;

/** Compares the log with its protected copy; null until migration 18 has been run. */
export async function checkAuditCopy(): Promise<AuditCheck | null> {
  if (!(await auditCopyReady())) return null;
  const list = (problem: string, columns: string, rest: string) => ({
    sql: `SELECT '${problem}' AS problem, ${columns}.id, ${columns}.action, u.full_name AS actor, ${columns}.created_at AS at FROM ${rest} LIMIT ${DIFFERENCES_SHOWN}`,
    params: [],
  });
  const [total, ...lists] = await gatewayQuery([
    { sql: 'SELECT COUNT(*) FROM lc_audit.platform_events', params: [] },
    list('deleted', 'c', `lc_audit.platform_events c LEFT JOIN users u ON u.id = c.actor_id WHERE NOT EXISTS (${MISSING})`),
    list('changed', 'c', `lc_audit.platform_events c JOIN platform_events e ON e.id = c.id LEFT JOIN users u ON u.id = c.actor_id WHERE ${CHANGED}`),
    list(
      'not_copied',
      'e',
      `platform_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.action NOT IN (${NOT_COPIED}) AND NOT EXISTS (SELECT 1 FROM lc_audit.platform_events c WHERE c.id = e.id)`,
    ),
  ]);
  return {
    copied: Number(total?.rows?.[0]?.[0] ?? 0),
    differences: lists.flatMap((r) => rowsToObjects<Record<string, string | null>>(r)).map((r) => ({
      problem: r.problem as AuditDifference['problem'],
      id: String(r.id),
      action: String(r.action),
      actor: r.actor ?? null,
      at: new Date(`${String(r.at).replace(' ', 'T')}Z`).toISOString(),
    })),
  };
}
