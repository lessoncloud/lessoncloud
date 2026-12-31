import 'server-only';
import { decided } from '@lessoncloud/db/academy-decisions';
import { iso, isoOf, like, maybe, num, read, sql, str, type Row } from './db';
import { isId, PAGE_SIZE, pageOf, param, type Search } from './queries';

export const VIEWS = ['workshops', 'certificates', 'hosts'] as const;
export type View = (typeof VIEWS)[number];
export const FORMATS = { in_person: 'In person', online: 'Online', mixed: 'In person and online' } as const;
/** Steps in the workshop. Everyone who has saved them all, or was confirmed by the host, has a certificate. */
export const STEPS = 44;

export const REWARDED = "EXISTS (SELECT 1 FROM credit_transactions c WHERE c.event_key = CONCAT('workshop-reward:', w.id))";
/** People who may host, as `u`. Accounts listed in the web app's ACADEMY_TRAINER_IDS can host too, but aren't known here. */
export const MAY_HOST = `u.status = 'active' AND (EXISTS (SELECT 1 FROM pioneers p WHERE p.user_id = u.id AND p.status = 'approved')
  OR EXISTS (SELECT 1 FROM platform_access a WHERE a.user_id = u.id AND a.role = 'PlatformAdmin' AND a.revoked_at IS NULL)) AND NOT ${decided('stopped', 'u.id')}`;

const WORKSHOP = `w.id, w.title, w.code, w.day_no, w.accepting, w.institution, w.venue, w.city, w.country, w.format, w.expected_attendees, w.meeting_link, w.created_at,
  DATE_FORMAT(w.starts_on, '%Y-%m-%d') AS starts_on, DATE_FORMAT(w.ends_on, '%Y-%m-%d') AS ends_on, w.host_id, h.full_name AS host, h.email AS host_email,
  ${decided('cancelled', 'w.id')} AS cancelled, ${REWARDED} AS rewarded,
  (SELECT COUNT(*) FROM academy_progress a WHERE a.workshop_id = w.id) AS attendees,
  (SELECT COUNT(*) FROM academy_progress a WHERE a.workshop_id = w.id AND a.completed_at IS NOT NULL) AS certificates`;
const toWorkshop = (r: Row) => ({
  id: str(r.id), title: str(r.title), code: str(r.code), day: num(r.day_no), open: num(r.accepting) === 1, cancelled: num(r.cancelled) === 1, rewarded: num(r.rewarded) === 1,
  institution: maybe(r.institution), venue: maybe(r.venue), city: maybe(r.city), country: maybe(r.country), from: maybe(r.starts_on), to: maybe(r.ends_on),
  format: (Object.hasOwn(FORMATS, str(r.format)) ? str(r.format) : 'in_person') as keyof typeof FORMATS, expected: r.expected_attendees === null ? null : num(r.expected_attendees),
  meeting: maybe(r.meeting_link), hostId: str(r.host_id), host: str(r.host) || 'Deleted account', hostEmail: str(r.host_email),
  attendees: num(r.attendees), certificates: num(r.certificates), createdAt: isoOf(r.created_at),
});
export type Workshop = ReturnType<typeof toWorkshop>;

const CERTIFICATE = `a.certificate_id, a.recipient, a.completed_at, a.user_id, u.full_name, u.email, w.id AS workshop_id, w.title, ${decided('withdrawn', 'a.certificate_id')} AS withdrawn`;
const toCertificate = (r: Row) => ({
  id: str(r.certificate_id), recipient: str(r.recipient), at: iso(r.completed_at), userId: str(r.user_id), name: str(r.full_name), email: str(r.email),
  workshopId: str(r.workshop_id), workshop: str(r.title), withdrawn: num(r.withdrawn) === 1,
});
export type Certificate = ReturnType<typeof toCertificate>;

async function list<T>(select: string, from: string, where: string[], params: string[], order: string, page: number, map: (r: Row) => T) {
  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, [total]] = await read(
    sql(`SELECT ${select} FROM ${from} ${filter} ORDER BY ${order} LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]),
    sql(`SELECT COUNT(*) AS n FROM ${from} ${filter}`, params),
  );
  const n = num(total?.n);
  return { items: rows.map(map), total: n, page, pages: Math.max(1, Math.ceil(n / PAGE_SIZE)) };
}

export function listWorkshops(search: Search) {
  const q = param(search, 'q'), state = param(search, 'state');
  const where: string[] = [], params: string[] = [];
  if (q) {
    where.push('(w.title LIKE ? OR w.code = ? OR w.institution LIKE ? OR h.full_name LIKE ? OR h.email LIKE ?)');
    params.push(like(q), q.toUpperCase(), like(q), like(q), like(q));
  }
  if (state === 'cancelled') where.push(decided('cancelled', 'w.id'));
  if (state === 'open') where.push('w.accepting = 1', `NOT ${decided('cancelled', 'w.id')}`);
  if (state === 'closed') where.push('w.accepting = 0', `NOT ${decided('cancelled', 'w.id')}`);
  return list(WORKSHOP, 'academy_workshops w LEFT JOIN users h ON h.id = w.host_id', where, params, 'COALESCE(w.starts_on, w.created_at) DESC, w.id', pageOf(search), toWorkshop);
}

export function listCertificates(search: Search) {
  const q = param(search, 'q'), state = param(search, 'state');
  const where = ['a.certificate_id IS NOT NULL', 'a.completed_at IS NOT NULL'], params: string[] = [];
  if (q) {
    where.push('(a.recipient LIKE ? OR u.email LIKE ? OR a.certificate_id = ? OR w.title LIKE ?)');
    params.push(like(q), like(q), q, like(q));
  }
  if (state === 'withdrawn') where.push(decided('withdrawn', 'a.certificate_id'));
  return list(CERTIFICATE, 'academy_progress a JOIN academy_workshops w ON w.id = a.workshop_id JOIN users u ON u.id = a.user_id', where, params, 'a.completed_at DESC, a.certificate_id', pageOf(search), toCertificate);
}

export function listHosts(search: Search) {
  const q = param(search, 'q');
  const where = [`(EXISTS (SELECT 1 FROM academy_workshops w WHERE w.host_id = u.id) OR ${MAY_HOST} OR ${decided('stopped', 'u.id')})`], params: string[] = [];
  if (q) {
    where.push('(u.full_name LIKE ? OR u.email LIKE ?)');
    params.push(like(q), like(q));
  }
  return list(
    `u.id, u.full_name, u.email, (${MAY_HOST}) AS may, ${decided('stopped', 'u.id')} AS stopped,
     (SELECT COUNT(*) FROM academy_workshops w WHERE w.host_id = u.id) AS workshops,
     (SELECT COUNT(*) FROM academy_progress a JOIN academy_workshops w ON w.id = a.workshop_id WHERE w.host_id = u.id AND a.completed_at IS NOT NULL) AS certificates,
     (SELECT COALESCE(SUM(c.delta), 0) FROM credit_transactions c WHERE c.user_id = u.id AND c.event_key LIKE 'workshop-reward:%') AS earned`,
    'users u', where, params, 'workshops DESC, u.full_name, u.id', pageOf(search),
    (r) => ({
      id: str(r.id), name: str(r.full_name), email: str(r.email), workshops: num(r.workshops), certificates: num(r.certificates), earned: num(r.earned),
      status: (num(r.stopped) === 1 ? 'stopped' : num(r.may) === 1 ? 'can' : 'past') as 'stopped' | 'can' | 'past',
    }),
  );
}

export async function getWorkshop(id: string) {
  if (!isId(id)) return null;
  const [[row], attendees, hosts] = await read(
    sql(`SELECT ${WORKSHOP} FROM academy_workshops w LEFT JOIN users h ON h.id = w.host_id WHERE w.id = ?`, [id]),
    sql(`SELECT ${CERTIFICATE}, a.joined_at, a.updated_at, JSON_LENGTH(a.records) AS steps FROM academy_progress a JOIN academy_workshops w ON w.id = a.workshop_id
          JOIN users u ON u.id = a.user_id WHERE a.workshop_id = ? ORDER BY u.full_name, u.id LIMIT 500`, [id]),
    sql(`SELECT u.id, u.full_name, u.email FROM users u WHERE ${MAY_HOST} ORDER BY u.full_name LIMIT 300`),
  );
  if (!row) return null;
  const inside = new Set(attendees.map((a) => str(a.user_id)));
  return {
    ...toWorkshop(row),
    people: attendees.map((a) => ({ ...toCertificate(a), certificate: maybe(a.certificate_id), steps: num(a.steps), joinedAt: isoOf(a.joined_at), updatedAt: isoOf(a.updated_at) })),
    hosts: hosts.map((h) => ({ id: str(h.id), label: `${str(h.full_name)} (${str(h.email)})` })).filter((h) => h.id !== str(row.host_id) && !inside.has(h.id)),
  };
}
