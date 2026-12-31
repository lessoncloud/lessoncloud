import Link from 'next/link';
import { ActionButton, REASON } from '@/components/actions';
import { Filters } from '@/components/filters';
import { TakeDownLesson, TakeDownSimulation } from '@/components/take-down';
import { Badge, Empty, Notice, PageHead, Pages } from '@/components/ui';
import { ago, dateOnly, plural } from '@/lib/format';
import { can } from '@/lib/permissions';
import { secured } from '@/server/auth';
import { param, type Search } from '@/server/queries';
import { dismissReports } from '@/server/report-actions';
import { listReports, type ReportedItem } from '@/server/reports';

export const metadata = { title: 'Reports' };
const TYPE = { lesson: 'Lesson', simulation: 'Simulation', model: '3D model' };
const SHOWN = 5;

function Item({ item: r, accounts }: { item: ReportedItem; accounts: boolean }) {
  const open = r.status === 'open';
  return (
    <li className="grid gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-2xl flex-1 basis-72">
          <h2 className="break-words text-base font-semibold">{r.title}</h2>
          <p className="mt-1 text-xs text-ink-dim">
            {TYPE[r.type]}
            {r.author && <> by {accounts && r.authorId ? <Link className="link" href={`/accounts/${r.authorId}`}>{r.author}</Link> : r.author}</>}
            {' · '}{plural(r.count, 'report')} · {open ? `First reported ${ago(r.firstAt)}` : `Handled ${r.handledAt ? dateOnly(r.handledAt) : ''}${r.handledBy ? ` by ${r.handledBy}` : ''}`}
          </p>
          <p className="mt-2 flex flex-wrap gap-2 empty:hidden">
            {!open && <Badge tone={r.status === 'removed' ? 'bad' : 'plain'}>{r.status === 'removed' ? 'Taken down' : 'No action'}</Badge>}
            {open && !r.liveId && <Badge>No longer public</Badge>}
            {r.earlierRemovals > 0 && <Badge tone="warn">{plural(r.earlierRemovals, 'earlier removal')} by this author</Badge>}
          </p>
        </div>
        {open && (
          <div className="flex flex-wrap gap-2">
            {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="btn btn-plain">View</a>}
            <ActionButton
              label={r.liveId ? 'Keep it' : 'Close reports'} name={`Close the reports about ${r.title}`} title="Close these reports?" confirm="Close reports" action={dismissReports} input={{ id: r.id }}
              text={r.liveId ? 'The item stays public. Reporters who were signed in are told it follows the rules.' : 'The item is already out of public view. Reporters who were signed in are told the review is finished.'}
              fields={[REASON]}
            />
            {r.liveId && (r.type === 'lesson' ? <TakeDownLesson id={r.liveId} title={r.title} /> : <TakeDownSimulation id={r.liveId} title={r.title} />)}
          </div>
        )}
      </div>
      <ul className="grid gap-3 border-l-2 border-line pl-4">
        {r.reports.slice(0, SHOWN).map((x) => (
          <li key={x.id}>
            <p className="font-semibold">{x.reason}</p>
            {x.details && <p className="whitespace-pre-wrap break-words">{x.details}</p>}
            <p className="mt-0.5 break-words text-xs text-ink-dim">
              {x.reporterId && accounts ? <Link className="link" href={`/accounts/${x.reporterId}`}>{x.reporter}</Link> : x.reporterId ? 'Signed-in person' : x.email ? <a className="link" href={`mailto:${x.email}`}>{x.email}</a> : 'No contact left'}
              {' · '}{ago(x.at)}
            </p>
          </li>
        ))}
        {r.count > SHOWN && <li className="text-ink-dim">And {plural(r.count - SHOWN, 'more report')}.</li>}
      </ul>
    </li>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, list] = await secured('content.read', () => listReports(search));
  const q = param(search, 'q');
  return (
    <>
      <PageHead title="Reports" note="Public lessons, simulations and 3D models that people reported. Possible harm to students comes first, then the most reported." />
      {!list.ready ? (
        <Notice>Reports can be sent after database migration 16 has been run.</Notice>
      ) : (
        <>
          <Filters
            filters={[
              { name: 'q', label: 'Title', type: 'search', value: q },
              { name: 'show', label: 'Show', value: list.closed ? 'closed' : '', options: [{ value: '', label: 'Open' }, { value: 'closed', label: 'Handled' }] },
            ]}
          />
          {list.items.length ? (
            <ul className="divide-y divide-line rounded-card border border-line bg-surface">
              {list.items.map((item) => <Item key={`${item.id}:${item.handledAt}`} item={item} accounts={can(me.role, 'accounts.read')} />)}
            </ul>
          ) : <Empty title={q ? 'No reports match' : list.closed ? 'No handled reports' : 'Nothing is reported'} />}
          <Pages {...list} noun="item" search={search} path="/reports" />
        </>
      )}
    </>
  );
}
