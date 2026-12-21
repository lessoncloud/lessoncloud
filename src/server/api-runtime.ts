import { loadRootEnv } from '@/lib/db/env';
import type { buildApp } from './api/app';
import type { ApiEnv } from './api/env';

let appPromise: Promise<Awaited<ReturnType<typeof buildApp>>> | undefined;

async function getApi(): Promise<Awaited<ReturnType<typeof buildApp>>> {
  if (!appPromise) {
    appPromise = (async () => {
      loadRootEnv();
      const [{ loadEnv }, { buildApp, preflight }] = await Promise.all([
        import('./api/env'),
        import('./api/app'),
      ]);
      const env: ApiEnv = loadEnv();
      const [, app] = await Promise.all([preflight(), buildApp(env)]);
      return app;
    })().catch((error) => {
      appPromise = undefined;
      throw error;
    });
  }
  return appPromise;
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const app = await getApi();
  return app.fetch(request);
}
