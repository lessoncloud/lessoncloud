import type { TenantClient } from './tenant';

export async function createLearningFolder(
  db: TenantClient,
  tenantId: string,
  ownerId: string,
  title: string,
  parentId: string | null = null,
  scope: 'all' | 'lesson' | 'source' | 'model' = 'all',
) {
  const name = title.trim();
  if (!name || name.length > 120)
    throw new Error('Use a folder name between 1 and 120 characters.');
  await db.$queryRaw`SELECT id FROM users WHERE id=${ownerId}::uuid FOR UPDATE`;
  if (parentId) {
    const parent = await db.learningFolder.findFirst({ where: { id: parentId, ownerId } });
    if (!parent) throw new Error('Folder not found.');
    if (scope === 'all') scope = parent.scope as typeof scope;
    if (parent.scope !== 'all' && parent.scope !== scope)
      throw new Error('Choose a parent in the same workspace.');
  }
  const existing = await db.learningFolder.findFirst({
    where: { ownerId, parentId, scope, title: { equals: name, mode: 'insensitive' } },
  });
  if (existing) return existing;
  if ((await db.learningFolder.count({ where: { ownerId } })) >= 100)
    throw new Error('Your workspace supports up to 100 folders.');
  return db.learningFolder.create({ data: { tenantId, ownerId, title: name, parentId, scope } });
}

export async function updateLearningFolder(
  db: TenantClient,
  ownerId: string,
  id: string,
  changes: { title?: string; parentId?: string | null },
) {
  await db.$queryRaw`SELECT id FROM users WHERE id=${ownerId}::uuid FOR UPDATE`;
  const folder = await db.learningFolder.findFirst({ where: { id, ownerId } });
  if (!folder) return { error: 'not_found' } as const;
  const parentId = changes.parentId === undefined ? folder.parentId : changes.parentId;
  let next = parentId;
  const visited = new Set<string>([id]);
  while (next) {
    if (visited.has(next)) return { error: 'cycle' } as const;
    visited.add(next);
    const parent = await db.learningFolder.findFirst({
      where: { id: next, ownerId },
      select: { parentId: true, scope: true },
    });
    if (!parent) return { error: 'not_found' } as const;
    if (parent.scope !== 'all' && parent.scope !== folder.scope) return { error: 'scope' } as const;
    next = parent.parentId;
  }
  const title = changes.title?.trim() ?? folder.title;
  if (!title || title.length > 120) return { error: 'name' } as const;
  if (
    await db.learningFolder.findFirst({
      where: {
        ownerId,
        parentId,
        scope: folder.scope,
        id: { not: id },
        title: { equals: title, mode: 'insensitive' },
      },
    })
  )
    return { error: 'duplicate' } as const;
  return { folder: await db.learningFolder.update({ where: { id }, data: { title, parentId } }) };
}

/** Validate every reference before changing any membership. One item may live in many folders. */
export async function setLearningItemFolders(
  db: TenantClient,
  tenantId: string,
  ownerId: string,
  kind: 'lesson' | 'source',
  itemId: string,
  folderIds: string[],
) {
  let ids = [...new Set(folderIds)];
  if (ids.length > 100) throw new Error('Choose at most 100 folders.');
  await db.$queryRaw`SELECT id FROM users WHERE id=${ownerId}::uuid FOR UPDATE`;
  const owned =
    kind === 'lesson'
      ? await db.lessonPlan.findFirst({ where: { id: itemId, ownerId }, select: { id: true } })
      : await db.learningSource.findFirst({
          where: { id: itemId, ownerId },
          select: { id: true, mime: true },
        });
  if (
    !owned ||
    (await db.learningFolder.count({ where: { id: { in: ids }, ownerId } })) !== ids.length
  )
    return false;

  const scope =
    kind === 'lesson'
      ? 'lesson'
      : 'mime' in owned && owned.mime === 'model/gltf-binary'
        ? 'model'
        : 'source';
  const requested = await db.learningFolder.findMany({ where: { id: { in: ids }, ownerId } });
  const resolved: string[] = [];
  for (const folder of requested) {
    if (folder.scope === 'all' || folder.scope === scope) {
      resolved.push(folder.id);
      continue;
    }
    const path = [folder];
    const seen = new Set([folder.id]);
    let parent = folder.parentId;
    while (parent) {
      if (seen.has(parent)) throw new Error('Folder hierarchy contains a cycle.');
      seen.add(parent);
      const node = await db.learningFolder.findFirst({ where: { id: parent, ownerId } });
      if (!node) return false;
      path.unshift(node);
      parent = node.parentId;
    }
    let destination: string | null = null;
    for (const node of path)
      destination = (
        await createLearningFolder(db, tenantId, ownerId, node.title, destination, scope)
      ).id;
    if (destination) resolved.push(destination);
  }
  ids = [...new Set(resolved)];
  // Serialize edits to the same item; callers run in an owner-scoped transaction.
  if (kind === 'lesson')
    await db.$queryRaw`SELECT id FROM lesson_plans WHERE id=${itemId}::uuid FOR UPDATE`;
  else await db.$queryRaw`SELECT id FROM learning_sources WHERE id=${itemId}::uuid FOR UPDATE`;
  const target = kind === 'lesson' ? { planId: itemId } : { sourceId: itemId };
  await db.learningFolderItem.deleteMany({
    where: { ...target, folder: { ownerId }, folderId: { notIn: ids } },
  });
  await db.learningFolderItem.createMany({
    data: ids.map((folderId) => ({ tenantId, folderId, ...target })),
    skipDuplicates: true,
  });
  return true;
}
