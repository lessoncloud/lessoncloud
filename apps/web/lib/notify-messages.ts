/** What browser notifications say, and which updates are new. Pure: no browser access. */

/** Work that goes on after the person leaves its page. */
export interface WatchedJob {
  readonly id: string;
  readonly kind: 'lesson' | 'change' | 'proposal' | 'leo' | 'picture' | 'export';
  /** The lesson's title, when it is known. */
  readonly title?: string;
  /** The page it was started on. */
  readonly from: string;
  readonly at: number;
}
export interface JobState {
  readonly status: string;
  readonly result?: { planId?: string; message?: string } | null;
}
export interface Message {
  readonly title: string;
  readonly body: string;
  readonly href: string;
}

/** After this a job is no longer watched; the server gives up on one much earlier. */
export const WATCH_MS = 2 * 60 * 60 * 1000;

const DONE = { lesson: 'Your lesson is ready', change: 'Your lesson is updated', proposal: 'Leo’s changes are ready to review', leo: 'Leo has answered', picture: 'Your picture is ready', export: 'Your file is ready to download' };
const FAILED = { lesson: 'Your lesson wasn’t finished', change: 'Your lesson wasn’t changed', proposal: 'Leo couldn’t write the changes', leo: 'Leo couldn’t finish', picture: 'Your picture wasn’t made', export: 'Your file wasn’t made' };

/** Null while the job runs, and when the person stopped it themselves. */
export function jobMessage(job: WatchedJob, task: JobState): Message | null {
  const ended = ['completed', 'failed', 'expired'].includes(task.status);
  if (!ended || (task.result as { cancelled?: boolean } | null)?.cancelled) return null;
  const planId = task.result?.planId;
  const made = task.status === 'completed' && (planId || !['lesson', 'change'].includes(job.kind));
  if (!made) return { title: FAILED[job.kind], body: job.title ? `“${job.title}”. Open it to try again.` : 'Open it to try again.', href: job.from };
  // Leo's own message names the lesson.
  const body = job.title ? `“${job.title}”` : planId && task.result?.message ? task.result.message : 'Open LessonCloud to see it.';
  return { title: DONE[job.kind], body: body.slice(0, 180), href: planId && job.kind === 'lesson' ? `/workspace/drafts/${planId}` : job.from };
}
export const jobEnded = (status: string) => ['completed', 'failed', 'expired', 'cancelled'].includes(status);

export interface InboxItem {
  readonly id: string;
  readonly type: string;
  readonly payload: Record<string, unknown>;
  readonly createdAt: string;
}
/** Updates newer than the last look, oldest first. The first look on a device only sets the mark. */
export function freshUpdates(items: readonly InboxItem[], seen: string | null): { fresh: InboxItem[]; seen: string } {
  const newest = items.reduce((last, i) => (i.createdAt > last ? i.createdAt : last), seen ?? '');
  return { fresh: seen === null ? [] : items.filter((i) => i.createdAt > seen).reverse(), seen: newest };
}
export function inboxMessages(fresh: readonly InboxItem[]): (Message & { id: string })[] {
  if (fresh.length > 3)
    return [{ id: 'many', title: 'You have new updates', body: 'Open your notifications to read them.', href: '/workspace/notifications' }];
  return fresh.map(({ id, payload: { title, body, href } }) => ({
    id,
    title: typeof title === 'string' && title ? title : 'New update',
    body: typeof body === 'string' ? body.slice(0, 180) : '',
    href: typeof href === 'string' && href.startsWith('/workspace/') ? href : '/workspace/notifications',
  }));
}
