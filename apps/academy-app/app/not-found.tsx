import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="max-w-xl space-y-4">
      <img src="/logo/lessoncloud-mark.svg" alt="" width={72} height={72} />
      <h1 className="font-extrabold text-4xl text-ink">Page not found</h1>
      <p className="text-ink-dim">
        That Academy path or doc does not exist. Use Learning path or Docs to open a real page.
        Level ids are level-1, level-2, and level-3 until official names are confirmed.
      </p>
      <div className="flex flex-wrap gap-4">
        <Link href="/" className="text-sm font-semibold text-brand">
          Back to Academy home
        </Link>
        <Link href="/docs" className="text-sm font-semibold text-brand">
          Open the handbook
        </Link>
      </div>
    </div>
  );
}
