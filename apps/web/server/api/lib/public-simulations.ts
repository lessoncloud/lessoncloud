import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { shareCode } from './share-code';

export type PublicSimulation = { id: string; title: string; author: string; code: string };

/**
 * Simulations their authors listed publicly, newest first, for the galleries. A listing is
 * `metadata.listed` (when) on the saved scene, and always has a public link (`shareNonce`).
 */
export async function publicSimulations(key: string): Promise<PublicSimulation[]> {
  const [r] = await gatewayQuery([
    {
      sql: `SELECT s.id, s.tenant_id, s.title, u.full_name,
          JSON_UNQUOTE(JSON_EXTRACT(s.metadata, '$.shareNonce')) AS nonce
        FROM learning_sources s JOIN users u ON u.id = s.owner_id
        WHERE s.storage_path = 'scene:json' AND s.status = 'ready'
          AND JSON_EXTRACT(s.metadata, '$.listed') IS NOT NULL
          AND JSON_EXTRACT(s.metadata, '$.shareNonce') IS NOT NULL
        ORDER BY JSON_UNQUOTE(JSON_EXTRACT(s.metadata, '$.listed')) DESC
        LIMIT 60`,
      params: [],
    },
  ]);
  return ((r?.rows ?? []) as string[][]).map(([id, tenantId, title, author, nonce]) => ({
    id: id!,
    title: title!,
    author: author!,
    code: shareCode(key, tenantId!, id!, nonce!),
  }));
}
