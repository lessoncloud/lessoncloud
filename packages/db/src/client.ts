/**
 * Prisma client instances (SRS §3.5, §5.3).
 *
 * The database is MySQL on cPanel, reached only through the signed PHP gateway
 * (cpanel-api/public/index.php) via the `PrismaMysqlGateway` driver adapter.
 *
 *  - `prisma`         is used inside `withTenant(...)`. MySQL has no Row-Level Security, so a
 *                     query extension applies the old RLS rule in code: inside a tenant
 *                     context, every query on a tenant-owned table is limited to that tenant
 *                     and writes for another tenant are refused.
 *  - `platformPrisma` has no tenant filter. Use it exclusively through `withPlatform(...)`, for
 *                     identity resolution at login, workspace listing and SuperAdmin
 *                     administration.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import { Prisma, PrismaClient } from './generated/client';
import { PrismaMysqlGateway } from './gateway-adapter';

export interface TenantStore {
  readonly tenantId: string;
  readonly db: Prisma.TransactionClient;
}

/** The active tenant context, set by `withTenant`. Kept on globalThis with the cached clients:
 * after a dev hot reload the reused client must read the same store `withTenant` writes, or
 * queries run unscoped and gateway writes are refused. */
const globalForTenant = globalThis as unknown as { __lessonCloudTenantStorage?: AsyncLocalStorage<TenantStore> };
export const tenantStorage = (globalForTenant.__lessonCloudTenantStorage ??= new AsyncLocalStorage<TenantStore>());

/** Tables that carried the `tenant_id = current tenant` RLS policy in Postgres. */
const TENANT_TABLES = new Set([
  'learning_threads',
  'learning_folders',
  'learning_folder_items',
  'learning_agent_runs',
  'learning_agent_events',
  'learning_source_collections',
  'learning_annotation_revisions',
  'lesson_plans',
  'lesson_plan_releases',
  'lesson_shares',
  'lesson_grants',
  'lesson_studies',
  'learning_sources',
  'learning_tasks',
  'users',
  'user_roles',
  'invites',
  'tenant_settings',
  'assets',
  'asset_versions',
  'ai_suggestions',
  'review_decisions',
  'review_comments',
  'licenses',
  'notifications',
  'audit_logs',
  'jobs',
  'sessions',
  'lessons',
]);

const TENANT_MODELS = new Set(
  Prisma.dmmf.datamodel.models
    .filter(
      (m) => TENANT_TABLES.has(m.dbName ?? m.name) && m.fields.some((f) => f.name === 'tenantId'),
    )
    .map((m) => m.name),
);

const WHERE_OPERATIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'delete',
  'deleteMany',
  'upsert',
]);
const CREATE_OPERATIONS = new Set(['create', 'createMany', 'createManyAndReturn']);

export class TenantIsolationError extends Error {
  constructor(model: string, tenantId: unknown, current: string) {
    super(
      `[db] refused to write ${model} for tenant ${String(tenantId)} inside the context of tenant ${current}`,
    );
    this.name = 'TenantIsolationError';
  }
}

type Args = Record<string, unknown>;

function checkData(model: string, data: unknown, tenantId: string): void {
  for (const row of Array.isArray(data) ? data : [data]) {
    if (!row || typeof row !== 'object') continue;
    const value = row as Args;
    const direct = value['tenantId'];
    const nested = (value['tenant'] as { connect?: { id?: unknown } } | undefined)?.connect?.id;
    for (const candidate of [direct, nested]) {
      if (typeof candidate === 'string' && candidate !== tenantId)
        throw new TenantIsolationError(model, candidate, tenantId);
    }
  }
}

/** Applies the old RLS rule to one query. Exported for tests. */
export function scopeTenantQuery(
  model: string,
  operation: string,
  args: Args | undefined,
  tenantId: string,
): Args | undefined {
  if (model === 'Tenant') {
    // RLS let the runtime role see only the tenant it was acting as.
    if (!WHERE_OPERATIONS.has(operation)) return args;
    return { ...args, where: { ...((args?.['where'] as Args) ?? {}), id: tenantId } };
  }
  if (!TENANT_MODELS.has(model)) return args;
  const next: Args = { ...args };
  if (CREATE_OPERATIONS.has(operation)) {
    checkData(model, next['data'], tenantId);
    return next;
  }
  if (operation === 'upsert') {
    checkData(model, next['create'], tenantId);
    checkData(model, next['update'], tenantId);
  } else if (operation.startsWith('update')) {
    checkData(model, next['data'], tenantId);
  }
  if (WHERE_OPERATIONS.has(operation)) {
    next['where'] = { ...((next['where'] as Args) ?? {}), tenantId };
  }
  return next;
}

const globalForPrisma = globalThis as unknown as {
  __lessonCloudPrisma?: PrismaClient;
  __lessonCloudPlatformPrisma?: PrismaClient;
};

function buildBaseClient(): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaMysqlGateway(),
    log:
      process.env.PRISMA_LOG_QUERIES === 'true'
        ? [
            { emit: 'stdout', level: 'query' },
            { emit: 'stdout', level: 'warn' },
          ]
        : [
            { emit: 'stdout', level: 'warn' },
            { emit: 'stdout', level: 'error' },
          ],
  });
}

function buildTenantClient(): PrismaClient {
  return buildBaseClient().$extends({
    name: 'tenant-isolation',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const store = tenantStorage.getStore();
          if (!store) return query(args);
          return query(scopeTenantQuery(model, operation, args as Args, store.tenantId) as never);
        },
      },
    },
  }) as unknown as PrismaClient;
}

/** Runtime client, tenant-filtered inside `withTenant(...)`. */
export const prisma: PrismaClient = globalForPrisma.__lessonCloudPrisma ?? buildTenantClient();

/** Administrative client with no tenant filter. Use inside `withPlatform(...)`. */
export const platformPrisma: PrismaClient =
  globalForPrisma.__lessonCloudPlatformPrisma ?? buildBaseClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__lessonCloudPrisma = prisma;
  globalForPrisma.__lessonCloudPlatformPrisma = platformPrisma;
}

export async function disconnectAll(): Promise<void> {
  await Promise.all([prisma.$disconnect(), platformPrisma.$disconnect()]);
}
