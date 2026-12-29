import Link from 'next/link';
import { QuickAction } from '@/components/quick-action';
import { Filters } from '@/components/filters';
import { Badge, Empty, PageHead, Pages, type Tone } from '@/components/ui';
import { ago } from '@/lib/format';
import { can } from '@/lib/permissions';
import { resolveFeedback } from '@/server/actions';
import { secured } from '@/server/auth';
import { listFeedback, param, type Search } from '@/server/queries';

export const metadata = { title: 'Feedback' };
const MOOD: Record<string, [Tone, string]> = { problem: ['bad', 'Problem'], idea: ['brand', 'Idea'], love: ['good', 'Praise'], ok: ['plain', 'Comment'] };

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, list] = await secured('feedback.read', () => listFeedback(search));
  const people = can(me.role, 'accounts.read');
  return (
    <>
      <PageHead title="Feedback" note="Messages people send from the feedback button in LessonCloud." />
      <Filters
        filters={[
          { name: 'status', label: 'Show', value: param(search, 'status'), options: [{ value: '', label: 'To read' }, { value: 'resolved', label: 'Resolved' }, { value: 'all', label: 'Everything' }] },
          { name: 'mood', label: 'Type', value: param(search, 'mood'), options: [{ value: '', label: 'All types' }, ...Object.entries(MOOD).map(([value, [, label]]) => ({ value, label }))] },
        ]}
      />
      {list.items.length ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {list.items.map((f) => {
            const [tone, label] = MOOD[f.mood] ?? MOOD.ok!;
            return (
              <li key={f.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
                <div className="min-w-0 max-w-2xl flex-1 basis-72">
                  <Badge tone={tone}>{label}</Badge>
                  <p className="mt-2 whitespace-pre-wrap break-words">{f.message}</p>
                  <p className="mt-2 break-words text-xs text-ink-dim">
                    {f.personId && people ? <Link className="link" href={`/accounts/${f.personId}`}>{f.person ?? 'Deleted account'}</Link> : (f.person ?? 'Deleted account')}
                    {f.workspace && ` · ${f.workspace}`}{f.page && ` · On ${f.page}`} · {ago(f.createdAt)}
                  </p>
                </div>
                {f.resolvedAt ? <span className="text-ink-dim">Resolved {ago(f.resolvedAt)}</span> : <QuickAction action={resolveFeedback} input={{ id: f.id }}>Mark resolved</QuickAction>}
              </li>
            );
          })}
        </ul>
      ) : <Empty title={param(search, 'status') || param(search, 'mood') ? 'No feedback matches' : 'You’ve read everything'} />}
      <Pages {...list} noun="message" search={search} path="/feedback" />
    </>
  );
}
