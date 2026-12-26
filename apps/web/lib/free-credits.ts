export const FREE_CREDITS = 200_000;
export const RENEW_AT = 20_000;

/** Credits earned on top of the free allowance, such as the reward for publishing a lesson. */
export const PUBLISH_REWARD = 5_000;

export function creditBalance(remaining: number) {
  if (!Number.isSafeInteger(remaining) || remaining < 0)
    throw new Error('Invalid credit balance');
  // Rewards can lift the balance above the free allowance; the meter then measures against it.
  const total = Math.max(FREE_CREDITS, remaining);
  return { plan: 'Free' as const, total, remaining, canRenew: remaining <= RENEW_AT };
}

export type Balance = Omit<ReturnType<typeof creditBalance>, 'plan'> & { plan: string; status: string };
