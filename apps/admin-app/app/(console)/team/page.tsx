import Link from 'next/link';
import { ActionButton, REASON } from '@/components/actions';
import { Badge, PageHead, Status } from '@/components/ui';
import { ago, plural } from '@/lib/format';
import { PLATFORM_ROLES, ROLE_ABOUT, ROLE_LABEL, type PlatformRole } from '@/lib/permissions';
import { endAdminSessions, grantAccess, resetAuthenticator, revokeAccess } from '@/server/actions';
import { lastAccessReview, REVIEW_DAYS, teamFingerprint, UNUSED_DAYS } from '@/server/audit';
import { reviewAccess } from '@/server/audit-actions';
import { secured } from '@/server/auth';
import { team } from '@/server/queries';

export const metadata = { title: 'Admin team' };

const unused = (p: { enrolled: boolean; lastSeen: string | null; grantedAt: string }) =>
  p.enrolled && Date.now() - Date.parse(p.lastSeen ?? p.grantedAt) > UNUSED_DAYS * 864e5;

export default async function Page() {
  const [me, [people, review]] = await secured('team.manage', () => Promise.all([team(), lastAccessReview()]));
  return (
    <>
      <PageHead title="Admin team" note="People who can open this portal. To add someone, open their account and choose “Give admin access”.">
        <ActionButton
          label="Record a review" title="Record an access review" confirm="Record review" action={reviewAccess} input={{ seen: teamFingerprint(people) }}
          text={`Confirm that everyone on this list still needs access, with the right role: ${people.map((p) => `${p.name} (${ROLE_LABEL[p.role as PlatformRole] ?? p.role})`).join(', ')}. Remove or change anyone who doesn’t before you confirm.`}
        />
        <Link href="/accounts" className="btn btn-primary">Find an account</Link>
      </PageHead>
      <p className={review.due ? 'mb-4 font-semibold text-bad' : 'mb-4 text-ink-dim'}>
        {review.at ? `Access last reviewed ${ago(review.at).toLowerCase()} by ${review.by ?? 'Unknown'}.` : 'Access has not been reviewed yet.'}
        {` Review it every ${REVIEW_DAYS} days.`}
      </p>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {people.map((p) => {
          const others = [...PLATFORM_ROLES].reverse().filter((r) => r !== p.role);
          return (
            <li key={p.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0 flex-1 basis-72">
                <p className="flex flex-wrap items-center gap-2">
                  <Link href={`/accounts/${p.id}`} className="link text-base">{p.name}</Link>
                  <Badge tone="brand">{ROLE_LABEL[p.role as PlatformRole] ?? p.role}</Badge>
                  {p.id === me.userId && <Badge>You</Badge>}
                  {p.status !== 'active' && <Status value={p.status} />}
                  {unused(p) && <Badge tone="warn">Not used for {UNUSED_DAYS} days</Badge>}
                  {!p.enrolled && <Badge tone={p.setupExpired ? 'bad' : 'warn'}>{p.setupExpired ? 'Setup ran out' : 'Setup not finished'}</Badge>}
                </p>
                <p className="break-all text-ink-dim">{p.email}</p>
                <p className="mt-1 text-xs text-ink-dim">
                  {p.enrolled ? `Last sign-in: ${ago(p.lastSeen).toLowerCase()} · ${plural(p.sessions, 'open session')} · ${plural(p.recoveryCodes, 'recovery code')} left` : 'Can’t sign in until they finish setup.'}
                </p>
              </div>
              {p.id === me.userId ? <Link href="/account" className="btn btn-plain">My access</Link> : (
                <div className="flex flex-wrap gap-2">
                  {!p.enrolled && <ActionButton label="Renew" title={`Renew ${p.name}’s access?`} confirm="Renew" action={grantAccess} input={{ id: p.id, role: p.role }} text="They get another 72 hours to sign in and finish setup." />}
                  {p.enrolled && <ActionButton label="Change role" title={`Change ${p.name}’s role`} confirm="Change role" action={grantAccess} input={{ id: p.id }} fields={[{ name: 'role', label: 'New role', type: 'select', options: others.map((value) => ({ value, label: ROLE_LABEL[value] })) }]} text={`${others.map((r) => `${ROLE_LABEL[r]}: ${ROLE_ABOUT[r]}.`).join(' ')} They’ll need to sign in here again.`} />}
                  {p.enrolled && <ActionButton label="Reset authenticator" title={`Reset ${p.name}’s authenticator?`} confirm="Reset" action={resetAuthenticator} input={{ id: p.id }} fields={[REASON]} text="Do this only after confirming who they are, by phone or in person. Their authenticator app, passkeys and recovery codes stop working, they’re signed out, and they set up again at their next sign-in." />}
                  {p.sessions > 0 && <ActionButton label="End sessions" title={`End ${p.name}’s admin sessions?`} confirm="End sessions" action={endAdminSessions} input={{ id: p.id }} text="They’re signed out of this portal and can sign in again." />}
                  <ActionButton label="Remove" tone="danger" title={`Remove ${p.name}’s admin access?`} confirm="Remove access" action={revokeAccess} input={{ id: p.id }} fields={[REASON]} text="They’re signed out of this portal straight away. Their LessonCloud account isn’t affected." />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
