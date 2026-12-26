/**
 * Tenant context: the single way application code reaches tenant-scoped data
 * (SRS §3.5, FR-1.6, NFR-SEC.5).
 *
 * `withTenant(tenantId, fn)` publishes the tenant on AsyncLocalStorage and runs `fn` with the
 * Prisma client. The tenant-isolation extension in `./client` then limits every
 * query on a tenant-owned table to that tenant and refuses writes for any other tenant, the rule
 * Postgres Row-Level Security used to enforce. Calling `tenantDb()` outside a context throws
 * instead of silently issuing an unscoped query.
 *
 * The MySQL gateway cannot hold a transaction open, so statements inside `fn` each commit on
 * their own (see ./gateway-adapter). `fn` is deliberately not wrapped in `prisma.$transaction`:
 * that would add no safety here, and Prisma runs a transaction's queries strictly one at a time,
 * which costs a full round trip to the gateway for each. Run independent reads with `Promise.all`
 * and they share one round trip.
 */
import type { Prisma } from './generated/client';
import { platformPrisma, prisma, tenantStorage as storage } from './client';

export type TenantClient = Prisma.TransactionClient;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class TenantContextMissingError extends Error {
  constructor(operation: string) {
    super(
      `[db] "${operation}" was called without an active tenant context. ` +
        'Wrap tenant-scoped work in withTenant(tenantId, fn) — a query issued ' +
        'outside that wrapper would not be limited to one tenant.',
    );
    this.name = 'TenantContextMissingError';
  }
}

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function assertUuid(tenantId: string): void {
  if (!isUuid(tenantId)) {
    throw new Error(`[db] withTenant() requires a UUID tenantId (received: ${tenantId})`);
  }
}

/**
 * Runs `fn` with every query limited to one tenant.
 *
 * @example
 *   const assets = await withTenant(tenantId, (db) =>
 *     db.asset.findMany({ where: { status: 'pending' } }),
 *   );
 */
export async function withTenant<T>(
  tenantId: string,
  fn: (db: TenantClient) => Promise<T>,
): Promise<T> {
  assertUuid(tenantId);

  // Await inside the context: Prisma queries are lazy and run when awaited.
  return storage.run({ tenantId, db: prisma }, async () => await fn(prisma));
}

/**
 * Runs `fn` with the administrative (BYPASSRLS) client.
 *
 * Only for operations that are inherently cross-tenant or platform-level:
 *  - identity resolution during authentication (a user's email must be matched
 *    before any tenant is known),
 *  - listing the tenants a user belongs to for the workspace switcher (FR-1.4),
 *  - SuperAdmin tenant administration (FR-1.5, FR-14.1).
 *
 * It cannot touch asset/review/licence/audit data — that is denied at the
 * database-permission level (§5.3), not by convention.
 */
export async function withPlatform<T>(fn: (db: typeof platformPrisma) => Promise<T>): Promise<T> {
  return fn(platformPrisma);
}

/** The tenant-scoped transaction client for the current async context. */
export function tenantDb(): TenantClient {
  const store = storage.getStore();
  if (!store) throw new TenantContextMissingError('tenantDb()');
  return store.db;
}

/** The active tenant id, or a thrown error when there is no context. */
export function currentTenantId(): string {
  const store = storage.getStore();
  if (!store) throw new TenantContextMissingError('currentTenantId()');
  return store.tenantId;
}

/** Non-throwing variant, for code paths that adapt to the presence of a context. */
export function tryCurrentTenantId(): string | undefined {
  return storage.getStore()?.tenantId;
}

/** True when the current async context is tenant-scoped. */
export function hasTenantContext(): boolean {
  return storage.getStore() !== undefined;
}
