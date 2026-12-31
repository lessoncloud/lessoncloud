import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ActionButton } from '@/components/actions';
import { DownloadButton } from '@/components/download-button';
import { Facts, PageHead, Section, Status } from '@/components/ui';
import { count, dateOnly, plural } from '@/lib/format';
import { PRIVACY_KINDS } from '@/lib/privacy';
import { secured } from '@/server/auth';
import { getPrivacyRequest } from '@/server/privacy';
import { cancelErasure, closePrivacyRequest, preparePrivacyExport, scheduleErasure } from '@/server/privacy-actions';
import { Due, RequestStatus } from '../status';

export const metadata = { title: 'Privacy request' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [, r] = await secured('privacy.manage', () => getPrivacyRequest(id));
  if (!r) notFound();
  const open = r.status === 'open';
  return (
    <>
      <PageHead title={r.email ?? 'Data erased'} back={{ href: '/privacy', label: 'Privacy requests' }} note={<span className="flex flex-wrap items-center gap-2"><RequestStatus request={r} />{PRIVACY_KINDS[r.kind]}</span>}>
        {r.accounts.length > 0 && <DownloadButton prepare={preparePrivacyExport} href={`/api/privacy/export?request=${r.id}`}>Download their data</DownloadButton>}
        {open && (
          <ActionButton
            label="Close request" title="Close this request" confirm="Close request" action={closePrivacyRequest} input={{ id }}
            text="Write to the person first. This only records the result here."
            fields={[
              { name: 'status', label: 'Result', type: 'select', options: [{ value: 'done', label: 'Done' }, { value: 'declined', label: 'Declined' }] },
              { name: 'outcome', label: 'What you did, or why not', type: 'textarea', minLength: 5, maxLength: 1000 },
            ]}
          />
        )}
        {open && r.kind === 'erasure' && r.accounts.length > 0 && (
          <ActionButton
            label="Schedule deletion" tone="danger" title={`Close ${plural(r.accounts.length, 'account')} in 14 days?`} confirm="Schedule deletion" action={scheduleErasure} input={{ id }}
            text={<>
              <p>Go ahead only if the request came from {r.email}. The person is emailed the date and can keep using LessonCloud until then. You can cancel any time before it.</p>
              <p className="mt-2">After that it can’t be undone: public lessons leave Discover, and personal data is deleted or anonymised. Credit and audit records stay without a name.</p>
            </>}
          />
        )}
        {r.status === 'scheduled' && (
          <ActionButton
            label="Cancel deletion" tone="primary" title="Keep this account open?" confirm="Cancel deletion" action={cancelErasure} input={{ id }}
            text="Nothing is deleted, and the person is emailed."
            fields={[{ name: 'outcome', label: 'Why', type: 'textarea', minLength: 5, maxLength: 1000 }]}
          />
        )}
      </PageHead>
      <div className="grid gap-5">
        <Section title="Request">
          <Facts
            items={[
              ['Received', dateOnly(r.receivedAt)],
              ...(r.dueAt ? [[open ? 'Reply by' : 'Delete by', <Due key="due" at={r.dueAt} />] as [string, ReactNode]] : []),
              ...(r.finishedAt ? [['Finished', dateOnly(r.finishedAt)] as [string, ReactNode]] : []),
              ['Handled by', r.handledBy ?? 'Nobody yet'],
              ...(r.details ? [['Details', <span key="d" className="whitespace-pre-wrap font-normal">{r.details}</span>] as [string, ReactNode]] : []),
              ...(r.outcome ? [['Result', <span key="o" className="whitespace-pre-wrap font-normal">{r.outcome}</span>] as [string, ReactNode]] : []),
            ]}
          />
        </Section>
        {r.email && (
          <Section title="Accounts with this email">
            {r.accounts.length ? (
              <ul className="-my-2 divide-y divide-line">
                {r.accounts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span><Link className="link" href={`/accounts/${a.id}`}>{a.name}</Link> <span className="text-ink-dim">· {a.workspace} · {plural(a.lessons, 'lesson')}, {count(a.published)} public</span></span>
                    <Status value={a.status} />
                  </li>
                ))}
              </ul>
            ) : <p className="text-ink-dim">No account uses this address. Reply to the person, then close the request.</p>}
          </Section>
        )}
      </div>
    </>
  );
}
