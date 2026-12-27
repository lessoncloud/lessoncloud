import type { AuthPrincipal } from '@lessoncloud/types';
import { monthlyBalance } from '../../lib/monthly-credits';
import { ForbiddenError } from '../../lib/errors';

export function accountCredits(p: AuthPrincipal, renew = false) {
  if (p.authMethod !== 'jwt' || (renew && p.readOnly)) throw new ForbiddenError();
  // Older clients still post /renew. They get the same monthly check as GET, never a second grant.
  return monthlyBalance(p, !p.readOnly);
}
