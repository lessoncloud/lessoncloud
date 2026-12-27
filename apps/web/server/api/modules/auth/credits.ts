import type { AuthPrincipal } from '@lessoncloud/types';
import { monthlyBalance } from '../../lib/monthly-credits';
import { releaseDueRefills } from '../../lib/lesson-refill';
import { ForbiddenError } from '../../lib/errors';

export async function accountCredits(p: AuthPrincipal, renew = false) {
  if (p.authMethod !== 'jwt' || (renew && p.readOnly)) throw new ForbiddenError();
  // Refills whose hold ended arrive as soon as the person looks, not only at the daily job.
  if (!p.readOnly)
    await releaseDueRefills(p).catch((e: Error) => console.warn('[credits] refill release', e.message));
  // Older clients still post /renew. They get the same monthly check as GET, never a second grant.
  return monthlyBalance(p, !p.readOnly);
}
