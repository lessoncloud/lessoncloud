import 'server-only';
/**
 * Changes that a second administrator confirms before they happen: more than 100,000 credits for one
 * person, an announcement to everyone, and putting an AI prompt version in use.
 *
 * The request keeps exactly what was asked for. Approving makes that change in the same transaction
 * as the decision, so it happens once or not at all. In the audit log the change belongs to the
 * person who asked, with who approved it.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { aiPrompt, diffWords, type DiffPart } from '@lessoncloud/db/ai-prompts';
import { approvalsReady } from '@lessoncloud/db/admin-approvals';
import { deliverAnnouncement } from '@lessoncloud/db/announcements';
import type { GatewayParam, GatewayStatement } from '@lessoncloud/db/db-gateway';
import { count, dateTime } from '@/lib/format';
import type { AdminSession } from './auth';
import { creditStatements } from './credits';
import { APPLIED, commit, isoOf, iso, json, maybe, num, read, sql, stamp, str } from './db';
import { env } from './env';
import { sendTemplateEmail } from './mail';
import { AUDIENCES, PAGE_SIZE, pageOf, param, type Audience, type Search } from './queries';
import { Refused } from './run';

/** Up to this many credits a day, one administrator can give one person alone. */
export const SOLO_CREDITS = 100_000;
export const APPROVAL_DAYS = 7;
const MINE = "e.actor_id = ? AND e.action = 'platform.user.credits_added' AND e.target_id = ?";

const credits = z.object({ amount: z.number().int().positive(), note: z.string().default('') });
const announcement = z.object({ title: z.string(), body: z.string(), audience: z.enum(Object.keys(AUDIENCES) as [Audience, ...Audience[]]), sendAt: z.string().datetime().optional() });
/** `from` is the version in use when it was asked for; empty while the built-in text is used. */
const promptChange = z.object({ versionId: z.string().uuid(), version: z.string(), from: z.string() });
export type Ask =
  | { action: 'credits'; subject: string; payload: z.infer<typeof credits>; reason: string }
  | { action: 'announcement'; subject: 'everyone'; payload: z.infer<typeof announcement>; reason: null }
  | { action: 'prompt'; subject: string; payload: z.infer<typeof promptChange>; reason: string | null };

const OPEN = "a.status = 'pending' AND a.expires_at > UTC_TIMESTAMP(3)";

/** Splitting a large grant into smaller ones on the same day needs approval too. */
export async function creditsNeedApproval(me: AdminSession, userId: string, amount: number): Promise<boolean> {
  if (!(await approvalsReady())) return false;
  if (amount > SOLO_CREDITS) return true;
  const [[row]] = await read(
    sql(
      `SELECT SUM(CAST(JSON_UNQUOTE(JSON_EXTRACT(e.details, '$.credits')) AS UNSIGNED)) AS n FROM platform_events e
        WHERE ${MINE} AND e.created_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY AND JSON_EXTRACT(e.details, '$.approvedBy') IS NULL`,
      [me.userId, userId],
    ),
  );
  return num(row?.n) + amount > SOLO_CREDITS;
}

/** The change itself. `eventId` is the audit event of the change; nothing is written without it. */
export const changes = {
  credits: (userId: string, p: z.infer<typeof credits>, eventId: string): GatewayStatement[] => [
    ...creditStatements(userId, p.amount, eventId),
    sql(
      `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
       SELECT UUID(), u.tenant_id, u.id, 'credits.added', ?, UTC_TIMESTAMP(3) FROM users u WHERE u.id = ? AND ${APPLIED}`,
      [
        JSON.stringify({ title: `You received ${count(p.amount)} credits`, body: p.note || 'The LessonCloud team added them to your account.', href: '/workspace/settings?section=billing' }),
        userId,
        eventId,
      ],
    ),
  ],
  /** Sent now, or kept until its time. `approvedBy` is who approved it, when that was needed. */
  announcement: (announcementId: string, p: z.infer<typeof announcement>, eventId: string, by: { createdBy: string; approvedBy: string | null }): GatewayStatement =>
    p.sendAt
      ? sql(
          `INSERT INTO scheduled_announcements (id, title, body, audience, send_at, status, created_by, approved_by, created_at)
           SELECT ?, ?, ?, ?, ?, 'scheduled', ?, ?, UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}`,
          [announcementId, p.title, p.body, p.audience, stamp(new Date(p.sendAt)), by.createdBy, by.approvedBy, eventId],
        )
      : deliverAnnouncement(announcementId, p, eventId),
};

const DESCRIBE = { credits: 'adding credits to an account', announcement: 'an announcement to everyone', prompt: 'a change to an AI prompt' };
const page = () => `${env().origin}/approvals`;

/** Records a request and tells the other administrators. One change per subject waits at a time. */
export async function requestApproval(me: AdminSession, ask: Ask): Promise<string> {
  const id = randomUUID();
  const done = await commit(
    { actorId: me.userId, action: 'platform.approval.requested', targetId: id, details: { change: ask.action, subject: ask.subject, reason: ask.reason } },
    {
      from: 'DUAL',
      where: `NOT EXISTS (SELECT 1 FROM admin_approvals a WHERE a.action = ? AND a.subject = ? AND ${OPEN})`,
      params: [ask.action, ask.subject],
    },
    (event) => [
      sql(
        `INSERT INTO admin_approvals (id, action, subject, payload, reason, status, requested_by, requested_at, expires_at)
         SELECT ?, ?, ?, ?, ?, 'pending', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) + INTERVAL ${APPROVAL_DAYS} DAY FROM DUAL WHERE ${APPLIED}`,
        [id, ask.action, ask.subject, JSON.stringify(ask.payload), ask.reason, me.userId, event],
      ),
    ],
  );
  if (!done) throw new Refused('A change like this is already waiting for approval. See Approvals.');
  const [others] = await read(
    sql(
      `SELECT u.email, u.full_name FROM platform_access p JOIN users u ON u.id = p.user_id
        WHERE p.role = 'PlatformAdmin' AND p.revoked_at IS NULL AND p.secret_cipher IS NOT NULL AND u.status = 'active' AND u.id <> ?`,
      [me.userId],
    ),
  );
  await Promise.all(
    others.map((o) =>
      sendTemplateEmail('admin_approval', { email: str(o.email), name: maybe(o.full_name) }, {
        approvalTitle: 'A change needs your approval',
        approvalMessage: `${me.name} asked for ${DESCRIBE[ask.action]}. It happens only if you approve it within ${APPROVAL_DAYS} days.`,
        approvalUrl: page(),
      }),
    ),
  );
  return others.length
    ? `Sent for approval. It happens once another administrator approves it, within ${APPROVAL_DAYS} days.`
    : 'Sent for approval, but nobody else can approve it yet. Add a second administrator under Admin team.';
}

async function load(id: string) {
  const [[row]] = await read(sql(`SELECT a.*, CAST(a.payload AS CHAR) AS body FROM admin_approvals a WHERE a.id = ? AND ${OPEN}`, [id]));
  if (!row) throw new Refused('This request was already decided, or it ran out.');
  return row;
}

const DECIDE = `UPDATE admin_approvals SET status = ?, decided_by = ?, decided_at = UTC_TIMESTAMP(3), decision_note = ? WHERE id = ? AND ${APPLIED}`;
/** The person who asked must still be an administrator, and never decides alone. */
const BY_ANOTHER = `a.id = ? AND ${OPEN} AND a.requested_by <> ? AND EXISTS (SELECT 1 FROM platform_access p JOIN users pu ON pu.id = p.user_id
  WHERE p.user_id = a.requested_by AND p.role = 'PlatformAdmin' AND p.revoked_at IS NULL AND pu.status = 'active')`;

const tellRequester = (userId: string, title: string, message: string) =>
  sendTemplateEmail('admin_approval', { userId }, { approvalTitle: title, approvalMessage: message, approvalUrl: `${page()}?show=decided` });

export async function approve(me: AdminSession, id: string): Promise<string> {
  const row = await load(id);
  const asker = str(row.requested_by);
  const subject = str(row.subject);
  if (asker === me.userId) throw new Refused('Another administrator must approve your request.');
  const payload = json(row.body);
  const change = randomUUID();
  /** The audit event of the change itself, on behalf of the person who asked. */
  const record = (approval: string, action: string, targetId: string | null, details: Record<string, unknown>) =>
    sql(
      `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at) SELECT ?, ?, ?, ?, ?, UTC_TIMESTAMP(3) FROM DUAL WHERE ${APPLIED}`,
      [change, asker, action, targetId, JSON.stringify({ ...details, approvedBy: me.userId, approvalId: id }), approval],
    );
  let guard = '';
  let params: GatewayParam[] = [];
  let make: (approval: string) => GatewayStatement[];
  let after = async () => {};
  let message = '';

  if (row.action === 'credits') {
    const p = credits.parse(payload);
    if (subject === me.userId) throw new Refused('Another administrator must approve credits for your own account.');
    guard = "EXISTS (SELECT 1 FROM users u WHERE u.id = ? AND u.status = 'active')";
    params = [subject];
    make = (approval) => [record(approval, 'platform.user.credits_added', subject, { credits: p.amount, reason: maybe(row.reason), note: p.note || null }), ...changes.credits(subject, p, change)];
    after = async () => void (await sendTemplateEmail('credits_added', { userId: subject }, { credits: count(p.amount), note: p.note }));
    message = `${count(p.amount)} credits added.`;
  } else if (row.action === 'announcement') {
    const p = announcement.parse(payload);
    const announcementId = randomUUID();
    make = (approval) => [
      record(approval, p.sendAt ? 'platform.announcement.scheduled' : 'platform.announcement.sent', announcementId, p),
      changes.announcement(announcementId, p, change, { createdBy: asker, approvedBy: me.userId }),
    ];
    message = !p.sendAt ? 'Announcement sent.' : Date.parse(p.sendAt) > Date.now() ? `Announcement scheduled for ${dateTime(p.sendAt)}.` : 'Its time has already passed, so it goes out within a minute or so.';
  } else {
    const p = promptChange.parse(payload);
    const problem = await promptProblem(subject, p.versionId);
    if (problem) throw new Refused(problem);
    // Approving a comparison with a version that is no longer in use would approve something unseen.
    guard = "COALESCE((SELECT c.version_id FROM ai_prompt_active c WHERE c.prompt_key = ?), '') = ?";
    params = [subject, p.from];
    make = (approval) => [
      record(approval, 'platform.prompt.activated', null, { key: subject, version: p.version }),
      sql(
        `INSERT INTO ai_prompt_active (prompt_key, version_id, updated_by) SELECT ?, ?, ? FROM DUAL WHERE ${APPLIED}
         ON DUPLICATE KEY UPDATE version_id = VALUES(version_id), updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP(3)`,
        [subject, p.versionId, asker, change],
      ),
    ];
    message = `v${p.version} is in use. New AI requests follow within about a minute.`;
  }

  const done = await commit(
    { actorId: me.userId, action: 'platform.approval.approved', targetId: id, details: { change: str(row.action), subject } },
    { from: 'admin_approvals a', where: `${BY_ANOTHER}${guard ? ` AND ${guard}` : ''}`, params: [id, me.userId, ...params] },
    (approval) => [sql(DECIDE, ['approved', me.userId, null, id, approval]), ...make(approval)],
  );
  if (!done)
    throw new Refused(
      row.action === 'prompt'
        ? 'Nothing changed. The prompt in use has changed since this was asked, or the request is no longer open. Decline it and ask again.'
        : 'Nothing changed. The request is no longer open, the account isn’t active, or the person who asked is no longer an administrator.',
    );
  await after();
  await tellRequester(asker, 'Your request was approved', `${me.name} approved ${DESCRIBE[row.action as Ask['action']]}. It’s done.`);
  return message;
}

/** Declines someone else's request, or withdraws your own. */
export async function closeRequest(me: AdminSession, id: string, note: string): Promise<string> {
  const row = await load(id);
  const own = str(row.requested_by) === me.userId;
  if (!own && note.length < 5) throw new Refused('Give a reason of at least 5 characters.');
  const done = await commit(
    { actorId: me.userId, action: own ? 'platform.approval.cancelled' : 'platform.approval.declined', targetId: id, details: { change: str(row.action), subject: str(row.subject), reason: note || null } },
    { from: 'admin_approvals a', where: `a.id = ? AND ${OPEN}`, params: [id] },
    (event) => [sql(DECIDE, [own ? 'cancelled' : 'declined', me.userId, note || null, id, event])],
  );
  if (!done) throw new Refused('This request was already decided, or it ran out.');
  if (!own) await tellRequester(str(row.requested_by), 'Your request was declined', `${me.name} declined ${DESCRIBE[row.action as Ask['action']]}. Reason: ${note}`);
  return own ? 'Request withdrawn.' : 'Declined. The person who asked can read your reason under Approvals.';
}

/** Why a saved version can't be used now, or null. */
export async function promptProblem(key: string, versionId: string): Promise<string | null> {
  const { checkPrompt } = await import('@lessoncloud/db/ai-prompts');
  const def = aiPrompt(key);
  const [[version]] = await read(sql('SELECT body FROM ai_prompt_versions WHERE id = ? AND prompt_key = ?', [versionId, key]));
  if (!def || !version) return 'That version no longer exists.';
  const problem = checkPrompt(def, str(version.body));
  return problem && `LessonCloud has changed since this version was written, so it can’t be used. ${problem}`;
}

export const activeVersion = async (key: string) => {
  const [[row]] = await read(sql('SELECT version_id FROM ai_prompt_active WHERE prompt_key = ?', [key]));
  return str(row?.version_id);
};

export interface Approval {
  id: string;
  action: Ask['action'];
  status: 'pending' | 'approved' | 'declined' | 'cancelled' | 'expired';
  reason: string | null;
  by: string;
  byId: string;
  at: string;
  expiresAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  credits?: { userId: string; name: string; email: string; amount: number; balance: number; message: string };
  announcement?: { title: string; body: string; audience: string; recipients: number; sendAt: string | null };
  prompt?: { key: string; name: string; version: string; diff: DiffPart[] | null };
}

export async function listApprovals(search: Search) {
  const decided = param(search, 'show') === 'decided';
  const at = pageOf(search);
  if (!(await approvalsReady())) return { ready: false, decided, items: [] as Approval[], total: 0, page: at, pages: 1 };
  const where = decided ? `NOT (${OPEN})` : OPEN;
  const [rows, [totals], [people]] = await read(
    sql(
      `SELECT a.id, a.action, a.subject, CAST(a.payload AS CHAR) AS body, a.reason, a.status, a.requested_by, a.requested_at, a.expires_at, a.decided_at, a.decision_note,
              r.full_name AS asker, d.full_name AS decider, u.full_name AS person, u.email AS person_email,
              (SELECT h.balance_after FROM credit_transactions h WHERE h.user_id = u.id ORDER BY h.id DESC LIMIT 1) AS balance
         FROM admin_approvals a LEFT JOIN users r ON r.id = a.requested_by LEFT JOIN users d ON d.id = a.decided_by
         LEFT JOIN users u ON a.action = 'credits' AND u.id = a.subject
        WHERE ${where} ORDER BY ${decided ? 'COALESCE(a.decided_at, a.expires_at) DESC' : 'a.requested_at'}, a.id LIMIT ? OFFSET ?`,
      [PAGE_SIZE, (at - 1) * PAGE_SIZE],
    ),
    sql(`SELECT COUNT(*) AS n FROM admin_approvals a WHERE ${where}`),
    sql("SELECT COUNT(*) AS n FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE u.status = 'active' AND t.status = 'active'"),
  );
  // Only an open prompt change is compared, with the version it would replace.
  const wanted = decided ? [] : rows.filter((r) => r.action === 'prompt').map((r) => json(r.body));
  const ids = [...new Set(wanted.flatMap((p) => [str(p.versionId as string), str(p.from as string)]).filter(Boolean))];
  const [versions] = ids.length ? await read(sql(`SELECT id, body FROM ai_prompt_versions WHERE id IN (${ids.map(() => '?').join(', ')})`, ids)) : [[]];
  const text = new Map(versions.map((v) => [str(v.id), str(v.body)]));
  const total = num(totals?.n);
  return {
    ready: true,
    decided,
    total,
    page: at,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    items: rows.map((r): Approval => {
      const p = json(r.body);
      const base = {
        id: str(r.id),
        action: str(r.action) as Ask['action'],
        status: (decided && r.status === 'pending' ? 'expired' : str(r.status)) as Approval['status'],
        reason: maybe(r.reason),
        by: str(r.asker) || 'Unknown',
        byId: str(r.requested_by),
        at: isoOf(r.requested_at),
        expiresAt: isoOf(r.expires_at),
        decidedBy: maybe(r.decider),
        decidedAt: iso(r.decided_at),
        note: maybe(r.decision_note),
      };
      if (r.action === 'credits')
        return { ...base, credits: { userId: str(r.subject), name: str(r.person) || 'Deleted account', email: str(r.person_email), amount: Number(p.amount), balance: num(r.balance), message: String(p.note ?? '') } };
      if (r.action === 'announcement')
        return { ...base, announcement: { title: String(p.title ?? ''), body: String(p.body ?? ''), audience: AUDIENCES[p.audience as Audience] ?? 'Everyone', recipients: num(people?.n), sendAt: typeof p.sendAt === 'string' ? p.sendAt : null } };
      const def = aiPrompt(str(r.subject));
      const next = text.get(String(p.versionId));
      const before = p.from ? text.get(String(p.from)) : def?.text;
      return { ...base, prompt: { key: str(r.subject), name: def?.name ?? str(r.subject), version: String(p.version ?? ''), diff: next && before ? diffWords(before, next) : null } };
    }),
  };
}

/** For the overview: requests this administrator can decide. */
export async function waitingApprovals(userId: string): Promise<number> {
  if (!(await approvalsReady())) return 0;
  const [[row]] = await read(sql(`SELECT COUNT(*) AS n FROM admin_approvals a WHERE ${OPEN} AND a.requested_by <> ?`, [userId]));
  return num(row?.n);
}
