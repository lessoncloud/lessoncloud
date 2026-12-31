import Link from 'next/link';
import { Filters } from '@/components/filters';
import { ChangePlan, ClosePlanRequest, planLabel, RenewPlan } from '@/components/plan-actions';
import { Badge, Empty, PageHead, Pages } from '@/components/ui';
import { ago, dateOnly } from '@/lib/format';
import { secured } from '@/server/auth';
import { ENDING_DAYS, listPlans } from '@/server/plans';
import { param, type Search } from '@/server/queries';

export const metadata = { title: 'Plans' };
const NONE = { requests: 'No one is waiting for a plan', ending: `No plan ends in the next ${ENDING_DAYS} days`, paid: 'No one is on a paid plan' };

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const [me, list] = await secured('plans.manage', () => listPlans(search));
  const q = param(search, 'q');
  return (
    <>
      <PageHead title="Plans" note="People ask for a plan on the pricing page. Agree payment with them, then activate it here. Nothing is charged automatically." />
      <Filters
        filters={[
          { name: 'q', label: 'Name or email', type: 'search', value: q },
          { name: 'show', label: 'Show', value: list.view === 'requests' ? '' : list.view, options: [{ value: '', label: 'Requests' }, { value: 'ending', label: 'Ending soon' }, { value: 'paid', label: 'All paid plans' }] },
        ]}
      />
      {list.items.length ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {list.items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0 flex-1 basis-72">
                <p className="flex flex-wrap items-center gap-2">
                  <Link href={`/accounts/${p.id}`} prefetch={false} className="link text-base">{p.name}</Link>
                  {p.wants ? <Badge tone="brand">{p.wants === p.plan ? `Renew ${planLabel(p.plan)}` : `Wants ${planLabel(p.wants)}`}</Badge> : <Badge tone="brand">{planLabel(p.plan)}</Badge>}
                  {p.pioneer && <Badge>Free with Pioneers</Badge>}
                </p>
                <p className="break-all text-ink-dim"><a className="hover:underline" href={`mailto:${p.email}`}>{p.email}</a> · {p.workspace}</p>
                <p className="mt-1 text-xs text-ink-dim">
                  {p.askedAt && `Asked ${ago(p.askedAt).toLowerCase()} · On ${planLabel(p.plan)} now`}
                  {p.askedAt && p.endsAt && ' · '}
                  {p.endsAt ? `Ends ${dateOnly(p.endsAt)}` : !p.askedAt && 'No end date'}
                </p>
              </div>
              {p.id === me.userId ? <span className="text-ink-dim">Another administrator must change your plan.</span> : (
                <div className="flex flex-wrap gap-2">
                  {p.wants && <ClosePlanRequest person={p} />}
                  {p.external ? <span className="text-ink-dim">Run by a payment provider</span>
                    : p.wants && p.wants !== p.plan ? <ChangePlan person={p} to={p.wants} />
                    : <RenewPlan person={p} asked={!!p.wants} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : <Empty title={q ? 'No one matches' : NONE[list.view]} />}
      <Pages {...list} noun={list.view === 'requests' ? 'request' : 'plan'} search={search} path="/plans" />
    </>
  );
}
