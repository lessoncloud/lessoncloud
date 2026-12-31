import { Badge, Facts, Section } from './ui';
import { ago, bytes, count, dateOnly, dateTime, duration, plural } from '@/lib/format';
import type { backupHistory, dailyJobHistory } from '@/server/service';

export function Backups({ data }: { data: Awaited<ReturnType<typeof backupHistory>> }) {
  const { lastGood: good, runs } = data;
  const failed = runs[0]?.status === 'failed';
  return (
    <Section title="Backups" aside={!good ? <Badge tone="bad">No backup on record</Badge> : data.late || failed ? <Badge tone="bad">{failed ? 'Last one failed' : 'Overdue'}</Badge> : <Badge tone="good">Working</Badge>}>
      {good ? (
        <Facts items={[['Last good backup', ago(good.at)], ['Size', bytes(good.bytes)], ['Second copy', good.secondCopy ? 'Yes' : <span key="copy" className="text-bad">No, only on the database PC</span>]]} />
      ) : (
        <p>
          If the database PC failed now, everything could be lost. {data.ready ? 'Set up the backup' : 'Run migration 21, then set up the backup'} on that PC with <code>cpanel/gateway/worker/WINDOWS-BACKUP-SETUP.md</code>.
        </p>
      )}
      {data.shrunk && <p className="mt-3 font-semibold text-bad">The last backup is less than half the size of the one before. Check that no data was lost.</p>}
      {runs.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-ink-dim">Last {plural(runs.length, 'run')}</summary>
          <ul className="mt-2 divide-y divide-line">
            {runs.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2">
                <span>{dateTime(r.startedAt)}{r.error && <span className="block text-xs text-bad">{r.error}</span>}</span>
                <span className="flex items-center gap-2 text-ink-dim">{r.status === 'done' && `${bytes(r.bytes)}, ${plural(r.tables, 'table')}`} <Badge tone={r.status === 'done' ? 'good' : r.status === 'failed' ? 'bad' : 'plain'}>{r.status === 'done' ? 'Done' : r.status === 'failed' ? 'Failed' : 'Running'}</Badge></span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

export function DailyJobDays({ days }: { days: Awaited<ReturnType<typeof dailyJobHistory>> }) {
  if (!days.length) return null;
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-ink-dim">Last {plural(days.length, 'day')}</summary>
      <ul className="mt-2 divide-y divide-line">
        {days.map(({ day, runs }) => {
          const run = runs[0];
          const did = run && [
            run.did.reminders && plural(run.did.reminders, 'reminder'),
            run.did.refills && plural(run.did.refills, 'refill'),
            run.did.plansEnded && `${plural(run.did.plansEnded, 'plan')} ended`,
            run.did.accountsClosed && `${plural(run.did.accountsClosed, 'account')} closed`,
            run.seconds !== null && `took ${duration(run.seconds)}`,
            runs.length > 1 && `ran ${count(runs.length)} times`,
          ].filter(Boolean).join(', ');
          return (
            <li key={day} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2">
              <span>
                {dateOnly(day)}
                {did && <span className="block text-xs text-ink-dim">{did}</span>}
                {!!run?.failed.length && <span className="block text-xs text-bad">Failed: {run.failed.join(', ')}</span>}
              </span>
              {!run ? <Badge tone="bad">Didn’t run</Badge> : run.failed.length ? <Badge tone="warn">Partly failed</Badge> : <Badge tone="good">Finished</Badge>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
