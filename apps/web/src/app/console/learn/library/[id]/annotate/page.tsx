import { redirect } from 'next/navigation';
/** Keep old bookmarks useful while the replacement editor is being designed. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/console/learn/library/${encodeURIComponent(id)}`);
}
export const metadata = { title: 'Explore model — Void Space' };
