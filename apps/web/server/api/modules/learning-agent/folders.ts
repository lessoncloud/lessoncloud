import type { ApiApp } from '@/server/api/lib/router';
import {
  Prisma,
  createLearningFolder,
  setLearningItemFolders,
  updateLearningFolder,
  withTenant,
} from '@lessoncloud/db';
import { z } from 'zod';
import { NotFoundError, ConflictError } from '../../lib/errors';
import { PICTURE_MIME } from './pictures';
import { requirePrivateAuthor } from '../learning-hub/access';
const uuid = z.string().uuid();
const item = z.object({ kind: z.enum(['lesson', 'source']), itemId: uuid }).strict();
export async function learningFolderRoutes(app: ApiApp) {
  const auth = { preHandler: app.authenticate };
  app.get('/learning/folders', auth, async (request) => {
    const p = request.principal!;
    const { kind } = z
      .object({ kind: z.enum(['all', 'lesson', 'model', 'source']).default('all') })
      .parse(request.query);
    const membership: Prisma.LearningFolderItemWhereInput =
      kind === 'lesson'
        ? { planId: { not: null } }
        : kind === 'model'
          ? { source: { mime: 'model/gltf-binary', status: 'ready' } }
          : kind === 'source'
            ? {
                source: {
                  mime: { notIn: ['model/gltf-binary', 'application/x-void-model-views', PICTURE_MIME] },
                },
              }
            : {};
    return {
      folders: await withTenant(p.tenantId, (db) =>
        db.learningFolder.findMany({
          where: { ownerId: p.userId, ...(kind === 'all' ? {} : { scope: { in: [kind, 'all'] } }) },
          orderBy: [{ title: 'asc' }, { id: 'asc' }],
          include: {
            items: { where: membership, select: { planId: true, sourceId: true } },
            _count: {
              select: {
                threads: true,
                children: kind === 'all' ? true : { where: { scope: { in: [kind, 'all'] } } },
              },
            },
          },
        }),
      ),
    };
  });
  app.post('/learning/folders', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const data = z
      .object({
        title: z.string().trim().min(1).max(120),
        parentId: uuid.nullable().optional(),
        kind: z.enum(['lesson', 'source', 'model']).default('lesson'),
      })
      .strict()
      .parse(request.body);
    return reply.code(201).send({
      folder: await withTenant(p.tenantId, async (db) => {
        if (
          data.parentId &&
          !(await db.learningFolder.findFirst({
            where: { id: data.parentId, ownerId: p.userId, scope: { in: [data.kind, 'all'] } },
          }))
        )
          throw new NotFoundError('Folder');
        return createLearningFolder(
          db,
          p.tenantId,
          p.userId,
          data.title,
          data.parentId ?? null,
          data.kind,
        );
      }),
    });
  });
  app.patch('/learning/folders/:id', auth, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const { id } = z.object({ id: uuid }).parse(request.params);
    const changes = z
      .object({
        title: z.string().trim().min(1).max(120).optional(),
        parentId: uuid.nullable().optional(),
      })
      .strict()
      .refine((v) => v.title !== undefined || v.parentId !== undefined)
      .parse(request.body);
    return withTenant(p.tenantId, async (db) => {
      const result = await updateLearningFolder(db, p.userId, id, changes);
      if ('error' in result) {
        if (result.error === 'not_found') throw new NotFoundError('Folder');
        throw new ConflictError(
          result.error === 'cycle'
            ? 'A folder cannot be moved into itself or one of its subfolders.'
            : 'A folder with that name already exists in this location.',
        );
      }
      return result;
    });
  });
  app.delete('/learning/folders/:id', auth, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const { id } = z.object({ id: uuid }).parse(request.params);
    return withTenant(p.tenantId, async (db) => {
      if (!(await db.learningFolder.deleteMany({ where: { id, ownerId: p.userId } })).count)
        throw new NotFoundError('Folder');
      return { removed: true, materialsKept: true };
    });
  });
  app.post('/learning/folders/items', auth, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const data = item
      .extend({ folderIds: z.array(uuid).max(100) })
      .strict()
      .parse(request.body);
    return withTenant(p.tenantId, async (db) => {
      if (
        !(await setLearningItemFolders(
          db,
          p.tenantId,
          p.userId,
          data.kind,
          data.itemId,
          data.folderIds,
        ))
      )
        throw new NotFoundError('Material or folder');
      return { saved: true };
    });
  });
  app.post('/learning/folders/organize', auth, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const data = z
      .object({
        items: z.array(item).min(1).max(100),
        folderIds: z.array(uuid).max(100),
        operation: z.enum(['move', 'add', 'remove']),
      })
      .strict()
      .parse(request.body);
    return withTenant(p.tenantId, async (db) => {
      for (const target of [...data.items].sort((a, b) => a.itemId.localeCompare(b.itemId))) {
        const owned =
          target.kind === 'lesson'
            ? await db.lessonPlan.count({ where: { id: target.itemId, ownerId: p.userId } })
            : await db.learningSource.count({ where: { id: target.itemId, ownerId: p.userId } });
        if (!owned) throw new NotFoundError('Material');
        const rows = await db.learningFolderItem.findMany({
          where: {
            ...(target.kind === 'lesson' ? { planId: target.itemId } : { sourceId: target.itemId }),
            folder: { ownerId: p.userId },
          },
          select: { folderId: true },
        });
        const current = rows.map((r) => r.folderId);
        // Validate even removal destinations, so arbitrary foreign folder IDs never authorize a change.
        if (
          (await db.learningFolder.count({
            where: { id: { in: data.folderIds }, ownerId: p.userId },
          })) !== new Set(data.folderIds).size
        )
          throw new NotFoundError('Folder');
        const ids =
          data.operation === 'move'
            ? data.folderIds
            : data.operation === 'add'
              ? [...current, ...data.folderIds]
              : current.filter((id) => !data.folderIds.includes(id));
        if (
          !(await setLearningItemFolders(db, p.tenantId, p.userId, target.kind, target.itemId, ids))
        )
          throw new NotFoundError('Material or folder');
      }
      return { saved: true };
    });
  });
  app.get('/learning/materials', auth, async (request) => {
    const p = request.principal!;
    const q = z
      .object({
        kind: z.enum(['all', 'lesson', 'source', 'model']).default('all'),
        folders: z.string().optional(),
        unfiled: z.enum(['true', 'false']).default('false'),
        q: z.string().trim().max(200).default(''),
        publication: z.enum(['all', 'drafts', 'published']).default('all'),
        page: z.coerce.number().int().min(1).max(100000).default(1),
      })
      .parse(request.query);
    const ids = z
      .array(uuid)
      .max(100)
      .parse(q.folders?.split(',').filter(Boolean) ?? []);
    return withTenant(p.tenantId, async (db) => {
      if (
        (await db.learningFolder.count({ where: { id: { in: ids }, ownerId: p.userId } })) !==
        new Set(ids).size
      )
        throw new NotFoundError('Folder');
      const folderFilter = (column: Prisma.Sql) =>
        q.unfiled === 'true'
          ? Prisma.sql`NOT EXISTS(SELECT 1 FROM learning_folder_items fi WHERE ${column})`
          : ids.length
            ? Prisma.sql`EXISTS(SELECT 1 FROM learning_folder_items fi WHERE ${column} AND fi.folder_id IN (${Prisma.join(ids)}))`
            : Prisma.sql`TRUE`;
      // Raw SQL bypasses the tenant filter, so every table is scoped to the tenant here.
      const material = Prisma.sql`
        WITH material AS (
          SELECT l.id, l.title, 'lesson' AS kind, 'lesson' AS mime, 'ready' AS status, l.updated_at AS modifiedAt,
            (SELECT JSON_ARRAYAGG(fi.folder_id) FROM learning_folder_items fi WHERE fi.plan_id = l.id) AS folderIds,
            IF(EXISTS(SELECT 1 FROM lesson_plan_releases r WHERE r.plan_id = l.id AND r.reviewed = 1), 'published', 'draft') AS publication,
            (SELECT CASE WHEN r.visibility <> 'private' THEN r.visibility
                WHEN EXISTS(SELECT 1 FROM lesson_shares sh WHERE sh.release_id = r.id AND sh.revoked_at IS NULL) THEN 'link'
                ELSE 'private' END
              FROM lesson_plan_releases r WHERE r.plan_id = l.id AND r.reviewed = 1
              ORDER BY r.revision DESC LIMIT 1) AS audience,
            l.revision > COALESCE((SELECT MAX(r.revision) FROM lesson_plan_releases r
              WHERE r.plan_id = l.id AND r.reviewed = 1), l.revision) AS outdated,
            l.created_at AS createdAt
          FROM lesson_plans l
          WHERE l.tenant_id = ${p.tenantId} AND l.owner_id = ${p.userId}
            AND ${q.kind === 'all' || q.kind === 'lesson'}
            AND (${q.publication === 'all'} OR EXISTS(SELECT 1 FROM lesson_plan_releases r WHERE r.plan_id = l.id AND r.reviewed = 1) = ${q.publication === 'published'})
            AND ${folderFilter(Prisma.sql`fi.plan_id = l.id`)}
          UNION ALL
          SELECT s.id, s.title, 'source',
            -- Saved scenes are stored as library models; list them as what they are.
            IF(s.storage_path = 'scene:json',
              IF(JSON_EXTRACT(s.metadata, '$.simulation') = true,
                'application/x-lessoncloud-simulation', 'application/x-lessoncloud-scene'),
              s.mime),
            s.status, s.created_at,
            (SELECT JSON_ARRAYAGG(fi.folder_id) FROM learning_folder_items fi WHERE fi.source_id = s.id),
            NULL, NULL, 0, s.created_at
          FROM learning_sources s
          WHERE s.tenant_id = ${p.tenantId} AND s.owner_id = ${p.userId}
            AND ${q.publication === 'all'} AND s.mime NOT IN ('application/x-void-model-views', ${PICTURE_MIME})
            AND (s.mime <> 'model/gltf-binary' OR s.status = 'ready')
            AND ${q.kind === 'all' || q.kind === 'source' || q.kind === 'model'}
            AND (${q.kind !== 'model'} OR s.mime = 'model/gltf-binary')
            AND (${q.kind !== 'source'} OR s.mime <> 'model/gltf-binary')
            AND ${folderFilter(Prisma.sql`fi.source_id = s.id`)}
        ), filtered AS (SELECT * FROM material WHERE LOCATE(LOWER(${q.q}), LOWER(title)) > 0)`;
      const [counted] = await db.$queryRaw<{ total: bigint }[]>(
        Prisma.sql`${material} SELECT COUNT(*) AS total FROM filtered`,
      );
      const page = await db.$queryRaw<
        {
          id: string;
          title: string;
          kind: string;
          mime: string;
          status: string;
          modifiedAt: Date;
          folderIds: string | string[] | null;
          publication: 'draft' | 'published' | null;
          audience: 'private' | 'link' | 'institution' | 'public' | null;
          outdated: number | bigint | boolean | null;
          createdAt: Date;
        }[]
      >(
        Prisma.sql`${material} SELECT * FROM filtered ORDER BY modifiedAt DESC, id DESC LIMIT 50 OFFSET ${(q.page - 1) * 50}`,
      );
      return {
        items: page.map(({ outdated, createdAt, audience, ...row }) => ({
          ...row,
          ...(row.kind === 'lesson'
            ? { audience, outdated: Number(outdated ?? 0) > 0, createdAt: new Date(createdAt).toISOString() }
            : {}),
          modifiedAt: new Date(row.modifiedAt).toISOString(),
          // MySQL returns JSON already read; MariaDB returned its text.
          folderIds: typeof row.folderIds === 'string' ? (JSON.parse(row.folderIds) as string[]) : (row.folderIds ?? []),
        })),
        total: Number(counted?.total ?? 0),
        page: q.page,
      };
    });
  });
}
