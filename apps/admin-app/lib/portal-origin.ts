const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** Resolves a configured origin; production falls back to the public address and refuses local or plain-http ones. */
function resolveOrigin(name: string, configured: string | undefined, deployment: string | undefined, publicUrl: string, localUrl: string) {
  const production = deployment === 'production';
  const origin = new URL(configured || (production ? publicUrl : localUrl));
  if (production && (origin.protocol !== 'https:' || LOCAL_HOSTS.includes(origin.hostname))) {
    throw new Error(`[admin] Set ${name} to the public HTTPS address in production`);
  }
  return origin;
}

/** 'production' on the live host: Railway names its environment, Vercel did the same. */
export const deployment = (env: Record<string, string | undefined> = process.env) => env.RAILWAY_ENVIRONMENT_NAME || env.VERCEL_ENV;

/** Never derive the trusted origin from request headers. */
export function portalOrigin(configured: string | undefined, deployment: string | undefined) {
  return resolveOrigin('ADMIN_APP_ORIGIN', configured, deployment, 'https://admin.lessoncloud.app', 'http://localhost:3001');
}

/** The web app the portal links back to. */
export function webOrigin(configured: string | undefined, deployment: string | undefined) {
  return resolveOrigin('PUBLIC_WEB_ORIGIN', configured, deployment, 'https://lessoncloud.app', 'http://localhost:3000');
}
