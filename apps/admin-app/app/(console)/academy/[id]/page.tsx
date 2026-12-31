import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CertificateActions, WorkshopActions } from '@/components/academy-actions';
import { Badge, Facts, Notice, PageHead, Section } from '@/components/ui';
import { ago, dateOnly, plural } from '@/lib/format';
import { FORMATS, getWorkshop, STEPS } from '@/server/academy';
import { secured } from '@/server/auth';
import { academyOrigin } from '@/server/mail';

export const metadata = { title: 'Workshop' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [, w] = await secured('academy.manage', () => getWorkshop(id));
  if (!w) notFound();
  const unfinished = w.people.filter((p) => !p.certificate).length;
  return (
    <>
      <PageHead title={w.title} back={{ href: '/academy', label: 'Academy' }}>
        <WorkshopActions workshop={w} hosts={w.hosts} unfinished={unfinished} />
      </PageHead>
      <div className="grid gap-5">
        {w.cancelled && <Notice tone="bad">This workshop is cancelled. Nobody can join or continue it. The reason is in the <Link className="link" href="/audit?action=platform.workshop.cancelled">audit log</Link>.</Notice>}
        <Section title="Details">
          <Facts
            items={[
              ['Host', <Link key="h" className="link" href={`/accounts/${w.hostId}`} prefetch={false}>{w.host}</Link>],
              ['Code', <span key="c" className="font-mono">{w.code}</span>],
              ['Joining', w.cancelled ? 'Cancelled' : w.open ? 'Open' : 'Closed'],
              ['Released', w.day === 2 ? 'Day 1 and Day 2' : 'Day 1'],
              ['Dates', !w.from ? 'Not given' : w.to && w.to !== w.from ? `${dateOnly(w.from)} – ${dateOnly(w.to)}` : dateOnly(w.from)],
              ['Place', [w.institution, w.venue, w.city, w.country].filter(Boolean).join(', ') || 'Not given'],
              ['How it runs', FORMATS[w.format]],
              ...(w.meeting ? [['Meeting link', <span key="m" className="break-all font-normal">{w.meeting}</span>] as [string, React.ReactNode]] : []),
              ['Attendees', `${w.attendees}${w.expected ? ` of ${w.expected} expected` : ''}`],
              ['Hosting reward', w.rewarded ? 'Paid' : 'Not paid yet'],
              ['Created', dateOnly(w.createdAt)],
            ]}
          />
        </Section>
        <Section title="Attendees" aside={w.people.length > 0 && <span className="text-xs text-ink-dim">{plural(w.people.length - unfinished, 'certificate')}</span>}>
          {w.people.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Person</th><th>Progress</th><th>Joined</th><th>Last step</th><th>Certificate</th><th>Actions</th></tr></thead>
                <tbody>
                  {w.people.map((p) => (
                    <tr key={p.userId}>
                      <td className="min-w-[12rem]"><Link className="link" href={`/accounts/${p.userId}`} prefetch={false}>{p.name}</Link><p className="break-all text-ink-dim">{p.email}</p></td>
                      <td className="whitespace-nowrap tabular-nums">{p.steps} of {STEPS} steps</td>
                      <td className="whitespace-nowrap">{dateOnly(p.joinedAt)}</td>
                      <td className="whitespace-nowrap">{ago(p.updatedAt)}</td>
                      <td className="whitespace-nowrap">{p.certificate ? <><a className="link" href={`${academyOrigin()}/credentials/${p.certificate}`} target="_blank" rel="noreferrer">{p.recipient}</a> {p.withdrawn && <Badge tone="bad">Withdrawn</Badge>}</> : 'Not yet'}</td>
                      <td>{p.certificate && <CertificateActions certificate={{ id: p.certificate, recipient: p.recipient, withdrawn: p.withdrawn }} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-ink-dim">Nobody has joined yet.</p>}
        </Section>
      </div>
    </>
  );
}
