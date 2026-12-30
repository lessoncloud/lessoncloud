/**
 * Tenant administration (SRS FR-1.1–1.5, FR-14.3, §3.5).
 *
 * Scope boundary worth stating explicitly: **tenant creation is not here.** FR-1.1
 * describes self-service signup, which is implemented in `POST /auth/register`
 * because the first TenantAdmin's session is established in the same transaction.
 * This module owns the tenant *lifecycle* afterwards.
 *
 * Listing and suspending workspaces is in the admin portal (apps/admin-app).
 */

import { recordAudit, withTenant } from '@lessoncloud/db';
import { stringList } from '@lessoncloud/db/json-list';
import type { AuthPrincipal, TenantSettingsInput } from '@lessoncloud/types';

import { ForbiddenError, NotFoundError } from '../../lib/errors';

export interface TenantDetail {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly status: 'active' | 'suspended';
  readonly suspendedReason: string | null;
  readonly createdAt: string;
  readonly settings: {
    defaultPolycountBudget: number | null;
    requiredMetadataFields: string[];
    allowedCategories: string[];
  };
  readonly counts: { users: number; assets: number; licenses: number; pendingReview: number };
}

export interface TenantsService {
  detail(principal: AuthPrincipal): Promise<TenantDetail>;
  updateSettings(
    principal: AuthPrincipal,
    input: TenantSettingsInput,
  ): Promise<TenantDetail['settings']>;
}

export function createTenantsService(): TenantsService {
  async function loadDetail(principal: AuthPrincipal): Promise<TenantDetail> {
    return withTenant(principal.tenantId, async (db) => {
      const [tenant, settings, users, assets, licenses, pendingReview] = await Promise.all([
        db.tenant.findUnique({
          where: { id: principal.tenantId },
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            suspendedReason: true,
            createdAt: true,
          },
        }),
        db.tenantSettings.findUnique({ where: { tenantId: principal.tenantId } }),
        db.user.count({ where: { tenantId: principal.tenantId } }),
        db.asset.count({ where: { tenantId: principal.tenantId } }),
        db.license.count({ where: { tenantId: principal.tenantId } }),
        db.asset.count({
          // "Awaiting a human decision" per §5.1's lifecycle: the AI could not
          // classify confidently, or it has been routed for review manually.
          where: {
            tenantId: principal.tenantId,
            status: { in: ['pending', 'needs_manual_review'] },
          },
        }),
      ]);

      if (!tenant) throw new NotFoundError('Workspace');

      return {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        status: tenant.status,
        suspendedReason: tenant.suspendedReason,
        createdAt: tenant.createdAt.toISOString(),
        settings: {
          defaultPolycountBudget: settings?.defaultPolycountBudget ?? null,
          requiredMetadataFields: stringList(settings?.requiredMetadataFields),
          allowedCategories: stringList(settings?.allowedCategories),
        },
        counts: { users, assets, licenses, pendingReview },
      };
    });
  }

  async function detail(principal: AuthPrincipal): Promise<TenantDetail> {
    return loadDetail(principal);
  }

  /**
   * FR-14.3 — tenant-level defaults applied at upload time.
   *
   * Gated on `tenant:manage`, which the §3.6 matrix grants to SuperAdmin only
   * ("Manage tenants"). TenantAdmin holds `tenant:manage-users` — user and role
   * administration — but not workspace policy. See docs/VS-SDD-2.0-data-model.md
   * §4 for the open question this raises with FR-14.3.
   */
  async function updateSettings(
    principal: AuthPrincipal,
    input: TenantSettingsInput,
  ): Promise<TenantDetail['settings']> {
    if (!principal.permissions.includes('tenant:manage-users'))
      throw new ForbiddenError('Only the institution administrator can change workspace settings');
    const actorLabel = `${principal.fullName} <${principal.email}>`;

    await withTenant(principal.tenantId, async (db) => {
      const before = await db.tenantSettings.findUnique({
        where: { tenantId: principal.tenantId },
      });

      const next = {
        defaultPolycountBudget:
          input.defaultPolycountBudget === undefined
            ? (before?.defaultPolycountBudget ?? null)
            : input.defaultPolycountBudget,
        requiredMetadataFields: input.requiredMetadataFields,
        allowedCategories: input.allowedCategories,
      };

      await db.tenantSettings.upsert({
        where: { tenantId: principal.tenantId },
        create: { tenantId: principal.tenantId, ...next },
        update: next,
      });

      await recordAudit(
        {
          action: 'tenant.settings_updated',
          entityType: 'tenant',
          entityId: principal.tenantId,
          actorId: principal.userId,
          actorLabel,
          beforeState: before
            ? {
                defaultPolycountBudget: before.defaultPolycountBudget,
                requiredMetadataFields: before.requiredMetadataFields,
                allowedCategories: before.allowedCategories,
              }
            : null,
          afterState: next,
        },
        db,
      );
    });

    return (await loadDetail(principal)).settings;
  }

  return { detail, updateSettings };
}
