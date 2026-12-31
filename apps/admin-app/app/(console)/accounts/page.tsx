import Link from 'next/link';
import { AddCredits, SuspendOrRestore } from '@/components/account-actions';
import { Bulk, Pick, PickAll } from '@/components/bulk-accounts';
import { DownloadButton } from '@/components/download-button';
import { Filters } from '@/components/filters';
import { keepSort, SortHead } from '@/components/sort';
import { Badge, Empty, PageHead, Pages, Status, roleName } from '@/components/ui';
import { ago, count, dateOnly } from '@/lib/format';
import { can } from '@/lib/permissions';
import { secured } from '@/server/auth';
import { prepareAccountExport } from '@/server/bulk-actions';
import { listAccounts, param, type Search } from '@/server/queries';

export const metadata = { title: 'Accounts' };
const ROLES = ['TenantAdmin', 'Creator', 'Learner', 'Assessor', 'Viewer', 'Developer', 'SuperAdmin'];

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, list] = await secured('accounts.read', () => listAccounts(search));
  const manage = can(me.role, 'accounts.manage');
  const sort = (by: string, label: string, right?: boolean) => <SortHead path="/accounts" search={search} by={by} usual="-joined" right={right}>{label}</SortHead>;
  // Your own account and the admin team are changed one at a time, on their own pages.
  const pickable = manage ? list.items.filter((a) => a.id !== me.userId && !a.platformRole).map((a) => ({ id: a.id, name: a.name })) : [];
  const filters = new URLSearchParams(['q', 'role', 'plan', 'status'].flatMap((key) => (param(search, key) ? [[key, param(search, key)]] : [])));
  return (
    <>
      <PageHead title="Accounts" note="Someone who belongs to several workspaces has one account in each.">
        {can(me.role, 'accounts.export') && list.total > 0 && (
          <DownloadButton prepare={prepareAccountExport} href={`/api/accounts/export${filters.size ? `?${filters}` : ''}`}>Download {filters.size ? 'these' : 'all'} {count(list.total)} (CSV)</DownloadButton>
        )}
      </PageHead>
      <Filters
        keep={keepSort(search)}
        filters={[
          { name: 'q', label: 'Name, email or ID', type: 'search', value: param(search, 'q') },
          { name: 'role', label: 'Role', value: param(search, 'role'), options: [{ value: '', label: 'Any role' }, ...ROLES.map((value) => ({ value, label: roleName(value) }))] },
          { name: 'plan', label: 'Plan', value: param(search, 'plan'), options: [{ value: '', label: 'Any plan' }, { value: 'free', label: 'Free' }, { value: 'plus', label: 'Plus' }, { value: 'pro', label: 'Pro' }] },
          { name: 'status', label: 'Status', value: param(search, 'status'), options: [{ value: '', label: 'Any status' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'invited', label: 'Invited' }] },
        ]}
      />
      {list.items.length ? (
        <Bulk key={pickable.map((a) => a.id).join()} people={pickable}>
        <div className="table-wrap">
          <table className="table">
            <thead><tr>{manage && <th><PickAll /></th>}{sort('name', 'Person')}{sort('workspace', 'Workspace')}<th>Role</th><th>Plan</th>{sort('credits', 'Credits', true)}<th>Status</th>{sort('seen', 'Last sign-in')}{sort('joined', 'Joined')}{manage && <th>Actions</th>}</tr></thead>
            <tbody>
              {list.items.map((a) => (
                <tr key={a.id}>
                  {manage && <td><Pick id={a.id} name={a.name} /></td>}
                  <td className="min-w-[14rem]"><Link href={`/accounts/${a.id}`} prefetch={false} className="link">{a.name}</Link> {a.platformRole && <Badge tone="brand">Admin team</Badge>}<p className="break-all text-ink-dim">{a.email}</p></td>
                  <td className="max-w-[14rem]"><Link href={`/workspaces/${a.workspaceId}`} prefetch={false} className="break-words hover:underline">{a.workspace}</Link></td>
                  <td className="whitespace-nowrap">{roleName(a.role)}</td>
                  <td className="capitalize">{a.plan ?? '—'}</td>
                  <td className="text-right tabular-nums">{count(a.credits)}</td>
                  <td><Status value={a.status} /></td>
                  <td className="whitespace-nowrap">{ago(a.lastLoginAt)}</td>
                  <td className="whitespace-nowrap">{dateOnly(a.createdAt)}</td>
                  {manage && <td>{a.id !== me.userId && <div className="flex gap-2">{a.status === 'active' && <AddCredits account={a} small />}<SuspendOrRestore account={a} small /></div>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </Bulk>
      ) : <Empty title="No accounts match">Try part of the name or email, or clear the filters.</Empty>}
      <Pages {...list} noun="account" search={search} path="/accounts" />
    </>
  );
}
