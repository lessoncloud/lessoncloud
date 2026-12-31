import 'server-only';
import { consentReady, RELATIONSHIPS, type ConsentRoute, type ConsentStatus, type Relationship } from '@lessoncloud/db/guardian-consent';
import { iso, isoOf, like, maybe, num, read, sql, str, type Row } from './db';
import { isId, PAGE_SIZE, pageOf, param, type Search } from './queries';

export interface Consent {
  userId: string | null;
  student: string;
  studentEmail: string | null;
  /** `none`: a student account without a record. */
  status: ConsentStatus | 'none';
  /** Who gave it, in words. */
  by: string;
  email: string | null;
  termsVersion: string | null;
  note: string | null;
  requestedAt: string;
  decidedAt: string | null;
}
const SELECT = `g.user_id, u.full_name, COALESCE(u.email, i.email) AS student_email, g.route, g.status, g.guardian_email, g.guardian_name, g.relationship, g.note,
  g.terms_version, g.requested_at, g.decided_at, c.full_name AS confirmer, t.name AS workspace`;
const FROM = `guardian_consents g JOIN tenants t ON t.id = g.tenant_id LEFT JOIN users u ON u.id = g.user_id
  LEFT JOIN invites i ON i.id = g.invite_id LEFT JOIN users c ON c.id = g.confirmed_by`;

function toConsent(row: Row): Consent {
  const relation = RELATIONSHIPS[str(row.relationship) as Relationship];
  const person = [maybe(row.guardian_name), relation && `(${relation.toLowerCase()})`].filter(Boolean).join(' ');
  const by: Record<ConsentRoute, string> = {
    guardian: person || 'Not answered yet',
    school: `${str(row.workspace)}, confirmed by ${maybe(row.confirmer) ?? 'a former member'}`,
    team: `${person}, recorded by ${maybe(row.confirmer) ?? 'the team'}`,
  };
  return {
    userId: maybe(row.user_id),
    student: maybe(row.full_name) ?? 'Invited, not joined yet',
    studentEmail: maybe(row.student_email),
    status: str(row.status) as ConsentStatus,
    by: by[str(row.route) as ConsentRoute],
    email: maybe(row.guardian_email),
    termsVersion: maybe(row.terms_version),
    note: maybe(row.note),
    requestedAt: isoOf(row.requested_at),
    decidedAt: iso(row.decided_at),
  };
}

const SHOW = { waiting: `g.status = 'waiting'`, given: `g.status = 'given'`, stopped: `g.status IN ('refused', 'withdrawn')` } as const;
export type Show = keyof typeof SHOW;

export async function listConsents(search: Search) {
  const page = pageOf(search);
  const asked = param(search, 'show');
  const show: Show = Object.hasOwn(SHOW, asked) ? (asked as Show) : 'waiting';
  const empty = { ready: false, show, items: [] as Consent[], total: 0, page, pages: 1, unrecorded: 0 };
  if (!(await consentReady())) return empty;
  const q = param(search, 'q');
  const where = `${SHOW[show]}${q ? ' AND (u.full_name LIKE ? OR u.email LIKE ? OR g.guardian_email LIKE ? OR i.email LIKE ?)' : ''}`;
  const params = q ? [like(q), like(q), like(q), like(q)] : [];
  const [rows, [totals], [old]] = await read(
    sql(`SELECT ${SELECT} FROM ${FROM} WHERE ${where} ORDER BY ${show === 'waiting' ? 'g.requested_at' : 'g.decided_at DESC'}, g.id LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]),
    sql(`SELECT COUNT(*) AS n FROM ${FROM} WHERE ${where}`, params),
    sql(`SELECT COUNT(DISTINCT u.id) AS n FROM users u JOIN user_roles ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id JOIN roles r ON r.id = ur.role_id AND r.name = 'Learner'
          WHERE u.status = 'active' AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile, '$.ageGroup')), '') <> '18_plus'
            AND NOT EXISTS (SELECT 1 FROM guardian_consents g WHERE g.user_id = u.id)`),
  );
  const total = num(totals?.n);
  return { ready: true, show, items: rows.map(toConsent), total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), unrecorded: num(old?.n) };
}

/** The consent of one student, or null for anyone who isn't a student or has said they are 18 or older. */
export async function consentOf(userId: string): Promise<Consent | null> {
  if (!isId(userId) || !(await consentReady())) return null;
  const [[row], [student]] = await read(
    sql(`SELECT ${SELECT} FROM ${FROM} WHERE g.user_id = ?`, [userId]),
    sql(
      `SELECT u.full_name, u.email, u.created_at FROM users u JOIN user_roles ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id JOIN roles r ON r.id = ur.role_id AND r.name = 'Learner'
        WHERE u.id = ? AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile, '$.ageGroup')), '') <> '18_plus' LIMIT 1`,
      [userId],
    ),
  );
  if (row) return toConsent(row);
  if (!student) return null;
  return {
    userId, student: str(student.full_name), studentEmail: str(student.email), status: 'none', by: '', email: null, termsVersion: null, note: null,
    requestedAt: isoOf(student.created_at), decidedAt: null,
  };
}
