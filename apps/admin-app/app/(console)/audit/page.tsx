import clsx from 'clsx';
import Link from 'next/link';
import { Filters } from '@/components/filters';
import { Empty, Notice, PageHead, Pages, roleName } from '@/components/ui';
import { checkAuditCopy, DIFFERENCES_SHOWN, type AuditCheck, type AuditDifference } from '@lessoncloud/db/audit-copy';
import { actionLabel, count, dateTime, PLATFORM_ACTIONS, plural, VIEW_ACTIONS } from '@/lib/format';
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

const PROBLEM: Record<AuditDifference['problem'], string> = {
  deleted: 'Deleted from the log', changed: 'Changed in the log', not_copied: 'Added without being copied',
};
/** Whether the log still matches the copy that no app can change. */
function Protection({ check }: { check: AuditCheck | null }) {
  if (!check) return <div className="mb-5"><Notice>Run database migration 18 to keep a protected copy of this log.</Notice></div>;
  const { differences: list } = check;
  if (!list.length) return <p className="mb-5 text-ink-dim">Matches its protected copy: {plural(check.copied, 'record')} checked just now.</p>;
  return (
    <section role="alert" className="mb-5 rounded-card border border-bad bg-bad-tint p-5">
      <h2 className="font-semibold text-bad">{list.length >= DIFFERENCES_SHOWN ? `At least ${count(list.length)} records don’t` : list.length === 1 ? '1 record doesn’t' : `${count(list.length)} records don’t`} match the protected copy</h2>
      <p className="mt-1">This portal never changes these records, so find out who had access to the database at that time.</p>
      <ul className="mt-3 max-h-64 overflow-auto">
        {list.map((d) => <li key={d.problem + d.id} className="py-1">{PROBLEM[d.problem]}: <strong className="font-semibold">{actionLabel(d.action)}</strong> by {d.actor ?? 'Unknown'}, {dateTime(d.at)}</li>)}
      </ul>
    </section>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const workspaces = param(search, 'source') === 'workspaces';
  const views = param(search, 'source') === 'views';
  const [, data] = await secured('audit.read', async () => {
    if (workspaces) return { activity: await listActivity(search), events: null, check: null };
    const [events, check] = await Promise.all([listEvents(search), checkAuditCopy()]);
    return { events, check, activity: null };
  });
  const actions = data.activity?.actions ?? (views ? VIEW_ACTIONS : PLATFORM_ACTIONS.filter((action) => !VIEW_ACTIONS.includes(action)));
  const workspace = param(search, 'workspace');
  const keep: Record<string, string> = { ...(workspaces && { source: 'workspaces' }), ...(views && { source: 'views' }), ...(workspaces && workspace && { workspace }) };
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
        {tab('/audit', 'Admin portal', !workspaces && !views)}
        {tab('/audit?source=views', 'Who looked at whom', views)}
        {tab('/audit?source=workspaces', 'Workspaces', workspaces)}
      </nav>
      {!workspaces && <Protection check={data.check} />}
      {views && <p className="mb-4 text-ink-dim">Opening an account or a workspace is recorded once an hour for each person. Exports of personal data are under Admin portal.</p>}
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
