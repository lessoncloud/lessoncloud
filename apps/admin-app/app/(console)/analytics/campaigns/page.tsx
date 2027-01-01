import Link from 'next/link';
import { CampaignForm, LinkTools } from '@/components/campaign-tools';
import { PageHead, Section } from '@/components/ui';
import { percent } from '@/lib/analytics';
import { count } from '@/lib/format';
import { can } from '@/lib/permissions';
import { PERIODS } from '@/server/analytics';
import { secured } from '@/server/auth';
import { campaigns } from '@/server/campaigns';
import type { Search } from '@/server/queries';

export const metadata = { title: 'Campaigns' };

export default async function Campaigns({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, data] = await secured('analytics.read', () => campaigns(search));
  if (!data) return <PageHead title="Campaigns" note="Activity storage is unavailable." />;
  return <>
    <PageHead title="Campaigns" back={{ href: '/analytics?days=' + data.days, label: 'Analytics' }}
      note="Create a separate link for each channel or creative to compare their performance." />
    <div className="grid gap-5 min-w-0">
      {can(me.role, 'campaigns.manage') && <Section title="New tracking link"><CampaignForm /></Section>}
      <Section title="Link performance">
        <nav className="flex gap-4 mb-4" aria-label="Period">{PERIODS.map(days =>
          <Link key={days} prefetch={false} href={'?days=' + days} aria-current={data.days === days ? 'page' : undefined}
            className={data.days === days ? 'font-bold' : 'link'}>{days} days</Link>)}</nav>
        {data.rows.length ? <div className="table-wrap"><table className="table">
          <thead><tr><th>Campaign / page</th><th>Source / medium</th><th>Term / content</th>
            <th>Landings</th><th>Teacher signups</th><th>First lessons</th><th>Link</th></tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.key}>
            <td><strong>{row.campaign}</strong><br />{row.path}</td>
            <td>{row.source}<br />{row.medium}</td><td>{row.term || '—'}<br />{row.content || '—'}</td>
            <td>{count(row.visits)}</td>
            <td>{count(row.signups)}<br />{percent(row.signups, row.visits)}</td>
            <td>{count(row.lessons)}<br />{percent(row.lessons, row.signups)}</td>
            <td><LinkTools url={row.url} campaign={row.campaign} /></td>
          </tr>)}</tbody>
        </table></div> : <p>No links yet. Create one above to start comparing campaigns.</p>}
        <p className="mt-4 text-sm text-ink-dim">Landings count visible page loads, including reloads.
          Signups show the share of landings. First lessons show the share of teacher signups.
          Each step has a 24-hour window in the same tab. Totals use event dates in UTC, so conversions
          can come from an earlier period.</p>
      </Section>
    </div>
  </>;
}
