import Link from 'next/link';
import { Filters } from '@/components/filters';
import { PrivacyRequestButton } from '@/components/privacy-request';
import { Badge, Empty, Notice, PageHead, Pages } from '@/components/ui';
import { dateOnly } from '@/lib/format';
import { PRIVACY_KINDS } from '@/lib/privacy';
import { secured } from '@/server/auth';
import { listPrivacyRequests } from '@/server/privacy';
import { param, type Search } from '@/server/queries';
import { Due, RequestStatus } from './status';

export const metadata = { title: 'Privacy requests' };

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [, list] = await secured('privacy.manage', () => listPrivacyRequests(search));
  const filtered = Boolean(param(search, 'q') || param(search, 'kind'));
  const closed = param(search, 'show') === 'closed';
  return (
    <>
      <PageHead title="Privacy requests" note="People asking to see, correct or delete their data. The privacy policy promises a reply within 30 days, and deletion within 90.">
        {list.ready && <PrivacyRequestButton />}
      </PageHead>
      {!list.ready ? (
        <Notice>Requests can be logged after database migration 15 has been run.</Notice>
      ) : (
        <>
          <Filters
            filters={[
              { name: 'q', label: 'Email', type: 'search', value: param(search, 'q') },
              { name: 'kind', label: 'What they want', value: param(search, 'kind'), options: [{ value: '', label: 'Anything' }, ...Object.entries(PRIVACY_KINDS).map(([value, label]) => ({ value, label }))] },
              { name: 'show', label: 'Show', value: closed ? 'closed' : '', options: [{ value: '', label: 'Open' }, { value: 'closed', label: 'Finished' }] },
            ]}
          />
          {list.items.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Person</th><th>Wants to</th><th>Status</th><th>Received</th><th>{closed ? 'Finished' : 'Due'}</th></tr></thead>
                <tbody>
                  {list.items.map((r) => (
                    <tr key={r.id}>
                      <td><Link className="link break-all" href={`/privacy/${r.id}`}>{r.email ?? 'Data erased'}</Link></td>
                      <td>{PRIVACY_KINDS[r.kind]}</td>
                      <td><RequestStatus request={r} /></td>
                      <td className="whitespace-nowrap text-ink-dim">{dateOnly(r.receivedAt)}</td>
                      <td className="whitespace-nowrap">{closed ? (r.finishedAt ? dateOnly(r.finishedAt) : <Badge>Unknown</Badge>) : <Due at={r.dueAt} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty title={filtered ? 'No requests match' : closed ? 'No finished requests' : 'No open requests'}>{!filtered && !closed && 'Requests arrive at support@lessoncloud.app. Log each one here so its deadline is tracked.'}</Empty>}
          <Pages {...list} noun="request" search={search} path="/privacy" />
        </>
      )}
    </>
  );
}
