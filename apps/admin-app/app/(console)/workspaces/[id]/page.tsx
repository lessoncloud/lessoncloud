import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, REASON } from '@/components/actions';
import { Badge, Facts, Notice, PageHead, Section, Status, roleName } from '@/components/ui';
import { actionLabel, ago, count, dateOnly, dateTime } from '@/lib/format';
import { can } from '@/lib/permissions';
import { inviteMember, restoreWorkspace, suspendWorkspace } from '@/server/actions';
import { recordView } from '@/server/audit';
import { secured } from '@/server/auth';
import { getWorkspace } from '@/server/queries';

export const metadata = { title: 'Workspace' };
const INVITE_ROLES = ['TenantAdmin', 'Creator', 'Learner', 'Assessor', 'Viewer', 'Developer'];

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, w] = await secured('workspaces.read', () => getWorkspace(id));
  if (!w) notFound();
  recordView(me, 'platform.workspace.viewed', id);
  const manage = can(me.role, 'workspaces.manage');
  const people = can(me.role, 'accounts.read');
  const institution = w.kind !== 'personal';
  return (
    <>
      <PageHead title={w.name} back={{ href: '/workspaces', label: 'Workspaces' }} note={<span className="flex items-center gap-2"><Status value={w.status} /> {institution ? 'Institution' : 'Personal workspace'}</span>}>
        {manage && institution && w.status === 'active' && (
          <ActionButton
            label="Invite someone" title={`Invite someone to ${w.name}`} confirm="Create invitation" action={inviteMember} input={{ id }}
            text="You’ll get a link to send them. A new invitation replaces an earlier one to the same email."
            linkResult="Send this link to the person you invited. It works once, for 7 days, and is shown only now."
            fields={[
              { name: 'email', label: 'Email', type: 'email', maxLength: 254 },
              { name: 'role', label: 'Role', type: 'select', options: INVITE_ROLES.map((value) => ({ value, label: roleName(value) })) },
            ]}
          />
        )}
        {manage && w.id !== me.tenantId && (w.status === 'active' ? (
          <ActionButton
            label="Suspend" tone="danger" title={`Suspend ${w.name}?`} confirm="Suspend workspace" action={suspendWorkspace} input={{ id }} fields={[REASON]}
            text="Everyone in this workspace is signed out and can’t get back in. Nothing is deleted, and you can restore it at any time."
          />
        ) : (
          <ActionButton label="Restore" tone="primary" title={`Restore ${w.name}?`} confirm="Restore workspace" action={restoreWorkspace} input={{ id }} fields={[REASON]} text="Its members can sign in again straight away." />
        ))}
      </PageHead>
      <div className="grid gap-5">
        {w.suspendedAt && <Notice tone="bad">Suspended on {dateTime(w.suspendedAt)}. {w.suspendedReason && `Reason: ${w.suspendedReason}`}</Notice>}
        <Section title="Details">
          <Facts
            items={[
              ['Created', dateOnly(w.createdAt)],
              ['Address', w.slug],
              ['Members', count(w.usage.members)],
              ['Lessons', `${count(w.usage.lessons)} (${count(w.usage.publicLessons)} public)`],
              ['Private files', count(w.usage.files)],
              ['AI jobs, last 30 days', can(me.role, 'jobs.read') ? <Link key="jobs" className="link" href={`/jobs?workspace=${id}`}>{count(w.usage.jobs)}</Link> : count(w.usage.jobs)],
              ['ID', <code key="id" className="select-all text-xs font-normal">{w.id}</code>],
            ]}
          />
        </Section>
        {people && (
          <Section title="Members">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Person</th><th>Role</th><th>Status</th><th>Last sign-in</th></tr></thead>
                <tbody>
                  {w.members.map((m) => (
                    <tr key={m.id}>
                      <td><Link href={`/accounts/${m.id}`} prefetch={false} className="link">{m.name}</Link><p className="break-all text-ink-dim">{m.email}</p></td>
                      <td>{roleName(m.role)}</td>
                      <td><Status value={m.status} /></td>
                      <td className="whitespace-nowrap">{ago(m.lastLoginAt)}</td>
                    </tr>
                  ))}
                  {!w.members.length && <tr><td colSpan={4} className="text-ink-dim">Nobody has joined yet.</td></tr>}
                </tbody>
              </table>
            </div>
            {w.usage.members > w.members.length && <p className="mt-3 text-ink-dim">Showing the first {count(w.members.length)} of {count(w.usage.members)}. Use Accounts to find someone else.</p>}
          </Section>
        )}
        {people && w.invites.length > 0 && (
          <Section title="Open invitations">
            <ul className="-my-2 divide-y divide-line">
              {w.invites.map((invite) => (
                <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="break-all">{invite.email} · {roleName(invite.role)}</span>
                  {invite.expired ? <Badge tone="bad">Expired</Badge> : <span className="text-ink-dim">Until {dateOnly(invite.expiresAt)}</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {can(me.role, 'audit.read') && (
          <Section title="Recent activity" aside={<Link className="link" href={`/audit?source=workspaces&workspace=${id}`}>See all</Link>}>
            {w.activity.length ? (
              <ul className="-my-2 divide-y divide-line">
                {w.activity.map((a) => (
                  <li key={a.id} className="flex flex-wrap justify-between gap-x-4 py-2.5"><span>{actionLabel(a.action)} · {a.actor ?? 'System'}</span><time dateTime={a.createdAt} className="text-ink-dim">{ago(a.createdAt)}</time></li>
                ))}
              </ul>
            ) : <p className="text-ink-dim">No activity recorded.</p>}
          </Section>
        )}
      </div>
    </>
  );
}
