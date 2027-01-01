/**
 * People's requests about their personal data (`privacy_requests`, migration 15), and the erasure of
 * an account when one asks for it to be closed. The admin portal logs and schedules requests; the web
 * app's daily job erases the ones that are due.
 *
 * Erasing keeps the `users` row without its identity, because credits, audit records and lessons hang
 * off it. Lessons that are public or shared with an institution leave the public list and stay stored
 * without their author's name; everything else the person made is deleted. Product text and emails say
 * "delete or anonymise", as the privacy policy does: never promise more than that.
 */
import { randomUUID } from 'node:crypto';
import { activityReady } from './activity';
import { approvalsReady } from './admin-approvals';
import { reportsReady } from './content-reports';
import { newslettersReady, reasonsReady } from './newsletter';
import { feedbackCasesReady } from './feedback-cases';
import { consentReady } from './guardian-consent';
import { gatewayQuery, type GatewayParam, type GatewayStatement } from './db-gateway';

/** What the privacy policy promises, in days from receiving the request. */
export const REPLY_DAYS = 30;
export const ERASURE_DAYS = 90;
/** How long a scheduled erasure waits, so a mistake can be undone. */
export const WAIT_DAYS = 14;
export const ERASED_NAME = 'Deleted account';
/** Reserved by RFC 2606: no such address can exist. */
export const ERASED_DOMAIN = '@deleted.invalid';
export const PRIVACY_ERASED = 'platform.privacy.erased';

const sql = (text: string, params: GatewayParam[] = []): GatewayStatement => ({ sql: text, params });
const marks = (list: readonly unknown[]) => list.map(() => '?').join(', ');

let ready = false;
/** False until migration 15 has been run. */
export async function privacyReady(): Promise<boolean> {
  if (ready) return true;
  const [r] = await gatewayQuery([
    sql(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'privacy_requests'`),
  ]);
  return (ready = Number(r?.rows?.[0]?.[0] ?? 0) === 1);
}

/** Why these accounts can't be erased yet, in words for an administrator, or null. */
export async function erasureBlocker(ids: readonly string[]): Promise<string | null> {
  if (!ids.length) return 'No account uses this email address.';
  const [admins, last] = await gatewayQuery([
    sql(`SELECT COUNT(*) FROM platform_access WHERE revoked_at IS NULL AND user_id IN (${marks(ids)})`, [...ids]),
    sql(
      `SELECT t.name FROM users u JOIN tenants t ON t.id = u.tenant_id AND t.kind = 'organization'
         JOIN user_roles ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id JOIN roles r ON r.id = ur.role_id AND r.name IN ('TenantAdmin', 'SuperAdmin')
        WHERE u.id IN (${marks(ids)})
          AND EXISTS (SELECT 1 FROM users o WHERE o.tenant_id = u.tenant_id AND o.status = 'active' AND o.id NOT IN (${marks(ids)}))
          AND NOT EXISTS (SELECT 1 FROM users o JOIN user_roles our ON our.user_id = o.id AND our.tenant_id = o.tenant_id JOIN roles orr ON orr.id = our.role_id
            WHERE o.tenant_id = u.tenant_id AND o.status = 'active' AND orr.name IN ('TenantAdmin', 'SuperAdmin') AND o.id NOT IN (${marks(ids)})) LIMIT 1`,
      [...ids, ...ids, ...ids],
    ),
  ]);
  if (Number(admins?.rows?.[0]?.[0] ?? 0)) return 'This person has admin access to this portal. Remove it first.';
  const place = last?.rows?.[0]?.[0];
  return place ? `They are the only administrator of ${String(place)}. Give someone else that role first.` : null;
}

/** Lessons other people can see. They are kept, without their author; private ones are deleted. */
const SEEN = "visibility IN ('public', 'institution')";
/** Models and pictures a kept lesson shows. Uploaded documents are never kept. */
const NEEDED = `(s.mime LIKE 'model/%' OR s.mime LIKE 'image/%' OR s.mime = 'application/x-lessoncloud-picture')
  AND EXISTS (SELECT 1 FROM lesson_plan_releases r WHERE r.owner_id = s.owner_id AND r.${SEEN} AND INSTR(CAST(r.definition AS CHAR), s.id) > 0)`;

interface Person {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  /** The person's own workspace, which goes with them. */
  alone: boolean;
}

/** `text` as it appears inside a JSON string. */
const inJson = (text: string) => JSON.stringify(text).slice(1, -1);

function eraseStatements(p: Person, reports: boolean, approvals: boolean, consents: boolean, cases: boolean, activity: boolean): GatewayStatement[] {
  const me = [p.id];
  // A one-word name can be an ordinary word in a lesson, so only fuller names are replaced in texts.
  const fullName = p.name.length >= 6 && /\s/.test(p.name.trim());
  const scrub = (column: string) => {
    const inner = `REPLACE(CAST(${column} AS CHAR), ?, 'deleted')`;
    return fullName
      ? { text: `REPLACE(${inner}, ?, '${ERASED_NAME}')`, params: [inJson(p.email), inJson(p.name)] }
      : { text: inner, params: [inJson(p.email)] };
  };
  const definition = scrub('r.definition');
  const excerpts = scrub('r.source_excerpts');
  const before = scrub('before_state');
  const after = scrub('after_state');
  const details = scrub('details');
  const containing = (text: string) => `%${inJson(text).replace(/[\\%_]/g, '\\$&')}%`;
  const emailLike = containing(p.email);
  const nameLike = containing(p.name);
  const mine = (table: string, column = 'owner_id') => sql(`DELETE FROM ${table} WHERE ${column} = ?`, me);
  return [
    // Sign-in, first, so nothing new is written while the rest goes.
    mine('sessions', 'user_id'),
    ...(activity ? [mine('activity_sessions', 'user_id'), mine('activity_events', 'user_id')] : []),
    mine('platform_access', 'user_id'),

    // Lessons: off the public list, then kept without a name, or deleted.
    sql('DELETE FROM public_lesson_entries WHERE id IN (SELECT id FROM lesson_plan_releases WHERE owner_id = ?)', me),
    sql(
      `DELETE FROM lesson_grants WHERE release_id IN (SELECT id FROM lesson_plan_releases WHERE owner_id = ? AND NOT ${SEEN}) OR owner_id = ?`,
      [p.id, p.id],
    ),
    mine('lesson_shares'),
    sql(
      `DELETE FROM learning_sources WHERE owner_id = ? AND id NOT IN (SELECT id FROM (SELECT s.id FROM learning_sources s WHERE s.owner_id = ? AND ${NEEDED}) kept)`,
      [p.id, p.id],
    ),
    sql(`UPDATE learning_sources SET metadata = JSON_REMOVE(metadata, '$.shareNonce', '$.listed') WHERE owner_id = ? AND metadata IS NOT NULL`, me),
    sql(
      `DELETE FROM lesson_plans WHERE owner_id = ? AND id NOT IN (SELECT plan_id FROM (SELECT plan_id FROM lesson_plan_releases WHERE owner_id = ? AND ${SEEN}) kept)`,
      [p.id, p.id],
    ),
    sql(`DELETE FROM lesson_plan_releases WHERE owner_id = ? AND NOT ${SEEN}`, me),
    sql(`UPDATE lesson_plan_releases r SET r.definition = ${definition.text}, r.source_excerpts = ${excerpts.text} WHERE r.owner_id = ?`, [
      ...definition.params,
      ...excerpts.params,
      p.id,
    ]),
    sql(
      `UPDATE lesson_plan_releases SET licensing = JSON_SET(licensing, '$.authorLabel', '${ERASED_NAME}') WHERE owner_id = ? AND JSON_EXTRACT(licensing, '$.authorLabel') IS NOT NULL`,
      me,
    ),
    // The working copy may hold unpublished changes, so it goes back to what was published.
    sql(
      `UPDATE lesson_plans l JOIN lesson_plan_releases r ON r.plan_id = l.id AND r.${SEEN}
         AND r.revision = (SELECT MAX(x.revision) FROM lesson_plan_releases x WHERE x.plan_id = l.id AND x.${SEEN})
        SET l.definition = r.definition, l.review = NULL WHERE l.owner_id = ?`,
      me,
    ),
    sql(
      `UPDATE lesson_plan_releases SET visibility = 'private',
          licensing = IF(licensing IS NULL, NULL, JSON_SET(licensing, '$.status', 'revoked', '$.intent', 'private', '$.revokedAt', ?))
        WHERE owner_id = ? AND visibility = 'public'`,
      [new Date().toISOString(), p.id],
    ),
    sql(
      `DELETE FROM content_thumbnails WHERE owner_id = ? AND target_id NOT IN (SELECT id FROM lesson_plans WHERE owner_id = ?)
         AND target_id NOT IN (SELECT id FROM lesson_plan_releases WHERE owner_id = ?) AND target_id NOT IN (SELECT id FROM learning_sources WHERE owner_id = ?)`,
      [p.id, p.id, p.id, p.id],
    ),

    // Conversations, AI work and study records.
    sql(
      `DELETE FROM jobs WHERE tenant_id = ? AND (entity_id LIKE CONCAT(?, ':%')
         OR (queue = 'learning' AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$.taskId')) IN (SELECT id FROM learning_tasks WHERE owner_id = ?)))`,
      [p.tenantId, p.id, p.id],
    ),
    sql('DELETE FROM learning_agent_events WHERE run_id IN (SELECT id FROM learning_agent_runs WHERE owner_id = ?)', me),
    ...['learning_agent_runs', 'learning_tasks', 'learning_threads', 'learning_folders', 'learning_source_collections', 'learning_annotation_revisions', 'lesson_studies'].map((t) => mine(t)),

    // Teams and workshops: other people's work in them stays.
    mine('teaching_teams'),
    sql(
      `UPDATE teaching_teams SET drafts = REPLACE(CAST(drafts AS CHAR), ?, '"author": "${ERASED_NAME}"'), members = JSON_REMOVE(members, ?)
        WHERE JSON_CONTAINS_PATH(members, 'one', ?)`,
      [`"author": ${JSON.stringify(p.name)}`, `$."${p.id}"`, `$."${p.id}"`],
    ),
    mine('academy_progress', 'user_id'),
    sql('UPDATE academy_workshops SET accepting = 0, institution = NULL, venue = NULL, city = NULL, meeting_link = NULL WHERE host_id = ?', me),

    // Profile, messages and feedback.
    ...['notifications', 'user_preferences', 'teacher_profiles', 'feedback', 'user_roles'].map((t) => mine(t, 'user_id')),
    // Messages from the public Contact page carry the address the sender typed, never an account.
    sql(`DELETE FROM feedback WHERE feature = 'contact' AND LOWER(JSON_UNQUOTE(JSON_EXTRACT(answers, '$.email'))) = LOWER(?)`, [p.email]),
    // The row holds the Pioneer number, which must not be given out again.
    sql(`UPDATE pioneers SET status = 'removed', motivation = '', decision_note = NULL, plus_until = NULL WHERE user_id = ?`, me),
    sql(`UPDATE subscriptions SET status = 'cancelled', provider_subscription_id = NULL WHERE user_id = ?`, me),
    sql(`UPDATE credit_refills SET status = 'cancelled', closed_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND status = 'pending'`, me),
    sql('DELETE FROM invites WHERE email = ? AND tenant_id = ?', [p.email, p.tenantId]),
    sql('DELETE FROM email_codes WHERE email = ?', [p.email]),

    // Reports they sent, and reports about their work.
    ...(reports
      ? [
          sql('UPDATE content_reports SET reporter_id = NULL, reporter_email = NULL, reporter_key = NULL, details = NULL WHERE reporter_id = ? OR reporter_email = ?', [p.id, p.email]),
          sql('UPDATE content_reports SET title = NULL, link = NULL, details = NULL WHERE owner_id = ?', me),
        ]
      : []),

    // Replies to their feedback, and the team's notes about it.
    ...(cases
      ? ['feedback_messages', 'feedback_cases'].map((t) =>
          sql(`DELETE FROM ${t} WHERE feedback_id IN (SELECT id FROM audit_logs WHERE actor_id = ? AND action = 'feedback.submitted')`, me),
        )
      : []),

    // Their parent's or guardian's details. That consent was given, and when, stays in platform_events.
    ...(consents ? [mine('guardian_consents', 'user_id')] : []),

    // Credits asked for them: that it happened stays, not what was written about them.
    ...(approvals
      ? [sql(`UPDATE admin_approvals SET payload = JSON_REMOVE(payload, '$.note'), reason = NULL, decision_note = NULL WHERE action = 'credits' AND subject = ?`, me)]
      : []),

    // Audit records stay, without the person's name and address.
    sql(
      `UPDATE audit_logs SET before_state = JSON_REMOVE(before_state, '$.name', '$.slug', '$.email', '$.fullName'),
          after_state = JSON_REMOVE(after_state, '$.name', '$.slug', '$.email', '$.fullName')
        WHERE tenant_id = ? AND ((entity_type = 'user' AND entity_id = ?) OR (? = 1 AND entity_type = 'tenant'))`,
      [p.tenantId, p.id, p.alone ? 1 : 0],
    ),
    sql(
      `UPDATE audit_logs SET before_state = ${before.text}, after_state = ${after.text}
        WHERE tenant_id = ? AND (actor_id = ? OR entity_id = ? OR CAST(after_state AS CHAR) LIKE ? OR CAST(before_state AS CHAR) LIKE ?)`,
      [...before.params, ...after.params, p.tenantId, p.id, p.id, emailLike, emailLike],
    ),
    sql(`UPDATE audit_logs SET actor_label = '${ERASED_NAME}' WHERE actor_id = ? OR (tenant_id = ? AND actor_label LIKE ?)`, [p.id, p.tenantId, emailLike]),
    // What the team wrote about or to the person may name them; which action it was, and when, stays.
    sql(
      `UPDATE platform_events SET details = JSON_REMOVE(details, '$.reason', '$.note', '$.title', '$.body', '$.email', '$.name') WHERE target_id = ?`,
      me,
    ),
    sql(`UPDATE platform_events SET details = ${details.text} WHERE CAST(details AS CHAR) LIKE ? OR CAST(details AS CHAR) LIKE ?`, [...details.params, emailLike, fullName ? nameLike : emailLike]),

    // Last, the person.
    sql(
      `UPDATE users SET email = CONCAT('deleted-', id, '${ERASED_DOMAIN}'), full_name = '${ERASED_NAME}', password_hash = NULL, google_id = NULL,
          supabase_id = NULL, wallet_address = NULL, learning_profile = NULL, last_login_at = NULL, status = 'suspended', updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
      me,
    ),
    ...(p.alone
      ? [
          sql(`UPDATE public_catalog_entries SET tenant_name = '${ERASED_NAME}' WHERE tenant_id = ?`, [p.tenantId]),
          sql(
            `UPDATE tenants SET name = '${ERASED_NAME}', slug = CONCAT('deleted-', id), status = 'suspended', suspended_at = UTC_TIMESTAMP(3),
                suspended_reason = 'Account closed', updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
            [p.tenantId],
          ),
        ]
      : []),
  ];
}

export interface Erased {
  email: string;
  name: string | null;
}

/** Requests whose waiting time is over, and any that a failed run left half done. */
export async function dueErasures(limit = 5): Promise<string[]> {
  if (!(await privacyReady())) return [];
  const [r] = await gatewayQuery([
    sql(
      `SELECT id FROM privacy_requests WHERE kind = 'erasure' AND ((status = 'scheduled' AND scheduled_for <= UTC_TIMESTAMP(3)) OR status = 'erasing')
        ORDER BY scheduled_for LIMIT ${Math.min(20, Math.max(1, Math.trunc(limit)))}`,
    ),
  ]);
  return (r?.rows ?? []).map((row) => String(row[0]));
}

/**
 * Erases the accounts of one due request. Safe to run again after a failure. `detachModel` unlinks a
 * stored 3D model; it runs before the database forgets which models there were.
 */
export async function eraseRequest(id: string, detachModel: (sourceId: string) => Promise<unknown>): Promise<Erased | null> {
  const [found] = await gatewayQuery([
    sql('SELECT CAST(account_ids AS CHAR), email, handled_by FROM privacy_requests WHERE id = ?', [id]),
  ]);
  const [list, email, handledBy] = (found?.rows?.[0] ?? []) as (string | null)[];
  const ids = JSON.parse(list ?? '[]') as string[];
  if (!email || !handledBy) return null;
  const blocker = await erasureBlocker(ids);
  if (blocker) throw new Error(blocker);

  // From here it can't be cancelled: the portal only cancels a request that is still scheduled.
  const [claimed] = await gatewayQuery([
    sql(
      `UPDATE privacy_requests SET status = 'erasing', updated_at = UTC_TIMESTAMP(3)
        WHERE id = ? AND ((status = 'scheduled' AND scheduled_for <= UTC_TIMESTAMP(3)) OR status = 'erasing')`,
      [id],
    ),
  ]);
  if (!claimed?.affectedRows) return null;

  const [people, models] = await gatewayQuery([
    sql(
      `SELECT u.id, u.tenant_id, u.email, u.full_name, t.kind = 'personal' AND NOT EXISTS
          (SELECT 1 FROM users o WHERE o.tenant_id = u.tenant_id AND o.id <> u.id) FROM users u JOIN tenants t ON t.id = u.tenant_id
        WHERE u.id IN (${marks(ids)}) AND u.email NOT LIKE '%${ERASED_DOMAIN}'`,
      ids,
    ),
    sql(
      `SELECT s.id FROM learning_sources s WHERE s.owner_id IN (${marks(ids)}) AND s.storage_path = 'mss:glb' AND s.status <> 'detached' AND NOT (${NEEDED})`,
      ids,
    ),
  ]);
  const persons = ((people?.rows ?? []) as (string | number | null)[][]).map(
    ([uid, tenantId, mail, name, alone]): Person => ({
      id: String(uid),
      tenantId: String(tenantId),
      email: String(mail),
      name: String(name),
      alone: Number(alone) === 1,
    }),
  );
  for (const [model] of (models?.rows ?? []) as string[][]) await detachModel(model!);
  if (persons.length && (await newslettersReady()))
    await gatewayQuery(['newsletter_subscribers', 'newsletter_sends', ...((await reasonsReady()) ? ['newsletter_reasons'] : [])].map((table) => sql(`DELETE FROM ${table} WHERE user_id IN (${marks(ids)})`, ids)));

  // One transaction per account, so a large one can't hold up or undo another.
  const [reports, approvals, consents, cases, activity] = await Promise.all([reportsReady(), approvalsReady(), consentReady(), feedbackCasesReady(), activityReady()]);
  for (const person of persons) await gatewayQuery(eraseStatements(person, reports, approvals, consents, cases, activity), { transaction: true });
  const [closed] = await gatewayQuery(
    [
      sql(
        `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at)
         SELECT ?, handled_by, '${PRIVACY_ERASED}', id, ?, UTC_TIMESTAMP(3) FROM privacy_requests WHERE id = ? AND status = 'erasing'`,
        [randomUUID(), JSON.stringify({ accounts: ids.length }), id],
      ),
      sql(`UPDATE privacy_requests SET status = 'done', finished_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'erasing'`, [id]),
      // The record that it was done stays; whose it was goes too.
      sql('UPDATE privacy_requests SET email = NULL, details = NULL, outcome = NULL WHERE id = ? OR email = ?', [id, email]),
    ],
    { transaction: true },
  );
  return closed?.affectedRows ? { email, name: persons[0]?.name ?? null } : null;
}

/** Requests close to, or past, a promised date. */
export async function privacyOverdue(): Promise<number> {
  if (!(await privacyReady())) return 0;
  const [r] = await gatewayQuery([
    sql(
      `SELECT COUNT(*) FROM privacy_requests WHERE (status = 'open' AND received_at < UTC_TIMESTAMP(3) - INTERVAL ${REPLY_DAYS - 5} DAY)
         OR (status IN ('scheduled', 'erasing') AND (scheduled_for < UTC_TIMESTAMP(3) - INTERVAL 2 DAY OR received_at < UTC_TIMESTAMP(3) - INTERVAL ${ERASURE_DAYS - 5} DAY))`,
    ),
  ]);
  return Number(r?.rows?.[0]?.[0] ?? 0);
}
