import { ActionButton } from '@/components/actions';
import { Badge, Empty, PageHead } from '@/components/ui';
import { dateTime, plural } from '@/lib/format';
import { sendAnnouncement, withdrawAnnouncement } from '@/server/actions';
import { secured } from '@/server/auth';
import { announcements, AUDIENCES, type Audience } from '@/server/queries';

export const metadata = { title: 'Announcements' };

export default async function Page() {
  const [, data] = await secured('announcements.manage', announcements);
  return (
    <>
      <PageHead title="Announcements" note="Sends a message to people’s LessonCloud notifications. It isn’t emailed.">
        <ActionButton
          label="New announcement" tone="primary" title="New announcement" confirm="Send" action={sendAnnouncement}
          text="A message to everyone waits for another administrator’s approval. Others are delivered as soon as you send them. You can withdraw a message later, but people may have read it."
          fields={[
            { name: 'title', label: 'Title', minLength: 3, maxLength: 120 },
            { name: 'body', label: 'Message', type: 'textarea', minLength: 5, maxLength: 1000 },
            { name: 'audience', label: 'Send to', type: 'select', options: Object.entries(AUDIENCES).map(([value, label]) => ({ value, label: `${label} (${plural(data.recipients[value as Audience], 'account')})` })) },
          ]}
        />
      </PageHead>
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
