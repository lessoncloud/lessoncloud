import { Filters } from '@/components/filters';
import { QuickAction } from '@/components/quick-action';
import { Badge, Empty, PageHead, Pages } from '@/components/ui';
import { ago } from '@/lib/format';
import { can } from '@/lib/permissions';
import { resolveContact } from '@/server/actions';
import { secured } from '@/server/auth';
import { listContacts, param, type Search } from '@/server/queries';

export const metadata = { title: 'Contact inbox' };

export default async function ContactInbox({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, list] = await secured('feedback.read', () => listContacts(search));
  return (
    <>
      <PageHead title="Contact inbox" note="Messages from the public contact form. Verify the sender before discussing account details." />
      <Filters filters={[
        { name: 'q', type: 'search', label: 'Name, email, topic or message', value: param(search, 'q') },
        { name: 'status', label: 'Status', value: param(search, 'status'), options: [
          { value: '', label: 'Open' }, { value: 'resolved', label: 'Resolved' }, { value: 'all', label: 'All messages' },
        ] },
      ]} />
      {list.items.length ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {list.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0 max-w-2xl flex-1 basis-72 break-words">
                <Badge tone="brand">{item.topic}</Badge>
                <p className="mt-3 font-semibold">{item.name}</p>
                <p className="text-sm text-ink-dim">{item.email} · {ago(item.createdAt)}</p>
                <p className="mt-3 whitespace-pre-wrap">{item.message}</p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <a className="link" href={`mailto:${encodeURIComponent(item.email).replace('%40', '@')}?subject=${encodeURIComponent('LessonCloud — ' + item.topic)}`}>Reply by email</a>
                {item.resolvedAt ? <span className="text-ink-dim">Resolved {ago(item.resolvedAt)}</span>
                  : can(me.role, 'feedback.manage') && <QuickAction action={resolveContact} input={{ id: item.id }}>Mark resolved</QuickAction>}
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty title={param(search, 'q') || param(search, 'status') ? 'No matching messages' : 'No open enquiries'} />}
      <Pages {...list} noun="message" search={search} path="/contact" />
    </>
  );
}
