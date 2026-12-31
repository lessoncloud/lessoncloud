/** A LessonCloud token is one ledger credit. Model input/output tokens are metered separately. */
export const PLANS = {
  free: { name: 'Free', usd: 0, tokens: 20_000, teams: false },
  plus: { name: 'Plus', usd: 5, tokens: 200_000, teams: false },
  pro: { name: 'Pro', usd: 15, tokens: 500_000, teams: true },
} as const;
export type Plan = keyof typeof PLANS;
export const FREE_CREDITS = PLANS.free.tokens;
/**
 * Publish & Refill: a lesson public on Discover earns back the credits its AI work used, after a
 * holding period. Free accounts can receive at most this many refilled credits a month.
 */
export const REFILL_HOLD_DAYS = 14;
export const FREE_REFILL_MONTHLY_CAP = 100_000;

export function isPlan(code: string): code is Plan {
  return Object.hasOwn(PLANS, code);
}

export function creditBalance(remaining: number, code: Plan = 'free') {
  if (!Number.isSafeInteger(remaining) || remaining < 0) throw new Error('Invalid credit balance');
  const { name, tokens } = PLANS[code];
  return { plan: name, total: Math.max(tokens, remaining), remaining, canRenew: false };
}

export type Balance = ReturnType<typeof creditBalance> & {
  status: string;
  /** When the plan runs out, if it has an end date. */
  endsAt: string | null;
};
