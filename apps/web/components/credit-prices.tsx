'use client';
/** Credit prices and amounts, written in each person's regional number style. */
import Link from 'next/link';
import { CREDIT_PRICE_LIST, CREDIT_RATES, TASK_ESTIMATE, priceLabel } from '../lib/credit-rates';
import { FREE_CREDITS, REFILL_HOLD_DAYS } from '../lib/free-credits';
import { useRegionalSettings } from '../lib/regional-settings';

export function useCreditFormat() {
  return useRegionalSettings().formatNumber;
}

export function CreditPriceTable({ className }: { className?: string }) {
  const n = useCreditFormat();
  return (
    <table className={className}>
      <thead>
        <tr>
          <th scope="col">AI work</th>
          <th scope="col">Credits</th>
        </tr>
      </thead>
      <tbody>
        {CREDIT_PRICE_LIST.map((row) => (
          <tr key={row.work}>
            <th scope="row">
              {row.work}
              {row.note && <small>{row.note}</small>}
            </th>
            <td>{priceLabel(row, n)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The rates in one sentence. */
export function CreditRateNote() {
  const n = useCreditFormat();
  return (
    <>
      Text is priced on what is sent to the AI and what it writes back: {n(CREDIT_RATES.inputPer1k)}{' '}
      credits per {n(1000)} tokens sent and {n(CREDIT_RATES.outputPer1k)} per {n(1000)} tokens written
      ({n(1000)} tokens is about 750 words).
    </>
  );
}

/** The Docs page's guide to credits. */
export function CreditPricesGuide() {
  const n = useCreditFormat();
  return (
    <section id="credit-prices" className="scroll-mt-20 rounded-2xl border border-hairline p-6" aria-labelledby="credit-prices-heading">
      <h2 id="credit-prices-heading" className="text-lg font-semibold text-ink">What AI work costs</h2>
      <div className="mt-3 space-y-2 text-sm leading-6 text-ink-dim">
        <p>
          The Free plan starts with {n(FREE_CREDITS)} credits. Building a lesson with Leo takes about{' '}
          {n(TASK_ESTIMATE.agent_turn!)} credits, so the free allowance covers about {n(Math.floor(FREE_CREDITS / TASK_ESTIMATE.agent_turn!))} lessons.
        </p>
        <p>
          <CreditRateNote /> Each picture sent with a question counts as {n(CREDIT_RATES.imageInputTokens)}{' '}
          tokens. Every answer costs at least {n(CREDIT_RATES.minimum)} credit.
        </p>
      </div>
      <CreditPriceTable className="docs-credit-table" />
      <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-dim">
        <li>
          <strong className="text-ink">Not enough credits?</strong> You’ll see how many the action needs and
          how many you have. Each month your balance tops up to your plan allowance.
          One LessonCloud token equals one credit. <Link href="/pricing">Compare plans →</Link>
        </li>
        <li>
          <strong className="text-ink">Small helpers</strong> such as the prompt check, lesson focus and
          model plan switch to their non-AI version when credits run short, so you can keep working.
        </li>
        <li>
          <strong className="text-ink">Publish &amp; Refill:</strong> publish a lesson to Discover and
          the credits its AI work used come back {REFILL_HOLD_DAYS} days later, while it stays public.
        </li>
        <li>
          <strong className="text-ink">Free of charge:</strong> reading your PDFs and exporting lessons as
          PDF or PowerPoint.
        </li>
      </ul>
      <Link href="/workspace/settings?section=billing" className="mt-4 inline-block text-sm font-semibold text-brand">
        See your balance and activity →
      </Link>
    </section>
  );
}
