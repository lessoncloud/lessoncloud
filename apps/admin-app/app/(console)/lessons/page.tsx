import Link from 'next/link';
import { ActionButton, REASON } from '@/components/actions';
import { TakeDownLesson, TakeDownSimulation } from '@/components/take-down';
import { Filters } from '@/components/filters';
import { Empty, PageHead, Pages } from '@/components/ui';
import { count, dateOnly } from '@/lib/format';
import { can } from '@/lib/permissions';
import { allowLesson } from '@/server/actions';
import { secured } from '@/server/auth';
import { allowSharing } from '@/server/report-actions';
import { listSimulations } from '@/server/reports';
import { listLessons, listTakenDown, param, type Search } from '@/server/queries';

export const metadata = { title: 'Public content' };

const SHOW = (value: string) => ({
  name: 'show', label: 'Show', value, options: [
    { value: '', label: 'Public lessons' }, { value: 'taken-down', label: 'Lessons taken down' },
    { value: 'simulations', label: 'Public simulations' }, { value: 'simulations-taken-down', label: 'Simulations taken down' },
  ],
});

/** Lessons whose authors can't make them public until the team allows it. */
async function TakenDown({ search }: { search: Search }) {
  const [me, list] = await secured('content.read', () => listTakenDown(search));
  return (
    <>
      <PageHead title="Public content" note="Lessons the team took down. Their authors can’t make them public again until you allow it." />
      <Filters filters={[{ name: 'q', label: 'Title or author', type: 'search', value: param(search, 'q') }, SHOW('taken-down')]} />
      {list.items.length ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {list.items.map((l) => (
            <li key={l.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0 max-w-2xl flex-1 basis-72">
                <h2 className="break-words text-base font-semibold">{l.title}</h2>
                <p className="mt-1 break-words text-ink-dim">{l.reason}</p>
                <p className="mt-2 text-xs text-ink-dim">
                  {can(me.role, 'accounts.read') ? <Link className="link" href={`/accounts/${l.authorId}`}>{l.author}</Link> : l.author}
                  {' · '}Taken down {dateOnly(l.at)}{l.by && ` by ${l.by}`}
                </p>
              </div>
              <ActionButton
                label="Allow publishing" title="Allow this lesson to be public again?" confirm="Allow" action={allowLesson} input={{ id: l.id }}
                text={<>The author of “{l.title}” is told they can publish it again. It stays private until they do.</>} fields={[REASON]}
              />
            </li>
          ))}
        </ul>
      ) : <Empty title={param(search, 'q') ? 'No lessons match' : 'No lessons are taken down'} />}
      <Pages {...list} noun="lesson" search={search} path="/lessons" />
    </>
  );
}

/** Simulations in the public galleries, or the simulations and 3D models the team took down. */
async function Simulations({ search, blocked }: { search: Search; blocked: boolean }) {
  const [me, list] = await secured('content.read', () => listSimulations(search, blocked));
  const q = param(search, 'q');
  return (
    <>
      <PageHead title="Public content" note={blocked ? 'Simulations and 3D models the team took down. Their authors can’t share them publicly until you allow it.' : 'Simulations their authors listed in the public galleries.'} />
      <Filters filters={[{ name: 'q', label: 'Title or author', type: 'search', value: q }, SHOW(blocked ? 'simulations-taken-down' : 'simulations')]} />
      {list.items.length ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {list.items.map((s) => (
            <li key={s.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0 max-w-2xl flex-1 basis-72">
                <h2 className="break-words text-base font-semibold">{s.title}</h2>
                {s.reason && <p className="mt-1 break-words text-ink-dim">{s.reason}</p>}
                <p className="mt-2 text-xs text-ink-dim">
                  {can(me.role, 'accounts.read') ? <Link className="link" href={`/accounts/${s.authorId}`}>{s.author}</Link> : s.author}
                  {' · '}{blocked ? 'Taken down' : 'Listed'} {dateOnly(s.at)}{s.by && ` by ${s.by}`}
                </p>
              </div>
              {blocked ? (
                <ActionButton
                  label="Allow sharing" title="Allow this to be shared again?" confirm="Allow" action={allowSharing} input={{ id: s.id }}
                  text={<>The author of “{s.title}” is told they can share it again. It stays private until they do.</>} fields={[REASON]}
                />
              ) : (
                <div className="flex gap-2">
                  <a href={s.url} target="_blank" rel="noreferrer" className="btn btn-plain">View</a>
                  <TakeDownSimulation id={s.id} title={s.title} />
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : <Empty title={q ? 'Nothing matches' : blocked ? 'No simulations are taken down' : 'No public simulations yet'} />}
      <Pages {...list} noun={blocked ? 'item' : 'simulation'} search={search} path="/lessons" />
    </>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  if (param(search, 'show') === 'taken-down') return <TakenDown search={search} />;
  if (param(search, 'show') === 'simulations') return <Simulations search={search} blocked={false} />;
  if (param(search, 'show') === 'simulations-taken-down') return <Simulations search={search} blocked />;
  const [me, list] = await secured('content.read', () => listLessons(search));
  return (
    <>
      <PageHead title="Public content" note="Lessons anyone can find in the LessonCloud library. Private and institution lessons are not listed." />
      <Filters filters={[{ name: 'q', label: 'Title, summary or author', type: 'search', value: param(search, 'q') }, SHOW('')]} />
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
                <TakeDownLesson id={l.id} title={l.title} />
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty title={param(search, 'q') ? 'No lessons match' : 'No public lessons yet'}>{param(search, 'q') ? 'Try another word.' : 'Lessons appear here when their authors make them public.'}</Empty>}
      <Pages {...list} noun="lesson" search={search} path="/lessons" />
    </>
  );
}
