/** Never derive the trusted origin from request headers. */
export function portalOrigin(configured: string | undefined, deployment: string | undefined) {
  const production = deployment === 'production';
  const origin = new URL(configured || (production ? 'https://admin.lessoncloud.app' : 'http://localhost:3001'));
  if (production && (origin.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))) {
    throw new Error('[admin] Set ADMIN_APP_ORIGIN to the public HTTPS portal address in Vercel Production');
  }
  return origin;
}
