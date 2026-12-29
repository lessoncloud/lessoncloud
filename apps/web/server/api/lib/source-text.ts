import { withTenant } from '@lessoncloud/db';
import type { AuthPrincipal } from '@lessoncloud/types';
import type { SourceText } from './source-excerpt';

export interface AttachedSources {
  readonly texts: SourceText[];
  /** Titles of ready sources with no words in them, such as photos and scans. */
  readonly unread: string[];
  /** Titles still being read, and titles that could not be. */
  readonly waiting: string[];
  readonly failed: string[];
  /** Ids that are not this teacher's, or were deleted. */
  readonly missing: number;
}

/** The words of the teacher's own attached sources, as the reader worker saved them. */
export async function attachedSources(p: AuthPrincipal, ids: readonly string[]): Promise<AttachedSources> {
  const wanted = [...new Set(ids)];
  const rows = wanted.length
    ? await withTenant(p.tenantId, (db) =>
        db.learningSource.findMany({
          where: { id: { in: wanted }, ownerId: p.userId },
          select: { id: true, title: true, mime: true, status: true, passages: true },
        }),
      )
    : [];
  const found = { texts: [] as SourceText[], unread: [] as string[], waiting: [] as string[], failed: [] as string[] };
  for (const id of wanted) {
    const row = rows.find((r) => r.id === id);
    if (!row || row.mime === 'model/gltf-binary') continue;
    if (row.status === 'extracting') found.waiting.push(row.title);
    else if (row.status !== 'ready') found.failed.push(row.title);
    else {
      const passages = (Array.isArray(row.passages) ? (row.passages as { text?: unknown }[]) : [])
        .map((x) => (typeof x?.text === 'string' ? x.text.trim() : ''))
        .filter(Boolean);
      if (passages.length) found.texts.push({ title: row.title, passages });
      else found.unread.push(row.title);
    }
  }
  return { ...found, missing: wanted.length - rows.length };
}
