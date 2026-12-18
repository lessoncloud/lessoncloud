import { randomUUID } from 'node:crypto';
import { publicCatalogIdSchema, publicCatalogQuerySchema } from '@/lib/types';

function errorResponse(
  request: Request,
  statusCode: number,
  error: string,
  code: string,
  message: string,
  details?: unknown,
) {
  return Response.json(
    {
      statusCode,
      error,
      code,
      message,
      ...(details === undefined ? {} : { details }),
      requestId: request.headers.get('x-request-id') || randomUUID(),
      timestamp: new Date().toISOString(),
    },
    { status: statusCode },
  );
}

function invalid(request: Request, issues: { path: (string | number)[]; message: string }[]) {
  return errorResponse(request, 400, 'Bad Request', 'VALIDATION_ERROR', 'The request could not be understood',
    issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })));
}

// Defer database initialization until a request actually needs it.
async function catalog() {
  return import('@/lib/db/public-catalog');
}

export async function browsePublicCatalog(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const values: Record<string, string | string[]> = {};
  for (const key of new Set(params.keys())) {
    const all = params.getAll(key);
    values[key] = all.length === 1 ? all[0]! : all;
  }
  const parsed = publicCatalogQuerySchema.safeParse(values);
  if (!parsed.success) return invalid(request, parsed.error.issues);
  try {
    const { listPublicCatalog } = await catalog();
    const { total, items } = await listPublicCatalog(parsed.data);
    const { limit, offset, sort } = parsed.data;
    return Response.json({ total, limit, offset, sort, items });
  } catch (error) {
    console.error('Public catalog request failed', error);
    return errorResponse(request, 500, 'Internal Server Error', 'INTERNAL_ERROR', 'Internal server error');
  }
}

export async function publicCatalogEntry(request: Request, id: string): Promise<Response> {
  const parsed = publicCatalogIdSchema.safeParse(id);
  if (!parsed.success) {
    return invalid(request, parsed.error.issues.map((issue) => ({ ...issue, path: ['assetId', ...issue.path] })));
  }
  try {
    const { getPublicCatalogEntry } = await catalog();
    const item = await getPublicCatalogEntry(parsed.data);
    if (!item) return errorResponse(request, 404, 'Not Found', 'NOT_FOUND', 'Catalog entry not found');
    return Response.json({ item });
  } catch (error) {
    console.error('Public catalog entry request failed', error);
    return errorResponse(request, 500, 'Internal Server Error', 'INTERNAL_ERROR', 'Internal server error');
  }
}

export async function publicFacets(request: Request, statsOnly = false): Promise<Response> {
  try {
    const { publicCatalogFacets } = await catalog();
    const facets = await publicCatalogFacets();
    return Response.json(statsOnly ? {
      published: facets.total,
      polygons: facets.polygons,
      bytes: facets.bytes,
      categories: facets.categories.length,
    } : facets);
  } catch (error) {
    console.error('Public catalog facets request failed', error);
    return errorResponse(request, 500, 'Internal Server Error', 'INTERNAL_ERROR', 'Internal server error');
  }
}
