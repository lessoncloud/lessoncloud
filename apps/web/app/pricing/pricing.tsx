'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, Box, Check, Orbit, Rocket, Users, Sparkles } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PLANS, REFILL_HOLD_DAYS, FREE_REFILL_MONTHLY_CAP, type Plan, type Balance } from '../../lib/free-credits';
import { creationEstimate, TASK_CREDITS, SCENE_RANGE } from '../../lib/credit-rates';
import { useSession } from '../../lib/session';

const format = new Intl.NumberFormat('en-US').format;
const plans = ['free', 'plus', 'pro'] as const;
const icons = { free: Orbit, plus: Rocket, pro: Users };
const benefits = {
  free: ['AI lesson planner and 3D simulations', 'Teach in 13 languages', 'PDF and PowerPoint exports'],
  plus: ['Everything in Free', '10× the Free token budget', 'Room for more drafts and revisions'],
  pro: ['Everything in Plus', '2.5× the Plus token budget', 'Teams for shared lesson planning'],
};

export function Pricing() {
  const { session } = useSession();
  const balance = useQuery({
    queryKey: ['credits', session?.tenant.id, session?.user.id],
    enabled: !!session,
    queryFn: () => apiFetch<Balance>('/auth/credits'),
  });
  const [request, setRequest] = useState<Plan | null>(null);
  const [status, setStatus] = useState<'idle' | 'busy' | 'sent' | 'failed'>('idle');
  const [share, setShare] = useState(60);
  async function send(plan: Plan) {
    setStatus('busy');
    try {
      await apiFetch('/plan-requests', { method: 'POST', body: { plan } });
      setStatus('sent');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <>
      <div className="tiers">
        {plans.map((code) => {
          const { name, usd, tokens } = PLANS[code];
          const Icon = icons[code];
          const { lessons, scenes } = creationEstimate(tokens);
          const current = balance.data?.plan === name && balance.data.status === 'active';
          // A plan with an end date can be asked for again, to renew it.
          const renew = current && code !== 'free' && !!balance.data?.endsAt;
          return (
            <article key={code} className={code}>
              <h2>
                <Icon size={23} />
                {name}
                {code === 'plus' && <small>For regular teaching</small>}
              </h2>
              <p className="amount">
                <strong>${usd}</strong> USD / month
              </p>
              <p className="allowance">
                <Sparkles size={17} />
                {format(tokens)} tokens per month
              </p>
              <div className="capacity">
                <p>
                  <BookOpen />
                  About {format(lessons)} lessons
                </p>
                <p>
                  <Box />
                  or {format(scenes)} 3D scene requests
                </p>
              </div>
              <ul>
                {benefits[code].map((text) => (
                  <li key={text}>
                    <Check />
                    {text}
                  </li>
                ))}
              </ul>
              {(current && !renew) || (session && code === 'free') ? (
                <Link href="/workspace/settings?section=billing">
                  {current ? 'Current plan' : 'Manage plan'}
                </Link>
              ) : code === 'free' ? (
                <Link href="/learn/signup">
                  Start free <ArrowRight size={17} />
                </Link>
              ) : !session ? (
                <Link href="/login?next=/pricing">
                  Sign in to request {name} <ArrowRight size={16} />
                </Link>
              ) : (
                <button
                  disabled={session.readOnly || status === 'busy'}
                  onClick={() => {
                    setRequest(code);
                    setStatus('idle');
                  }}
                >
                  {renew ? 'Request renewal' : `Request ${name}`} <ArrowRight size={17} />
                </button>
              )}
              {request === code && (
                <div className="request" role="status">
                  {status === 'sent' ? (
                    'Request sent. Our team will contact you, and your current plan is unchanged.'
                  ) : (
                    <>
                      <p>
                        {status === 'failed'
                          ? 'Couldn’t submit. Please try again.'
                          : 'Ask LessonCloud staff to contact you about this plan? No charge today.'}
                      </p>
                      <button disabled={status === 'busy'} onClick={() => void send(code)}>
                        Send request
                      </button>
                      <button disabled={status === 'busy'} onClick={() => setRequest(null)}>
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p className="price-note">
        Paid plans require staff activation. Requesting a plan never charges your account.
      </p>
      <section className="mix">
        <div>
          <p className="price-label">Monthly estimator</p>
          <h2>Plan your mix</h2>
          <p>Split one token budget between lesson drafts and simulation requests.</p>
          <label htmlFor="mix">
            <span>Lessons {share}%</span>
            <span>3D scenes {100 - share}%</span>
          </label>
          <input
            id="mix"
            aria-label="Percentage of tokens for lessons"
            type="range"
            step="5"
            value={share}
            onChange={(event) => setShare(Number(event.target.value))}
          />
        </div>
        <div aria-live="polite">
          {plans.map((code) => {
            const { name, tokens } = PLANS[code];
            const count = creationEstimate(tokens, share);
            return (
              <p key={code}>
                <b>{name}</b>
                <span>{count.lessons} {count.lessons === 1 ? 'lesson' : 'lessons'}</span>
                <span>{format(count.scenes)} scene requests</span>
              </p>
            );
          })}
        </div>
      </section>
      <section className="price-faq">
        <h2>How tokens work</h2>
        <p>
          One LessonCloud token equals one workspace credit. A background lesson costs{' '}
          {format(TASK_CREDITS.plan_generate!)} tokens. An AI request to create or edit a 3D scene typically
          uses {SCENE_RANGE.join('–')} tokens. We budget {SCENE_RANGE[1]} per request. A finished scene may
          take multiple requests. Leo chats, illustrations and revisions use the same balance.
        </p>
        <details>
          <summary>When do tokens renew?</summary>On the first of each month (UTC), your first visit or AI
          request tops up your balance to your plan allowance. Unused allowances do not stack. A higher
          existing balance stays intact.
        </details>
        <details>
          <summary>Can I earn tokens back?</summary>Yes, with Publish &amp; Refill. Publish a lesson
          publicly to Discover and the tokens its AI work used come back {REFILL_HOLD_DAYS} days later,
          while it stays public. Moving it off Discover cancels or takes back the refill. Free accounts
          can be refilled up to {format(FREE_REFILL_MONTHLY_CAP)} tokens a month. Private, link and
          institution sharing don’t earn refills.
        </details>
        <details>
          <summary>Who can use Teams?</summary>Each Pro educator can host one team with up to 100 shared lesson
          outlines and teaching notes. Invited colleagues use their own accounts and token balances.{' '}
          <Link href="/workspace/teams">Open Teams →</Link>
        </details>
      </section>
    </>
  );
}
