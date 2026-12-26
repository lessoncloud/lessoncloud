import { learningFileSize, withTenant } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import type { ApiEnv } from '../../env';
import { modelClient } from '../learning-agent/model-storage';

type SourceSize = {
  mime: string;
  path: string | null;
  bytes: string | number | null;
};

export async function storageUsage(p: AuthPrincipal, env: ApiEnv) {
  const { tenantId, userId } = p;
  const [sources, lessons] = await withTenant(tenantId, async (db) => {
    // Project only lengths, never the lesson definitions or model geometry.
    const rows = await db.$queryRaw<SourceSize[]>`
      SELECT mime, storage_path AS path,
        CASE WHEN storage_path = 'scene:json' THEN OCTET_LENGTH(metadata)
             WHEN storage_path IS NULL THEN OCTET_LENGTH(passages)
             ELSE JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.size')) END AS bytes
      FROM learning_sources
      WHERE tenant_id = ${tenantId} AND owner_id = ${userId} AND status <> 'uploading'`;
    const [plans] = await db.$queryRaw<{ bytes: bigint }[]>`
      SELECT
        (SELECT COALESCE(SUM(OCTET_LENGTH(definition)), 0) FROM lesson_plans
         WHERE tenant_id = ${tenantId} AND owner_id = ${userId}) +
        (SELECT COALESCE(SUM(OCTET_LENGTH(definition) + OCTET_LENGTH(source_excerpts)), 0)
         FROM lesson_plan_releases WHERE tenant_id = ${tenantId} AND owner_id = ${userId}) AS bytes`;
    return [rows, Number(plans?.bytes ?? 0)] as const;
  });

  const totals = { library: 0, sources: 0, lessons };
  const managed = sources.filter((row) => row.path === 'mss:glb');
  const usage = managed.length
    ? await modelClient(env)?.ownerUsage(userId).catch(() => null)
    : null;
  if (usage) totals.library = usage.logicalBytes;
  let incomplete = managed.length > 0 && !usage;
  // Older uploads did not persist their lengths. Bound concurrent metadata requests.
  for (let i = 0; i < sources.length; i += 6) {
    await Promise.all(sources.slice(i, i + 6).map(async ({ path, mime, bytes }) => {
      if (path === 'mss:glb' && usage) return;
      const group = mime === 'model/gltf-binary' || mime === 'application/x-void-model-views'
        ? 'library' : 'sources';
      const size = bytes != null ? Number(bytes) : path
        ? await learningFileSize(path, env.STAGING_DIR).catch(() => NaN) : NaN;
      if (Number.isSafeInteger(size) && size >= 0) totals[group] += size;
      else incomplete = true;
    }));
  }
  return { ...totals, incomplete };
}
