import Link from 'next/link';
import { ActionButton } from '@/components/actions';
import { Filters } from '@/components/filters';
import { keepSort, SortHead } from '@/components/sort';
import { Empty, PageHead, Pages, Status } from '@/components/ui';
import { count, dateOnly } from '@/lib/format';
import { can } from '@/lib/permissions';
import { createInstitution } from '@/server/actions';
import { secured } from '@/server/auth';
import { listWorkspaces, param, type Search } from '@/server/queries';

export const metadata = { title: 'Workspaces' };

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, list] = await secured('workspaces.read', () => listWorkspaces(search));
  const sort = (by: string, label: string, right?: boolean) => <SortHead path="/workspaces" search={search} by={by} usual="-created" right={right}>{label}</SortHead>;
  return (
    <>
      <PageHead title="Workspaces" note="Institutions and personal workspaces. Lesson content and private files are never shown here.">
        {can(me.role, 'workspaces.manage') && (
          <ActionButton
            label="Add institution" tone="primary" title="Add an institution" confirm="Create institution"
            text="This creates the institution and a link its first administrator uses to join."
            action={createInstitution}
            linkResult="Send this link to the institution’s administrator. It works once, for 7 days, and is shown only now."
            fields={[
              { name: 'name', label: 'Institution name', minLength: 2, maxLength: 120 },
              { name: 'email', label: 'Administrator’s email', type: 'email', maxLength: 254 },
            ]}
          />
        )}
      </PageHead>
      <Filters
        keep={keepSort(search)}
        filters={[
          { name: 'q', label: 'Name, address or ID', type: 'search', value: param(search, 'q') },
          { name: 'kind', label: 'Type', value: param(search, 'kind'), options: [{ value: '', label: 'All types' }, { value: 'organization', label: 'Institutions' }, { value: 'personal', label: 'Personal' }] },
          { name: 'status', label: 'Status', value: param(search, 'status'), options: [{ value: '', label: 'Any status' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }] },
        ]}
      />
      {list.items.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr>{sort('name', 'Workspace')}<th>Type</th><th>Status</th>{sort('members', 'Members', true)}{sort('lessons', 'Lessons', true)}{sort('created', 'Created')}</tr></thead>
            <tbody>
              {list.items.map((w) => (
                <tr key={w.id}>
                  <td className="max-w-xs"><Link href={`/workspaces/${w.id}`} prefetch={false} className="link break-words">{w.name}</Link></td>
                  <td>{w.kind === 'personal' ? 'Personal' : 'Institution'}</td>
                  <td><Status value={w.status} /></td>
                  <td className="text-right tabular-nums">{count(w.members)}</td>
                  <td className="text-right tabular-nums">{count(w.lessons)}</td>
                  <td className="whitespace-nowrap">{dateOnly(w.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No workspaces match">Try a shorter name or clear the filters.</Empty>
      )}
      <Pages {...list} noun="workspace" search={search} path="/workspaces" />
    </>
  );
}
