import Link from 'next/link';
import { Filters } from '@/components/filters';
import { Badge, Empty, PageHead, Pages, Status, roleName } from '@/components/ui';
import { ago, dateOnly } from '@/lib/format';
import { secured } from '@/server/auth';
import { listAccounts, param, type Search } from '@/server/queries';

export const metadata = { title: 'Accounts' };
const ROLES = ['TenantAdmin', 'Creator', 'Learner', 'Assessor', 'Viewer', 'Developer', 'SuperAdmin'];

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [, list] = await secured('accounts.read', () => listAccounts(search));
  return (
    <>
      <PageHead title="Accounts" note="Someone who belongs to several workspaces has one account in each." />
      <Filters
        filters={[
          { name: 'q', label: 'Name, email or ID', type: 'search', value: param(search, 'q') },
          { name: 'role', label: 'Role', value: param(search, 'role'), options: [{ value: '', label: 'Any role' }, ...ROLES.map((value) => ({ value, label: roleName(value) }))] },
          { name: 'status', label: 'Status', value: param(search, 'status'), options: [{ value: '', label: 'Any status' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'invited', label: 'Invited' }] },
        ]}
      />
      {list.items.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Person</th><th>Workspace</th><th>Role</th><th>Status</th><th>Last sign-in</th><th>Joined</th></tr></thead>
            <tbody>
              {list.items.map((a) => (
                <tr key={a.id}>
                  <td><Link href={`/accounts/${a.id}`} prefetch={false} className="link">{a.name}</Link> {a.platformRole && <Badge tone="brand">Admin team</Badge>}<p className="break-all text-ink-dim">{a.email}</p></td>
                  <td className="max-w-[14rem]"><Link href={`/workspaces/${a.workspaceId}`} prefetch={false} className="break-words hover:underline">{a.workspace}</Link></td>
                  <td className="whitespace-nowrap">{roleName(a.role)}</td>
                  <td><Status value={a.status} /></td>
                  <td className="whitespace-nowrap">{ago(a.lastLoginAt)}</td>
                  <td className="whitespace-nowrap">{dateOnly(a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No accounts match">Try part of the name or email, or clear the filters.</Empty>}
      <Pages {...list} noun="account" search={search} path="/accounts" />
    </>
  );
}
