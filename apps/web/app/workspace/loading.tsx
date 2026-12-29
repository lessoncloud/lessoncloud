import { LoadingState } from '@/components/orbit-loader';

/**
 * Shown inside the workspace while a page's code loads; the sidebar and header stay put, so a click
 * feels immediate. Kept small and quiet: most pages then show their own loading state for data.
 */
export default function ConsoleLoading() {
  return <LoadingState variant="block" label="Loading…" />;
}
