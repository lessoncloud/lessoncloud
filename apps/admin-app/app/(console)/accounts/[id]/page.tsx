import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, REASON } from '@/components/actions';
import { Badge, Facts, PageHead, Section, Status, roleName } from '@/components/ui';
import { device } from '@/lib/device';
import { actionLabel, ago, count, dateOnly } from '@/lib/format';
import { ROLE_LABEL, type PlatformRole } from '@/lib/permissions';
import { changePlan, changeMemberRole, grantAccess, restoreAccount, signOutAccount, suspendAccount } from '@/server/actions';
import { secured } from '@/server/auth';
import { getAccount } from '@/server/queries';

export const metadata = { title: 'Account' };
const ROLES = ['TenantAdmin', 'Creator', 'Learner', 'Assessor', 'Viewer', 'Developer'];

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, a] = await secured('accounts.read', () => getAccount(id));
  if (!a) notFound();
  const self = a.id === me.userId;
  return (
    <>
      <PageHead
        title={a.name} back={{ href: '/accounts', label: 'Accounts' }}
        note={<span className="flex flex-wrap items-center gap-2"><Status value={a.status} />{a.platformRole && <Badge tone="brand">{ROLE_LABEL[a.platformRole as PlatformRole] ?? a.platformRole}</Badge>}<span className="break-all">{a.email}</span></span>}
      >
        {a.workspaceKind === 'organization' && (
          <ActionButton
            label="Change role" title={`Change ${a.name}’s role`} confirm="Change role" action={changeMemberRole} input={{ id }}
            text={`This changes what they can do in ${a.workspace}. They’ll need to sign in again.`}
            fields={[{ name: 'role', label: 'New role', type: 'select', options: ROLES.filter((r) => r !== a.role).map((value) => ({ value, label: roleName(value) })) }, REASON]}
          />
        )}
        {!self && a.plan && a.status === 'active' && (
          <ActionButton label="Change plan" title={`Change ${a.name}’s plan`} confirm="Change plan"
            action={changePlan} input={{ id }}
            text={`Current plan is ${a.plan}. Confirm billing separately. Access continues until changed. Leaving Pro pauses their teaching team.`}
            fields={[{ name: 'plan', label: 'Monthly plan', type: 'select', options:
              ['free','plus','pro'].filter(value => value !== a.plan).map(value => ({value, label:value})) }, REASON]} />
        )}
        {a.sessions.length > 0 && (
          <ActionButton label="Sign out everywhere" title={`Sign ${a.name} out everywhere?`} confirm="Sign out" action={signOutAccount} input={{ id }} text="Use this if a device was lost or someone else may be using the account. Pages already open stop working within 15 minutes." />
        )}
        {!self && a.status === 'active' && !a.platformRole && (
          <ActionButton label="Suspend" tone="danger" title={`Suspend ${a.name}?`} confirm="Suspend account" action={suspendAccount} input={{ id }} fields={[REASON]} text={`They’re signed out now and can’t use ${a.workspace}. Their lessons and files are kept. Other accounts with the same email aren’t affected.`} />
        )}
        {a.status === 'suspended' && (
          <ActionButton label="Restore" tone="primary" title={`Restore ${a.name}?`} confirm="Restore account" action={restoreAccount} input={{ id }} fields={[REASON]} text="They can sign in again straight away." />
        )}
      </PageHead>
      <div className="grid gap-5">
        <Section title="Details">
          <Facts
            items={[
              ['Workspace', <span key="w" className="flex flex-wrap items-center gap-2"><Link className="link" href={`/workspaces/${a.workspaceId}`}>{a.workspace}</Link>{a.workspaceStatus === 'suspended' && <Badge tone="bad">Workspace suspended</Badge>}</span>],
              ['Role', roleName(a.role)],
              ['Plan', a.plan ?? 'Unassigned'],
              ['Signs in with', [a.hasGoogle && 'Google', a.hasPassword && 'Password'].filter(Boolean).join(' and ') || 'Nothing set up'],
              ['Joined', dateOnly(a.createdAt)],
              ['Last sign-in', ago(a.lastLoginAt)],
              ['Lessons', count(a.usage.lessons)],
              ['Private files', count(a.usage.files)],
              ['AI requests, last 30 days', count(a.usage.tasks)],
              ['ID', <code key="id" className="select-all text-xs font-normal">{a.id}</code>],
            ]}
          />
        </Section>
        {a.others.length > 0 && (
          <Section title="Other accounts with this email">
            <ul className="-my-2 divide-y divide-line">
              {a.others.map((o) => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><Link className="link" href={`/accounts/${o.id}`}>{o.workspace}</Link><span className="flex items-center gap-2">{roleName(o.role)} <Status value={o.status} /></span></li>)}
            </ul>
          </Section>
        )}
        <Section title="Signed-in devices">
          {a.sessions.length ? (
            <ul className="-my-2 divide-y divide-line">
              {a.sessions.map((s) => <li key={s.id} className="flex flex-wrap justify-between gap-x-4 py-2.5"><span>{device(s.agent)}{s.ip && <span className="text-ink-dim"> · {s.ip}</span>}</span><span className="text-ink-dim">Active {ago(s.lastUsedAt ?? s.createdAt)}</span></li>)}
            </ul>
          ) : <p className="text-ink-dim">Not signed in anywhere.</p>}
        </Section>
        <Section title="Recent activity">
          {a.activity.length ? (
            <ul className="-my-2 divide-y divide-line">
              {a.activity.map((e) => <li key={e.id} className="flex flex-wrap justify-between gap-x-4 py-2.5"><span>{actionLabel(e.action)}</span><time dateTime={e.createdAt} className="text-ink-dim">{ago(e.createdAt)}</time></li>)}
            </ul>
          ) : <p className="text-ink-dim">No activity recorded.</p>}
        </Section>
        {!self && !a.platformRole && a.status === 'active' && a.workspaceStatus === 'active' && (
          <Section title="Admin portal access">
            <p className="mb-3 max-w-2xl text-ink-dim">Lets this person into this portal. It’s separate from their workspace role and needs its own passkey or authenticator.</p>
            <ActionButton
              label="Give admin access" title={`Give ${a.name} admin access?`} confirm="Give access" action={grantAccess} input={{ id }}
              text="Administrators can do everything here, including managing other administrators. Moderators handle public lessons, feedback and AI jobs."
              fields={[{ name: 'role', label: 'Access', type: 'select', options: [{ value: 'PlatformModerator', label: 'Moderator' }, { value: 'PlatformAdmin', label: 'Administrator' }] }]}
            />
          </Section>
        )}
        {a.platformRole && !self && <p><Link className="link" href="/team">Manage their admin access</Link></p>}
      </div>
    </>
  );
}
