import Link from 'next/link';
import { ActionButton } from '@/components/actions';
import { Filters } from '@/components/filters';
import { Empty, PageHead, Pages } from '@/components/ui';
import { count, dateOnly } from '@/lib/format';
import { can } from '@/lib/permissions';
import { takeDownLesson } from '@/server/actions';
import { secured } from '@/server/auth';
import { listLessons, param, type Search } from '@/server/queries';

export const metadata = { title: 'Public lessons' };

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, list] = await secured('content.read', () => listLessons(search));
  return (
    <>
      <PageHead title="Public lessons" note="Everything anyone can find in the LessonCloud library. Private and institution lessons are not listed." />
      <Filters filters={[{ name: 'q', label: 'Title, summary or author', type: 'search', value: param(search, 'q') }]} />
      {list.items.length ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {list.items.map((l) => (
            <li key={l.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0 max-w-2xl flex-1 basis-72">
                <h2 className="break-words text-base font-semibold">{l.title}</h2>
                <p className="mt-1 line-clamp-2 break-words text-ink-dim">{l.summary}</p>
                <p className="mt-2 text-xs text-ink-dim">
                  {l.authorId && can(me.role, 'accounts.read') ? <Link className="link" href={`/accounts/${l.authorId}`}>{l.author}</Link> : l.author}
                  {l.workspace && ` · ${l.workspace}`} · {l.audience} · {l.minutes} min · Published {dateOnly(l.createdAt)} · Saved by {count(l.saves)}
                </p>
              </div>
              <div className="flex gap-2">
                <a href={l.url} target="_blank" rel="noreferrer" className="btn btn-plain">View</a>
                <ActionButton
                  label="Take down" tone="danger" title="Take down this lesson?" confirm="Take down" action={takeDownLesson} input={{ id: l.id }}
                  text={<>“{l.title}” leaves the public library and its public link stops working. The author keeps a private copy and could publish again; suspend the account if that’s a concern.</>}
                  fields={[{ name: 'reason', label: 'Reason', type: 'textarea', minLength: 5, maxLength: 500, hint: 'The author sees this.' }]}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty title={param(search, 'q') ? 'No lessons match' : 'No public lessons yet'}>{param(search, 'q') ? 'Try another word.' : 'Lessons appear here when their authors make them public.'}</Empty>}
      <Pages {...list} noun="lesson" search={search} path="/lessons" />
    </>
  );
}
