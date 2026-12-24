/**
 * Saves what Leo made.
 *
 * jobs.php stores Leo's answer on the task as it arrives. Leo cannot write anything else, so the
 * first request that reads the finished task turns it into the lesson draft, images, folder changes
 * and chat reply. The gateway has no transactions and two tabs may ask at once, so every step can
 * safely run twice: new rows get ids derived from the task, and the chat reply is added only once.
 */
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  createLearningFolder,
  learningStorageRoot,
  setLearningItemFolders,
  updateLearningFolder,
  withTenant,
  writeLearningFile,
  type Prisma,
  type TenantClient,
} from '@lessoncloud/db';
import {
  attachLessonIllustration,
  leoResultSchema,
  type AuthPrincipal,
  type LeoOperation,
} from '@lessoncloud/types';
import { ZodError, type z } from 'zod';
import { AppError, NotFoundError, ValidationError } from '../../lib/errors';
import { validatePlan } from '../lesson-plans/service';

type Task = Prisma.LearningTaskGetPayload<Record<string, never>>;
type Result = Record<string, unknown>;
type Parsed = z.output<typeof leoResultSchema>;
interface TurnInput {
  threadId?: string;
  context?: {
    sourceIds?: string[];
    folderIds?: string[];
    privateModelId?: string;
    plan?: { id: string } | null;
  };
}

const json = (value: unknown) => value as Prisma.InputJsonValue;
const needsSettling = (task: { status: string; result: unknown }) =>
  task.status === 'completed' && (task.result as { leo?: unknown } | null)?.leo === 1;

/** The same task always produces the same ids, so a repeat finds the row it made before. */
function derivedId(taskId: string, name: string): string {
  const hex = createHash('sha256').update(`${taskId}:${name}`).digest('hex');
  const variant = ((parseInt(hex[16]!, 16) & 3) | 8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Creates a row unless it is already there, including when another request wins the race. */
async function createOnce(exists: () => Promise<unknown>, create: () => Promise<unknown>) {
  if (await exists()) return;
  try {
    await create();
  } catch (error) {
    if (!(await exists())) throw error;
  }
}

async function saveImages(p: AuthPrincipal, taskId: string, parsed: Parsed, stagingDir: string) {
  const saved: { sourceId: string; sectionId?: string; title: string }[] = [];
  for (const [index, image] of parsed.images.entries()) {
    const bytes = Buffer.from(image.data, 'base64');
    if (bytes.subarray(0, 4).toString() !== 'RIFF' || bytes.subarray(8, 12).toString() !== 'WEBP')
      throw new ValidationError('The generated image could not be read. Try again.');
    const id = derivedId(taskId, `image-${index}`);
    await createOnce(
      () =>
        withTenant(p.tenantId, (db) =>
          db.learningSource.findFirst({ where: { id }, select: { id: true } }),
        ),
      async () => {
        const storagePath = await writeLearningFile(
          join(learningStorageRoot(stagingDir), p.tenantId, id),
          bytes,
          stagingDir,
          image.mime,
        );
        return withTenant(p.tenantId, (db) =>
          db.learningSource.create({
            data: {
              id,
              tenantId: p.tenantId,
              ownerId: p.userId,
              title: image.title,
              mime: image.mime,
              storagePath,
              passages: [],
              metadata: {
                generated: true,
                reviewed: false,
                model: image.model,
                runId: taskId,
                generatedAt: new Date().toISOString(),
              },
            },
          }),
        );
      },
    );
    saved.push({
      sourceId: id,
      sectionId: image.sectionId,
      title: image.title,
    });
  }
  return saved;
}

async function runOperation(
  db: TenantClient,
  p: AuthPrincipal,
  operation: LeoOperation,
  context: NonNullable<TurnInput['context']>,
  result: Result,
) {
  if (operation.action === 'find_lessons' || operation.action === 'find_models') {
    const query = { ownerId: p.userId, title: { contains: operation.query } };
    const options = {
      select: { id: true, title: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
    } as const;
    const found =
      operation.action === 'find_lessons'
        ? await db.lessonPlan.findMany({ where: query, ...options })
        : await db.learningSource.findMany({
            where: { ...query, mime: 'model/gltf-binary', status: 'ready' },
            ...options,
          });
    result[operation.action === 'find_lessons' ? 'lessons' : 'models'] = found;
    const what = operation.action === 'find_lessons' ? 'lesson' : 'model';
    result.message = found.length
      ? `I found ${found.length} ${what}${found.length === 1 ? '' : 's'} in your workspace.`
      : `I could not find a ${what}${operation.query ? ` matching “${operation.query}”` : ''} in your workspace.`;
    return;
  }
  const resolveId = (id: string | null | undefined) => {
    if (id !== 'previous') return id;
    if (typeof result.folderId !== 'string')
      throw new ValidationError('The folder step before this one did not finish.');
    return result.folderId;
  };
  let folder: { id: string; title: string };
  if (operation.action === 'rename_folder' || operation.action === 'move_folder') {
    const updated = await updateLearningFolder(
      db,
      p.userId,
      resolveId(operation.folderId)!,
      operation.action === 'rename_folder'
        ? { title: operation.title }
        : { parentId: resolveId(operation.parentId) ?? null },
    );
    if ('error' in updated)
      throw new ValidationError(
        updated.error === 'cycle'
          ? 'A folder cannot be moved into its own subfolder.'
          : updated.error === 'duplicate'
            ? 'A folder with that name already exists there.'
            : 'That folder is not available.',
      );
    folder = updated.folder!;
    result.message =
      operation.action === 'rename_folder'
        ? `Renamed the folder to “${folder.title}”.`
        : `Moved “${folder.title}”.`;
  } else {
    const id = operation.action === 'organize_folder' ? resolveId(operation.folderId) : undefined;
    const existing = id
      ? await db.learningFolder.findFirst({ where: { id, ownerId: p.userId } })
      : null;
    if (id && !existing) throw new NotFoundError('Folder');
    if (!existing && !operation.title) throw new ValidationError('Name the folder to use.');
    folder =
      existing ??
      (await createLearningFolder(
        db,
        p.tenantId,
        p.userId,
        operation.title!,
        (operation.action === 'create_folder' && resolveId(operation.parentId)) || null,
        operation.scope ??
          (context.plan
            ? 'lesson'
            : context.privateModelId
              ? 'model'
              : context.sourceIds?.length
                ? 'source'
                : 'lesson'),
      ));
    if (operation.action === 'organize_folder') {
      const items = [
        ...(context.plan ? [{ kind: 'lesson' as const, id: context.plan.id }] : []),
        ...[
          ...new Set([
            ...(context.sourceIds ?? []),
            ...(context.privateModelId ? [context.privateModelId] : []),
          ]),
        ].map((itemId) => ({ kind: 'source' as const, id: itemId })),
      ];
      if (!items.length)
        throw new ValidationError('Select a lesson, model or source to organize first.');
      for (const item of items)
        await addToFolders(db, p, item.kind, item.id, [folder.id], operation.operation === 'move');
      result.message = `${operation.operation === 'move' ? 'Moved' : 'Added'} the selected material to “${folder.title}”.`;
    } else result.message = `Created “${folder.title}”. This conversation is now in that folder.`;
  }
  result.folderId = folder.id;
  result.folderTitle = folder.title;
}

async function addToFolders(
  db: TenantClient,
  p: AuthPrincipal,
  kind: 'lesson' | 'source',
  id: string,
  folderIds: string[],
  replace = false,
) {
  const current = replace
    ? []
    : await db.learningFolderItem.findMany({
        where: {
          ...(kind === 'lesson' ? { planId: id } : { sourceId: id }),
          folder: { ownerId: p.userId },
        },
        select: { folderId: true },
      });
  const ids = [...new Set([...current.map((item) => item.folderId), ...folderIds])];
  if (!(await setLearningItemFolders(db, p.tenantId, p.userId, kind, id, ids)))
    throw new ValidationError('The selected folder or material is no longer available.');
}

async function build(p: AuthPrincipal, task: Task, stagingDir: string): Promise<Result> {
  const parsed = leoResultSchema.parse(task.result);
  const input = task.input as TurnInput & {
    planId?: string;
    baseRevision?: number;
  };
  const context = input.context ?? {};
  // These are decided here, never taken from the worker.
  const {
    leo: _leo,
    planId: _planId,
    sourceId: _sourceId,
    folderId: _folderId,
    ...reply
  } = parsed.reply;
  const result: Result = { ...reply };

  const images = await saveImages(p, task.id, parsed, stagingDir);
  let definition = parsed.definition;
  const illustrations: {
    sourceId: string;
    sectionId: string;
    title: string;
  }[] = [];
  if (definition)
    for (const image of images) {
      if (!image.sectionId || definition.sourceIds.length >= 20) continue;
      try {
        definition = attachLessonIllustration(definition, image.sectionId, image.sourceId);
        illustrations.push({ ...image, sectionId: image.sectionId });
      } catch {
        // The picture stays in My sources; a lesson is never lost over an optional illustration.
      }
    }
  if (illustrations.length) result.illustrations = illustrations;
  const standalone = images.find(
    (image) => !illustrations.some((i) => i.sourceId === image.sourceId),
  );
  if (standalone)
    Object.assign(result, {
      sourceId: standalone.sourceId,
      image: true,
      reviewed: false,
    });

  if (definition) {
    await validatePlan(p, definition);
    if (parsed.planId) {
      // A revision is a proposal: the person's draft changes only when they apply it.
      if (parsed.planId !== (input.planId ?? context.plan?.id))
        throw new ValidationError('The proposal is for a different lesson.');
      Object.assign(result, {
        planId: parsed.planId,
        baseRevision: parsed.baseRevision,
        proposal: true,
        definition,
      });
    } else {
      const id = derivedId(task.id, 'plan');
      const saved = definition;
      await withTenant(p.tenantId, (db) =>
        createOnce(
          () => db.lessonPlan.findFirst({ where: { id }, select: { id: true } }),
          () =>
            db.lessonPlan.create({
              data: {
                id,
                tenantId: p.tenantId,
                ownerId: p.userId,
                title: saved.title,
                definition: json(saved),
              },
            }),
        ),
      );
      result.planId = id;
    }
  }

  await withTenant(p.tenantId, async (db) => {
    for (const operation of parsed.operations)
      await runOperation(db, p, operation, context, result);
    if (task.kind !== 'agent_turn') return;
    const thread = await db.learningThread.findFirst({
      where: { id: input.threadId, ownerId: p.userId },
      select: { folderId: true },
    });
    const folderIds = [
      ...(context.folderIds?.length
        ? context.folderIds
        : thread?.folderId
          ? [thread.folderId]
          : []),
      ...(typeof result.folderId === 'string' ? [result.folderId] : []),
    ];
    if (!folderIds.length) return;
    // A folder deleted while Leo worked must not cost the person their lesson.
    const file = (kind: 'lesson' | 'source', id: string) =>
      addToFolders(db, p, kind, id, folderIds).catch((error: unknown) => {
        if (!(error instanceof ValidationError)) throw error;
      });
    if (typeof result.planId === 'string' && !result.proposal) await file('lesson', result.planId);
    for (const image of images) await file('source', image.sourceId);
  });
  return result;
}

/** Adds the assistant's message to the conversation, once, whatever else is being saved. */
async function addReply(p: AuthPrincipal, task: Task, result: Result, content: string) {
  const { threadId } = task.input as TurnInput;
  if (!threadId) return;
  for (let attempt = 0; attempt < 5; attempt++) {
    const done = await withTenant(p.tenantId, async (db) => {
      const thread = await db.learningThread.findFirst({
        where: { id: threadId, ownerId: p.userId },
      });
      if (!thread) return true; // The conversation was deleted; the lesson is still saved.
      const messages = thread.messages as { role: string; taskId?: string }[];
      if (messages.some((m) => m.role === 'assistant' && m.taskId === task.id)) return true;
      const saved = await db.learningThread.updateMany({
        where: { id: threadId, revision: thread.revision },
        data: {
          revision: { increment: 1 },
          ...(typeof result.folderId === 'string' ? { folderId: result.folderId } : {}),
          messages: json([...messages, { role: 'assistant', content, taskId: task.id, result }]),
        },
      });
      return saved.count > 0;
    });
    if (done) return;
  }
  throw new Error('The conversation kept changing while a reply was being saved.');
}

async function settle(p: AuthPrincipal, task: Task, stagingDir: string): Promise<Task> {
  let data: { status: string; error: string | null; result: Result | null };
  try {
    const result = await build(p, task, stagingDir);
    if (task.kind === 'agent_turn')
      await addReply(p, task, result, String(result.message ?? 'Your work is ready.'));
    data = { status: 'completed', error: null, result };
  } catch (error) {
    const known = error instanceof AppError && error.statusCode < 500;
    // A database or storage outage: leave the task as it is, so the next poll tries again.
    if (!known && !(error instanceof ZodError)) throw error;
    console.error(`[learning] could not save the result of task ${task.id}:`, error);
    data = {
      status: 'failed',
      error: known
        ? error.message.slice(0, 191)
        : 'The AI returned a lesson that did not pass our checks. Try again.',
      result: null,
    };
  }
  return withTenant(p.tenantId, async (db) => {
    const saved = await db.learningTask.update({
      where: { id: task.id },
      data: {
        ...data,
        result: data.result === null ? { discarded: true } : json(data.result),
      },
    });
    // The job row keeps a second copy, images included. It has served its purpose.
    await db.job.updateMany({
      where: { id: task.id },
      data: { result: { settled: true } },
    });
    return saved;
  });
}

const running = new Map<string, Promise<Task>>();
export function settleTask(p: AuthPrincipal, task: Task, stagingDir: string): Promise<Task> {
  if (!needsSettling(task)) return Promise.resolve(task);
  const current =
    running.get(task.id) ?? settle(p, task, stagingDir).finally(() => running.delete(task.id));
  running.set(task.id, current);
  return current;
}

/** For pages that list work: saves anything Leo finished while nobody was watching. */
export async function settleFinishedTasks(p: AuthPrincipal, stagingDir: string): Promise<void> {
  const tasks = await withTenant(p.tenantId, (db) =>
    db.learningTask.findMany({
      where: {
        ownerId: p.userId,
        status: 'completed',
        result: { path: '$.leo', equals: 1 },
      },
      orderBy: { createdAt: 'asc' },
      take: 5,
    }),
  );
  for (const task of tasks)
    await settleTask(p, task, stagingDir).catch((error: unknown) =>
      console.error(`[learning] task ${task.id} is still waiting to be saved:`, error),
    );
}
