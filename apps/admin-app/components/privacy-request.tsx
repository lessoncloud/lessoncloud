import { ActionButton } from '@/components/actions';
import { PRIVACY_KINDS } from '@/lib/privacy';
import { logPrivacyRequest } from '@/server/privacy-actions';

/** Logs a request that arrived by email. `email` is set when it is about a known account. */
export function PrivacyRequestButton({ email }: { email?: string }) {
  return (
    <ActionButton
      label={email ? 'Privacy request' : 'Log a request'} title="Log a privacy request" confirm="Log request" tone={email ? 'plain' : 'primary'}
      action={logPrivacyRequest} input={email ? { email } : {}}
      text={email ? `From ${email}. Log it only if it came from this address. Nothing happens to the account yet.` : 'Log it only if it came from the address the account uses. Nothing happens to the account yet.'}
      fields={[
        ...(email ? [] : [{ name: 'email', label: 'Their email', type: 'email' as const, maxLength: 254 }]),
        { name: 'kind', label: 'What they want', type: 'select', options: Object.entries(PRIVACY_KINDS).map(([value, label]) => ({ value, label })) },
        { name: 'received', label: 'Date it arrived', type: 'date', value: new Date().toISOString().slice(0, 10), hint: 'Deadlines count from this day.' },
        { name: 'details', label: 'Details (optional)', type: 'textarea', maxLength: 4000, optional: true },
      ]}
    />
  );
}
