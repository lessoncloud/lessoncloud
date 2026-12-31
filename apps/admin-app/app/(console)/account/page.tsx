import { ActionButton } from '@/components/actions';
import { AddPasskey } from '@/components/add-passkey';
import { QuickAction } from '@/components/quick-action';
import { NewRecoveryCodes } from '@/components/new-recovery-codes';
import { Badge, Facts, Notice, PageHead, Section } from '@/components/ui';
import { device } from '@/lib/device';
import { actionLabel, ago, count, dateTime } from '@/lib/format';
import { ROLE_LABEL } from '@/lib/permissions';
import { endOtherSessions, removePasskey } from '@/server/actions';
import { requireSession } from '@/server/auth';
import { myPasskeys } from '@/server/passkeys';
import { myAccess } from '@/server/queries';

export const metadata = { title: 'My access' };
const text = (value: unknown) => (typeof value === 'string' ? value : null);

export default async function Page() {
  const me = await requireSession();
  const [data, passkeys] = await Promise.all([myAccess(me.userId), myPasskeys(me.userId)]);
  return (
    <>
      <PageHead title="My access" />
      <div className="grid gap-5">
        <Section title="You">
          <Facts items={[['Name', me.name], ['Email', me.email], ['Access', ROLE_LABEL[me.role]]]} />
        </Section>
        {!passkeys && <Section title="Passkeys"><Notice>Passkeys are off because their database table is missing or out of date. Run database migrations 02 and 14 to switch them on.</Notice></Section>}
        {passkeys && (
          <Section title="Passkeys" aside={<AddPasskey />}>
            <p className="text-ink-dim">Sign in with your fingerprint, face, device PIN or a security key instead of a password and code. Add one on each device you use. A passkey works only at the portal address where you added it.</p>
            {passkeys.length > 0 && (
              <ul className="-mb-2 mt-3 divide-y divide-line border-t border-line">
                {passkeys.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-semibold">{p.name}{p.synced && <Badge>Synced</Badge>}</p>
                      <p className="text-xs text-ink-dim">Added {ago(p.createdAt).toLowerCase()} · {p.lastUsedAt ? `Last used ${ago(p.lastUsedAt).toLowerCase()}` : 'Not used yet'}</p>
                    </div>
                    <ActionButton label="Remove" tone="danger" title="Remove this passkey?" confirm="Remove passkey" action={removePasskey} input={{ id: p.id }} text="It stops working here, and your other open sessions are ended. You can also delete it from your device or password manager." />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
        <Section title="Recovery codes">
          {data.recoveryCodes < 3 && <div className="mb-3"><Notice>You’re running low. Create new codes before you need them.</Notice></div>}
          <p className="mb-3 text-ink-dim">{count(data.recoveryCodes)} of 10 left. Each one signs you in once without your passkey or authenticator.</p>
          <NewRecoveryCodes />
        </Section>
        <Section title="Open sessions" aside={data.sessions.length > 1 && <QuickAction action={endOtherSessions}>End other sessions</QuickAction>}>
          <ul className="-my-2 divide-y divide-line">
            {data.sessions.map((s) => (
              <li key={s.tokenHash} className="flex flex-wrap items-center justify-between gap-x-4 py-2.5">
                <span className="flex flex-wrap items-center gap-2">{device(text(s.details.agent))}{text(s.details.ip) && <span className="text-ink-dim">{text(s.details.ip)}</span>}{s.tokenHash === me.tokenHash && <Badge tone="good">This one</Badge>}</span>
                <span className="text-ink-dim">Started {ago(s.createdAt).toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Recent sign-ins">
          <p className="mb-3 text-ink-dim">If you don’t recognise one, end your other sessions, change your LessonCloud password and tell another administrator.</p>
          <ul className="-mb-2 divide-y divide-line border-t border-line">
            {data.signins.map((s) => <li key={s.id} className="flex flex-wrap justify-between gap-x-4 py-2.5"><span className={s.action.endsWith('failed') ? 'font-semibold text-bad' : ''}>{actionLabel(s.action)}{text(s.details.ip) && ` · ${text(s.details.ip)}`}</span><time dateTime={s.createdAt} className="text-ink-dim">{dateTime(s.createdAt)}</time></li>)}
          </ul>
        </Section>
      </div>
    </>
  );
}
