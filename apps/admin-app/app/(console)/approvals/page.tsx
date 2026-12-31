import Link from 'next/link';
import type { ReactNode } from 'react';
import { ActionButton, REASON } from '@/components/actions';
import { Filters } from '@/components/filters';
import { Badge, Empty, Notice, PageHead, Pages, type Tone } from '@/components/ui';
import { ago, count, dateOnly, dateTime, plural } from '@/lib/format';
import { approveRequest, closeApproval } from '@/server/approval-actions';
import { listApprovals, type Approval } from '@/server/approvals';
import { secured } from '@/server/auth';
import type { Search } from '@/server/queries';

export const metadata = { title: 'Approvals' };
const STATUS: Record<Approval['status'], [Tone, string]> = {
  pending: ['warn', 'Waiting'], approved: ['good', 'Approved'], declined: ['bad', 'Declined'], cancelled: ['plain', 'Withdrawn'], expired: ['plain', 'Ran out'],
};

/** Long unchanged text is cut around each change, so an approver can't miss one further down. */
function around(text: string, first: boolean, last: boolean): string {
  const keep = 240;
  if (text.length <= keep * 2 + 60) return text;
  return `${first ? '' : text.slice(0, keep)}\n[…]\n${last ? '' : text.slice(-keep)}`;
}

function What({ item: a }: { item: Approval }): ReactNode {
  if (a.credits)
    return (
      <>
        <h2 className="break-words text-base font-semibold">Add {count(a.credits.amount)} credits to <Link className="link" href={`/accounts/${a.credits.userId}`}>{a.credits.name}</Link></h2>
        <p className="break-words text-ink-dim">{a.credits.email} · {count(a.credits.balance)} credits now</p>
        {a.credits.message && <p className="mt-2 whitespace-pre-wrap break-words">Message to them: {a.credits.message}</p>}
      </>
    );
  if (a.announcement)
    return (
      <>
        <h2 className="text-base font-semibold">Send an announcement to {a.announcement.audience.toLowerCase()}</h2>
        {a.status === 'pending' && <p className="text-ink-dim">{plural(a.announcement.recipients, 'account')} would get it</p>}
        {a.announcement.sendAt && <p className="font-semibold">{a.status === 'approved' ? 'Scheduled for' : 'To be sent'} {dateTime(a.announcement.sendAt)}</p>}
        <div className="mt-2 border-l-2 border-line pl-4">
          <p className="break-words font-semibold">{a.announcement.title}</p>
          <p className="whitespace-pre-wrap break-words">{a.announcement.body}</p>
        </div>
      </>
    );
  if (!a.prompt) return null;
  return (
    <>
      <h2 className="break-words text-base font-semibold">Use v{a.prompt.version} of the AI prompt <Link className="link" href={`/prompts/${a.prompt.key}`}>{a.prompt.name}</Link></h2>
      {a.prompt.diff && (
        <details className="mt-2" open>
          <summary className="cursor-pointer font-semibold">What changes</summary>
          <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-control bg-ground p-3 font-mono text-[13px] leading-relaxed">
            {a.prompt.diff.map((p, i) =>
              p.kind === 'old' ? <del key={i} className="bg-bad-tint text-bad">{p.text}</del>
                : p.kind === 'new' ? <ins key={i} className="bg-good-tint font-semibold text-good no-underline">{p.text}</ins>
                : <span key={i}>{around(p.text, i === 0, i === a.prompt!.diff!.length - 1)}</span>,
            )}
          </pre>
          <p className="mt-1 text-xs text-ink-dim">[…] is text that stays the same. Open the prompt to read all of it.</p>
        </details>
      )}
    </>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, list] = await secured('approvals.decide', () => listApprovals(search));
  return (
    <>
      <PageHead title="Approvals" note="Some changes happen only after a second administrator approves them: over 100,000 credits for one person in a day, announcements to everyone, and AI prompt changes." />
      {!list.ready ? <Notice>Run database migration 17 to turn on second approval. Until then, one administrator can make these changes alone.</Notice> : (
        <>
          <Filters filters={[{ name: 'show', label: 'Show', value: list.decided ? 'decided' : '', options: [{ value: '', label: 'Waiting' }, { value: 'decided', label: 'Decided' }] }]} />
          {list.items.length ? (
            <ul className="divide-y divide-line rounded-card border border-line bg-surface">
              {list.items.map((a) => {
                const own = a.byId === me.userId;
                const [tone, label] = STATUS[a.status];
                return (
                  <li key={a.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
                    <div className="min-w-0 max-w-3xl flex-1 basis-72">
                      <What item={a} />
                      {a.reason && <p className="mt-2 whitespace-pre-wrap break-words">Reason: {a.reason}</p>}
                      <p className="mt-2 text-xs text-ink-dim">
                        Asked by {own ? 'you' : a.by}, {ago(a.at).toLowerCase()}
                        {a.status === 'pending' && ` · Runs out ${dateOnly(a.expiresAt)}`}
                        {a.decidedAt && a.status !== 'cancelled' && ` · Decided by ${a.decidedBy ?? 'Unknown'}, ${ago(a.decidedAt).toLowerCase()}`}
                      </p>
                      {a.note && <p className="mt-1 whitespace-pre-wrap break-words text-ink-dim">{a.note}</p>}
                    </div>
                    {a.status !== 'pending' ? <Badge tone={tone}>{label}</Badge> : own ? (
                      <div className="grid justify-items-end gap-2">
                        <Badge tone={tone}>Waiting for another administrator</Badge>
                        <ActionButton label="Withdraw" title="Withdraw your request?" confirm="Withdraw" action={closeApproval} input={{ id: a.id }} text="Nothing changes, and you can ask again." />
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <ActionButton label="Decline" title="Decline this change?" confirm="Decline" tone="danger" action={closeApproval} input={{ id: a.id }} text={`Nothing changes. ${a.by} is told, with your reason.`} fields={[REASON]} />
                        <ActionButton label="Approve" title="Approve this change?" confirm="Approve" tone="primary" action={approveRequest} input={{ id: a.id }} text={`It happens straight away, and the audit log shows ${a.by} asked and you approved.`} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <Empty title={list.decided ? 'No decisions yet' : 'Nothing is waiting for approval'} />}
          <Pages {...list} noun="request" search={search} path="/approvals" />
        </>
      )}
    </>
  );
}
