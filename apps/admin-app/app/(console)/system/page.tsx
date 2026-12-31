import { Backups, DailyJobDays } from '@/components/service-history';
import { Badge, Facts, PageHead, Section } from '@/components/ui';
import { ago, bytes, count, duration } from '@/lib/format';
import { secured } from '@/server/auth';
import { env } from '@/server/env';
import { mailConfigured } from '@/server/mail';
import { systemStatus } from '@/server/queries';
import { backupHistory, dailyJobHistory } from '@/server/service';

export const metadata = { title: 'System' };
const NAMES: Record<string, string> = { database: 'Its database connection', storage: 'Its file storage' };

export default async function Page() {
  const [, [s, days, backups]] = await secured('system.read', () => Promise.all([systemStatus(), dailyJobHistory(), backupHistory()]));
  const settings = env();
  return (
    <>
      <PageHead title="System" note="Checked when you opened this page. Reload to check again." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="LessonCloud web app" aside={s.web.ok ? <Badge tone="good">Working</Badge> : <Badge tone="bad">{s.web.reachable ? 'Partly working' : 'No answer'}</Badge>}>
          <Facts items={[
            ['Address', settings.webOrigin],
            ['Answered in', s.web.reachable ? `${count(s.web.ms)} ms` : 'No answer'],
            ...(s.web.version ? [['API version', s.web.version] as [string, string]] : []),
            ...s.web.dependencies.map((d): [string, React.ReactNode] => [NAMES[d.name] ?? d.name, d.status === 'up' ? 'Working' : <span key={d.name} className="text-bad">Not working</span>]),
          ]} />
        </Section>
        <Section title="AI worker" aside={s.queue.stalled ? <Badge tone="bad">Not picking up work</Badge> : s.queue.queued || s.queue.active ? <Badge tone="good">Working</Badge> : <Badge>Nothing waiting</Badge>}>
          <Facts items={[
            ['Last picked up a job', ago(s.queue.lastClaim)],
            ['Waiting', count(s.queue.queued)],
            ['Oldest wait', s.queue.oldestSeconds === null ? 'None' : duration(s.queue.oldestSeconds)],
            ['Last 24 hours', `${count(s.queue.completed)} completed, ${count(s.queue.failed)} failed`],
          ]} />
        </Section>
        <Section title="Database" aside={<Badge tone="good">Working</Badge>}>
          <Facts items={[
            ['Data', settings.liveData ? 'Live' : 'Test'],
            ['Gateway environment', settings.database],
            ['Answered in', `${count(s.database.ms)} ms`],
            ['Server version', s.database.version],
            ['Size', bytes(s.database.bytes)],
          ]} />
          <details className="mt-4">
            <summary className="cursor-pointer text-ink-dim">Largest tables</summary>
            <table className="table mt-2">
              <thead><tr><th>Table</th><th className="text-right">Rows (estimate)</th><th className="text-right">Size</th></tr></thead>
              <tbody>{s.database.tables.slice(0, 12).map((t) => <tr key={t.name}><td className="!py-1.5 font-mono text-xs">{t.name}</td><td className="!py-1.5 text-right tabular-nums">{count(t.rows)}</td><td className="!py-1.5 text-right tabular-nums">{bytes(t.bytes)}</td></tr>)}</tbody>
            </table>
          </details>
        </Section>
        <Section title="Daily job" aside={s.dailyJob.late ? <Badge tone="bad">{s.dailyJob.at ? 'Overdue' : 'No run on record'}</Badge> : <Badge tone="good">Working</Badge>}>
          <Facts items={[['Last finished', s.dailyJob.at ? ago(s.dailyJob.at) : 'Never']]} />
          <p className="mt-3 text-ink-dim">Releases refilled credits, refunds abandoned AI work, updates Pioneers and sends publishing reminders.</p>
          <DailyJobDays days={days} />
        </Section>
        <Backups data={backups} />
        <Section title="Alerts" aside={mailConfigured() ? <Badge tone="good">Emails on</Badge> : <Badge tone="bad">Email isn’t set up</Badge>}>
          {s.alerts.length ? (
            <ul className="-my-2 divide-y divide-line">
              {s.alerts.map((a) => <li key={a.id} className="flex flex-wrap justify-between gap-x-4 py-2.5"><span>{a.title}</span><time dateTime={a.at} className="text-ink-dim">{ago(a.at)}</time></li>)}
            </ul>
          ) : <p className="text-ink-dim">No alerts sent. Administrators are emailed when AI stops working, the daily job fails or is missed, or admin sign-ins are blocked.</p>}
        </Section>
        <Section title="Portal security">
          <Facts items={[
            ['Second step at sign-in', 'Always required'],
            ['Google sign-in', settings.google ? 'On' : 'Off'],
            ['Allowed networks', settings.allowlist ? 'Only listed addresses' : 'Any address'],
            ['Signs out after', '30 idle minutes, or 8 hours'],
            ['Encrypted connection', settings.secure ? 'On' : 'Off (local development)'],
          ]} />
        </Section>
      </div>
    </>
  );
}
