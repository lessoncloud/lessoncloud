import type { ApiEnv } from '../env';
import type { ApiApp } from '../lib/router';

/** Lightweight development/test OpenAPI JSON descriptor without Swagger UI bundle weight. */
export async function openApiPlugin(app: ApiApp, env: ApiEnv): Promise<void> {
  if (env.NODE_ENV === 'production') return;

  app.get('/api/v1/docs/json', async () => {
    const paths: Record<string, Record<string, { tags: string[] }>> = {};
    for (const route of app.getRoutes()) {
      const openApiPath = route.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
      const method = route.method.toLowerCase();
      paths[openApiPath] ??= {};
      const segment = route.path.replace(/^\/api\/v1\//, '').split('/')[0] || 'api';
      paths[openApiPath][method] = { tags: [segment] };
    }
    return {
      openapi: '3.0.3',
      info: {
        title: 'LessonCloud API',
        description:
          'Multi-tenant 3D asset lifecycle API: ingestion, AI-assisted metadata, review, ' +
          'object storage and on-chain licensing.',
        version: '2.0.0',
      },
      servers: [{ url: '/api/v1' }],
      paths,
    };
  });
}
