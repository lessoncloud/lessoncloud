import Link from 'next/link';
import { ActionButton } from '@/components/actions';
import { Filters } from '@/components/filters';
import { QuickAction } from '@/components/quick-action';
import { Empty, Notice, PageHead, Pages, Status } from '@/components/ui';
import { ago, count, duration, plural } from '@/lib/format';
import { cancelJob, closeStaleJobs, retryJob } from '@/server/actions';
import { secured } from '@/server/auth';
import { listJobs, param, type Search } from '@/server/queries';

export const metadata = { title: 'AI jobs' };
const QUEUES: Record<string, string> = { learning: 'Lessons', ai_enrichment: 'AI answers', notify: 'Notifications' };
const words = (text: string) => text.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [, { jobs, queue }] = await secured('jobs.read', () => listJobs(search));
  const workspace = param(search, 'workspace');
  return (
    <>
      <PageHead title="AI jobs" note={`${count(queue.queued)} waiting, ${count(queue.active)} running. In the last 24 hours ${count(queue.completed)} completed and ${count(queue.failed)} failed. People’s prompts are never shown.`}>
        {queue.stale > 0 && (
          <ActionButton label={`Close ${plural(queue.stale, 'stale job')}`} title="Close stale jobs?" confirm="Close them" action={closeStaleJobs} text="Jobs that have waited more than a day are marked as failed, and their owners are told to start again. This can’t be undone." />
        )}
      </PageHead>
      {queue.stalled && <div className="mb-4"><Notice tone="bad"><strong>The AI worker isn’t picking up work.</strong> The oldest job has waited {duration(queue.oldestSeconds)}, and the last one was picked up {ago(queue.lastClaim).toLowerCase()}. Check that the worker is running on the database PC.</Notice></div>}
      <Filters
        keep={workspace ? { workspace } : {}}
        filters={[
          { name: 'status', label: 'Status', value: param(search, 'status'), options: [{ value: '', label: 'Any status' }, { value: 'queued', label: 'Waiting' }, { value: 'active', label: 'Running' }, { value: 'failed', label: 'Failed' }, { value: 'completed', label: 'Completed' }] },
          { name: 'queue', label: 'Queue', value: param(search, 'queue'), options: [{ value: '', label: 'All queues' }, ...Object.entries(QUEUES).map(([value, label]) => ({ value, label }))] },
        ]}
      />
      {workspace && <p className="mb-4">Showing one workspace. <Link className="link" href="/jobs">Show all</Link></p>}
      {jobs.items.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Job</th><th>Status</th><th>Workspace</th><th>Attempts</th><th>Took</th><th>Created</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {jobs.items.map((j) => (
                <tr key={j.id}>
                  <td className="max-w-sm"><p className="font-semibold">{words(j.type)}</p><p className="text-xs text-ink-dim">{QUEUES[j.queue] ?? words(j.queue)}</p>{j.error && <p className="mt-1 break-words text-xs text-bad">{j.error}</p>}</td>
                  <td><Status value={j.status} running /></td>
                  <td className="max-w-[12rem]"><Link className="break-words hover:underline" href={`/workspaces/${j.workspaceId}`} prefetch={false}>{j.workspace ?? 'Deleted'}</Link></td>
                  <td className="whitespace-nowrap tabular-nums">{j.attempts} of {j.maxAttempts}</td>
                  <td className="whitespace-nowrap">{duration(j.seconds)}</td>
                  <td className="whitespace-nowrap">{ago(j.createdAt)}</td>
                  <td className="text-right">
                    {j.retryable && <QuickAction action={retryJob} input={{ id: j.id }}>Retry</QuickAction>}
                    {['queued', 'active', 'delayed'].includes(j.status) && <ActionButton label="Cancel" title="Cancel this job?" confirm="Cancel job" action={cancelJob} input={{ id: j.id }} text="The person who started it is told to start again." />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No jobs match" />}
      <Pages {...jobs} noun="job" search={search} path="/jobs" />
    </>
  );
}
