import clsx from 'clsx';
import Link from 'next/link';
import { BarChart } from '@/components/bar-chart';
import { Badge, PageHead, Section } from '@/components/ui';
import { HEALTH, percent } from '@/lib/analytics';
import { ago, count, dateOnly, plural } from '@/lib/format';
import { analytics, INSTITUTIONS, PERIODS } from '@/server/analytics';
import { secured } from '@/server/auth';
import type { Search } from '@/server/queries';

export const metadata = { title: 'Analytics' };

const against = (now: number, before: number, days: number) => `${count(before)} in the ${days} days before${before ? ` (${now >= before ? '+' : ''}${Math.round((100 * (now - before)) / before)}%)` : ''}`;

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [, a] = await secured('analytics.read', () => analytics(search));
  const { steps, plans } = a;
  const facts = [
    ['New accounts', count(a.joined), against(a.joined, a.joinedBefore, a.days)],
    ['Active accounts', count(a.active), against(a.active, a.activeBefore, a.days)],
    ['New teachers who made a lesson', percent(steps.lesson, steps.joined), `${count(steps.lesson)} of ${count(steps.joined)}`],
    ['Teachers on a paid plan', percent(plans.paid, plans.teachers), `${count(plans.paid)} of ${count(plans.teachers)}`],
  ] as const;
  const funnel = [
    ['Joined', steps.joined, 'Teachers and lecturers. Learners are not counted here.'],
    ['Made a lesson', steps.lesson, `${count(steps.soon)} within 7 days of joining`],
    ['Came back on another day', steps.returned, null],
    ['Published or shared a lesson', steps.released, null],
  ] as const;
  const weeks = Math.max(1, ...a.cohorts.map((c, age) => (c.joined ? age + 1 : 0)));
  return (
    <>
      <PageHead title="Analytics" note="Activity here includes automatic sign-in renewals. Product activity shows visits shared by teachers. The admin team and closed accounts are left out. Someone with accounts in several workspaces counts once in each." />
      <p className="mb-4"><Link className="link" href={'/analytics/activity?days=' + a.days} prefetch={false}>Product activity, first lessons and failures</Link>
        <Link className="link ml-4" href={'/analytics/campaigns?days=' + a.days} prefetch={false}>Campaigns and QR codes</Link></p>
      <nav aria-label="Period" className="mb-5 inline-flex rounded-control border border-line bg-surface p-1">
        {PERIODS.map((days) => (
          <Link
            key={days} href={`/analytics?days=${days}`} prefetch={false} aria-current={a.days === days ? 'page' : undefined}
            className={clsx('rounded-md px-3 py-1.5 text-sm font-semibold', a.days === days ? 'bg-brand text-white' : 'text-ink-dim hover:text-ink')}
          >
            {days} days
          </Link>
        ))}
      </nav>
      <div className="grid gap-5">
        <dl className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {facts.map(([label, value, note]) => (
            <div key={label} className="rounded-card border border-line bg-surface p-5">
              <dt className="text-ink-dim">{label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
              <dd className="mt-0.5 text-xs text-ink-dim">{note}</dd>
            </div>
          ))}
        </dl>
        <Section title="Active accounts per day">
          <BarChart title={`Accounts that used LessonCloud per day, last ${a.days} days`} days={a.daily} series={[{ label: 'Active accounts', color: 'var(--chart-main)' }]} />
        </Section>
        <Section title={`What teachers who joined in the last ${a.days} days did`}>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Step</th><th className="text-right">Teachers</th><th className="text-right">Of those who joined</th></tr></thead>
              <tbody>
                {funnel.map(([label, value, note]) => (
                  <tr key={label}>
                    <td>{label}{note && <p className="text-ink-dim">{note}</p>}</td>
                    <td className="text-right tabular-nums">{count(value)}</td>
                    <td className="text-right tabular-nums">{percent(value, steps.joined)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-dim">Each step counts only teachers who also did the ones above it. A lesson that was deleted later isn’t counted. Recent teachers have had less time.</p>
        </Section>
        <Section title="Who stays">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Joined in the week of</th><th className="text-right">Accounts</th>
                  {Array.from({ length: weeks }, (_, i) => <th key={i} className="whitespace-nowrap text-right">{i ? `Week ${i}` : 'Same week'}</th>)}
                </tr>
              </thead>
              <tbody>
                {a.cohorts.slice(0, weeks).map((c, age) => (
                  <tr key={c.week}>
                    <td className="whitespace-nowrap">{dateOnly(`${c.week}T00:00:00Z`)}</td>
                    <td className="text-right tabular-nums">{count(c.joined)}</td>
                    {c.active.slice(0, weeks).map((n, after) => (
                      <td key={after} className={clsx('text-right tabular-nums', after === age && 'text-ink-dim')} title={n === null || !c.joined ? undefined : `${n} of ${c.joined}`}>
                        {n === null || !c.joined ? '' : `${percent(n, c.joined)}${after === age ? '*' : ''}`}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-dim">The share of each week’s new accounts that used LessonCloud in the weeks after joining. Weeks start on Monday (UTC). * This week isn’t over yet.</p>
        </Section>
        <Section title="From Free to paid" aside={<Link href="/plans" prefetch={false} className="link">Plans</Link>}>
          <div className="table-wrap">
            <table className="table">
              <tbody>
                <tr><td>Asked for a paid plan in the last {a.days} days</td><td className="text-right tabular-nums">{count(plans.asked)}</td></tr>
                <tr><td>Moved to a paid plan in the last {a.days} days</td><td className="text-right tabular-nums">{count(plans.moved)}</td></tr>
                <tr><td>On a paid plan now</td><td className="text-right tabular-nums">{count(plans.paid)}</td></tr>
                <tr><td>On a Pioneer’s free Plus now<p className="text-ink-dim">Not counted as paid</p></td><td className="text-right tabular-nums">{count(plans.pioneers)}</td></tr>
              </tbody>
            </table>
          </div>
        </Section>
        <Section title="Institutions" aside={<span className="text-xs text-ink-dim">Last 30 days{a.institutions.length === INSTITUTIONS && `, the ${INSTITUTIONS} most active`}</span>}>
          {a.institutions.length ? (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Institution</th><th>Health</th><th className="text-right">Active people</th><th className="text-right">New lessons</th><th className="text-right">AI credits</th><th>Last used</th></tr></thead>
                  <tbody>
                    {a.institutions.map((t) => (
                      <tr key={t.id}>
                        <td className="min-w-[12rem]"><Link className="link" href={`/workspaces/${t.id}`} prefetch={false}>{t.name}</Link><p className="text-ink-dim">Since {dateOnly(t.createdAt)}</p></td>
                        <td><Badge tone={HEALTH[t.health].tone}>{HEALTH[t.health].label}</Badge></td>
                        <td className="whitespace-nowrap text-right tabular-nums">{count(t.active)} of {count(t.members)}</td>
                        <td className="text-right tabular-nums">{count(t.lessons)}</td>
                        <td className="text-right tabular-nums">{count(t.credits)}</td>
                        <td className="whitespace-nowrap">{ago(t.lastSeen)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-ink-dim">{(['active', 'fading', 'quiet', 'new'] as const).map((h) => `${HEALTH[h].label}: ${HEALTH[h].means}.`).join(' ')}</p>
            </>
          ) : <p className="text-ink-dim">No institutions yet. {plural(a.everyone, 'account')} so far, all with a workspace of their own.</p>}
        </Section>
      </div>
    </>
  );
}
