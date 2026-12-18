import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from '../../../lib/server-session';

export default async function Page({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const next = `/console/learn/join?code=${encodeURIComponent(code ?? '')}`;
  // Someone already signed in goes straight to the lesson instead of being asked to sign in.
  const { session } = await getServerSession();
  if (session && code) redirect(next);
  return (
    <main className="mx-auto max-w-xl space-y-6 px-6 py-20">
      <h1 className="text-3xl font-semibold">A lesson is waiting for you</h1>
      <p>
        Sign in or create a personal learning account to open it. Your answers and progress stay
        individual.
      </p>
      <div className="flex flex-wrap gap-4">
        <Link
          className="rounded-lg border border-hairline px-4 py-3"
          href={`/login?next=${encodeURIComponent(next)}`}
        >
          Sign in and open lesson
        </Link>
        <Link
          className="rounded-lg border border-hairline px-4 py-3"
          href={`/learn/signup?next=${encodeURIComponent(next)}`}
        >
          Create learner account
        </Link>
      </div>
    </main>
  );
}
