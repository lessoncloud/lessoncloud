import { HarnessMap } from '@/components/harness-map';
import { HarnessRequests } from '@/components/harness-requests';

export const metadata = { title: 'How Leo works — LessonCloud', robots: { index: false } };

/** A page for the team. The product never links here; it follows lessons made in other tabs. */
export default function Page() {
  return <HarnessMap requests={<HarnessRequests />} />;
}
