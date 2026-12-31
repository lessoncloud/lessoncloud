/**
 * Announcements to people's notifications, now or at a set time (`scheduled_announcements`, migration 22).
 *
 * Nothing runs every minute here, and nothing has to: an announcement can only be seen in someone's
 * notifications, so the web app sends what is due when anyone's notifications are read, before
 * answering. The daily job and the admin portal's Announcements page do the same.
 */
import { randomUUID } from 'node:crypto';
import { gatewayQuery, type GatewayParam, type GatewayStatement } from './db-gateway';

export interface Announcement {
  title: string;
  body: string;
  audience: 'everyone' | 'institutions' | 'individuals';
}
const KIND = { everyone: null, institutions: 'organization', individuals: 'personal' } as const;
const sql = (text: string, params: GatewayParam[] = []): GatewayStatement => ({ sql: text, params });

/** Puts it in everyone's notifications, only if the audit event `eventId` was written in the same transaction. */
export const deliverAnnouncement = (announcementId: string, a: Announcement, eventId: string): GatewayStatement => {
  const kind = KIND[a.audience];
  return sql(
    `INSERT INTO notifications (id, tenant_id, user_id, type, payload, created_at)
     SELECT UUID(), u.tenant_id, u.id, 'platform.announcement', ?, UTC_TIMESTAMP(3) FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE u.status = 'active' AND t.status = 'active' ${kind ? 'AND t.kind = ?' : ''} AND EXISTS (SELECT 1 FROM platform_events applied WHERE applied.id = ?)`,
    [JSON.stringify({ title: a.title, body: a.body, announcementId }), ...(kind ? [kind] : []), eventId],
  );
};

let ready = false;
export async function schedulingReady(): Promise<boolean> {
  if (ready) return true;
  const [found] = await gatewayQuery([sql("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'scheduled_announcements'")]);
  return (ready = Number(found?.rows?.[0]?.[0]) === 1);
}

/** Sends what is due. Safe to call from several servers at once: the first to claim one sends it. */
export async function sendDueAnnouncements(): Promise<number> {
  if (!(await schedulingReady())) return 0;
  const [due] = await gatewayQuery([
    sql("SELECT id, title, body, audience FROM scheduled_announcements WHERE status = 'scheduled' AND send_at <= UTC_TIMESTAMP(3) ORDER BY send_at LIMIT 5"),
  ]);
  let sent = 0;
  for (const [id, title, body, audience] of (due?.rows ?? []) as string[][]) {
    const event = randomUUID();
    const a = { title: title!, body: body!, audience: audience as Announcement['audience'] };
    const [claimed] = await gatewayQuery(
      [
        sql("UPDATE scheduled_announcements SET status = 'sent', event_id = ?, closed_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'scheduled'", [event, id!]),
        sql(
          `INSERT INTO platform_events (id, actor_id, action, target_id, details, created_at)
           SELECT s.event_id, s.created_by, 'platform.announcement.sent', s.id,
                  JSON_OBJECT('title', s.title, 'body', s.body, 'audience', s.audience, 'scheduled', TRUE, 'approvedBy', s.approved_by), UTC_TIMESTAMP(3)
             FROM scheduled_announcements s WHERE s.id = ? AND s.event_id = ?`,
          [id!, event],
        ),
        deliverAnnouncement(id!, a, event),
      ],
      { transaction: true },
    );
    if (claimed?.affectedRows) sent++;
  }
  return sent;
}

const EVERY_MS = 60_000;
let checked = 0;
/** For requests that read notifications: checks at most once a minute per server, and never fails the request. */
export async function sendDueSoon(): Promise<void> {
  if (Date.now() - checked < EVERY_MS) return;
  checked = Date.now();
  await sendDueAnnouncements().catch((error: Error) => console.error('[announcements] sending failed', error.message));
}
