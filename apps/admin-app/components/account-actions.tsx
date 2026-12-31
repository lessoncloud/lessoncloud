import { ActionButton, REASON } from '@/components/actions';
import { count } from '@/lib/format';
import { addCredits, removeCredits, restoreAccount, suspendAccount } from '@/server/actions';

interface Account {
  id: string;
  name: string;
  status: string;
  workspace: string;
  credits: number;
  platformRole: string | null;
}
const AMOUNT = { name: 'amount', label: 'Credits', type: 'number' as const, max: 1_000_000 };

export function AddCredits({ account: a, small }: { account: Account; small?: boolean }) {
  return (
    <ActionButton
      small={small} label="Add credits" name={`Add credits to ${a.name}`} title={`Add credits to ${a.name}`} confirm="Add credits" tone={small ? 'plain' : 'primary'}
      action={addCredits} input={{ id: a.id }}
      text={`They have ${count(a.credits)} credits now. Added credits stay until used, on top of the monthly plan. A lesson uses about 1,500.`}
      fields={[
        { ...AMOUNT, hint: 'More than 100,000 for one person in a day waits for another administrator’s approval.' },
        REASON,
        { name: 'note', label: 'Message to them (optional)', type: 'textarea', maxLength: 300, optional: true, hint: 'Shown in their notification and email.' },
      ]}
    />
  );
}

export function RemoveCredits({ account: a }: { account: Account }) {
  return (
    <ActionButton
      label="Remove credits" title={`Remove credits from ${a.name}`} confirm="Remove credits" tone="danger" disabled={a.credits === 0}
      action={removeCredits} input={{ id: a.id }}
      text={`They have ${count(a.credits)} credits now. The balance never goes below zero, and they aren’t notified.`}
      fields={[AMOUNT, REASON]}
    />
  );
}

export function SuspendOrRestore({ account: a, small }: { account: Account; small?: boolean }) {
  if (a.status === 'suspended')
    return (
      <ActionButton small={small} label="Restore" name={`Restore ${a.name}`} tone="primary" title={`Restore ${a.name}?`} confirm="Restore account" action={restoreAccount} input={{ id: a.id }} fields={[REASON]} text="They can sign in again straight away." />
    );
  if (a.status !== 'active' || a.platformRole) return null;
  return (
    <ActionButton small={small} label="Suspend" name={`Suspend ${a.name}`} tone="danger" title={`Suspend ${a.name}?`} confirm="Suspend account" action={suspendAccount} input={{ id: a.id }} fields={[REASON]} text={`They’re signed out now and can’t use ${a.workspace}. Their lessons and files are kept. Other accounts with the same email aren’t affected.`} />
  );
}
