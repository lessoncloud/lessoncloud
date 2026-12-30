const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Origin of the admin portal (apps/admin-app), a separate app with its own sign-in.
 * ADMIN_APP_ORIGIN overrides it, for a deployment with a portal of its own. Otherwise a web app
 * running on this computer, built or not, opens the portal on this computer, and any other
 * deployment opens the public one.
 */
export function adminOrigin(
  configured = process.env.ADMIN_APP_ORIGIN,
  web = process.env.PUBLIC_WEB_ORIGIN,
  mode: string | undefined = process.env.NODE_ENV,
): string {
  if (configured?.trim()) return new URL(configured.trim()).origin;
  const local =
    mode !== 'production' ||
    (!!web && URL.canParse(web) && LOCAL_HOSTS.includes(new URL(web).hostname));
  return local ? 'http://localhost:3001' : 'https://admin.lessoncloud.app';
}
