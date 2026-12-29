import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="rounded-card border border-line bg-surface p-8">
      <img src="/logo/lessoncloud-mark.svg" alt="" width={48} height={48} className="mb-3" />
      <h1 className="text-xl font-bold">Not found</h1>
      <p className="mt-1 text-ink-dim">It may have been removed, or the link is incomplete.</p>
      <Link href="/" className="btn btn-primary mt-4">Go to the overview</Link>
    </div>
  );
}
