/** Everything the person's lessons are made from, for My sources: books, 3D models, pictures and files. */
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { collectUsed, type AuthPrincipal, type UsedAssets } from '@lessoncloud/types';

export async function usedAssets(p: AuthPrincipal): Promise<UsedAssets> {
  // Both reads go in one round trip. Only the parts of a lesson that name an asset are read.
  const [lessons, sources] = await gatewayQuery([
    {
      sql: `SELECT id, title,
          JSON_EXTRACT(definition, '$.references') AS refs,
          JSON_EXTRACT(definition, '$.sections[*].visual') AS visuals,
          JSON_EXTRACT(definition, '$.sections[*].activity.scene') AS scenes,
          JSON_EXTRACT(definition, '$.sourceIds') AS source_ids
        FROM lesson_plans WHERE tenant_id = ? AND owner_id = ? ORDER BY updated_at DESC LIMIT 300`,
      params: [p.tenantId, p.userId],
    },
    {
      sql: `SELECT id, title, mime,
          JSON_EXTRACT(metadata, '$.thumbnailLink') IS NOT NULL AS thumb,
          JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.viewsSourceId')) AS views,
          JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.provenance.author')) AS author,
          JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.provenance.license')) AS license
        FROM learning_sources WHERE tenant_id = ? AND owner_id = ?
          AND mime NOT IN ('application/x-lessoncloud-picture', 'application/x-void-model-views') LIMIT 2000`,
      params: [p.tenantId, p.userId],
    },
  ]);
  const text = (value: unknown) => (value === null || value === undefined || value === 'null' ? null : String(value));
  return collectUsed(
    ((lessons?.rows ?? []) as unknown[][]).map(([id, title, references, visuals, scenes, sourceIds]) => ({
      id: String(id), title: String(title), references, visuals, scenes, sourceIds,
    })),
    ((sources?.rows ?? []) as unknown[][]).map(([id, title, mime, thumb, views, author, license]) => ({
      id: String(id), title: String(title), mime: String(mime), thumbnail: Number(thumb) === 1,
      views: text(views), author: text(author), license: text(license),
    })),
  );
}
