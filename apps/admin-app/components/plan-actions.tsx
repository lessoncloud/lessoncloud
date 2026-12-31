import { ActionButton, REASON, type Field } from '@/components/actions';
import { dateOnly } from '@/lib/format';
import { changePlan, closePlanRequest, renewPlan } from '@/server/plan-actions';

const PLANS = [{ value: 'free', label: 'Free' }, { value: 'plus', label: 'Plus' }, { value: 'pro', label: 'Pro' }];
export const planLabel = (code: string) => PLANS.find((p) => p.value === code)?.label ?? code;
const LENGTH = [{ value: '1', label: '1 month' }, { value: '3', label: '3 months' }, { value: '6', label: '6 months' }, { value: '12', label: '12 months' }, { value: 'none', label: 'No end date' }];
const AT_END = 'A week before it ends they’re reminded, and at the end they move to Free. They’re notified now.';

interface Person { id: string; name: string; plan: string; endsAt: string | null }

/** `to` fixes the plan, for answering a request. */
export function ChangePlan({ person: p, to }: { person: Person; to?: string }) {
  const fields: Field[] = [
    ...(to ? [] : [{ name: 'plan', label: 'New plan', type: 'select' as const, options: PLANS.filter((x) => x.value !== p.plan) }]),
    { name: 'months', label: 'How long', type: 'select', options: LENGTH, hint: to ? undefined : 'Doesn’t apply to Free.' },
    REASON,
  ];
  return (
    <ActionButton
      label={to ? `Activate ${planLabel(to)}` : 'Change plan'} name={to ? `Activate ${planLabel(to)} for ${p.name}` : undefined} tone={to ? 'primary' : 'plain'}
      title={to ? `Activate ${planLabel(to)} for ${p.name}` : `Change ${p.name}’s plan`} confirm={to ? 'Activate' : 'Change plan'}
      action={changePlan} input={to ? { id: p.id, plan: to } : { id: p.id }} fields={fields}
      text={`They’re on ${planLabel(p.plan)} now. Agree payment first: nothing is charged here. The new plan starts today. ${AT_END}${p.plan === 'pro' ? ' Leaving Pro pauses their teaching team.' : ''}`}
    />
  );
}

export function RenewPlan({ person: p, asked }: { person: Person; asked?: boolean }) {
  return (
    <ActionButton
      label={p.endsAt || asked ? 'Renew' : 'Set end date'} name={`${p.endsAt || asked ? 'Renew' : 'Set an end date for'} ${p.name}’s plan`} tone={asked ? 'primary' : 'plain'}
      title={p.endsAt ? `Renew ${p.name}’s ${planLabel(p.plan)} plan` : `Set when ${p.name}’s ${planLabel(p.plan)} plan ends`} confirm={p.endsAt ? 'Renew' : 'Set end date'}
      action={renewPlan} input={{ id: p.id }}
      fields={[{ name: 'months', label: p.endsAt ? 'Add' : 'Ends in', type: 'select', options: p.endsAt ? LENGTH : LENGTH.filter((x) => x.value !== 'none') }, REASON]}
      text={`${p.endsAt ? `It ends on ${dateOnly(p.endsAt)}. The time you add starts from there.` : 'It has no end date now.'} Agree payment first: nothing is charged here. ${AT_END}`}
    />
  );
}

export function ClosePlanRequest({ person: p }: { person: { id: string; name: string } }) {
  return (
    <ActionButton
      label="Close request" name={`Close ${p.name}’s request`} title={`Close ${p.name}’s request?`} confirm="Close request" action={closePlanRequest} input={{ id: p.id }}
      text="Their plan stays as it is, and they can ask again."
      fields={[REASON, { name: 'note', label: 'Message to them (optional)', type: 'textarea', maxLength: 500, optional: true, hint: 'Sent as a notification and an email. Leave it empty to close quietly.' }]}
    />
  );
}
