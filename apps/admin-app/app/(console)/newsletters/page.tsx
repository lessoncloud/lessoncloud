import { NewsletterTime } from '@/components/newsletter-time';
import { inIndia } from '@lessoncloud/db/newsletter-time';
import Link from 'next/link';
import { ActionButton } from '@/components/actions';
import { AutoRefresh } from '@/components/auto-refresh';
import { issueBadge } from '@/components/newsletter-status';
import { Empty, Notice, PageHead, Section } from '@/components/ui';
import { dateOnly, plural } from '@/lib/format';
import { secured } from '@/server/auth';
import { writeIssue } from '@/server/newsletter-actions';
import { newsletters } from '@/server/newsletters';

export const metadata = { title: 'Newsletters' };
export const maxDuration = 300;

export default async function Page() {
  const [, data] = await secured('newsletters.manage', newsletters);
  if (!data.ready)
    return (
      <>
        <PageHead title="Newsletters" />
        <Notice>Run database migration 24 to use newsletters.</Notice>
      </>
    );
  return (
    <>
      <PageHead title="Newsletters" note="“Plan Your Week” is scheduled on Mondays in UTC. Leo writes a draft every Thursday, and nothing is sent until you approve it.">
        {!data.hasNext && (
          <ActionButton label="Write this week’s issue" tone="primary" title="Write this week’s issue?" confirm="Ask Leo" action={writeIssue} text={`Leo writes a draft for ${inIndia(data.next)} and Mig draws its banner. You can change everything before you approve it.`} />
        )}
      </PageHead>
      {data.issues.some((i) => i.status === 'writing' || i.drawing) && <AutoRefresh />}
      <div className="grid gap-5">
        <NewsletterTime key={data.utc} utc={data.utc} />
        <p><b>{plural(data.readers, 'subscriber')}</b>{data.left > 0 && <span className="text-ink-dim"> · {data.left} unsubscribed in the last 90 days</span>}</p>
        {data.issues.length ? (
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {data.issues.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="min-w-0 flex-1 basis-72">
                  <Link href={`/newsletters/${i.id}`} prefetch={false} className="link break-words text-base">{i.subject ?? `Issue for ${inIndia(i.sendAt)}`}</Link>
                  <p className="mt-1 text-xs text-ink-dim">
                    {i.sentAt ? `Sent ${inIndia(i.sentAt)} · ${plural(i.copies, 'copy', 'copies')} · links opened ${plural(i.clicks, 'time')}` : `For ${inIndia(i.sendAt)}`}
                    {i.error && ` · ${i.error}`}
                  </p>
                </div>
                {issueBadge(i.status, i.drawing)}
              </li>
            ))}
          </ul>
        ) : <Empty title="No newsletters yet">Leo writes the first one on Thursday once someone has subscribed. You can also ask for it now.</Empty>}
        {!data.asked ? <Notice>Run database migration 25 to ask people why they unsubscribe.</Notice> : (
          <Section title="Why people unsubscribed">
            {data.reasons.length ? (
              <>
                <dl className="grid max-w-md gap-2">
                  {data.reasons.map((r) => <div key={r.label} className="flex justify-between gap-4"><dt>{r.label}</dt><dd className="font-semibold">{r.count}</dd></div>)}
                </dl>
                {data.notes.length > 0 && (
                  <ul className="mt-5 grid gap-3 border-t border-line pt-4">
                    {data.notes.map((n, k) => <li key={k}><p className="whitespace-pre-wrap break-words">{n.note}</p><p className="text-xs text-ink-dim">{n.label} · {dateOnly(n.at)}</p></li>)}
                  </ul>
                )}
              </>
            ) : <p className="text-ink-dim">No answers in the last 90 days. People are asked after they unsubscribe, and can skip it.</p>}
          </Section>
        )}
      </div>
    </>
  );
}
