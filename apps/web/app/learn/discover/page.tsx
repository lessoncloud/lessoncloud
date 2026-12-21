import { Wordmark } from '../../../components/market-shell';
import Link from 'next/link';
import { internalApiJson } from '../../../server/internal-api';
export const dynamic = 'force-dynamic';
export default async function Page() {
  let lessons: { id: string; title: string; summary: string; durationMinutes: number }[] = [],
    error = '';
  try {
    const data = await internalApiJson<{ lessons: typeof lessons }>('/learning/public-lessons', {
      signal: AbortSignal.timeout(5000),
    });
    lessons = data.lessons;
  } catch {
    error = 'Public lessons could not load. Please try again.';
  }
  return (
    <main id="main" className="agent-workspace agent-onboarding">
      <section className="mx-auto max-w-4xl space-y-5 rounded-2xl border border-hairline bg-white p-5 sm:p-10">
        <Link className="inline-flex" href="/">
          <Wordmark />
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">Public lessons</h1>
        <p className="max-w-[62ch] text-ink-dim">
          Explore lessons shared by teachers and independent authors. Authors review their own
          material before publishing.
        </p>
        {error && <p role="alert">{error}</p>}
        {lessons.map((l) => (
          <Link
            href={`/learn/lessons/${l.id}`}
            key={l.id}
            className="block break-words rounded-xl border border-hairline p-5 transition-colors hover:border-brand"
          >
            <h2 className="text-xl font-semibold">{l.title}</h2>
            <p className="mt-2 text-ink-dim">{l.summary}</p>
            <span className="mt-3 block text-sm text-brand">
              {l.durationMinutes} minutes · Explore lesson →
            </span>
          </Link>
        ))}
        {!lessons.length && !error && (
          <div className="rounded-xl bg-deeper px-5 py-8 text-center">
            <p className="mb-4 text-ink-dim">No public lessons yet.</p>
            <Link
              className="inline-flex min-h-11 items-center rounded-lg bg-brand px-5 text-sm font-semibold text-white"
              href="/learn/signup"
            >
              Create your workspace
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
