import { ActionButton, type Field } from '@/components/actions';
import { Badge, Empty, Notice, PageHead, Section } from '@/components/ui';
import { dateTime, plural } from '@/lib/format';
import { sendAnnouncement, withdrawAnnouncement } from '@/server/actions';
import { cancelScheduled, scheduleAnnouncement } from '@/server/announcement-actions';
import { scheduledAnnouncements } from '@/server/announcements';
import { secured } from '@/server/auth';
import { announcements, AUDIENCES, type Audience } from '@/server/queries';

export const metadata = { title: 'Announcements' };

export default async function Page() {
  const [, [scheduled, data]] = await secured('announcements.manage', async () => {
    // First: it sends what is due, which then belongs in the list below.
    const waiting = await scheduledAnnouncements();
    return [waiting, await announcements()] as const;
  });
  const fields: Field[] = [
    { name: 'title', label: 'Title', minLength: 3, maxLength: 120 },
    { name: 'body', label: 'Message', type: 'textarea', minLength: 5, maxLength: 1000 },
    { name: 'audience', label: 'Send to', type: 'select', options: Object.entries(AUDIENCES).map(([value, label]) => ({ value, label: `${label} (${plural(data.recipients[value as Audience], 'account')})` })) },
  ];
  return (
    <>
      <PageHead title="Announcements" note="Sends a message to people’s LessonCloud notifications. It isn’t emailed.">
        {scheduled.ready && (
          <ActionButton
            label="Schedule" title="Schedule an announcement" confirm="Schedule" action={scheduleAnnouncement}
            text="People see it in their notifications from the time you choose. You can cancel it until then. A message to everyone needs another administrator’s approval first."
            fields={[...fields, { name: 'sendAt', label: 'Send at', type: 'datetime', hint: 'In your own time zone. The list shows it in UTC.' }]}
          />
        )}
        <ActionButton
          label="New announcement" tone="primary" title="New announcement" confirm="Send" action={sendAnnouncement}
          text="A message to everyone waits for another administrator’s approval. Others are delivered as soon as you send them. You can withdraw a message later, but people may have read it."
          fields={fields}
        />
      </PageHead>
      {!scheduled.ready && <div className="mb-5"><Notice>Run database migration 22 to schedule announcements.</Notice></div>}
      {scheduled.items.length > 0 && (
        <Section title="Scheduled" className="mb-5">
          <ul className="divide-y divide-line">
            {scheduled.items.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-4 py-4 first:pt-0 last:pb-0">
                <div className="min-w-0 max-w-2xl flex-1 basis-72">
                  <h3 className="break-words font-semibold">{a.title}</h3>
                  <p className="mt-1 whitespace-pre-wrap break-words">{a.body}</p>
                  <p className="mt-2 text-xs text-ink-dim">{a.audience} · {a.by ?? 'Unknown'} · to be sent {dateTime(a.sendAt)}</p>
                </div>
                <ActionButton label="Cancel" name={`Cancel ${a.title}`} title="Cancel this announcement?" confirm="Cancel announcement" tone="danger" action={cancelScheduled} input={{ id: a.id }} text="It won’t be sent. To change it, cancel it and schedule a new one." />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {data.items.length ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {data.items.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0 max-w-2xl flex-1 basis-72">
                <h2 className="break-words text-base font-semibold">{a.title}</h2>
                <p className="mt-1 whitespace-pre-wrap break-words">{a.body}</p>
                <p className="mt-2 text-xs text-ink-dim">{a.audience} · {a.by ?? 'Unknown'} · {dateTime(a.sentAt)}</p>
              </div>
              {a.withdrawn ? <Badge>Withdrawn</Badge> : <ActionButton label="Withdraw" title="Withdraw this announcement?" confirm="Withdraw" action={withdrawAnnouncement} input={{ id: a.id }} text="It’s removed from everyone’s notifications, including people who already read it." />}
            </li>
          ))}
        </ul>
      ) : <Empty title="No announcements yet">Use them for planned downtime, new features or policy changes.</Empty>}
    </>
  );
}
