import Link from 'next/link';
import { PageHead, Section } from '@/components/ui';
import { percent } from '@/lib/analytics';
import { count } from '@/lib/format';
import { productActivity, acquisition, dailyFriction } from '@/server/activity';
import { PERIODS } from '@/server/analytics';
import { secured } from '@/server/auth';
import type { Search } from '@/server/queries';

export const metadata = { title: 'Product activity' };

export default async function Activity({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [, data] = await secured('analytics.read', async () => {
    const metrics = await productActivity(search);
    if (!metrics) return null;
    const [signals, traffic] = await Promise.all([dailyFriction(), acquisition(metrics.days)]);
    return { ...metrics, signals, traffic };
  });
  if (!data) return <PageHead title="Product activity" note="Activity storage is not available yet." />;
  return <>
    <PageHead title="Product activity" back={{ href: '/analytics?days=' + data.days, label: 'Analytics' }}
      note="Periods use UTC. Account metrics exclude administrators and closed accounts." />
    <Section title="Daily checks">
      <p className="mb-2 text-sm text-ink-dim">Yesterday UTC, independent of the period below. Admins receive a daily alert when a count reaches its threshold.</p>
      <ul>{data.signals.map(s => <li key={s.label} className="flex justify-between gap-3 py-1">
        <span>{s.label}</span><strong className="shrink-0">{s.flagged && 'Review · '}{count(s.total)} / {s.threshold}</strong>
      </li>)}</ul>
      <p className="mt-2 text-sm text-ink-dim">The last two checks use optional teacher activity. Files may omit the grade.
        The last check uses requests from two days ago and counts any saved lesson as progress.</p>
    </Section>
    <nav aria-label="Period" className="my-5 flex gap-4">
      {PERIODS.map((n) => <Link key={n} href={'?days=' + n} prefetch={false} aria-current={n === data.days ? 'page' : undefined}
        className={n === data.days ? 'font-bold' : 'link'}>{n} days</Link>)}
    </nav>
    <div className="grid gap-5">
      <Section title="Public landing pages">
        <p className="mb-4 text-sm text-ink-dim">First visible page loads on Home, Pricing, Pioneers and Contact.
          Reloads count again. Source uses the referring site and channel uses UTM medium.
          For teacher signup and first-lesson counts, see <Link className="link" href={'/analytics/campaigns?days=' + data.days}>Campaigns</Link>.</p>
        {data.traffic.some(group => group.items.length) ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.traffic.map(group => <div key={group.group}>
            <h3 className="font-bold capitalize">{group.group}</h3>
            {group.items.map(item => <div key={item.name} className="flex justify-between gap-2">
              <span>{item.name}</span><span>{count(item.total)}</span>
            </div>)}
          </div>)}
        </div> : <p>No landings recorded in this period.</p>}
      </Section>
      <Section title="First lesson within 24 hours">
        <p className="text-3xl font-bold">{percent(data.activated, data.eligible)}</p>
        <p>{count(data.activated)} of {count(data.eligible)} new teachers saved a lesson within a day of joining.</p>
        <p className="mt-2 text-sm text-ink-dim">Excludes teachers still in their first 24 hours and lessons later deleted.</p>
      </Section>
      <Section title="Seven-day return estimate">
        <p className="text-3xl font-bold">{percent(data.returned, data.mature)}</p>
        <p>{count(data.returned)} of {count(data.mature)} teachers had a sign-in or session renewal between 24 hours and 7 days after joining.</p>
        <p className="mt-2 text-sm text-ink-dim">Uses the {data.days} signup days ending a week ago so everyone had the full week. Automatic renewals can include idle tabs.</p>
      </Section>
      <Section title="Completion and failures">
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Activity</th><th>Attempts</th><th>Completed</th><th>Failed</th><th>Success rate</th></tr></thead>
          <tbody>{data.outcomes.map((r) => <tr key={r.name}>
            <td>{r.name}</td><td>{count(r.total)}</td><td>{count(r.success)}</td><td>{count(r.failed)}</td>
            <td>{percent(r.success, r.success + r.failed)}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="mt-3 text-sm text-ink-dim">Rates exclude unfinished work. A PDF with no passages counts as failed.
          There were {count(data.starts)} signup starts (email code requests or Google onboarding).
          Final submissions include retries and may occur in another period.</p>
        <p className="mt-2">AI work used {count(data.credits)} net credits.
          {data.aiSeconds !== null && ' Average time including the queue was ' + data.aiSeconds + ' seconds.'}</p>
      </Section>
      <Section title="Teacher visits and feature use">
        <p>{count(data.online)} active in the last five minutes. {count(data.people)} teachers made {count(data.visits)} visits in this period.</p>
        <p className="mt-2">Active teachers by last visit: {count(data.today)} today, {count(data.weekly)} over 7 days and {count(data.monthly)} over 30 days.</p>
        <p className="my-3 text-sm text-ink-dim">Only teachers who opted in are counted.
          A reload or 30 minutes of inactivity starts a new visit.
          {!!data.visits && ' Average active time per visit was ' + Math.floor(data.seconds / 60) + 'm ' + data.seconds % 60 + 's.'}</p>
        {data.features.length ? <div className="table-wrap"><table className="table">
          <thead><tr><th>Event</th><th>Teachers</th><th>Occurrences</th></tr></thead>
          <tbody>{data.features.map((f) => <tr key={f.name}><td>{f.name}</td><td>{count(f.people)}</td><td>{count(f.count)}</td></tr>)}</tbody>
        </table></div> : <p>No shared activity for this period.</p>}
      </Section>
    </div>
  </>;
}
