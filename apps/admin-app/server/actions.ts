'use server';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { hashRecoveryCode, newRecoveryCodes } from '@/lib/crypto';
import { plural } from '@/lib/format';
import { can, PLATFORM_ROLES, ROLE_LABEL } from '@/lib/permissions';
import { BALANCE, creditStatements, MAX_CREDITS, withdrawRefillStatements } from './credits';
import { APPLIED, commit, eventStatement, maybe, read, sql, stamp, str, transaction, workspaceAudit } from './db';
import { env } from './env';
import { deletePasskey } from './passkeys';
import { AUDIENCES, LESSON_ALLOWED, LESSON_TAKEN_DOWN, searchEverything, STILL_TAKEN_DOWN, TAKEN_DOWN_FROM, type Audience } from './queries';
import { resolveReports } from './reports';
import { Refused, run, type Result } from './run';
import { aiPrompt, checkPrompt, PROMPT_LIMIT } from '@lessoncloud/db/ai-prompts';
import { keepBuiltIn, promptHash } from '@lessoncloud/db/ai-prompt-store';
import { reportsReady } from '@lessoncloud/db/content-reports';
import { ERASED_DOMAIN } from '@lessoncloud/db/privacy';
import { emailTemplate, sampleValues } from '@lessoncloud/db/email-templates';
import { forgetEmailOverrides, mailConfigured, sendTemplateEmail } from './mail';

const id = z.string().uuid('That item no longer exists.');
const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500);
const withReason = z.object({ id, reason }).strict();
const onlyId = z.object({ id }).strict();
const email = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
const memberRole = z.enum(['TenantAdmin', 'Creator', 'Assessor', 'Developer', 'Viewer', 'Learner']);

// ------------------------------------------------------------------ accounts

export async function suspendAccount(input: unknown): Promise<Result> {
  return run({ permission: 'accounts.manage', sensitive: true, schema: withReason }, input, async (me, data) => {
    if (data.id === me.userId) throw new Refused('You can’t suspend your own account.');
    const done = await commit(
      { actorId: me.userId, action: 'platform.user.deactivated', targetId: data.id, details: { reason: data.reason } },
      {
        from: 'users u',
        where: `u.id = ? AND u.status <> 'suspended'
          AND NOT EXISTS (SELECT 1 FROM platform_access a WHERE a.user_id = u.id AND a.revoked_at IS NULL)`,
        params: [data.id],
      },
      (event) => [
        sql(`UPDATE users SET status = 'suspended', updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND ${APPLIED}`, [data.id, event]),
        sql(
          `UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = 'suspended_by_platform' WHERE user_id = ? AND revoked_at IS NULL AND ${APPLIED}`,
          [data.id, event],
        ),
      ],
    );
    if (!done) throw new Refused('Nothing changed. The account is already suspended, or it still has admin access, which must be removed first.');
    return { message: 'Account suspended and signed out.' };
  });
}

export async function restoreAccount(input: unknown): Promise<Result> {
  return run({ permission: 'accounts.manage', sensitive: true, schema: withReason }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.user.activated', targetId: data.id, details: { reason: data.reason } },
      { from: 'users', where: "id = ? AND status = 'suspended' AND email NOT LIKE ?", params: [data.id, `%${ERASED_DOMAIN}`] },
      (event) => [
        sql(`UPDATE users SET status = 'active', updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND ${APPLIED}`, [data.id, event]),
      ],
    );
    if (!done) throw new Refused('This account isn’t suspended, or its owner’s data has been erased.');
    return { message: 'Account restored.' };
  });
}

export async function signOutAccount(input: unknown): Promise<Result> {
  return run({ permission: 'accounts.signout', sensitive: true, schema: onlyId }, input, async (me, data) => {
    // Only an administrator signs out someone on the admin team.
    const anyone = can(me.role, 'team.manage');
    const done = await commit(
      { actorId: me.userId, action: 'platform.user.signed_out', targetId: data.id },
      {
        from: 'sessions s',
        where: `s.user_id = ? AND s.revoked_at IS NULL${anyone ? '' : ' AND NOT EXISTS (SELECT 1 FROM platform_access a WHERE a.user_id = s.user_id AND a.revoked_at IS NULL)'}`,
        params: [data.id],
      },
      (event) => [
        sql(
          `UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = 'signed_out_by_platform' WHERE user_id = ? AND revoked_at IS NULL AND ${APPLIED}`,
          [data.id, event],
        ),
      ],
    );
    if (!done) throw new Refused(anyone ? 'This person has no open sessions.' : 'This person has no open sessions, or is on the admin team.');
    return { message: 'Signed out. Open pages stop working within 15 minutes.' };
  });
}

export async function changeMemberRole(input: unknown): Promise<Result> {
  const schema = z.object({ id, role: memberRole, reason }).strict();
  return run({ permission: 'accounts.manage', sensitive: true, schema }, input, async (me, data) => {
    const [[current], [role]] = await read(
      sql(
        `SELECT u.tenant_id, r.name FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id
           LEFT JOIN roles r ON r.id = ur.role_id WHERE u.id = ?`,
        [data.id],
      ),
      sql('SELECT id FROM roles WHERE name = ?', [data.role]),
  );
    if (!current || !role) throw new Refused('That account or role no longer exists.');
    const tenantId = str(current.tenant_id);
    const done = await commit(
      {
        actorId: me.userId,
        action: 'platform.user.role_changed',
        targetId: data.id,
        details: { from: maybe(current.name), to: data.role, reason: data.reason },
      },
      {
        // Institutions only, a real change, and never the last working administrator.
        from: `users u JOIN tenants t ON t.id = u.tenant_id LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id
               LEFT JOIN roles r ON r.id = ur.role_id`,
        where: `u.id = ? AND t.kind = 'organization' AND (r.name IS NULL OR r.name <> ?)
          AND (r.name IS NULL OR r.name NOT IN ('TenantAdmin', 'SuperAdmin') OR ? = 'TenantAdmin' OR EXISTS (
            SELECT 1 FROM users o JOIN user_roles our ON our.user_id = o.id AND our.tenant_id = o.tenant_id JOIN roles orr ON orr.id = our.role_id
             WHERE o.tenant_id = u.tenant_id AND o.id <> u.id AND o.status = 'active' AND orr.name IN ('TenantAdmin', 'SuperAdmin')))`,
        params: [data.id, data.role, data.role],
      },
      (event) => [
        sql(`DELETE FROM user_roles WHERE user_id = ? AND tenant_id = ? AND ${APPLIED}`, [data.id, tenantId, event]),
        sql(
          `INSERT INTO user_roles (id, tenant_id, user_id, role_id, assigned_at) SELECT ?, ?, ?, ?, UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}`,
          [randomUUID(), tenantId, data.id, str(role.id), event],
        ),
        sql(
          `UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = 'role_changed' WHERE user_id = ? AND revoked_at IS NULL AND ${APPLIED}`,
          [data.id, event],
        ),
        workspaceAudit(event, {
          tenantId,
          action: 'tenant.user_role_changed',
          entityType: 'user',
          entityId: data.id,
          after: { from: maybe(current.name), to: data.role },
        }),
      ],
    );
    if (!done)
      throw new Refused('Nothing changed. They may already have this role, be in a personal workspace, or be the institution’s last administrator.');
    return { message: 'Role changed. They need to sign in again.' };
  });
}

// ---------------------------------------------------------------- workspaces

export async function suspendWorkspace(input: unknown): Promise<Result> {
  return run({ permission: 'workspaces.manage', sensitive: true, schema: withReason }, input, async (me, data) => {
    if (data.id === me.tenantId) throw new Refused('You can’t suspend your own workspace.');
    const done = await commit(
      { actorId: me.userId, action: 'platform.tenant.suspended', targetId: data.id, details: { reason: data.reason } },
      {
        // Suspending an administrator's workspace would lock them out of this portal.
        from: 'tenants t',
        where: `t.id = ? AND t.status = 'active' AND NOT EXISTS (
          SELECT 1 FROM platform_access a JOIN users u ON u.id = a.user_id WHERE u.tenant_id = t.id AND a.revoked_at IS NULL)`,
        params: [data.id],
      },
      (event) => [
        sql(
          `UPDATE tenants SET status = 'suspended', suspended_at = UTC_TIMESTAMP(3), suspended_reason = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND ${APPLIED}`,
          [data.reason, data.id, event],
        ),
        sql(
          `UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = 'tenant_suspended' WHERE tenant_id = ? AND revoked_at IS NULL AND ${APPLIED}`,
          [data.id, event],
        ),
        workspaceAudit(event, {
          tenantId: data.id,
          action: 'tenant.suspended',
          entityType: 'tenant',
          entityId: data.id,
          after: { status: 'suspended', reason: data.reason },
        }),
      ],
    );
    if (!done) throw new Refused('Nothing changed. The workspace is already suspended, or someone with admin access belongs to it.');
    return { message: 'Workspace suspended. Its members are signed out.' };
  });
}

export async function restoreWorkspace(input: unknown): Promise<Result> {
  return run({ permission: 'workspaces.manage', sensitive: true, schema: withReason }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.tenant.restored', targetId: data.id, details: { reason: data.reason } },
      { from: 'tenants', where: "id = ? AND status = 'suspended'", params: [data.id] },
      (event) => [
        sql(
          `UPDATE tenants SET status = 'active', suspended_at = NULL, suspended_reason = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND ${APPLIED}`,
          [data.id, event],
        ),
        workspaceAudit(event, {
          tenantId: data.id,
          action: 'tenant.reinstated',
          entityType: 'tenant',
          entityId: data.id,
          after: { status: 'active', reason: data.reason },
        }),
      ],
    );
    if (!done) throw new Refused('This workspace is not suspended.');
    return { message: 'Workspace restored.' };
  });
}

const INVITE_DAYS = 7;
/** Same `<workspace>.<secret>` format as the web app's own invitations, which accept this link. */
function invitation(tenantId: string) {
  const secret = randomBytes(48).toString('base64url');
  const token = `${tenantId.replaceAll('-', '').toLowerCase()}.${secret}`;
  return {
    tokenHash: createHash('sha256').update(secret).digest('hex'),
    expiresAt: stamp(new Date(Date.now() + INVITE_DAYS * 86_400_000)),
    link: `${env().webOrigin}/learn/join-institution?token=${encodeURIComponent(token)}`,
  };
}

export async function createInstitution(input: unknown): Promise<Result<{ id: string; link: string }>> {
  const schema = z.object({ name: z.string().trim().min(2, 'Enter the institution’s name.').max(120), email }).strict();
  return run({ permission: 'workspaces.manage', sensitive: true, schema }, input, async (me, data) => {
    const base =
      data.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'institution';
    const tenantId = randomUUID();
    const [[taken]] = await read(sql('SELECT 1 AS n FROM tenants WHERE slug = ?', [base]));
    const slug = taken ? `${base}-${randomBytes(3).toString('hex')}` : base;
    const invite = invitation(tenantId);
    await transaction([
      sql(
        `INSERT INTO tenants (id, name, slug, kind, status, created_at, updated_at) VALUES (?, ?, ?, 'organization', 'active', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [tenantId, data.name, slug],
      ),
      sql(
        `INSERT INTO tenant_settings (id, tenant_id, default_polycount_budget, required_metadata_fields, allowed_categories, created_at, updated_at)
         VALUES (?, ?, 50000, '[]', '[]', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [randomUUID(), tenantId],
      ),
      sql(
        `INSERT INTO invites (id, tenant_id, email, role, token_hash, expires_at, created_at) VALUES (?, ?, ?, 'TenantAdmin', ?, ?, UTC_TIMESTAMP(3))`,
        [randomUUID(), tenantId, data.email, invite.tokenHash, invite.expiresAt],
      ),
      eventStatement({
        actorId: me.userId,
        action: 'platform.tenant.created',
        targetId: tenantId,
        details: { name: data.name, administrator: data.email },
      }),
    ]);
    return { message: 'Institution created.', data: { id: tenantId, link: invite.link } };
  });
}

export async function inviteMember(input: unknown): Promise<Result<{ link: string }>> {
  const schema = z.object({ id, email, role: memberRole }).strict();
  return run({ permission: 'workspaces.manage', sensitive: true, schema }, input, async (me, data) => {
    const invite = invitation(data.id);
    const done = await commit(
      { actorId: me.userId, action: 'platform.tenant.invited', targetId: data.id, details: { email: data.email, role: data.role } },
      {
        from: 'tenants t',
        where: `t.id = ? AND t.kind = 'organization' AND t.status = 'active' AND NOT EXISTS (
          SELECT 1 FROM users u WHERE u.tenant_id = t.id AND u.email = ? AND (u.status <> 'suspended' OR EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id)))`,
        params: [data.id, data.email],
      },
      (event) => [
        sql(`DELETE FROM invites WHERE tenant_id = ? AND email = ? AND accepted_at IS NULL AND ${APPLIED}`, [data.id, data.email, event]),
        sql(
          `INSERT INTO invites (id, tenant_id, email, role, token_hash, expires_at, created_at)
           SELECT ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}`,
          [randomUUID(), data.id, data.email, data.role, invite.tokenHash, invite.expiresAt, event],
        ),
        workspaceAudit(event, {
          tenantId: data.id,
          action: 'tenant.user_invited',
          entityType: 'tenant',
          entityId: data.id,
          after: { email: data.email, role: data.role },
        }),
      ],
    );
    if (!done) throw new Refused('Not invited. The person is already a member, or the institution is suspended.');
    return { message: 'Invitation created.', data: { link: invite.link } };
  });
}

// ------------------------------------------------------------------- content

/** Takes every public version of the lesson down. Its author can't make it public again until allowLesson. */
export async function takeDownLesson(input: unknown): Promise<Result> {
  return run({ permission: 'content.moderate', sensitive: true, schema: withReason }, input, async (me, data) => {
    const [[lesson], refills] = await read(
      sql(
        `SELECT p.title, p.tenant_id, rel.owner_id, rel.plan_id FROM public_lesson_entries p LEFT JOIN lesson_plan_releases rel ON rel.id = p.id WHERE p.id = ?`,
        [data.id],
      ),
      // Pending ones too: one may be released between this read and the change below.
      sql(
        `SELECT r.id, r.status FROM credit_refills r JOIN lesson_plan_releases rel ON rel.plan_id = r.plan_id AND rel.owner_id = r.user_id
          WHERE rel.id = ? AND r.status IN ('pending', 'released')`,
        [data.id],
      ),
    );
    if (!lesson) throw new Refused('This lesson is no longer public.');
    const tenantId = str(lesson.tenant_id);
    const ownerId = str(lesson.owner_id);
    const planId = str(lesson.plan_id);
    const reports = await reportsReady();
    const refilled = refills.some((row) => row.status === 'released');
    const done = await commit(
      {
        actorId: me.userId,
        action: LESSON_TAKEN_DOWN,
        targetId: data.id,
        details: { title: str(lesson.title), reason: data.reason, planId },
      },
      { from: 'public_lesson_entries', where: 'id = ?', params: [data.id] },
      (event) => [
        // A listing can outlive its lesson; then only the listing is left to remove.
        ...(!planId ? [] : withdrawRefillStatements(ownerId, planId, refills.map((row) => str(row.id)), event)),
        sql(
          `DELETE FROM public_lesson_entries WHERE (id = ? OR id IN (SELECT rel.id FROM lesson_plan_releases rel WHERE rel.plan_id = ?)) AND ${APPLIED}`,
          [data.id, planId, event],
        ),
        sql(
          `UPDATE lesson_plan_releases SET visibility = 'private',
              licensing = JSON_SET(licensing, '$.status', 'revoked', '$.intent', 'private', '$.revokedAt', ?)
            WHERE plan_id = ? AND visibility = 'public' AND ${APPLIED}`,
          [new Date().toISOString(), planId, event],
        ),
        ...resolveReports(reports, { sql: 'SELECT ? UNION SELECT id FROM lesson_plan_releases WHERE plan_id = ?', params: [data.id, planId] }, 'removed', me.userId, event),
        workspaceAudit(event, {
          tenantId,
          action: 'lesson.license_withdrawn',
          entityType: 'lesson-release',
          entityId: data.id,
          after: { visibility: 'private', reason: data.reason },
        }),
        tell(ownerId, 'lesson.taken_down', {
          title: `“${str(lesson.title)}” is no longer public`,
          body: `The LessonCloud team removed it from the public library, and it can’t be made public again without their approval. Reason: ${data.reason}${refilled ? ' The credits refilled for it were taken back.' : ''}`,
        }, event),
      ],
    );
    if (!done) throw new Refused('This lesson is no longer public.');
    return { message: 'Lesson taken down. Its author was notified.' };
  });
}

/** Lets the author of a taken-down lesson make it public again. It stays private until they do. */
export async function allowLesson(input: unknown): Promise<Result> {
  return run({ permission: 'content.moderate', sensitive: true, schema: withReason }, input, async (me, data) => {
    const [[lesson]] = await read(
      sql(
        `SELECT rel.owner_id, rel.plan_id, JSON_UNQUOTE(JSON_EXTRACT(e.details, '$.title')) AS title
           FROM ${TAKEN_DOWN_FROM} WHERE e.target_id = ? AND ${STILL_TAKEN_DOWN} LIMIT 1`,
        [data.id],
      ),
    );
    if (!lesson) throw new Refused('This lesson isn’t blocked.');
    const title = str(lesson.title);
    const done = await commit(
      { actorId: me.userId, action: LESSON_ALLOWED, targetId: data.id, details: { title, reason: data.reason, planId: str(lesson.plan_id) } },
      { from: TAKEN_DOWN_FROM, where: `e.target_id = ? AND ${STILL_TAKEN_DOWN}`, params: [data.id] },
      (event) => [
        tell(str(lesson.owner_id), 'lesson.publish_allowed', {
          title: `You can publish “${title}” again`,
          body: 'The LessonCloud team reviewed it. It stays private until you make it public.',
          href: `/workspace/drafts/${str(lesson.plan_id)}`,
        }, event),
      ],
    );
    if (!done) throw new Refused('This lesson isn’t blocked.');
    return { message: 'The author can publish it again, and was notified.' };
  });
}

// ---------------------------------------------------------------------- jobs

export async function retryJob(input: unknown): Promise<Result> {
  return run({ permission: 'jobs.manage', schema: onlyId }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.job.retried', targetId: data.id },
      {
        from: `jobs j JOIN learning_tasks k ON k.id = j.entity_id AND k.tenant_id = j.tenant_id`,
        where: `j.id = ? AND j.status = 'failed' AND j.entity_type = 'learning_task' AND k.status IN ('failed', 'expired')`,
        params: [data.id],
      },
      (event) => [
        // The worker skips a job whose task is no longer waiting, so both go back to the queue.
        sql(
          `UPDATE learning_tasks SET status = 'queued', error = NULL, updated_at = UTC_TIMESTAMP(3)
            WHERE id = (SELECT entity_id FROM jobs WHERE id = ?) AND ${APPLIED}`,
          [data.id, event],
        ),
        sql(
          `UPDATE jobs SET status = 'queued', attempts = 0, error = NULL, started_at = NULL, finished_at = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND ${APPLIED}`,
          [data.id, event],
        ),
      ],
    );
    if (!done) throw new Refused('This job can’t be retried. The person may have cancelled it or started again.');
    return { message: 'Job put back in the queue.' };
  });
}

const closeTasks = (where: string) =>
  `UPDATE learning_tasks k JOIN jobs j ON j.entity_type = 'learning_task' AND j.entity_id = k.id AND j.tenant_id = k.tenant_id
      SET k.status = 'failed', k.error = 'This work was stopped by the LessonCloud team. Start it again.', k.updated_at = UTC_TIMESTAMP(3)
    WHERE ${where} AND k.status IN ('queued', 'active', 'awaiting_approval') AND ${APPLIED}`;
const closeJobs = (where: string) =>
  `UPDATE jobs j SET j.status = 'failed', j.error = 'Stopped by the LessonCloud team.', j.finished_at = UTC_TIMESTAMP(3), j.updated_at = UTC_TIMESTAMP(3)
    WHERE ${where} AND ${APPLIED}`;

export async function cancelJob(input: unknown): Promise<Result> {
  return run({ permission: 'jobs.manage', schema: onlyId }, input, async (me, data) => {
    const live = "j.id = ? AND j.status IN ('queued', 'active', 'delayed')";
    const done = await commit(
      { actorId: me.userId, action: 'platform.job.cancelled', targetId: data.id },
      { from: 'jobs j', where: live, params: [data.id] },
      (event) => [sql(closeTasks(live), [data.id, event]), sql(closeJobs(live), [data.id, event])],
    );
    if (!done) throw new Refused('This job already finished.');
    return { message: 'Job cancelled.' };
  });
}

export async function closeStaleJobs(): Promise<Result> {
  return run({ permission: 'jobs.manage', schema: z.undefined() }, undefined, async (me) => {
    const stale = "j.status = 'queued' AND j.created_at < UTC_TIMESTAMP(3) - INTERVAL 1 DAY";
    const done = await commit(
      { actorId: me.userId, action: 'platform.jobs.stale_closed' },
      { from: 'jobs j', where: stale, params: [] },
      (event) => [sql(closeTasks(stale), [event]), sql(closeJobs(stale), [event])],
    );
    if (!done) throw new Refused('No job has been waiting for more than a day.');
    return { message: 'Stale jobs closed.' };
  });
}

// ------------------------------------------------- feedback & announcements

export async function resolveFeedback(input: unknown): Promise<Result> {
  return run({ permission: 'feedback.manage', schema: onlyId }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.feedback.resolved', targetId: data.id },
      {
        from: 'audit_logs f',
        where: `f.id = ? AND f.action = 'feedback.submitted' AND NOT EXISTS (
          SELECT 1 FROM platform_events r WHERE r.action = 'platform.feedback.resolved' AND r.target_id = f.id)`,
        params: [data.id],
      },
      () => [],
    );
    if (!done) throw new Refused('This feedback was already resolved.');
    return { message: 'Marked as resolved.' };
  });
}

export async function sendAnnouncement(input: unknown): Promise<Result> {
  const schema = z
    .object({
      title: z.string().trim().min(3, 'Write a title of at least 3 characters.').max(120),
      body: z.string().trim().min(5, 'Write a message of at least 5 characters.').max(1000),
      audience: z.enum(Object.keys(AUDIENCES) as [Audience, ...Audience[]]),
    })
    .strict();
  return run({ permission: 'announcements.manage', sensitive: true, schema }, input, async (me, data) => {
    const announcementId = randomUUID();
    const kind = { everyone: null, institutions: 'organization', individuals: 'personal' }[data.audience];
    const results = await transaction([
      sql(
        `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
         SELECT UUID(), u.tenant_id, u.id, 'platform.announcement', ?, UTC_TIMESTAMP(3) FROM users u JOIN tenants t ON t.id = u.tenant_id
          WHERE u.status = 'active' AND t.status = 'active' ${kind ? 'AND t.kind = ?' : ''}`,
        [JSON.stringify({ title: data.title, body: data.body, announcementId }), ...(kind ? [kind] : [])],
      ),
      eventStatement({
        actorId: me.userId,
        action: 'platform.announcement.sent',
        targetId: announcementId,
        details: { title: data.title, body: data.body, audience: data.audience },
      }),
    ]);
    return { message: `Announcement sent to ${plural(results[0]!.affectedRows, 'account')}.` };
  });
}

export async function withdrawAnnouncement(input: unknown): Promise<Result> {
  return run({ permission: 'announcements.manage', sensitive: true, schema: onlyId }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.announcement.withdrawn', targetId: data.id },
      {
        from: 'platform_events e',
        where: `e.action = 'platform.announcement.sent' AND e.target_id = ? AND NOT EXISTS (
          SELECT 1 FROM platform_events w WHERE w.action = 'platform.announcement.withdrawn' AND w.target_id = e.target_id)`,
        params: [data.id],
      },
      (event) => [
        sql(
          `DELETE FROM notifications WHERE type = 'platform.announcement' AND JSON_UNQUOTE(JSON_EXTRACT(payload, '$.announcementId')) = ? AND ${APPLIED}`,
          [data.id, event],
        ),
      ],
    );
    if (!done) throw new Refused('This announcement was already withdrawn.');
    return { message: 'Announcement removed from everyone’s notifications.' };
  });
}

// ---------------------------------------------------------------------- team

/** True while someone other than `?` is an administrator who can actually sign in. */
const ANOTHER_ADMIN = `EXISTS (SELECT 1 FROM platform_access o JOIN users ou ON ou.id = o.user_id JOIN tenants ot ON ot.id = ou.tenant_id
  WHERE o.user_id <> ? AND o.role = 'PlatformAdmin' AND o.revoked_at IS NULL AND o.secret_cipher IS NOT NULL AND ou.status = 'active' AND ot.status = 'active')`;

export async function grantAccess(input: unknown): Promise<Result> {
  const schema = z.object({ id, role: z.enum(PLATFORM_ROLES) }).strict();
  return run({ permission: 'team.manage', sensitive: true, schema }, input, async (me, data) => {
    if (data.id === me.userId) throw new Refused('You can’t change your own access. Ask another administrator.');
    // Giving access again to someone who had not set up an authenticator restarts their 72 hours.
    const done = await commit(
      { actorId: me.userId, action: 'platform.access.granted', targetId: data.id, details: { role: data.role } },
      {
        from: 'users u JOIN tenants t ON t.id = u.tenant_id',
        where: `u.id = ? AND u.status = 'active' AND t.status = 'active' AND NOT EXISTS (
          SELECT 1 FROM platform_access a WHERE a.user_id = u.id AND a.revoked_at IS NULL AND a.role = ? AND a.secret_cipher IS NOT NULL)
          AND (? = 'PlatformAdmin' OR ${ANOTHER_ADMIN})`,
        params: [data.id, data.role, data.role, data.id],
      },
      (event) => [
        // Someone whose access had been removed sets up a new authenticator.
        sql(
          `UPDATE platform_access SET secret_cipher = NULL, pending_cipher = NULL, recovery_hashes = '[]' WHERE user_id = ? AND revoked_at IS NOT NULL AND ${APPLIED}`,
          [data.id, event],
        ),
        sql(
          `INSERT INTO platform_access (user_id, role, recovery_hashes, created_at, updated_at)
           SELECT ?, ?, '[]', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}
           ON DUPLICATE KEY UPDATE role = ?, revoked_at = NULL, updated_at = UTC_TIMESTAMP(3)`,
          [data.id, data.role, event, data.role],
        ),
        sql(`DELETE FROM platform_console_sessions WHERE user_id = ? AND ${APPLIED}`, [data.id, event]),
      ],
    );
    if (!done) throw new Refused('Nothing changed. They already have this role, or their account or workspace is suspended.');
    return { message: `${ROLE_LABEL[data.role]} access given. They have 72 hours to sign in and finish setup.` };
  });
}

export async function revokeAccess(input: unknown): Promise<Result> {
  return run({ permission: 'team.manage', sensitive: true, schema: withReason }, input, async (me, data) => {
    if (data.id === me.userId) throw new Refused('You can’t remove your own access. Ask another administrator.');
    const done = await commit(
      { actorId: me.userId, action: 'platform.access.revoked', targetId: data.id, details: { reason: data.reason } },
      { from: 'platform_access a', where: `a.user_id = ? AND a.revoked_at IS NULL AND ${ANOTHER_ADMIN}`, params: [data.id, data.id] },
      (event) => [
        sql(
          `UPDATE platform_access SET revoked_at = UTC_TIMESTAMP(3), secret_cipher = NULL, pending_cipher = NULL, recovery_hashes = '[]', updated_at = UTC_TIMESTAMP(3)
            WHERE user_id = ? AND ${APPLIED}`,
          [data.id, event],
        ),
        sql(`DELETE FROM platform_console_sessions WHERE user_id = ? AND ${APPLIED}`, [data.id, event]),
      ],
    );
    if (!done) throw new Refused('Nothing changed. Their access was already removed, or they are the last administrator.');
    return { message: 'Admin access removed. They are signed out of this portal.' };
  });
}

export async function resetAuthenticator(input: unknown): Promise<Result> {
  return run({ permission: 'team.manage', sensitive: true, schema: withReason }, input, async (me, data) => {
    if (data.id === me.userId) throw new Refused('You can’t reset your own authenticator. Ask another administrator.');
    const done = await commit(
      { actorId: me.userId, action: 'platform.mfa.reset', targetId: data.id, details: { reason: data.reason } },
      { from: 'platform_access a', where: `a.user_id = ? AND a.revoked_at IS NULL AND ${ANOTHER_ADMIN}`, params: [data.id, data.id] },
      (event) => [
        sql(
          `UPDATE platform_access SET secret_cipher = NULL, pending_cipher = NULL, recovery_hashes = '[]', updated_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND ${APPLIED}`,
          [data.id, event],
        ),
        sql(`DELETE FROM platform_console_sessions WHERE user_id = ? AND ${APPLIED}`, [data.id, event]),
      ],
    );
    if (!done) throw new Refused('This person no longer has admin access.');
    return { message: 'Authenticator reset. They have 72 hours to sign in and set up again.' };
  });
}

export async function endAdminSessions(input: unknown): Promise<Result> {
  return run({ permission: 'team.manage', sensitive: true, schema: onlyId }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.session.revoked', targetId: data.id },
      { from: 'platform_console_sessions', where: 'user_id = ? AND token_hash <> ?', params: [data.id, me.tokenHash] },
      (event) => [
        sql(`DELETE FROM platform_console_sessions WHERE user_id = ? AND token_hash <> ? AND ${APPLIED}`, [data.id, me.tokenHash, event]),
      ],
    );
    if (!done) throw new Refused('There are no other sessions to end.');
    return { message: 'Admin sessions ended.' };
  });
}

// ---------------------------------------------------------------- my account

export async function endOtherSessions(): Promise<Result> {
  return run({ schema: z.undefined() }, undefined, async (me) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.session.revoked', targetId: me.userId },
      { from: 'platform_console_sessions', where: 'user_id = ? AND token_hash <> ?', params: [me.userId, me.tokenHash] },
      (event) => [
        sql(`DELETE FROM platform_console_sessions WHERE user_id = ? AND token_hash <> ? AND ${APPLIED}`, [me.userId, me.tokenHash, event]),
      ],
    );
    if (!done) throw new Refused('You have no other sessions.');
    return { message: 'Your other sessions were ended.' };
  });
}

export async function replaceRecoveryCodes(): Promise<Result<{ codes: string[] }>> {
  return run({ sensitive: true, schema: z.undefined() }, undefined, async (me) => {
    const codes = newRecoveryCodes();
    await transaction([
      sql('UPDATE platform_access SET recovery_hashes = ? WHERE user_id = ? AND revoked_at IS NULL', [
        JSON.stringify(codes.map(hashRecoveryCode)),
        me.userId,
      ]),
      eventStatement({ actorId: me.userId, action: 'platform.mfa.recovery_regenerated', targetId: me.userId }),
    ]);
    return { message: 'New recovery codes created. The old ones no longer work.', data: { codes } };
  });
}

export async function removePasskey(input: unknown): Promise<Result> {
  const schema = z.object({ id: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
  return run({ sensitive: true, schema }, input, async (me, data) => {
    await deletePasskey(me, data.id);
    return { message: 'Passkey removed. Your other sessions were ended.' };
  });
}

// -------------------------------------------------------------------- search

export type SearchResults = Awaited<ReturnType<typeof searchEverything>>;
export async function search(input: unknown): Promise<Result<SearchResults>> {
  const schema = z.object({ term: z.string().trim().min(2).max(120) }).strict();
  return run({ permission: 'workspaces.read', schema, refresh: false }, input, async (me, data) => ({
    data: await searchEverything(data.term, can(me.role, 'accounts.read'), can(me.role, 'content.read')),
  }));
}

/** Staff-managed subscriptions only. Never change a payment provider's contract here. */
export async function changePlan(input: unknown): Promise<Result> {
  const schema = withReason.extend({ plan: z.enum(['free', 'plus', 'pro']) });
  return run({ permission: 'accounts.manage', sensitive: true, schema }, input, async (me, data) => {
    if (data.id === me.userId) throw new Refused('Another administrator must change your plan.');
    const done = await commit(
      { actorId: me.userId, action: 'platform.user.plan_changed', targetId: data.id,
        details: { plan: data.plan, reason: data.reason } },
      { from: 'subscriptions s JOIN users u ON u.id=s.user_id',
        where: `s.user_id=? AND u.status='active' AND s.status='active' AND s.plan_code<>?
          AND (s.provider IS NULL OR s.provider='manual') AND s.provider_subscription_id IS NULL`,
        params: [data.id, data.plan] },
      (event) => [
        sql(`UPDATE subscriptions SET plan_code=?, provider='manual', period_start=UTC_TIMESTAMP(3),
          period_end=NULL WHERE user_id=? AND ${APPLIED}`, [data.plan, data.id, event]),
      ],
    );
    if (!done) throw new Refused('Check that the account is active, manually managed and on a different plan.');
    return { message: 'Plan changed. The next balance check will apply the monthly allowance.' };
  });
}

const creditChange = z
  .object({
    id,
    amount: z.coerce
      .number({ invalid_type_error: 'Enter how many credits.' })
      .int('Enter a whole number of credits.')
      .min(1, 'Enter at least 1 credit.')
      .max(MAX_CREDITS, `Enter at most ${MAX_CREDITS.toLocaleString('en-US')} credits at a time.`),
    reason,
    note: z.string().trim().max(300).optional().default(''),
  })
  .strict();

/** Tells one person about something the team did, in their LessonCloud notifications. */
const tell = (userId: string, type: string, payload: Record<string, unknown>, eventId: string) =>
  sql(
    `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
     SELECT UUID(), u.tenant_id, u.id, ?, ?, UTC_TIMESTAMP(3) FROM users u WHERE u.id = ? AND ${APPLIED}`,
    [type, JSON.stringify(payload), userId, eventId],
  );

export async function addCredits(input: unknown): Promise<Result> {
  return run({ permission: 'accounts.manage', sensitive: true, schema: creditChange }, input, async (me, data) => {
    if (data.id === me.userId) throw new Refused('Another administrator must change your credits.');
    const credits = data.amount.toLocaleString('en-US');
    const done = await commit(
      {
        actorId: me.userId,
        action: 'platform.user.credits_added',
        targetId: data.id,
        details: { credits: data.amount, reason: data.reason, note: data.note || null },
      },
      { from: 'users u', where: "u.id = ? AND u.status = 'active'", params: [data.id] },
      (event) => [
        ...creditStatements(data.id, data.amount, event),
        tell(data.id, 'credits.added', {
          title: `You received ${credits} credits`,
          body: data.note || 'The LessonCloud team added them to your account.',
          href: '/workspace/settings?section=billing',
        }, event),
      ],
    );
    if (!done) throw new Refused('Nothing changed. Credits can only be added to an active account.');
    await sendTemplateEmail('credits_added', { userId: data.id }, { credits, note: data.note });
    return { message: `${credits} credits added.` };
  });
}

export async function removeCredits(input: unknown): Promise<Result> {
  const schema = creditChange.omit({ note: true });
  return run({ permission: 'accounts.manage', sensitive: true, schema }, input, async (me, data) => {
    if (data.id === me.userId) throw new Refused('Another administrator must change your credits.');
    const done = await commit(
      {
        actorId: me.userId,
        action: 'platform.user.credits_removed',
        targetId: data.id,
        details: { credits: data.amount, reason: data.reason },
      },
      { from: 'users u', where: `u.id = ? AND u.status = 'active' AND ${BALANCE} > 0`, params: [data.id] },
      (event) => creditStatements(data.id, -data.amount, event),
    );
    if (!done) throw new Refused('Nothing changed. The balance is already zero, or the account isn’t active.');
    return { message: 'Credits removed.' };
  });
}

export async function messageAccount(input: unknown): Promise<Result> {
  const schema = z
    .object({
      id,
      title: z.string().trim().min(3, 'Write a title of at least 3 characters.').max(120),
      body: z.string().trim().min(5, 'Write a message of at least 5 characters.').max(1000),
    })
    .strict();
  return run({ permission: 'accounts.manage', sensitive: true, schema }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.user.messaged', targetId: data.id, details: { title: data.title, body: data.body } },
      { from: 'users', where: "id = ? AND status = 'active'", params: [data.id] },
      (event) => [tell(data.id, 'platform.message', { title: data.title, body: data.body }, event)],
    );
    if (!done) throw new Refused('Only active accounts can receive messages.');
    const emailed = await sendTemplateEmail('team_message', { userId: data.id }, { title: data.title, message: data.body });
    return { message: emailed ? 'Message sent, in LessonCloud and by email.' : 'Message sent to their LessonCloud notifications.' };
  });
}

// ------------------------------------------------------------------ pioneers

/** Kept in step with apps/web/lib/pioneers.ts and apps/web/lib/free-credits.ts. */
const PIONEER_WELCOME = 30_000;
const PIONEER_PLUS_DAYS = 60;
const FREE_TOKENS = 20_000;
const pioneerDecision = z.object({ id, note: z.string().trim().max(500).optional().default('') }).strict();
const notify = (userId: string, title: string, body: string, eventId: string) =>
  sql(
    `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
     SELECT UUID(), u.tenant_id, u.id, 'pioneer.decision', ?, UTC_TIMESTAMP(3) FROM users u WHERE u.id = ? AND ${APPLIED}`,
    [JSON.stringify({ title, body, href: '/workspace/pioneers' }), userId, eventId],
  );

/**
 * Approves an application: the next Pioneer number (kept if they were a member before), the
 * welcome credits once ever, and Plus for 60 days if they are on Free and never had it.
 */
export async function approvePioneer(input: unknown): Promise<Result> {
  return run({ permission: 'pioneers.manage', schema: pioneerDecision }, input, async (me, data) => {
    const welcomed = `EXISTS (SELECT 1 FROM credit_transactions w WHERE w.user_id = ? AND w.event_key = CONCAT('pioneer-welcome:', ?))`;
    const head = `COALESCE((SELECT h.balance_after FROM credit_transactions h WHERE h.user_id = u.id ORDER BY h.id DESC LIMIT 1),
      CAST(JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile, '$.freeCredits')) AS UNSIGNED), ${FREE_TOKENS})`;
    const done = await commit(
      { actorId: me.userId, action: 'platform.pioneer.approved', targetId: data.id, details: { note: data.note || null } },
      { from: 'pioneers pi JOIN users u ON u.id = pi.user_id', where: "pi.user_id = ? AND pi.status = 'applied' AND u.status = 'active'", params: [data.id] },
      (event) => [
        sql(`SELECT id FROM users WHERE id = ? FOR UPDATE`, [data.id]),
        sql(
          `UPDATE pioneers SET status = 'approved', decided_at = UTC_TIMESTAMP(3), decided_by = ?, decision_note = ?,
             last_active_at = UTC_TIMESTAMP(3), flagged_at = NULL,
             number = COALESCE(number, (SELECT n FROM (SELECT COALESCE(MAX(number), 0) + 1 AS n FROM pioneers) x)),
             plus_until = IF(NOT ${welcomed} AND (SELECT s.plan_code FROM subscriptions s WHERE s.user_id = ?) = 'free',
               UTC_TIMESTAMP(3) + INTERVAL ${PIONEER_PLUS_DAYS} DAY, plus_until)
           WHERE user_id = ? AND status = 'applied' AND ${APPLIED}`,
          [me.userId, data.note || null, data.id, data.id, data.id, data.id, event],
        ),
        sql(
          `UPDATE subscriptions SET plan_code = 'plus', provider = 'pioneer', period_end = UTC_TIMESTAMP(3) + INTERVAL ${PIONEER_PLUS_DAYS} DAY
           WHERE user_id = ? AND plan_code = 'free' AND status = 'active' AND NOT ${welcomed} AND ${APPLIED}`,
          [data.id, data.id, data.id, event],
        ),
        sql(
          `INSERT IGNORE INTO credit_transactions (user_id, event_key, event_type, delta, balance_after)
           SELECT u.id, CONCAT('pioneer-welcome:', u.id), 'grant', ${PIONEER_WELCOME}, ${head} + ${PIONEER_WELCOME}
           FROM users u WHERE u.id = ? AND ${APPLIED}`,
          [data.id, event],
        ),
        sql(
          `UPDATE users u SET u.learning_profile = JSON_SET(COALESCE(u.learning_profile, JSON_OBJECT()), '$.freeCredits',
             (SELECT t.balance_after FROM credit_transactions t WHERE t.user_id = u.id ORDER BY t.id DESC LIMIT 1))
           WHERE u.id = ? AND EXISTS (SELECT 1 FROM credit_transactions t WHERE t.user_id = u.id) AND ${APPLIED}`,
          [data.id, event],
        ),
        notify(
          data.id,
          'Welcome to LessonCloud Pioneers',
          'You are now a Pioneer: one of the teachers leading change in the classroom. Open the Pioneer Circle to see what’s yours.',
          event,
        ),
      ],
    );
    if (!done) throw new Refused('This application was already decided, or the account is suspended.');
    const [rows] = await read(sql(`SELECT number FROM pioneers WHERE user_id = ?`, [data.id]));
    const number = Number(rows?.[0]?.number ?? 0);
    await sendTemplateEmail('pioneer_approved', { userId: data.id }, {
      pioneerNumber: number ? `#${String(number).padStart(3, '0')}` : '',
      credits: PIONEER_WELCOME.toLocaleString('en-US'),
    });
    return { message: 'Approved. They’re a Pioneer now.' };
  });
}

export async function declinePioneer(input: unknown): Promise<Result> {
  return run({ permission: 'pioneers.manage', schema: pioneerDecision }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.pioneer.declined', targetId: data.id, details: { note: data.note || null } },
      { from: 'pioneers pi', where: "pi.user_id = ? AND pi.status = 'applied'", params: [data.id] },
      (event) => [
        sql(
          `UPDATE pioneers SET status = 'declined', decided_at = UTC_TIMESTAMP(3), decided_by = ?, decision_note = ?
           WHERE user_id = ? AND status = 'applied' AND ${APPLIED}`,
          [me.userId, data.note || null, data.id, event],
        ),
        notify(
          data.id,
          'About your Pioneer application',
          data.note || 'We can’t add you to the Pioneers right now. Keep publishing lessons, and apply again later.',
          event,
        ),
      ],
    );
    if (!done) throw new Refused('This application was already decided.');
    const emailed = await sendTemplateEmail('pioneer_declined', { userId: data.id }, { reason: data.note || '' });
    return { message: `Declined. They were told in their notifications${emailed ? ' and by email' : ''}.` };
  });
}

export async function removePioneer(input: unknown): Promise<Result> {
  return run({ permission: 'pioneers.manage', schema: pioneerDecision }, input, async (me, data) => {
    const done = await commit(
      { actorId: me.userId, action: 'platform.pioneer.removed', targetId: data.id, details: { note: data.note || null } },
      { from: 'pioneers pi', where: "pi.user_id = ? AND pi.status = 'approved'", params: [data.id] },
      (event) => [
        sql(
          `UPDATE pioneers SET status = 'removed', decided_at = UTC_TIMESTAMP(3), decided_by = ?, decision_note = ?
           WHERE user_id = ? AND status = 'approved' AND ${APPLIED}`,
          [me.userId, data.note || null, data.id, event],
        ),
        notify(data.id, 'Your Pioneer status ended', data.note || 'Your Pioneer status has ended. You can apply again later.', event),
      ],
    );
    if (!done) throw new Refused('They aren’t an approved Pioneer.');
    await sendTemplateEmail('pioneer_removed', { userId: data.id });
    return { message: 'Pioneer status removed.' };
  });
}

/** Confirms who is asking before the teaching profiles are downloaded (app/api/pioneers/export). */
export async function prepareProfileExport(): Promise<Result> {
  return run({ permission: 'pioneers.export', sensitive: true, schema: z.undefined(), refresh: false }, undefined, async () => undefined);
}

// ------------------------------------------------- email templates

const templateKey = z.string().refine((key) => Boolean(emailTemplate(key)), 'That email template doesn’t exist.');
const optionalText = (max: number) => z.string().trim().max(max).optional().default('');

/** Saves an admin's wording for one email. Empty fields fall back to the default text. */
export async function saveEmailTemplate(input: unknown): Promise<Result> {
  const schema = z
    .object({
      key: templateKey,
      subject: optionalText(200),
      heading: optionalText(200),
      body: optionalText(6000),
      buttonLabel: optionalText(80),
      note: optionalText(400),
      enabled: z.boolean(),
    })
    .strict();
  return run({ permission: 'emails.manage', sensitive: true, schema }, input, async (me, data) => {
    const def = emailTemplate(data.key)!;
    const same = (value: string, fallback: string | undefined) => (!value || value === (fallback ?? '') ? null : value);
    const enabled = def.required ? null : data.enabled === !def.offByDefault ? null : data.enabled ? 1 : 0;
    const row = [
      same(data.subject, def.subject),
      same(data.heading, def.heading),
      same(data.body.replace(/\r\n/g, '\n'), def.body),
      def.button ? same(data.buttonLabel, def.button.label) : null,
      data.note === (def.note ?? '') ? null : data.note,
    ];
    await transaction([
      sql(
        `INSERT INTO email_templates (template_key, subject, heading, body, button_label, note, enabled, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE subject = VALUES(subject), heading = VALUES(heading), body = VALUES(body),
           button_label = VALUES(button_label), note = VALUES(note), enabled = VALUES(enabled), updated_by = VALUES(updated_by)`,
        [data.key, ...row, enabled, me.userId],
      ),
      eventStatement({ actorId: me.userId, action: 'platform.email_template.saved', targetId: null, details: { key: data.key, enabled: data.enabled } }),
    ]);
    forgetEmailOverrides();
    return { message: 'Saved. New emails use this wording within a minute.' };
  });
}

export async function resetEmailTemplate(input: unknown): Promise<Result> {
  return run({ permission: 'emails.manage', sensitive: true, schema: z.object({ key: templateKey }).strict() }, input, async (me, data) => {
    await transaction([
      sql(`DELETE FROM email_templates WHERE template_key = ?`, [data.key]),
      eventStatement({ actorId: me.userId, action: 'platform.email_template.reset', targetId: null, details: { key: data.key } }),
    ]);
    forgetEmailOverrides();
    return { message: 'Back to the default wording.' };
  });
}

/** Sends the saved version, with sample values, to the admin's own address. */
export async function sendTestEmail(input: unknown): Promise<Result> {
  return run({ permission: 'emails.manage', schema: z.object({ key: templateKey }).strict(), refresh: false }, input, async (me, data) => {
    if (!mailConfigured()) throw new Refused('Email isn’t set up for the admin app (Microsoft_Graph_API_* settings).');
    forgetEmailOverrides();
    const def = emailTemplate(data.key)!;
    const sent = await sendTemplateEmail(data.key, { userId: me.userId }, sampleValues(def), { ignoreSwitch: true });
    if (!sent) throw new Refused('The test email couldn’t be sent. Check the server log.');
    return { message: 'Test email sent to your address.' };
  });
}

// ---------------------------------------------------------------- AI prompts

const promptKey = z.string().max(60).refine((key) => !!aiPrompt(key), 'That prompt no longer exists.');

const setVersion = (key: string, id: string, by: string) =>
  sql(
    `INSERT INTO ai_prompt_active (prompt_key, version_id, updated_by) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE version_id = VALUES(version_id), updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP(3)`,
    [key, id, by],
  );

/** Saves a new version of a prompt. Earlier versions are never changed or removed. */
export async function savePrompt(input: unknown): Promise<Result<{ id: string }>> {
  const schema = z
    .object({
      key: promptKey,
      text: z.string().max(PROMPT_LIMIT, 'The prompt is too long.'),
      note: z.string().trim().min(3, 'Say what changed.').max(400),
      basedOn: z.string().regex(/^\d+\.\d+\.\d+$/),
      use: z.boolean(),
    })
    .strict();
  return run({ permission: 'prompts.manage', sensitive: true, schema }, input, async (me, data) => {
    const def = aiPrompt(data.key)!;
    const text = data.text.replace(/\r\n/g, '\n').trim();
    const problem = checkPrompt(def, text);
    if (problem) throw new Refused(problem);
    const hash = promptHash(text);
    const [same] = await read(sql('SELECT version FROM ai_prompt_versions WHERE prompt_key = ? AND text_hash = ?', [def.key, hash]));
    if (same[0] || hash === promptHash(def.text))
      throw new Refused(`This text is already saved as v${same[0]?.version ?? def.version}.`);
    const id = randomUUID();
    await transaction([
      // The built-in text goes into the history too, so it stays readable after the code changes.
      keepBuiltIn([def]),
      sql(
        `INSERT INTO ai_prompt_versions (id, prompt_key, version, text_hash, body, source, based_on, note, created_by, created_at)
         SELECT ?, ?, CONCAT(?, '-edit.', COUNT(*) + 1), ?, ?, 'admin', ?, ?, ?, UTC_TIMESTAMP(3)
         FROM ai_prompt_versions WHERE prompt_key = ? AND source = 'admin'`,
        [id, def.key, data.basedOn, hash, text, data.basedOn, data.note, me.userId, def.key],
      ),
      ...(data.use ? [setVersion(def.key, id, me.userId)] : []),
      eventStatement({ actorId: me.userId, action: 'platform.prompt.saved', targetId: null, details: { key: def.key, versionId: id, note: data.note, use: data.use } }),
    ]);
    return { message: data.use ? 'Saved. New AI requests use it within about a minute.' : 'Saved. It isn’t in use yet.', data: { id } };
  });
}

/** Switches to a saved version, or back to the built-in text (`id: null`). */
export async function activatePrompt(input: unknown): Promise<Result> {
  const schema = z.object({ key: promptKey, id: id.nullable() }).strict();
  return run({ permission: 'prompts.manage', sensitive: true, schema }, input, async (me, data) => {
    const def = aiPrompt(data.key)!;
    let version = def.version;
    if (data.id) {
      const [rows] = await read(sql('SELECT version, body FROM ai_prompt_versions WHERE id = ? AND prompt_key = ?', [data.id, def.key]));
      if (!rows[0]) throw new Refused('That version no longer exists.');
      version = String(rows[0].version);
      const problem = checkPrompt(def, String(rows[0].body));
      if (problem) throw new Refused(`LessonCloud has changed since this version was written, so it can’t be used. ${problem}`);
    }
    await transaction([
      data.id ? setVersion(def.key, data.id, me.userId) : sql('DELETE FROM ai_prompt_active WHERE prompt_key = ?', [def.key]),
      eventStatement({ actorId: me.userId, action: 'platform.prompt.activated', targetId: null, details: { key: def.key, version } }),
    ]);
    return { message: `v${version} is in use. New AI requests follow within about a minute.` };
  });
}
