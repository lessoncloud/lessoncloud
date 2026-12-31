import Link from 'next/link';
import { ConsentStatus } from '@/components/consent';
import { Filters } from '@/components/filters';
import { Empty, Notice, PageHead, Pages } from '@/components/ui';
import { dateOnly, plural } from '@/lib/format';
import { secured } from '@/server/auth';
import { listConsents } from '@/server/consents';
import { param, type Search } from '@/server/queries';

export const metadata = { title: 'Student consent' };
const EMPTY = { waiting: 'Nobody is waiting for an answer', given: 'No consent recorded yet', stopped: 'Nobody has refused or withdrawn' };

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [, list] = await secured('privacy.manage', () => listConsents(search));
  const q = param(search, 'q');
  return (
    <>
      <PageHead title="Student consent" note="Students aged 13 to 17 can’t use their account until a parent or guardian agrees. Institutions confirm consent when they invite a student." />
      {!list.ready ? (
        <Notice>Students under 18 can sign up after database migration 19 has been run.</Notice>
      ) : (
        <>
          <Filters
            filters={[
              { name: 'q', label: 'Name or email', type: 'search', value: q },
              { name: 'show', label: 'Show', value: list.show === 'waiting' ? '' : list.show, options: [{ value: '', label: 'Waiting' }, { value: 'given', label: 'Given' }, { value: 'stopped', label: 'Refused or withdrawn' }] },
            ]}
          />
          {list.unrecorded > 0 && <p className="mb-4 text-ink-dim">{plural(list.unrecorded, 'student account')} without a record: they joined before LessonCloud asked for an age. They still work.</p>}
          {list.items.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Student</th><th>Given by</th><th>Status</th><th>Asked</th><th>Answered</th></tr></thead>
                <tbody>
                  {list.items.map((c) => (
                    <tr key={c.userId ?? `${c.studentEmail}:${c.requestedAt}`}>
                      <td>{c.userId ? <Link className="link" href={`/accounts/${c.userId}`}>{c.student}</Link> : c.student}<p className="break-all text-ink-dim">{c.studentEmail}</p></td>
                      <td>{c.by}{c.email && <p className="break-all text-ink-dim">{c.email}</p>}</td>
                      <td><ConsentStatus value={c.status} /></td>
                      <td className="whitespace-nowrap text-ink-dim">{dateOnly(c.requestedAt)}</td>
                      <td className="whitespace-nowrap text-ink-dim">{c.decidedAt ? dateOnly(c.decidedAt) : 'Not yet'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty title={q ? 'No students match' : EMPTY[list.show]} />}
          <Pages {...list} noun="student" search={search} path="/consents" />
        </>
      )}
    </>
  );
}
