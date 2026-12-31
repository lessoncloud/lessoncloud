import clsx from 'clsx';
import Link from 'next/link';
import { CertificateActions, HostAction } from '@/components/academy-actions';
import { Filters } from '@/components/filters';
import { Badge, Empty, PageHead, Pages } from '@/components/ui';
import { count, dateOnly } from '@/lib/format';
import { listCertificates, listHosts, listWorkshops, VIEWS, type View, type Workshop } from '@/server/academy';
import { secured } from '@/server/auth';
import { academyOrigin } from '@/server/mail';
import { param, type Search } from '@/server/queries';

export const metadata = { title: 'Academy' };

const LABEL: Record<View, string> = { workshops: 'Workshops', certificates: 'Certificates', hosts: 'Hosts' };
const datesOf = (w: Pick<Workshop, 'from' | 'to'>) => (!w.from ? 'No dates' : !w.to || w.to === w.from ? dateOnly(w.from) : `${dateOnly(w.from)} – ${dateOnly(w.to)}`);
function State({ workshop: w }: { workshop: Workshop }) {
  if (w.cancelled) return <Badge tone="bad">Cancelled</Badge>;
  return <><Badge tone={w.open ? 'good' : 'plain'}>{w.open ? 'Joining open' : 'Joining closed'}</Badge> <Badge>Day {w.day}</Badge></>;
}

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const view = VIEWS.find((v) => v === param(search, 'show')) ?? 'workshops';
  const [, data] = await secured('academy.manage', async () => ({
    workshops: view === 'workshops' ? await listWorkshops(search) : null,
    certificates: view === 'certificates' ? await listCertificates(search) : null,
    hosts: view === 'hosts' ? await listHosts(search) : null,
  }));
  const { workshops, certificates, hosts } = data;
  const states = { workshops: [['', 'Any status'], ['open', 'Joining open'], ['closed', 'Joining closed'], ['cancelled', 'Cancelled']], certificates: [['', 'All'], ['withdrawn', 'Withdrawn']], hosts: null }[view];
  const find = { workshops: 'Workshop, code, institution or host', certificates: 'Name, email, workshop or certificate ID', hosts: 'Name or email' }[view];
  return (
    <>
      <PageHead title="Academy" note="Workshops, the certificates they give, and who can host them. Hosts run their own workshops on the Academy site." />
      <nav aria-label="Academy" className="mb-5 inline-flex rounded-control border border-line bg-surface p-1">
        {VIEWS.map((v) => (
          <Link key={v} href={v === 'workshops' ? '/academy' : `/academy?show=${v}`} prefetch={false} aria-current={v === view ? 'page' : undefined}
            className={clsx('rounded-md px-3 py-1.5 text-sm font-semibold', v === view ? 'bg-brand text-white' : 'text-ink-dim hover:text-ink')}>
            {LABEL[v]}
          </Link>
        ))}
      </nav>
      <Filters
        key={view} keep={view === 'workshops' ? {} : { show: view }}
        filters={[
          { name: 'q', label: find, type: 'search', value: param(search, 'q') },
          ...(states ? [{ name: 'state', label: 'Status', value: param(search, 'state'), options: states.map(([value, label]) => ({ value: value!, label: label! })) }] : []),
        ]}
      />
      {workshops && (workshops.items.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Workshop</th><th>Host</th><th>Dates</th><th>Status</th><th className="text-right">Attendees</th><th className="text-right">Certificates</th></tr></thead>
            <tbody>
              {workshops.items.map((w) => (
                <tr key={w.id}>
                  <td className="min-w-[14rem]"><Link className="link" href={`/academy/${w.id}`} prefetch={false}>{w.title}</Link><p className="text-ink-dim">{[w.institution, w.city, w.country].filter(Boolean).join(', ') || 'No place given'}</p></td>
                  <td className="min-w-[10rem]"><Link className="link" href={`/accounts/${w.hostId}`} prefetch={false}>{w.host}</Link></td>
                  <td className="whitespace-nowrap">{datesOf(w)}</td>
                  <td className="whitespace-nowrap"><State workshop={w} /></td>
                  <td className="text-right tabular-nums">{count(w.attendees)}</td>
                  <td className="text-right tabular-nums">{count(w.certificates)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No workshops found">Approved Pioneers create workshops on the Academy site.</Empty>)}
      {certificates && (certificates.items.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name on the certificate</th><th>Account</th><th>Workshop</th><th>Completed</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {certificates.items.map((c) => (
                <tr key={c.id}>
                  <td className="min-w-[10rem]"><a className="link" href={`${academyOrigin()}/credentials/${c.id}`} target="_blank" rel="noreferrer">{c.recipient}</a></td>
                  <td className="min-w-[12rem]"><Link className="link" href={`/accounts/${c.userId}`} prefetch={false}>{c.name}</Link><p className="break-all text-ink-dim">{c.email}</p></td>
                  <td className="min-w-[10rem]"><Link className="link" href={`/academy/${c.workshopId}`} prefetch={false}>{c.workshop}</Link></td>
                  <td className="whitespace-nowrap">{c.at && dateOnly(c.at)}</td>
                  <td>{c.withdrawn ? <Badge tone="bad">Withdrawn</Badge> : <Badge tone="good">Valid</Badge>}</td>
                  <td><CertificateActions certificate={c} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No certificates found">People get one when they finish a workshop, or when the host confirms they did.</Empty>)}
      {hosts && (hosts.items.length ? (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Host</th><th>Status</th><th className="text-right">Workshops</th><th className="text-right">Certificates given</th><th className="text-right">Credits earned</th><th>Actions</th></tr></thead>
              <tbody>
                {hosts.items.map((h) => (
                  <tr key={h.id}>
                    <td className="min-w-[12rem]"><Link className="link" href={`/accounts/${h.id}`} prefetch={false}>{h.name}</Link><p className="break-all text-ink-dim">{h.email}</p></td>
                    <td>{h.status === 'stopped' ? <Badge tone="bad">Stopped</Badge> : h.status === 'can' ? <Badge tone="good">Can host</Badge> : <Badge>Hosted before</Badge>}</td>
                    <td className="text-right tabular-nums">{count(h.workshops)}</td>
                    <td className="text-right tabular-nums">{count(h.certificates)}</td>
                    <td className="text-right tabular-nums">{count(h.earned)}</td>
                    <td><HostAction host={h} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-dim">Approved Pioneers and administrators can host. To add a host, approve them under <Link className="link" href="/pioneers" prefetch={false}>Pioneers</Link>.</p>
        </>
      ) : <Empty title="No hosts found">Approve a Pioneer to let them host workshops.</Empty>)}
      {(workshops ?? certificates ?? hosts)!.total > 0 && <Pages {...(workshops ?? certificates ?? hosts)!} noun={view.slice(0, -1)} search={search} path="/academy" />}
    </>
  );
}
