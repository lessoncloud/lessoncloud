'use client';

import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiFetch, CREDITS_CHANGED } from '../lib/api';
import { useSession } from '../lib/session';
import { type Balance } from '../lib/free-credits';
import { CreditPriceTable, CreditRateNote, useCreditFormat } from './credit-prices';
import { RowsSkeleton } from './skeletons';

export function CreditBalance({ billing = false }: { billing?: boolean }) {
  const { session } = useSession();
  const client = useQueryClient();
  const queryKey = ['credits', session?.tenant.id, session?.user.id];
  const balance = useQuery({
    queryKey,
    enabled: !!session,
    queryFn: () => apiFetch<Balance>('/auth/credits'),
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
  // Any AI work or credit change anywhere in the app refreshes every balance on screen.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void client.invalidateQueries({ queryKey: ['credits'] }), 800);
    };
    window.addEventListener(CREDITS_CHANGED, refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(CREDITS_CHANGED, refresh);
    };
  }, [client]);
  const fmt = useCreditFormat();
  if (!balance.data) return (
    <div className="acct-card acct-note" role="status">
      {balance.isError ? (
        <button type="button" onClick={() => void balance.refetch()}>Couldn’t load credits. Retry</button>
      ) : 'Loading credits…'}
    </div>
  );
  const { total, remaining, plan } = balance.data;
  const ends = balance.data.endsAt && new Date(balance.data.endsAt).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  const share = remaining / total;
  const r = 8;
  const c = 2 * Math.PI * r;
  return (
    <>
    {billing && <div className="learning-settings-connector">
      <h3>{plan} plan</h3>
      {ends && <p>Until {ends}. Then you move to Free, unless it’s renewed.</p>}
      <p>{balance.data.status === 'active' ? 'Monthly top-up on the first of each month (UTC). One token equals one credit.' : 'Subscription inactive.'}</p>
      <Link href="/pricing" className="font-semibold text-brand">{ends ? 'Renew or compare plans →' : 'Compare plans →'}</Link>
      <Link href="/workspace/teams" className="ml-4 font-semibold text-brand">Teaching teams →</Link>
    </div>}
    <div className="acct-card acct-balance">
      <div className="acct-balance-head">
        <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
          <circle cx="11" cy="11" r={r} fill="none" stroke="#e7e7ee" strokeWidth="3" />
          <circle
            cx="11"
            cy="11"
            r={r}
            fill="none"
            stroke="#4f46e5"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${c * share} ${c}`}
            transform="rotate(-90 11 11)"
          />
        </svg>
        <strong>Balance</strong>
        <span className="acct-plan">{plan}</span>
      </div>
      <dl>
        <div>
          <dt>Total</dt>
          <dd>{fmt(total)} tokens</dd>
        </div>
        <div>
          <dt>Remaining</dt>
          <dd>{fmt(remaining)}</dd>
        </div>
      </dl>
      <div className="acct-meter" aria-hidden>
        <span style={{ width: `${share * 100}%` }} />
      </div>
    </div>
    {billing && <CreditUsage />}
    </>
  );
}

/** What AI work costs, and what this account was charged recently. */
function CreditUsage() {
  const { session } = useSession();
  const history = useQuery({
    queryKey: ['credits', 'history', session?.tenant.id, session?.user.id],
    enabled: !!session,
    queryFn: () =>
      apiFetch<{ entries: { label: string; delta: number; balance: number; at: string }[] }>(
        '/auth/credits/history',
      ),
    staleTime: 15_000,
  });
  const fmt = useCreditFormat();
  const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <>
      <section className="learning-settings-connector credit-prices" aria-labelledby="credit-prices-title">
        <h3 id="credit-prices-title">What AI work costs</h3>
        <p>
          <CreditRateNote /> Background work has a fixed price and is refunded if it doesn’t finish.
        </p>
        <CreditPriceTable />
      </section>
      <section className="learning-settings-connector credit-history" aria-labelledby="credit-history-title">
        <h3 id="credit-history-title">Recent activity</h3>
        {history.isError ? (
          <p>
            Couldn’t load your activity.{' '}
            <button type="button" className="underline" onClick={() => void history.refetch()}>
              Retry
            </button>
          </p>
        ) : !history.data ? (
          <RowsSkeleton label="Loading your activity…" count={4} compact />
        ) : !history.data.entries.length ? (
          <p>No credit activity yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Activity</th>
                <th scope="col">Credits</th>
                <th scope="col">Balance</th>
              </tr>
            </thead>
            <tbody>
              {history.data.entries.map((e, i) => (
                <tr key={`${e.at}-${i}`}>
                  <th scope="row">
                    {e.label}
                    <small>{when.format(new Date(e.at))}</small>
                  </th>
                  <td data-sign={e.delta < 0 ? 'minus' : 'plus'}>
                    {e.delta > 0 ? '+' : ''}
                    {fmt(e.delta)}
                  </td>
                  <td>{fmt(e.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
