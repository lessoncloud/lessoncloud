import clsx from 'clsx';
import Link from 'next/link';
import { Filters } from '@/components/filters';
import { Empty, PageHead, Pages, roleName } from '@/components/ui';
import { actionLabel, dateTime, PLATFORM_ACTIONS } from '@/lib/format';
import { isPlatformRole, ROLE_LABEL } from '@/lib/permissions';
import { secured } from '@/server/auth';
import { EXPORT_LIMIT, listActivity, listEvents, param, type PlatformEvent, type Search } from '@/server/queries';

export const metadata = { title: 'Audit log' };

const role = (value: string) => (isPlatformRole(value) ? ROLE_LABEL[value] : value && roleName(value));

/** The parts of an event worth reading; ids and keys stay in the export. */
function summary(event: PlatformEvent) {
  const d = event.details;
  const text = (key: string) => (typeof d[key] === 'string' && d[key] ? String(d[key]) : '');
  return [
    text('title') && `“${text('title')}”`, text('name'), text('administrator'), text('email'),
    text('from') && `From ${role(text('from'))}`, text('to') && `to ${role(text('to'))}`, role(text('role')),
    text('reason') && `Reason: ${text('reason')}`, text('ip') && `From ${text('ip')}`,
  ].filter(Boolean).join(' · ');
}
const targetLink = (event: PlatformEvent) =>
  event.targetKind === 'user' ? `/accounts/${event.targetId}` : event.targetKind === 'workspace' ? `/workspaces/${event.targetId}` : null;

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const workspaces = param(search, 'source') === 'workspaces';
  const [, data] = await secured('audit.read', async () =>
    workspaces ? { activity: await listActivity(search), events: null } : { events: await listEvents(search), activity: null });
  const actions = data.activity?.actions ?? PLATFORM_ACTIONS;
  const workspace = param(search, 'workspace');
  const keep: Record<string, string> = { ...(workspaces && { source: 'workspaces' }), ...(workspaces && workspace && { workspace }) };
  const query = new URLSearchParams(Object.entries(search).filter((e): e is [string, string] => typeof e[1] === 'string' && e[0] !== 'page'));
  const page = data.events ?? data.activity!.page;
  const tab = (href: string, label: string, current: boolean) => (
    <Link href={href} aria-current={current ? 'page' : undefined} className={clsx('border-b-2 px-1 pb-2.5 font-semibold', current ? 'border-brand text-ink' : 'border-transparent text-ink-dim hover:text-ink')}>{label}</Link>
  );
  return (
    <>
      <PageHead title="Audit log" note="Nothing in this portal can edit or delete these records.">
        <a className="btn btn-plain" href={`/api/audit/export?${query}`} download>Download CSV</a>
      </PageHead>
      <nav aria-label="Log" className="mb-5 flex gap-6 border-b border-line">
        {tab('/audit', 'Admin portal', !workspaces)}
        {tab('/audit?source=workspaces', 'Workspaces', workspaces)}
      </nav>
      <Filters
        keep={keep}
        filters={[
          { name: 'action', label: 'Action', value: param(search, 'action'), options: [{ value: '', label: 'All actions' }, ...actions.map((value) => ({ value, label: actionLabel(value) }))] },
          { name: 'from', label: 'From', type: 'date', value: param(search, 'from') },
          { name: 'to', label: 'To', type: 'date', value: param(search, 'to') },
        ]}
      />
      {workspaces && workspace && <p className="mb-4">Showing one workspace. <Link className="link" href="/audit?source=workspaces">Show all</Link></p>}
      {!page.items.length ? <Empty title="No records match">Choose another action or a wider date range.</Empty> : data.events ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Time</th><th>Action</th><th>By</th><th>Affected</th></tr></thead>
            <tbody>
              {data.events.items.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{dateTime(e.createdAt)}</td>
                  <td className="max-w-md"><p className="font-semibold">{actionLabel(e.action)}</p><p className="break-words text-xs text-ink-dim">{summary(e)}</p></td>
                  <td>{e.actor ?? 'Not signed in'}</td>
                  <td>{targetLink(e) && e.targetName ? <Link className="link" prefetch={false} href={targetLink(e)!}>{e.targetName}</Link> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Time</th><th>Action</th><th>By</th><th>Workspace</th></tr></thead>
            <tbody>
              {data.activity!.page.items.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap">{dateTime(a.createdAt)}</td>
                  <td className="font-semibold">{actionLabel(a.action)}</td>
                  <td>{a.actor ?? 'System'}</td>
                  <td>{a.workspaceId ? <Link className="link" prefetch={false} href={`/workspaces/${a.workspaceId}`}>{a.workspace ?? 'Deleted'}</Link> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pages {...page} noun="record" search={search} path="/audit" />
      {page.total > EXPORT_LIMIT && <p className="mt-2 text-xs text-ink-dim">A download holds the newest {EXPORT_LIMIT.toLocaleString('en-US')} records. Narrow the dates to get older ones.</p>}
    </>
  );
}
