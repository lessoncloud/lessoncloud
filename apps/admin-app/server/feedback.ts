import 'server-only';
import { feedbackCasesReady } from '@lessoncloud/db/feedback-cases';
import type { GatewayParam } from '@lessoncloud/db/db-gateway';
import { iso, isoOf, json, maybe, num, read, sql, str, type Row } from './db';
import { PAGE_SIZE, pageOf, param, UNRESOLVED, type Search } from './queries';

export const MOODS = ['problem', 'idea', 'love', 'ok'] as const;
export const PRIORITIES = ['high', 'normal', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

const RESOLVED_AT = `(SELECT MAX(r.created_at) FROM platform_events r WHERE r.action = 'platform.feedback.resolved' AND r.target_id = f.id) AS resolved_at`;
/** Someone who left the admin team no longer owns anything, so their feedback shows as unassigned. */
const CASE_JOIN = `LEFT JOIN feedback_cases c ON c.feedback_id = f.id
  LEFT JOIN platform_access pa ON pa.user_id = c.owner_id AND pa.revoked_at IS NULL LEFT JOIN users o ON o.id = pa.user_id`;
const BASE = `f.id, f.after_state, f.created_at, f.actor_id, u.full_name, u.status AS person_status, f.tenant_id, t.name AS workspace, ${RESOLVED_AT}`;
const FROM = 'audit_logs f LEFT JOIN users u ON u.id = f.actor_id LEFT JOIN tenants t ON t.id = f.tenant_id';

function toFeedback(row: Row) {
  const state = json(row.after_state);
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return {
    id: str(row.id),
    mood: text(state.mood) || 'ok',
    message: text(state.message),
    page: text(state.page),
    person: maybe(row.full_name),
    personId: maybe(row.actor_id),
    /** Only an active account can receive a reply. */
    reachable: row.person_status === 'active',
    workspaceId: maybe(row.tenant_id),
    workspace: maybe(row.workspace),
    createdAt: isoOf(row.created_at),
    resolvedAt: iso(row.resolved_at),
    ownerId: maybe(row.owner_id),
    owner: maybe(row.owner),
    priority: (maybe(row.priority) ?? 'normal') as Priority,
    replies: num(row.replies),
    notes: num(row.notes),
  };
}

export async function listFeedback(search: Search, me: string) {
  const ready = await feedbackCasesReady();
  const page = pageOf(search);
  const parts = ["f.action = 'feedback.submitted'"];
  const params: GatewayParam[] = [];
  const status = param(search, 'status');
  if (status !== 'all') parts.push(status === 'resolved' ? UNRESOLVED.replace('NOT EXISTS', 'EXISTS') : UNRESOLVED);
  const mood = MOODS.find((m) => m === param(search, 'mood'));
  if (mood) {
    parts.push("JSON_UNQUOTE(JSON_EXTRACT(f.after_state, '$.mood')) = ?");
    params.push(mood);
  }
  if (ready) {
    const owner = param(search, 'owner');
    if (owner === 'none') parts.push('pa.user_id IS NULL');
    if (owner === 'me') {
      parts.push('pa.user_id = ?');
      params.push(me);
    }
    const priority = PRIORITIES.find((p) => p === param(search, 'priority'));
    if (priority) {
      parts.push("COALESCE(c.priority, 'normal') = ?");
      params.push(priority);
    }
  }
  const from = ready ? `${FROM} ${CASE_JOIN}` : FROM;
  const where = parts.join(' AND ');
  const messages = (kind: string) => `(SELECT COUNT(*) FROM feedback_messages m WHERE m.feedback_id = f.id AND m.kind = '${kind}') AS ${kind === 'reply' ? 'replies' : 'notes'}`;
  const [rows, [totals]] = await read(
    sql(
      `SELECT ${BASE}${ready ? `, pa.user_id AS owner_id, o.full_name AS owner, c.priority, ${messages('reply')}, ${messages('note')}` : ''}
         FROM ${from} WHERE ${where}
        ORDER BY ${ready && !status ? "FIELD(COALESCE(c.priority, 'normal'), 'high', 'normal', 'low'), " : ''}f.created_at DESC, f.id LIMIT ? OFFSET ?`,
      [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
    ),
    sql(`SELECT COUNT(*) AS n FROM ${from} WHERE ${where}`, params),
  );
  const total = num(totals?.n);
  return { ready, items: rows.map(toFeedback), total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function feedbackDetail(id: string) {
  const ready = await feedbackCasesReady();
  const [[row], messages, team] = await read(
    sql(
      `SELECT ${BASE}${ready ? ', pa.user_id AS owner_id, o.full_name AS owner, c.priority' : ''} FROM ${FROM} ${ready ? CASE_JOIN : ''}
        WHERE f.id = ? AND f.action = 'feedback.submitted'`,
      [id],
    ),
    ready
      ? sql(
          `SELECT m.id, m.kind, m.body, m.created_at, a.full_name AS author FROM feedback_messages m LEFT JOIN users a ON a.id = m.author_id
            WHERE m.feedback_id = ? ORDER BY m.created_at, m.id LIMIT 200`,
          [id],
        )
      : sql('SELECT 1 FROM DUAL WHERE FALSE'),
    sql(`SELECT u.id, u.full_name FROM platform_access p JOIN users u ON u.id = p.user_id WHERE p.revoked_at IS NULL AND u.status = 'active' ORDER BY u.full_name`),
  );
  if (!row) return null;
  return {
    ready,
    ...toFeedback(row),
    thread: messages.map((m) => ({ id: str(m.id), kind: str(m.kind) as 'reply' | 'note', body: str(m.body), author: maybe(m.author), createdAt: isoOf(m.created_at) })),
    team: team.map((p) => ({ id: str(p.id), name: str(p.full_name) })),
  };
}
