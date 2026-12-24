import { recordAudit, withTenant } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import { z } from 'zod';

/**
 * Every Sketchfab model the server downloads for a user is recorded with the SHA-256 of the
 * file it served. When that user then uploads the same file to their library, the upload is
 * matched to this record and keeps the model's Sketchfab ID, so it is listed among the 3D
 * Experiences. Unlike the signed proof the browser carries, this does not depend on the
 * browser passing anything back.
 */
const ACTION = 'sketchfab.download';
const download = z.object({
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  uid: z.string().regex(/^[a-f0-9]{32}$/),
  name: z.string(),
  url: z.string(),
  author: z.string(),
  license: z.string(),
  thumbnail: z.string().nullable(),
  aiUseAllowed: z.boolean(),
});
export type SketchfabDownload = z.infer<typeof download>;

export async function recordSketchfabDownload(p: AuthPrincipal, item: SketchfabDownload) {
  await withTenant(p.tenantId, (db) =>
    recordAudit(
      {
        action: ACTION,
        entityType: 'sketchfab_model',
        entityId: item.uid,
        actorId: p.userId,
        afterState: item,
      },
      db,
    ),
  );
}

/** The Sketchfab model this user downloaded in the last day whose file has this SHA-256. */
export async function findSketchfabDownload(
  p: AuthPrincipal,
  sha256: string,
): Promise<SketchfabDownload | null> {
  const rows = await withTenant(p.tenantId, (db) =>
    db.auditLog.findMany({
      where: {
        tenantId: p.tenantId,
        actorId: p.userId,
        action: ACTION,
        createdAt: { gte: new Date(Date.now() - 24 * 3600_000) },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { afterState: true },
    }),
  );
  for (const row of rows) {
    const parsed = download.safeParse(row.afterState);
    if (parsed.success && parsed.data.sha256 === sha256) return parsed.data;
  }
  return null;
}
