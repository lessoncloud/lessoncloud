import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AddCredits, RemoveCredits, SuspendOrRestore } from '@/components/account-actions';
import { ActionButton, REASON } from '@/components/actions';
import { ConsentStatus, RecordConsent, WithdrawConsent } from '@/components/consent';
import { ChangePlan, planLabel, RenewPlan } from '@/components/plan-actions';
import { PrivacyRequestButton } from '@/components/privacy-request';
import { Badge, Facts, PageHead, Section, Status, roleName } from '@/components/ui';
import { device } from '@/lib/device';
import { actionLabel, ago, count, dateOnly, dateTime } from '@/lib/format';
import { can, PLATFORM_ROLES, ROLE_ABOUT, ROLE_LABEL, type PlatformRole } from '@/lib/permissions';
import { changeMemberRole, grantAccess, messageAccount, signOutAccount } from '@/server/actions';
import { accountActivity } from '@/server/activity';
import { recordView } from '@/server/audit';
import { secured } from '@/server/auth';
import { consentOf } from '@/server/consents';
import { getAccount } from '@/server/queries';

export const metadata = { title: 'Account' };
const ROLES = ['TenantAdmin', 'Creator', 'Learner', 'Assessor', 'Viewer', 'Developer'];

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, a] = await secured('accounts.read', () => getAccount(id));
  if (!a) notFound();
  recordView(me, 'platform.user.viewed', a.id);
  const self = a.id === me.userId;
  const manage = can(me.role, 'accounts.manage');
  const access = can(me.role, 'team.manage');
  const plans = can(me.role, 'plans.manage');
  const timeline = can(me.role, 'analytics.read') && !a.erased && !a.platformRole ? await accountActivity(a.id) : [];
  const consent = can(me.role, 'privacy.manage') ? await consentOf(a.id) : null;
  return (
    <>
      <PageHead
        title={a.name} back={{ href: '/accounts', label: 'Accounts' }}
        note={<span className="flex flex-wrap items-center gap-2"><Status value={a.status} />{a.platformRole && <Badge tone="brand">{ROLE_LABEL[a.platformRole as PlatformRole] ?? a.platformRole}</Badge>}<span className="break-all">{a.email}</span></span>}
      >
        {manage && a.workspaceKind === 'organization' && (
          <ActionButton
            label="Change role" title={`Change ${a.name}’s role`} confirm="Change role" action={changeMemberRole} input={{ id }}
            text={`This changes what they can do in ${a.workspace}. They’ll need to sign in again.`}
            fields={[{ name: 'role', label: 'New role', type: 'select', options: ROLES.filter((r) => r !== a.role).map((value) => ({ value, label: roleName(value) })) }, REASON]}
          />
        )}
        {plans && !self && a.plan && a.status === 'active' && <ChangePlan person={{ id, name: a.name, plan: a.plan, endsAt: a.planEndsAt }} />}
        {plans && !self && a.plan && a.plan !== 'free' && a.status === 'active' && <RenewPlan person={{ id, name: a.name, plan: a.plan, endsAt: a.planEndsAt }} />}
        {manage && a.status === 'active' && (
          <ActionButton label="Message" title={`Message ${a.name}`} confirm="Send message" action={messageAccount} input={{ id }}
            text="Goes to their LessonCloud notifications and their email."
            fields={[{ name: 'title', label: 'Title', minLength: 3, maxLength: 120 }, { name: 'body', label: 'Message', type: 'textarea', minLength: 5, maxLength: 1000 }]} />
        )}
        {a.sessions.length > 0 && (access || !a.platformRole) && (
          <ActionButton label="Sign out everywhere" title={`Sign ${a.name} out everywhere?`} confirm="Sign out" action={signOutAccount} input={{ id }} text="Use this if a device was lost or someone else may be using the account. Pages already open stop working within 15 minutes." />
        )}
        {can(me.role, 'privacy.manage') && !self && !a.erased && <PrivacyRequestButton email={a.email} />}
        {manage && !self && !a.erased && <SuspendOrRestore account={a} />}
      </PageHead>
      <div className="grid gap-5">
        <Section title="Details">
          <Facts
            items={[
              ['Workspace', <span key="w" className="flex flex-wrap items-center gap-2"><Link className="link" href={`/workspaces/${a.workspaceId}`}>{a.workspace}</Link>{a.workspaceStatus === 'suspended' && <Badge tone="bad">Workspace suspended</Badge>}</span>],
              ['Role', roleName(a.role)],
              ['Plan', a.plan ? `${planLabel(a.plan)}${a.planEndsAt ? `, until ${dateOnly(a.planEndsAt)}` : ''}` : 'Unassigned'],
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
        <Section title="Credits" aside={manage && !self && a.status === 'active' && <div className="flex flex-wrap gap-2"><AddCredits account={a} /><RemoveCredits account={a} /></div>}>
          <p className="mb-4"><strong className="text-2xl tabular-nums">{count(a.credits)}</strong> <span className="text-ink-dim">available · {count(a.creditsUsed)} used in the last 30 days</span></p>
          {manage && self && <p className="mb-4 text-ink-dim">Another administrator must change your own credits.</p>}
          {a.ledger.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>What</th><th className="text-right">Change</th><th className="text-right">Balance</th><th>When</th></tr></thead>
                <tbody>
                  {a.ledger.map((c) => (
                    <tr key={c.id}>
                      <td>{c.label}{c.actor && ` · ${c.actor}`}{c.reason && <p className="break-words text-ink-dim">{c.reason}</p>}</td>
                      <td className={`whitespace-nowrap text-right tabular-nums ${c.delta < 0 ? '' : 'text-good'}`}>{c.delta > 0 && '+'}{count(c.delta)}</td>
                      <td className="text-right tabular-nums">{count(c.balance)}</td>
                      <td className="whitespace-nowrap text-ink-dim"><time dateTime={c.at} title={dateTime(c.at)}>{ago(c.at)}</time></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-ink-dim">No credit history yet.</p>}
        </Section>
        {consent && (
          <Section title="Consent of a parent or guardian" aside={!self && !a.erased && <div className="flex flex-wrap gap-2">{consent.status !== 'given' && <RecordConsent id={id} name={a.name} />}{consent.status === 'given' && <WithdrawConsent id={id} name={a.name} />}</div>}>
            {consent.status === 'none' ? (
              <p className="text-ink-dim">No record. This student joined before LessonCloud asked for an age.</p>
            ) : (
              <Facts
                items={[
                  ['Status', <ConsentStatus key="s" value={consent.status} />],
                  ['Given by', consent.by],
                  ['Email', consent.email ?? 'Not recorded'],
                  ['Asked', dateOnly(consent.requestedAt)],
                  ['Answered', consent.decidedAt ? dateOnly(consent.decidedAt) : 'Not yet'],
                  ['Terms version', consent.termsVersion ?? 'Not recorded'],
                  ...(consent.note ? ([['How it was checked', consent.note]] as [string, string][]) : []),
                ]}
              />
            )}
          </Section>
        )}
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
        {!!timeline.length && (
          <Section title="Product activity">
            <p className="mb-2 text-xs text-ink-dim">Up to 40 recent events over 90 days. Includes service records and optional browser activity.</p>
            <ol className="divide-y divide-line">
              {timeline.map((event, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{event.name}</span>
                  <time className="text-sm text-ink-dim" dateTime={event.at}>{dateTime(event.at)}</time>
                </li>
              ))}
            </ol>
          </Section>
        )}
        <Section title="Recent activity">
          {a.activity.length ? (
            <ul className="-my-2 divide-y divide-line">
              {a.activity.map((e) => <li key={e.id} className="flex flex-wrap justify-between gap-x-4 py-2.5"><span>{actionLabel(e.action)}</span><time dateTime={e.createdAt} className="text-ink-dim">{ago(e.createdAt)}</time></li>)}
            </ul>
          ) : <p className="text-ink-dim">No activity recorded.</p>}
        </Section>
        {access && !self && !a.platformRole && a.status === 'active' && a.workspaceStatus === 'active' && (
          <Section title="Admin portal access">
            <p className="mb-3 max-w-2xl text-ink-dim">Lets this person into this portal. It’s separate from their workspace role and needs its own passkey or authenticator.</p>
            <ActionButton
              label="Give admin access" title={`Give ${a.name} admin access?`} confirm="Give access" action={grantAccess} input={{ id }}
              text={PLATFORM_ROLES.map((r) => `${ROLE_LABEL[r]}: ${ROLE_ABOUT[r]}.`).join(' ')}
              fields={[{ name: 'role', label: 'Access', type: 'select', options: [...PLATFORM_ROLES].reverse().map((value) => ({ value, label: ROLE_LABEL[value] })) }]}
            />
          </Section>
        )}
        {access && a.platformRole && !self && <p><Link className="link" href="/team">Manage their admin access</Link></p>}
      </div>
    </>
  );
}
