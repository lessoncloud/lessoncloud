/**
 * One-off: draws AI cover pictures for existing lessons and simulations that have none. Free for
 * their owners (no credits charged). Runs one picture at a time through the AI job queue, so the
 * AI worker on the PC must be running.
 *
 *   cd apps/web && npx tsx scripts/backfill-thumbnails.mts --dry-run
 *   cd apps/web && npx tsx scripts/backfill-thumbnails.mts [--limit 50] [--only lesson|scene]
 *   cd apps/web && npx tsx scripts/backfill-thumbnails.mts --redraw   (also covers made by an older prompt)
 *
 * Safe to stop and run again: items that got a picture are skipped.
 */
import { loadRootEnv } from '@lessoncloud/db/env';

loadRootEnv();
const { gatewayQuery } = await import('@lessoncloud/db/db-gateway');
const { createThumbnail, lessonThumbnailPrompt, sceneThumbnailPrompt, THUMBNAIL_PROMPT_VERSION } = await import(
  '../server/api/lib/thumbnails'
);

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const limit = Number(args[args.indexOf('--limit') + 1]) || 500;
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined;
// Covers from an older prompt version count as missing.
const redraw = args.includes('--redraw');
const current = `AND JSON_UNQUOTE(JSON_EXTRACT(c.provenance, '$.promptVersion')) = '${THUMBNAIL_PROMPT_VERSION}'`;

type Row = (string | null)[];
const [lessons, scenes] = await gatewayQuery([
  {
    sql: `SELECT p.id, p.tenant_id, p.owner_id, p.title, CAST(p.definition AS CHAR)
      FROM lesson_plans p
      WHERE NOT EXISTS (SELECT 1 FROM content_thumbnails c
        WHERE c.target_type = 'lesson' AND c.target_id = p.id ${redraw ? current : ''})
      ORDER BY p.updated_at DESC LIMIT ${limit}`,
  },
  {
    sql: `SELECT s.id, s.tenant_id, s.owner_id, s.title,
        CAST(JSON_EXTRACT(s.metadata, '$.scene.project') AS CHAR)
      FROM learning_sources s
      WHERE s.storage_path = 'scene:json' AND s.status = 'ready'
        AND JSON_EXTRACT(s.metadata, '$.simulation') = true
        AND NOT EXISTS (SELECT 1 FROM content_thumbnails c
          WHERE c.target_type = 'scene' AND c.target_id = s.id ${redraw ? current : ''})
      ORDER BY s.created_at DESC LIMIT ${limit}`,
  },
]);
const todo = [
  ...(only === 'scene' ? [] : ((lessons?.rows ?? []) as Row[]).map((r) => ({ type: 'lesson' as const, r }))),
  ...(only === 'lesson' ? [] : ((scenes?.rows ?? []) as Row[]).map((r) => ({ type: 'scene' as const, r }))),
];
console.log(
  `Without a cover: ${lessons?.rows?.length ?? 0} lessons, ${scenes?.rows?.length ?? 0} simulations.` +
    (dryRun ? ' (dry run, nothing drawn)' : ''),
);
if (dryRun) process.exit(0);

let made = 0,
  failed = 0;
for (const [n, { type, r }] of todo.entries()) {
  const [id, tenantId, ownerId, title, body] = r as string[];
  const started = Date.now();
  try {
    const parsed = body ? JSON.parse(body) : {};
    const ok = await createThumbnail({
      who: { tenantId: tenantId!, userId: ownerId! },
      type,
      targetId: id!,
      ownerId: ownerId!,
      prompt: type === 'lesson' ? lessonThumbnailPrompt(parsed) : sceneThumbnailPrompt(title!, parsed),
      charge: false,
      replace: redraw,
    });
    if (ok) made++;
    console.log(`${n + 1}/${todo.length} ${type} ${ok ? 'done' : 'skipped'} in ${((Date.now() - started) / 1000).toFixed(1)}s · ${title}`);
  } catch (e) {
    failed++;
    console.warn(`${n + 1}/${todo.length} ${type} failed · ${title}: ${(e as Error).message}`);
  }
}
console.log(`Finished: ${made} drawn, ${failed} failed.`);
process.exit(0);
