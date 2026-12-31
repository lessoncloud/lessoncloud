import type { Metadata } from 'next';
import { GuardianDecision } from './decision';

export const metadata: Metadata = {
  title: 'Permission for a student',
  robots: { index: false, follow: false },
  // The link's key is after the "#", which browsers never send; this keeps the address itself private too.
  referrer: 'no-referrer',
};

export default function Page() {
  return <GuardianDecision />;
}
