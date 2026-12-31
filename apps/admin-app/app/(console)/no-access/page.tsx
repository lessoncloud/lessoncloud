import Link from 'next/link';
import { ROLE_ABOUT } from '@/lib/permissions';
import { requireSession } from '@/server/auth';
export const metadata = { title: 'No access' };
export default async function Page() {
  const me = await requireSession();
  return (
    <div className="rounded-card border border-line bg-surface p-8">
      <h1 className="text-xl font-bold">Your role doesn’t include this page</h1>
      <p className="mt-1 text-ink-dim">You can {ROLE_ABOUT[me.role]}. Ask an administrator if you need more.</p>
      <Link href="/" className="btn btn-primary mt-4">Go to the overview</Link>
    </div>
  );
}
