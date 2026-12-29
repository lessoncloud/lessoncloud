/**
 * Sign-in route (server component).
 *
 * Two decisions live here, both of which belong on the server:
 *
 *  1. **Already signed in?** Then there is nothing to ask for. This used to be a client-side
 *     `useEffect` that called `/auth/me` and redirected after paint, which flashed the form at
 *     people who were already authenticated.
 *  2. **Where to land afterwards** (`?next=`). Validated by `safeNextPath` before it ever reaches
 *     the form, so a crafted link cannot turn sign-in into an open redirect.
 *
 * The form itself stays a client component: it owns input state and posts credentials.
 */
import { redirect } from 'next/navigation';

import { internalApiJson } from '../../server/internal-api';
import { getServerSession, safeNextPath } from '../../lib/server-session';
import { LoginForm, type DemoAccounts } from './login-form';

/** Seeded local accounts (prisma seed). Kept on the server: a production bundle never holds them. */
const LOCAL_DEMO: DemoAccounts = {
  password: 'VoidSpace!2026',
  accounts: [
    { email: 'creator@aurora.dev', role: 'Creator — uploads and submits' },
    { email: 'assessor@aurora.dev', role: 'Assessor — reviews and publishes' },
    { email: 'admin@aurora.dev', role: 'Tenant admin — team and settings' },
    { email: 'viewer@aurora.dev', role: 'Viewer — read-only marketplace' },
    { email: 'priya@void-space.dev', role: 'Member of two workspaces' },
  ],
};

export const metadata = {
  title: 'Sign in — LessonCloud',
};

export default async function LoginPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await pendingSearchParams;
  const next = safeNextPath(searchParams.next);
  const error = typeof searchParams.error === 'string' ? searchParams.error : undefined;
  const { session, hasSessionCookie } = await getServerSession();

  if (session) redirect(next);

  let google = false;
  try {
    const providers = await internalApiJson<{ google: boolean }>('/auth/providers');
    google = providers.google;
  } catch {
    google = false;
  }

  return (
    <LoginForm
      next={next}
      google={google}
      error={error}
      resume={searchParams.resume === '1' || hasSessionCookie}
      demo={process.env.NODE_ENV !== 'production' ? LOCAL_DEMO : undefined}
      notice={
        searchParams.reset === '1'
          ? 'Password reset. Sign in with your new password.'
          : searchParams.changed === '1'
            ? 'Password changed. Sign in again with your new password.'
            : undefined
      }
    />
  );
}
