/**
 * Workspace layout — the authentication gate (SRS §6.1, FR-2.1).
 *
 * Every screen behind this layout is authenticated, so the check happens here, on the server, before
 * anything is rendered.
 *
 * An earlier version gated in the browser: an anonymous visitor got a full page whose only content
 * was "Checking your session", and the redirect only happened once JavaScript had booted, fetched
 * `/auth/me`, received a 401 and called `router.replace`. To anyone with a slow connection, a
 * blocked script, or a view-source that was not a browser at all, the console simply appeared to
 * hang on the word "session" — and console HTML was served to callers with no cookie at all.
 *
 * Now:
 *   - no access cookie         → sign-in boundary attempts refresh before asking for credentials;
 *   - cookie, `/auth/me` OK    → the session is passed down so the first paint is already complete;
 *   - cookie, `/auth/me` 401   → the access token expired. Only a browser can rotate the refresh
 *                                cookie (FR-2.3), so the shell renders and the client exchanges it.
 *                                Fifteen-minute token expiry no longer costs anyone a sign-in.
 */
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { AppShell } from '../../components/app-shell';
import { ACCESS_COOKIE } from '../../lib/cookies';
import { intendedPath } from '../../lib/server-session';

// Rendered per request: it reads cookies and the caller's session.
export const dynamic = 'force-dynamic';

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  // Only the cookie is checked here, which costs no network time. Asking the database for the
  // session on every page load held the whole page behind "Opening LessonCloud…"; the browser now
  // draws the workspace from its saved copy and confirms the session with `/auth/me` meanwhile.
  const hasSessionCookie = (await cookies()).get(ACCESS_COOKIE) !== undefined;

  if (!hasSessionCookie) {
    // A browser drops vs_access at expiry while its narrowly scoped refresh
    // cookie remains valid. Let the login boundary try restoration first.
    redirect(`/login?next=${encodeURIComponent(await intendedPath())}&resume=1`);
  }

  return (
    <AppShell initialSession={null} initialPath={await intendedPath()}>
      {children}
    </AppShell>
  );
}
