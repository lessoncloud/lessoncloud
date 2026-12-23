import { RoleName } from './generated/client';
import { withPlatform } from './tenant';

/** The fixed, platform-defined role set (§3.6). */
export const ROLE_DEFINITIONS: readonly { name: RoleName; description: string }[] = [
  { name: RoleName.Learner, description: 'Studies lessons and explores learning resources.' },
  {
    name: RoleName.SuperAdmin,
    description: 'Platform operator; manages tenants and global configuration.',
  },
  {
    name: RoleName.TenantAdmin,
    description: 'Manages one organization: users, roles, API keys and settings.',
  },
  {
    name: RoleName.Creator,
    description: 'Produces or sources 3D assets and submits them for review.',
  },
  {
    name: RoleName.Assessor,
    description: 'Reviews assets and approves, rejects or requests revisions.',
  },
  { name: RoleName.Developer, description: 'Consumes the REST API programmatically.' },
  { name: RoleName.Viewer, description: 'Read-only access to the published catalogue.' },
];

// Gateway writes commit individually. Resolve the role before creating any account rows.
export function ensureRole(name: RoleName) {
  return withPlatform(async (db) => {
    const lookup = { where: { name }, select: { id: true } };
    const existing = await db.role.findUnique(lookup);
    if (existing) return existing;

    // Concurrent first signups can safely fill the same missing catalogue entries.
    await db.role.createMany({ data: [...ROLE_DEFINITIONS], skipDuplicates: true });
    return db.role.findUniqueOrThrow(lookup);
  });
}
