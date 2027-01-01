import 'server-only';
import { activityReady } from '@lessoncloud/db/activity';
import { reportsReady } from '@lessoncloud/db/content-reports';
import { newslettersReady, reasonsReady } from '@lessoncloud/db/newsletter';
import { feedbackCasesReady } from '@lessoncloud/db/feedback-cases';
import { consentReady } from '@lessoncloud/db/guardian-consent';
import { ERASURE_DAYS, privacyReady, REPLY_DAYS } from '@lessoncloud/db/privacy';
import { iso, isoOf, like, maybe, num, read, sql, str, type Row } from './db';
import { PRIVACY_KINDS, type PrivacyKind } from '@/lib/privacy';
import { isId, PAGE_SIZE, pageOf, param, type Search } from './queries';

export interface PrivacyRequest {
  id: string;
  kind: PrivacyKind;
  status: string;
  email: string | null;
  details: string | null;
  receivedAt: string;
  scheduledFor: string | null;
  finishedAt: string | null;
  handledBy: string | null;
  outcome: string | null;
  /** The promised date that comes next, or null once the request is finished. */
  dueAt: string | null;
}
const SELECT = `p.id, p.kind, p.status, p.email, p.details, p.received_at, p.scheduled_for, p.finished_at, p.outcome, h.full_name AS handler`;
const FROM = 'privacy_requests p LEFT JOIN users h ON h.id = p.handled_by';
const FINISHED = "('done', 'declined', 'cancelled')";

function toRequest(row: Row): PrivacyRequest {
  const status = str(row.status);
  const receivedAt = isoOf(row.received_at);
  const after = (days: number) => new Date(Date.parse(receivedAt) + days * 86_400_000).toISOString();
  return {
    id: str(row.id),
    kind: str(row.kind) as PrivacyKind,
    status,
    email: maybe(row.email),
    details: maybe(row.details),
    receivedAt,
    scheduledFor: iso(row.scheduled_for),
    finishedAt: iso(row.finished_at),
    handledBy: maybe(row.handler),
    outcome: maybe(row.outcome),
    dueAt: status === 'open' ? after(REPLY_DAYS) : status === 'scheduled' || status === 'erasing' ? after(ERASURE_DAYS) : null,
  };
}

export async function listPrivacyRequests(search: Search) {
  const page = pageOf(search);
  if (!(await privacyReady())) return { ready: false, items: [] as PrivacyRequest[], total: 0, page, pages: 1 };
  const closed = param(search, 'show') === 'closed';
  const q = param(search, 'q');
  const kind = param(search, 'kind');
  const parts = [`p.status ${closed ? 'IN' : 'NOT IN'} ${FINISHED}`];
  const params: string[] = [];
  const add = (part: string, value: string) => {
    parts.push(part);
    params.push(value);
  };
  if (q) add('p.email LIKE ?', like(q));
  if (Object.hasOwn(PRIVACY_KINDS, kind)) add('p.kind = ?', kind);
  const where = parts.join(' AND ');
  const [rows, [totals]] = await read(
    sql(`SELECT ${SELECT} FROM ${FROM} WHERE ${where} ORDER BY ${closed ? 'p.finished_at DESC' : 'p.received_at'}, p.id LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]),
    sql(`SELECT COUNT(*) AS n FROM privacy_requests p WHERE ${where}`, params),
  );
  const total = num(totals?.n);
  return { ready: true, items: rows.map(toRequest), total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getPrivacyRequest(id: string) {
  if (!isId(id) || !(await privacyReady())) return null;
  const [[row], accounts] = await read(
    sql(`SELECT ${SELECT} FROM ${FROM} WHERE p.id = ?`, [id]),
    sql(
      `SELECT u.id, u.full_name, u.status, t.name AS workspace, (SELECT COUNT(*) FROM lesson_plans l WHERE l.owner_id = u.id) AS lessons,
              (SELECT COUNT(*) FROM lesson_plan_releases r WHERE r.owner_id = u.id AND r.visibility = 'public') AS published
         FROM privacy_requests p JOIN users u ON u.email = p.email JOIN tenants t ON t.id = u.tenant_id WHERE p.id = ? ORDER BY u.created_at`,
      [id],
    ),
  );
  if (!row) return null;
  return {
    ...toRequest(row),
    accounts: accounts.map((a) => ({
      id: str(a.id), name: str(a.full_name), status: str(a.status), workspace: str(a.workspace), lessons: num(a.lessons), published: num(a.published),
    })),
  };
}

// -------------------------------------------------------------------- export

const CHUNK = 20;
/**
 * What a person's copy holds. Columns are named one by one, so a secret added to a table later is
 * never exported by accident. Pictures, 3D files and document text are listed, not included.
 */
const PARTS: { name: string; text: string }[] = [
  { name: 'profile', text: `SELECT u.full_name, u.email, u.status, u.created_at, u.last_login_at, u.google_id IS NOT NULL AS signs_in_with_google, u.learning_profile, t.name AS account_name, t.kind AS account_kind FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE u.id = ? ORDER BY u.id` },
  { name: 'roles', text: `SELECT r.name AS role, ur.assigned_at FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? ORDER BY ur.id` },
  { name: 'teachingProfile', text: `SELECT role, institution, country, region, city, school, board, board_other, grades, subjects, class_size, sections, languages, years_teaching, devices, internet, heard_from, research_opt_in, created_at, updated_at FROM teacher_profiles WHERE user_id = ? ORDER BY user_id` },
  { name: 'settings', text: `SELECT regional_settings, appearance, accessibility, notifications, updated_at FROM user_preferences WHERE user_id = ? ORDER BY user_id` },
  { name: 'plan', text: `SELECT plan_code, status, period_start, period_end, created_at FROM subscriptions WHERE user_id = ? ORDER BY user_id` },
  { name: 'pioneer', text: `SELECT status, number, motivation, agreed_feedback, applied_at, decided_at FROM pioneers WHERE user_id = ? ORDER BY user_id` },
  { name: 'credits', text: `SELECT event_type, event_key, delta, balance_after, created_at FROM credit_transactions WHERE user_id = ? ORDER BY id` },
  { name: 'signIns', text: `SELECT created_at, last_used_at, user_agent, ip_address FROM sessions WHERE user_id = ? ORDER BY created_at, id` },
  { name: 'lessons', text: `SELECT title, definition, created_at, updated_at FROM lesson_plans WHERE owner_id = ? ORDER BY created_at, id` },
  { name: 'publishedLessons', text: `SELECT JSON_UNQUOTE(JSON_EXTRACT(definition, '$.title')) AS title, visibility, revision, licensing, created_at FROM lesson_plan_releases WHERE owner_id = ? ORDER BY created_at, id` },
  { name: 'studyProgress', text: `SELECT release_id, state, updated_at FROM lesson_studies WHERE owner_id = ? ORDER BY id` },
  { name: 'conversations', text: `SELECT title, messages, created_at, updated_at FROM learning_threads WHERE owner_id = ? ORDER BY created_at, id` },
  { name: 'aiRequests', text: `SELECT kind, status, input, created_at FROM learning_tasks WHERE owner_id = ? ORDER BY created_at, id` },
  { name: 'filesModelsAndPictures', text: `SELECT title, mime, status, created_at FROM learning_sources WHERE owner_id = ? ORDER BY created_at, id` },
  { name: 'folders', text: `SELECT title, created_at FROM learning_folders WHERE owner_id = ? ORDER BY created_at, id` },
  { name: 'feedback', text: `SELECT kind, rating, message, answers, page, reply, created_at FROM feedback WHERE user_id = ? ORDER BY created_at, id` },
  { name: 'contactMessages', text: `SELECT message, answers, page, created_at FROM feedback WHERE feature = 'contact' AND LOWER(JSON_UNQUOTE(JSON_EXTRACT(answers, '$.email'))) = (SELECT LOWER(email) FROM users WHERE id = ?) ORDER BY created_at, id` },
  { name: 'feedbackSent', text: `SELECT JSON_UNQUOTE(JSON_EXTRACT(after_state, '$.mood')) AS mood, JSON_UNQUOTE(JSON_EXTRACT(after_state, '$.message')) AS message, JSON_UNQUOTE(JSON_EXTRACT(after_state, '$.page')) AS page, created_at FROM audit_logs WHERE actor_id = ? AND action = 'feedback.submitted' ORDER BY created_at, id` },
  { name: 'feedbackReplies', text: `SELECT m.body AS reply, m.created_at FROM feedback_messages m JOIN audit_logs f ON f.id = m.feedback_id AND f.action = 'feedback.submitted' WHERE f.actor_id = ? AND m.kind = 'reply' ORDER BY m.created_at, m.id` },
  { name: 'activityEvents', text: 'SELECT event_name, created_at FROM activity_events WHERE user_id = ? ORDER BY created_at, id' },
  { name: 'activityVisits', text: 'SELECT started_at, last_seen, active_seconds FROM activity_sessions WHERE user_id = ? ORDER BY started_at, visit_id' },
  { name: 'guardianConsent', text: `SELECT route, status, guardian_name, guardian_email, relationship, terms_version, requested_at, decided_at FROM guardian_consents WHERE user_id = ? ORDER BY id` },
  { name: 'reportsSent', text: `SELECT target_type, title, reason, details, status, created_at FROM content_reports WHERE reporter_id = ? ORDER BY created_at, id` },
  { name: 'notifications', text: `SELECT type, payload, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at, id` },
  { name: 'newsletter', text: `SELECT weekly, source, policy_version, consented_at, unsubscribed_at FROM newsletter_subscribers WHERE user_id = ? ORDER BY user_id` },
  { name: 'whyUnsubscribed', text: `SELECT reason, note, created_at FROM newsletter_reasons WHERE user_id = ? ORDER BY user_id` },
  { name: 'newslettersSent', text: `SELECT i.kind, n.status, n.created_at FROM newsletter_sends n JOIN newsletter_issues i ON i.id = n.issue_id WHERE n.user_id = ? ORDER BY n.created_at, i.id` },
  { name: 'teachingTeams', text: `SELECT name, owner_id = ? AS owner FROM teaching_teams WHERE owner_id = ? OR JSON_CONTAINS_PATH(members, 'one', ?) ORDER BY owner_id` },
  { name: 'workshopsHosted', text: `SELECT title, institution, venue, city, country, starts_on, ends_on, created_at FROM academy_workshops WHERE host_id = ? ORDER BY created_at, id` },
  { name: 'workshopsAttended', text: `SELECT w.title, p.records, p.recipient, p.joined_at, p.completed_at FROM academy_progress p JOIN academy_workshops w ON w.id = p.workshop_id WHERE p.user_id = ? ORDER BY p.joined_at, w.id` },
  { name: 'activity', text: `SELECT action, entity_type, created_at FROM audit_logs WHERE actor_id = ? ORDER BY created_at, id` },
];
const paramsOf = (name: string, id: string) => (name === 'teachingTeams' ? [id, id, `$."${id}"`] : [id]);

/** Stored JSON is written as JSON, not as text inside text. */
const readable = (row: Row) =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => {
      if (typeof value !== 'string' || !/^[[{]/.test(value)) return [key, value];
      try {
        return [key, JSON.parse(value) as unknown];
      } catch {
        return [key, value];
      }
    }),
  );

/** The file, a few rows at a time, so a long history never has to fit in memory or one answer. */
export async function* personalData(accountIds: string[]): AsyncGenerator<string> {
  const [reports, consents, cases, activity] = await Promise.all([reportsReady(), consentReady(), feedbackCasesReady(), activityReady()]);
  const parts = PARTS.filter((part) => (activity || !part.name.startsWith('activity')) && (reports || part.name !== 'reportsSent') && (consents || part.name !== 'guardianConsent') && (cases || part.name !== 'feedbackReplies'));
  const [newsletters, reasons] = await Promise.all([newslettersReady(), reasonsReady()]);
  const shown = parts.filter((part) => (newsletters || !part.name.startsWith('newsletter')) && (reasons || part.name !== 'whyUnsubscribed'));
  yield `{"about":${JSON.stringify({ from: 'LessonCloud', preparedAt: new Date().toISOString(), howWeUseIt: 'https://lessoncloud.app/privacy' })},"accounts":[`;
  for (const [index, id] of accountIds.entries()) {
    yield index ? ',{' : '{';
    for (const [n, part] of shown.entries()) {
      yield `${n ? ',' : ''}\n${JSON.stringify(part.name)}:[`;
      for (let offset = 0; ; offset += CHUNK) {
        const [rows] = await read(sql(`${part.text} LIMIT ${CHUNK} OFFSET ${offset}`, paramsOf(part.name, id)));
        if (rows.length) yield (offset ? ',' : '') + rows.map((row) => JSON.stringify(readable(row))).join(',\n');
        if (rows.length < CHUNK) break;
      }
      yield ']';
    }
    yield '}';
  }
  yield ']}\n';
}

export async function accountsOf(requestId: string): Promise<string[]> {
  if (!isId(requestId) || !(await privacyReady())) return [];
  const [rows] = await read(sql('SELECT u.id FROM privacy_requests p JOIN users u ON u.email = p.email WHERE p.id = ? ORDER BY u.created_at', [requestId]));
  return rows.map((row) => str(row.id));
}
