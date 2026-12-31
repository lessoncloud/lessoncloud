import clsx from 'clsx';
import Link from 'next/link';
import { BarChart } from '@/components/bar-chart';
import { planLabel } from '@/components/plan-actions';
import { Badge, Notice, PageHead, Section } from '@/components/ui';
import { count, plural } from '@/lib/format';
import { aiUsage, PERIODS } from '@/server/ai-usage';
import { secured } from '@/server/auth';
import type { Search } from '@/server/queries';

export const metadata = { title: 'AI costs' };

const share = (part: number, whole: number) => {
  const percent = whole > 0 ? (100 * part) / whole : 0;
  return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;
};

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [, u] = await secured('ai.read', () => aiUsage(search));
  const change = u.before > 0 ? Math.round((100 * (u.credits - u.before)) / u.before) : null;
  const facts = [
    ['Credits used', count(u.credits), change === null ? null : `${change > 0 ? '+' : ''}${change}% on the ${u.days} days before`],
    ['AI requests', count(u.runs), u.runs ? `${count(Math.round(u.credits / u.runs))} credits each on average` : null],
    ['People using AI', count(u.people), u.people ? `${count(Math.round(u.credits / u.people))} credits each on average` : null],
  ] as const;
  return (
    <>
      <PageHead title="AI costs" note="What AI work cost in credits, after refunds. This is what people were charged, not money: the AI runs on your own computer." />
      <nav aria-label="Period" className="mb-5 inline-flex rounded-control border border-line bg-surface p-1">
        {PERIODS.map((days) => (
          <Link
            key={days} href={`/ai-costs?days=${days}`} prefetch={false} aria-current={u.days === days ? 'page' : undefined}
            className={clsx('rounded-md px-3 py-1.5 text-sm font-semibold', u.days === days ? 'bg-brand text-white' : 'text-ink-dim hover:text-ink')}
          >
            {days} days
          </Link>
        ))}
      </nav>
      <div className="grid gap-5">
        {(u.unusual.length > 0 || u.totalUnusual) && (
          <Notice>
            <p className="font-semibold">Much more AI use than usual in the last 24 hours</p>
            <ul className="mt-1 grid gap-1">
              {u.totalUnusual && <li>Everyone together: {count(u.totalUnusual.today)} credits, against about {count(u.totalUnusual.usual)} a day before</li>}
              {u.unusual.map((p) => <li key={p.id}><Link className="link" href={`/accounts/${p.id}`}>{p.name}</Link>: {count(p.today)} credits, against about {count(p.usual)} a day before</li>)}
            </ul>
          </Notice>
        )}
        <dl className="grid gap-5 sm:grid-cols-3">
          {facts.map(([label, value, note]) => (
            <div key={label} className="rounded-card border border-line bg-surface p-5">
              <dt className="text-ink-dim">{label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
              {note && <dd className="mt-0.5 text-xs text-ink-dim">{note}</dd>}
            </div>
          ))}
        </dl>
        <Section title="Credits used per day">
          <BarChart title={`Credits used on AI per day, last ${u.days} days`} days={u.daily} series={[{ label: 'Credits', color: 'var(--chart-main)' }]} />
        </Section>
        {u.runs > 0 && (
          <>
            <Section title="By feature">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Feature</th><th className="text-right">Credits</th><th className="text-right">Share</th><th className="text-right">Requests</th><th className="text-right">Per request</th><th className="text-right">People</th></tr></thead>
                  <tbody>
                    {u.features.map((f) => (
                      <tr key={f.key}>
                        <td>{f.label}</td>
                        <td className="text-right tabular-nums">{count(f.credits)}</td>
                        <td className="text-right tabular-nums text-ink-dim">{share(f.credits, u.credits)}</td>
                        <td className="text-right tabular-nums">{count(f.runs)}</td>
                        <td className="text-right tabular-nums">{f.runs ? count(Math.round(f.credits / f.runs)) : ''}</td>
                        <td className="text-right tabular-nums">{count(f.people)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
            <Section title="By plan">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Plan they have now</th><th className="text-right">Credits</th><th className="text-right">Share</th><th className="text-right">People</th><th className="text-right">Per person</th></tr></thead>
                  <tbody>
                    {u.plans.map((p) => (
                      <tr key={p.plan}>
                        <td>{planLabel(p.plan)}</td>
                        <td className="text-right tabular-nums">{count(p.credits)}</td>
                        <td className="text-right tabular-nums text-ink-dim">{share(p.credits, u.credits)}</td>
                        <td className="text-right tabular-nums">{count(p.people)}</td>
                        <td className="text-right tabular-nums">{count(Math.round(p.credits / Math.max(1, p.people)))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
            <Section title="Who used the most" aside={u.people > u.top.length && <span className="text-xs text-ink-dim">Top {u.top.length} of {plural(u.people, 'person', 'people')}</span>}>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Person</th><th>Plan</th><th className="text-right">Credits</th><th className="text-right">Share</th><th className="text-right">Requests</th></tr></thead>
                  <tbody>
                    {u.top.map((p) => (
                      <tr key={p.id}>
                        <td><Link className="link" href={`/accounts/${p.id}`} prefetch={false}>{p.name}</Link><p className="text-ink-dim">{p.workspace}</p></td>
                        <td><Badge tone={p.plan === 'free' ? 'plain' : 'brand'}>{planLabel(p.plan)}</Badge></td>
                        <td className="text-right tabular-nums">{count(p.credits)}</td>
                        <td className="text-right tabular-nums text-ink-dim">{share(p.credits, u.credits)}</td>
                        <td className="text-right tabular-nums">{count(p.runs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          </>
        )}
      </div>
    </>
  );
}
