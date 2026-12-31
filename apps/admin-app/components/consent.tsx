import { recordConsent, withdrawConsent } from '@/server/consent-actions';
import { ActionButton, REASON } from './actions';
import { Badge } from './ui';

const LABEL = { waiting: 'Waiting', given: 'Given', refused: 'Refused', withdrawn: 'Withdrawn', none: 'No record' } as const;
const TONE = { waiting: 'warn', given: 'good', refused: 'bad', withdrawn: 'bad', none: 'plain' } as const;

export const ConsentStatus = ({ value }: { value: keyof typeof LABEL }) => <Badge tone={TONE[value]}>{LABEL[value]}</Badge>;

export const RecordConsent = ({ id, name }: { id: string; name: string }) => (
  <ActionButton
    label="Record consent" title={`Record consent for ${name}`} confirm="Record consent" action={recordConsent} input={{ id }}
    text="Use this when a parent or guardian agreed another way, such as a signed form. If the account is closed, it opens straight away."
    fields={[
      { name: 'name', label: 'Parent’s or guardian’s full name', minLength: 2, maxLength: 120 },
      { name: 'relationship', label: 'They are the student’s', type: 'select', options: [{ value: 'mother', label: 'Mother' }, { value: 'father', label: 'Father' }, { value: 'guardian', label: 'Legal guardian' }] },
      { name: 'email', label: 'Their email', type: 'email', maxLength: 254, optional: true },
      { name: 'note', label: 'How you checked it', type: 'textarea', minLength: 10, maxLength: 500, hint: 'For example: signed form received by email. Don’t enter ID numbers.' },
    ]}
  />
);

export const WithdrawConsent = ({ id, name }: { id: string; name: string }) => (
  <ActionButton
    label="Withdraw consent" title={`Withdraw consent for ${name}?`} confirm="Withdraw" action={withdrawConsent} input={{ id }}
    text="Use this when a parent, guardian or school writes to support. The account closes straight away. Its data stays until you close the account through a privacy request."
    fields={[REASON]}
  />
);
