import { Wordmark } from '../../../components/market-shell';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from '../../../lib/server-session';

export const metadata = { title: 'Join a lesson — LessonCloud' };
export default async function Page({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const raw = (await searchParams).code;
  const code = typeof raw === 'string' ? raw.trim() : '';
  const next = code
    ? `/console/learn/join?code=${encodeURIComponent(code)}`
    : '/console/learn/join';
  // Someone already signed in goes straight to the lesson instead of being asked to sign in.
  const { session } = await getServerSession();
  if (session) redirect(next);
  return (
    <main id="main" className="agent-workspace agent-onboarding">
      <div className="agent-onboarding-card">
        <Link href="/" className="w-fit">
          <Wordmark />
        </Link>
        <h1 className="text-3xl font-semibold">
          {code ? 'A lesson is waiting for you' : 'Join a lesson'}
        </h1>
        <p className="text-ink-dim">
          {code
            ? 'Sign in or create an account to open the lesson.'
            : 'Sign in or create an account, then enter the code your teacher shared.'}{' '}
          You’ll be able to track your own progress.
        </p>
        <div className="flex flex-wrap gap-4">
          <Link
            className="rounded-lg bg-brand font-semibold text-white px-4 py-3"
            href={`/login?next=${encodeURIComponent(next)}`}
          >
            {code ? 'Sign in and open lesson' : 'Sign in to enter a code'}
          </Link>
          <Link
            className="rounded-lg border border-hairline px-4 py-3"
            href={`/learn/signup?next=${encodeURIComponent(next)}`}
          >
            Create learner account
          </Link>
        </div>
      </div>
    </main>
  );
}
