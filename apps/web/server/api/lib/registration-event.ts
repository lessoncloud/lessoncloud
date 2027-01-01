import { after } from 'next/server';
import { countRegistration } from '@lessoncloud/db/activity';

/** Never delay sign-in or fail a registration over a missing analytics count. */
export function registrationEvent(event: Parameters<typeof countRegistration>[0]) {
  try {
    after(() => countRegistration(event).catch(() => console.warn('[activity] signup count unavailable')));
  } catch {
    // Standalone router tests and scripts have no Next.js request scope.
  }
}
