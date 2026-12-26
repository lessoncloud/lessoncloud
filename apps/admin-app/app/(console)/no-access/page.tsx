import Link from 'next/link';
export const metadata = { title: 'No access' };
export default function Page() {
  return (
    <div className="rounded-card border border-line bg-surface p-8">
      <h1 className="text-xl font-bold">Your role doesn’t include this page</h1>
      <p className="mt-1 text-ink-dim">Moderators handle public lessons, feedback and AI jobs. Ask an administrator if you need more.</p>
      <Link href="/" className="btn btn-primary mt-4">Go to the overview</Link>
    </div>
  );
}
