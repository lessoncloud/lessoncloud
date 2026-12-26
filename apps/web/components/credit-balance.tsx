'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { useSession } from '../lib/session';
import { RENEW_AT, type Balance } from '../lib/free-credits';

export function CreditBalance({ billing = false }: { billing?: boolean }) {
  const { session } = useSession();
  const client = useQueryClient();
  const queryKey = ['credits', session?.tenant.id, session?.user.id];
  const balance = useQuery({
    queryKey,
    enabled: !!session,
    queryFn: () => apiFetch<Balance>('/auth/credits'),
    staleTime: 30_000,
  });
  const renew = useMutation({
    mutationFn: () => apiFetch<Balance>('/auth/credits/renew', { method: 'POST', body: {} }),
    onSuccess: (data) => client.setQueryData(queryKey, data),
    onError: () => client.invalidateQueries({ queryKey }),
  });
  if (!balance.data) return (
    <div className="acct-card acct-note" role="status">
      {balance.isError ? (
        <button type="button" onClick={() => void balance.refetch()}>Couldn’t load credits. Retry</button>
      ) : 'Loading credits…'}
    </div>
  );
  const { total, remaining, plan, canRenew } = balance.data;
  const share = remaining / total;
  const fmt = (n: number) => n.toLocaleString('en-IN');
  const r = 8;
  const c = 2 * Math.PI * r;
  return (
    <>
    {billing && <div className="learning-settings-connector">
      <h3>{plan} plan</h3>
      {plan === 'Free' && balance.data.status === 'active' ? <>
        <p>No payment method required. No recurring charges.</p>
        <p>At {fmt(RENEW_AT)} credits or fewer, select Renew free to refill to {fmt(total)} credits.</p>
      </> : <p>Subscription status is {balance.data.status}.</p>}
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
        {canRenew && !session?.readOnly && (
          <button type="button" className="acct-upgrade" disabled={renew.isPending}
            onClick={() => renew.mutate()}>
            {renew.isPending ? 'Renewing…' : 'Renew free'}
          </button>
        )}
      </div>
      <dl>
        <div>
          <dt>Total</dt>
          <dd>{fmt(total)} credits</dd>
        </div>
        <div>
          <dt>Remaining</dt>
          <dd>{fmt(remaining)}</dd>
        </div>
      </dl>
      <div className="acct-meter" aria-hidden>
        <span style={{ width: `${share * 100}%` }} />
      </div>
      {renew.isError && <p role="alert" className="acct-note">{renew.error.message}</p>}
      {renew.isSuccess && remaining === total && (
        <p role="status" className="acct-note">Free credits renewed.</p>
      )}
    </div>
    </>
  );
}
