import Link from 'next/link';
import { QuickAction } from '@/components/quick-action';
import { Filters } from '@/components/filters';
import { Badge, Empty, Notice, PageHead, Pages, type Tone } from '@/components/ui';
import { ago, plural } from '@/lib/format';
import { can } from '@/lib/permissions';
import { currentSession, secured } from '@/server/auth';
import { listFeedback } from '@/server/feedback';
import { resolveFeedback } from '@/server/feedback-actions';
import { param, type Search } from '@/server/queries';

export const metadata = { title: 'Feedback' };
const MOOD: Record<string, [Tone, string]> = { problem: ['bad', 'Problem'], idea: ['brand', 'Idea'], love: ['good', 'Praise'], ok: ['plain', 'Comment'] };

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, list] = await secured('feedback.read', async () => listFeedback(search, (await currentSession())?.userId ?? ''));
  const people = can(me.role, 'accounts.read');
  const filtered = ['status', 'mood', 'owner', 'priority'].some((key) => param(search, key));
  return (
    <>
      <PageHead title="Feedback" note="Messages people send from the feedback button in LessonCloud." />
      {!list.ready && <div className="mb-5"><Notice tone="warn">Replies, owners, priorities and notes are off until migration 20 is run. You can still read and resolve feedback.</Notice></div>}
      <Filters
        filters={[
          { name: 'status', label: 'Show', value: param(search, 'status'), options: [{ value: '', label: 'Open' }, { value: 'resolved', label: 'Resolved' }, { value: 'all', label: 'Everything' }] },
          { name: 'mood', label: 'Type', value: param(search, 'mood'), options: [{ value: '', label: 'All types' }, ...Object.entries(MOOD).map(([value, [, label]]) => ({ value, label }))] },
          ...(list.ready
            ? [
                { name: 'owner', label: 'Owner', value: param(search, 'owner'), options: [{ value: '', label: 'Anyone' }, { value: 'me', label: 'Me' }, { value: 'none', label: 'No owner' }] },
                { name: 'priority', label: 'Priority', value: param(search, 'priority'), options: [{ value: '', label: 'Any priority' }, { value: 'high', label: 'High' }, { value: 'normal', label: 'Normal' }, { value: 'low', label: 'Low' }] },
              ]
            : []),
        ]}
      />
      {list.items.length ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {list.items.map((f) => {
            const [tone, label] = MOOD[f.mood] ?? MOOD.ok!;
            return (
              <li key={f.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
                <div className="min-w-0 max-w-2xl flex-1 basis-72">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={tone}>{label}</Badge>
                    {f.priority === 'high' && <Badge tone="warn">High priority</Badge>}
                    {f.priority === 'low' && <Badge tone="plain">Low priority</Badge>}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words">{f.message}</p>
                  <p className="mt-2 break-words text-xs text-ink-dim">
                    {f.personId && people ? <Link className="link" href={`/accounts/${f.personId}`}>{f.person ?? 'Deleted account'}</Link> : (f.person ?? 'Deleted account')}
                    {f.workspace && ` · ${f.workspace}`}{f.page && ` · On ${f.page}`} · {ago(f.createdAt)}
                  </p>
                  {(f.owner || f.replies > 0 || f.notes > 0) && (
                    <p className="mt-1 text-xs font-semibold text-ink-dim">
                      {[f.owner && `With ${f.owner}`, f.replies && plural(f.replies, 'reply', 'replies'), f.notes && plural(f.notes, 'note')].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {f.resolvedAt ? <span className="text-ink-dim">Resolved {ago(f.resolvedAt)}</span> : <QuickAction action={resolveFeedback} input={{ id: f.id }}>Mark resolved</QuickAction>}
                  {list.ready && <Link className="btn btn-plain" href={`/feedback/${f.id}`} aria-label={`Open feedback from ${f.person ?? 'a deleted account'}`}>Open</Link>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : <Empty title={filtered ? 'No feedback matches' : 'Nothing is open'} />}
      <Pages {...list} noun="message" search={search} path="/feedback" />
    </>
  );
}
