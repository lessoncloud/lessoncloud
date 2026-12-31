import 'server-only';
import { schedulingReady, sendDueAnnouncements } from '@lessoncloud/db/announcements';
import { isoOf, maybe, read, sql, str } from './db';
import { AUDIENCES, type Audience } from './queries';

/** Announcements waiting for their time. Sends the ones whose time has come first. */
export async function scheduledAnnouncements() {
  if (!(await schedulingReady())) return { ready: false, items: [] };
  await sendDueAnnouncements().catch((error: Error) => console.error('[announcements] sending failed', error.message));
  const [rows] = await read(
    sql(`SELECT s.id, s.title, s.body, s.audience, s.send_at, u.full_name FROM scheduled_announcements s LEFT JOIN users u ON u.id = s.created_by
          WHERE s.status = 'scheduled' ORDER BY s.send_at LIMIT 50`),
  );
  return {
    ready: true,
    items: rows.map((r) => ({ id: str(r.id), title: str(r.title), body: str(r.body), audience: AUDIENCES[str(r.audience) as Audience] ?? 'Everyone', sendAt: isoOf(r.send_at), by: maybe(r.full_name) })),
  };
}
