import { lessonCampaign } from '../../lib/campaign';
import { mssCatalog } from '../../lib/mss-catalog';
import { MssClient, mssConfig } from '../../lib/mss';
import { modelPickerRoutes } from './model-picker';
import { learningFolderRoutes } from './folders';
import { safeLearningProgress } from '../learning-hub/telemetry';
import { learningRunRoutes } from './runs';
import { withTenant, createLearningFolder, type Prisma } from '@lessoncloud/db';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import { confirmedOutlineSchema, outlineProblems } from '@lessoncloud/types';
import { lessonWizardRoutes } from './lesson-wizard';
import { homeIntentRoutes } from './home-intent';
import { pictureRoutes } from './pictures';
import { modelPlanRoutes } from './model-plan';
import { lessonFocusRoutes } from './lesson-focus';
import type { ApiEnv } from '../../env';
import type { JobProducer } from '../../lib/jobs';
import { ConflictError, NotFoundError, ValidationError } from '../../lib/errors';
import { requirePrivateAuthor } from '../learning-hub/access';
import {
  enqueueLearningTask,
  expireAbandonedTasks,
  refundFailedTasks,
  sweepAbandonedTasksSoon,
} from '../learning-hub/tasks';
import { startAgentTurn } from './agent-runner';
import { lessonAsset } from '../lesson-plans/service';
import { resolveAgentMode } from '@lessoncloud/types';
import { importModel, modelClient } from './model-storage';
import { sketchfabModel } from '../tools/sketchfab';
const uuid = z.string().uuid(),
  params = z.object({ id: uuid });
export async function learningAgentRoutes(
  app: ApiApp,
  { env, producer }: { env: ApiEnv; producer: JobProducer },
) {
  const auth = { preHandler: app.authenticate };
  await learningRunRoutes(app);
  await modelPickerRoutes(app);
  const pickerQuery = z.object({
    q: z.string().trim().max(100).optional(),
    cursor: z.string().max(500).optional(),
    limit: z.coerce.number().int().min(1).max(60).optional(),
  });
  app.get('/learning/model-picker/mss', auth, async (request) => {
    const query = pickerQuery.parse(request.query);
    // Without a page size: the whole catalogue, as before (lesson wizard, lesson home).
    if (!query.limit)
      return { items: (await mssCatalog(env)).filter((item) => /^[a-f0-9]{32}$/i.test(item.uid)) };
    const config = mssConfig(env);
    if (!config) throw new ConflictError('The model library is not set up.', 'MSS_NOT_CONFIGURED');
    const page = await new MssClient(config).listModels({
      q: query.q || undefined,
      cursor: query.cursor,
      limit: query.limit,
    });
    const items = [];
    for (const model of page.items) {
      const uid = model.sketchfabUids.find((id) => /^[a-f0-9]{32}$/i.test(id));
      if (uid)
        items.push({ uid, title: model.displayName?.trim() || 'Untitled model', count: model.annotationCount });
    }
    return { items, nextCursor: page.nextCursor || null };
  });
  await learningFolderRoutes(app);
  lessonWizardRoutes(app, env);
  homeIntentRoutes(app, env);
  pictureRoutes(app);
  modelPlanRoutes(app, env);
  lessonFocusRoutes(app, env);
  app.get('/learning/progress', auth, async (request) => {
    const p = request.principal!,
      grants = await withTenant(p.tenantId, (db) =>
        db.lessonGrant.findMany({
          where: { ownerId: p.userId },
          select: { releaseTenantId: true },
        }),
      );
    const tenants = [...new Set([p.tenantId, ...grants.map((g) => g.releaseTenantId)])].slice(
        0,
        30,
      ),
      rows = [];
    for (const tenant of tenants) {
      const studies = await withTenant(tenant, (db) =>
        db.lessonStudy.findMany({
          where: { ownerId: p.userId },
          include: { release: { select: { id: true, definition: true } } },
          orderBy: { updatedAt: 'desc' },
          take: 50,
        }),
      );
      for (const s of studies) {
        const definition = s.release.definition as { title: string; sections: unknown[] };
        const state = s.state as {
          completed: string[];
          activities: Record<string, { mistakes: number }>;
        };
        rows.push({
          id: s.releaseId,
          tenantId: tenant,
          title: definition.title,
          completed: state.completed.length,
          total: definition.sections.length,
          mistakes: Object.values(state.activities).reduce((n, a) => n + a.mistakes, 0),
          updatedAt: s.updatedAt,
        });
      }
    }
    return { lessons: rows };
  });
  app.post('/learning/agent/images', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = z
      .object({
        prompt: z.string().trim().min(5).max(2000),
        title: z.string().trim().min(2).max(200).optional(),
      })
      .strict()
      .parse(request.body);
    // Mig renders the image from the queued job; the browser polls the task.
    const task = await enqueueLearningTask(env, producer, p, 'image_generate', input);
    return reply.code(202).send({ task });
  });
  app.post('/learning/agent/activity/:id/retry', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const { id } = params.parse(request.params);
    const previous = await withTenant(p.tenantId, (db) =>
      db.learningTask.findFirst({
        where: { id, ownerId: p.userId, kind: 'image_generate', status: 'failed' },
      }),
    );
    if (!previous) throw new NotFoundError('Failed image request');
    return reply.code(202).send({
      task: await enqueueLearningTask(env, producer, p, 'image_generate', previous.input),
    });
  });
  app.get('/learning/agent/activity', auth, async (request, reply) => {
    reply.header('cache-control', 'private, no-store');
    const p = request.principal!;
    const { cursor } = z.object({ cursor: uuid.optional() }).parse(request.query);
    // Opening the history closes work that has sat for an hour without progress, and refunds it.
    let closed = 0;
    const tasks = await withTenant(p.tenantId, async (db) => {
      if (!cursor) closed = await expireAbandonedTasks(db, p.userId);
      return db.learningTask.findMany({
        where: { ownerId: p.userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 51,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true,
          kind: true,
          status: true,
          progress: true,
          error: true,
          createdAt: true,
          input: true,
          result: true,
        },
      });
    });
    if (closed || tasks.some((t) => t.status === 'failed' || t.status === 'expired'))
      await refundFailedTasks(p).catch(() => undefined);
    sweepAbandonedTasksSoon();
    const stopped = tasks.slice(0, 50).filter((t) => t.status === 'failed' || t.status === 'expired');
    const refunded = new Set<string>();
    if (stopped.length) {
      const [rows] = await gatewayQuery([
        {
          sql: `SELECT event_key FROM credit_transactions WHERE user_id = ? AND event_key IN (${stopped
            .map(() => '?')
            .join(',')})`,
          params: [p.userId, ...stopped.map((t) => `refund:${t.id}`)],
        },
      ]).catch(() => [undefined]);
      for (const [key] of (rows?.rows ?? []) as [string][]) refunded.add(key.slice('refund:'.length));
    }
    return {
      imageAvailable: true,
      nextCursor: tasks.length > 50 ? tasks[49]!.id : null,
      tasks: tasks.slice(0, 50).map((task) => {
        const input = task.input as {
          threadId?: string;
          planId?: string;
          request?: { topic?: string };
          context?: { message?: string };
          instruction?: string;
          prompt?: string;
        };
        const result = task.result as {
          planId?: string;
          modelId?: string;
          sourceId?: string;
          format?: string;
        } | null;
        return {
          id: task.id,
          kind: task.kind,
          status: task.status,
          progress: safeLearningProgress(task.progress),
          error: task.error,
          refunded: refunded.has(task.id),
          createdAt: task.createdAt,
          title: (
            input.context?.message ??
            input.request?.topic ??
            input.instruction ??
            input.prompt ??
            ''
          ).slice(0, 200),
          threadId: input.threadId,
          planId: result?.planId ?? input.planId,
          modelId: result?.modelId,
          sourceId: result?.sourceId,
          format: result?.format,
        };
      }),
    };
  });
  app.get('/learning/agent/threads', auth, async (request, reply) => {
    reply.header('cache-control', 'private, no-store');
    const p = request.principal!;
    const { cursor } = z.object({ cursor: uuid.optional() }).parse(request.query);
    return withTenant(p.tenantId, async (db) => {
      const rows = await db.learningThread.findMany({
        where: { ownerId: p.userId },
        select: { id: true, title: true, folderId: true, updatedAt: true },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: 51,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      return {
        threads: rows.slice(0, 50),
        nextCursor: rows.length > 50 ? rows[49]!.id : null,
        folders: await db.learningFolder.findMany({
          where: { ownerId: p.userId },
          orderBy: { createdAt: 'desc' },
        }),
      };
    });
  });
  app.post('/learning/agent/folders', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const { title } = z
      .object({ title: z.string().trim().min(1).max(120) })
      .strict()
      .parse(request.body);
    const folder = await withTenant(p.tenantId, (db) =>
      createLearningFolder(db, p.tenantId, p.userId, title),
    );
    return reply.code(201).send({ folder });
  });
  app.post('/learning/agent/threads', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = z
      .object({
        title: z.string().trim().min(1).max(200).default('New conversation'),
        folderId: uuid.optional(),
      })
      .strict()
      .parse(request.body ?? {});
    const thread = await withTenant(p.tenantId, async (db) => {
      if (
        input.folderId &&
        !(await db.learningFolder.findFirst({ where: { id: input.folderId, ownerId: p.userId } }))
      )
        throw new NotFoundError('Folder');
      return db.learningThread.create({
        data: { tenantId: p.tenantId, ownerId: p.userId, ...input, messages: [] },
      });
    });
    return reply.code(201).send({ thread });
  });
  app.get('/learning/agent/threads/:id', auth, async (request, reply) => {
    reply.header('cache-control', 'private, no-store');
    const p = request.principal!,
      { id } = params.parse(request.params);
    const thread = await withTenant(p.tenantId, (db) =>
      db.learningThread.findFirst({ where: { id, ownerId: p.userId } }),
    );
    if (!thread) throw new NotFoundError('Conversation');
    const ids = [
      ...new Set(
        (thread.messages as { taskId?: string }[])
          .map((m) => m.taskId)
          .filter((id): id is string => !!id),
      ),
    ].slice(-100);
    const tasks = await withTenant(p.tenantId, (db) =>
      db.learningTask.findMany({
        where: { id: { in: ids }, ownerId: p.userId },
        select: {
          id: true,
          kind: true,
          status: true,
          progress: true,
          error: true,
          createdAt: true,
        },
      }),
    );
    // The saved lesson-creation state is served by its own endpoint; it is not chat history.
    const { lessonSession: _lessonSession, ...chat } = thread;
    return {
      thread: chat,
      tasks: tasks.map((task) => ({ ...task, progress: safeLearningProgress(task.progress) })),
    };
  });
  app.patch('/learning/agent/threads/:id', auth, async (request) => {
    requirePrivateAuthor(request.principal!);
    const p = request.principal!,
      { id } = params.parse(request.params),
      input = z
        .object({
          title: z.string().trim().min(1).max(200).optional(),
          folderId: uuid.nullable().optional(),
        })
        .strict()
        .parse(request.body);
    return withTenant(p.tenantId, async (db) => {
      if (!(await db.learningThread.findFirst({ where: { id, ownerId: p.userId } })))
        throw new NotFoundError('Conversation');
      if (
        input.folderId &&
        !(await db.learningFolder.findFirst({ where: { id: input.folderId, ownerId: p.userId } }))
      )
        throw new NotFoundError('Folder');
      const { lessonSession: _lessonSession, ...thread } = await db.learningThread.update({
        where: { id },
        data: input,
      });
      return { thread };
    });
  });
  app.delete('/learning/agent/threads/:id', auth, async (request) => {
    requirePrivateAuthor(request.principal!);
    const p = request.principal!,
      { id } = params.parse(request.params);
    const deleted = await withTenant(p.tenantId, (db) =>
      db.learningThread.deleteMany({ where: { id, ownerId: p.userId } }),
    );
    if (!deleted.count) throw new NotFoundError('Conversation');
    return { deleted: true };
  });
  app.post('/learning/agent/threads/:id/messages', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = params.parse(request.params);
    requirePrivateAuthor(p);
    const input = z
      .object({
        mode: z.enum(['plan', 'act']).default('act'),
        folderIds: z.array(uuid).max(100).optional(),
        visualPreference: z.enum(['ask', 'model', 'illustrations', 'none']).default('ask'),
        illustrations: z.enum(['auto', 'off']).default('auto'),
        approvedPlanTaskId: uuid.optional(),
        eventKey: uuid,
        revision: z.number().int().min(0),
        message: z.string().trim().min(1).max(4000),
        sourceIds: z.array(uuid).max(20).default([]),
        assetId: uuid.optional(),
        privateModelId: uuid.optional(),
        allowIllustrationsOnly: z.boolean().optional(),
        additionalModels: z
          .array(
            z
              .object({
                reference: z.string().regex(/^(private|asset):[a-f0-9-]{36}$/i),
                role: z.string().trim().max(120).optional(),
              })
              .strict(),
          )
          .max(8)
          .optional(),
        annotationWorkspace: z.boolean().optional(),
        selectedAnnotationId: z
          .string()
          .regex(/^[a-zA-Z0-9_-]{1,80}$/)
          .optional(),
        durationMinutes: z.number().int().min(5).max(180).default(30),
        audience: z.string().min(2).max(200).default('Learners aged 13+'),
        planId: uuid.optional(),
        outline: confirmedOutlineSchema.optional(),
      })
      .strict()
      .parse(request.body);
    if (input.outline) {
      // Lessons only show models from the teacher's own library, in LessonCloud's viewer: never a
      // Sketchfab embed. A Sketchfab pick is swapped for the library copy the wizard saved; one
      // that was never saved stops the build with a clear message.
      const isSketchfab = (r: string | null | undefined): r is string => !!r && /^sketchfab:/i.test(r);
      const outline = input.outline;
      if ([...outline.models.map((m) => m.reference), ...outline.sections.map((s) => s.modelReference)].some(isSketchfab)) {
        const own = await withTenant(p.tenantId, (db) =>
          db.learningSource.findMany({
            where: { ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready' },
            select: { id: true, metadata: true },
            orderBy: { createdAt: 'desc' },
          }),
        );
        const byUid = new Map<string, string>();
        for (const source of own) {
          const uid = (source.metadata as { provenance?: { uid?: unknown } } | null)?.provenance?.uid;
          if (typeof uid === 'string' && !byUid.has(uid.toLowerCase())) byUid.set(uid.toLowerCase(), source.id);
        }
        const titleOf = (ref: string) => outline.models.find((m) => m.reference === ref)?.title ?? 'A model';
        // A model MSS already holds (picked from the shared catalogue) joins the teacher's library
        // here, from MSS's own copy: nothing is downloaded from Sketchfab.
        const client = modelClient(env);
        const missing = [
          ...new Set(
            [...outline.models.map((m) => m.reference), ...outline.sections.map((s) => s.modelReference)]
              .filter(isSketchfab)
              .map((r) => r.slice('sketchfab:'.length).toLowerCase())
              .filter((uid) => !byUid.has(uid)),
          ),
        ];
        if (client)
          await Promise.all(
            missing.map(async (uid) => {
              const title = titleOf(outline.models.find((m) => m.reference.toLowerCase() === `sketchfab:${uid}`)?.reference ?? '');
              const meta = await fetch(`https://api.sketchfab.com/v3/models/${uid}`, {
                signal: AbortSignal.timeout(15_000),
              })
                .then((r) => (r.ok ? r.json() : null))
                .then((raw) => (raw ? sketchfabModel(raw) : null))
                .catch(() => null);
              const model = await importModel(
                p,
                client,
                `${meta?.name ?? title}.glb`,
                async () => {
                  throw new ValidationError(
                    `“${title}” isn’t in MSS yet. Go back to the 3D models step and press Plan the class to add it.`,
                  );
                },
                {
                  provider: 'sketchfab',
                  uid,
                  url: meta?.url ?? `https://sketchfab.com/3d-models/${uid}`,
                  author: meta?.author ?? '',
                  license: meta?.license ?? '',
                  ...(meta ? { thumbnail: meta.thumbnail, aiUseAllowed: meta.aiUseAllowed } : {}),
                  name: meta?.name ?? title,
                },
              ).catch(() => null);
              if (model?.id) byUid.set(uid, model.id);
            }),
          );
        const swap = (ref: string) => {
          const id = byUid.get(ref.slice('sketchfab:'.length).toLowerCase());
          if (!id)
            throw new ValidationError(
              `“${titleOf(ref)}” isn’t in your library yet. Go back to the 3D models step and press Plan the class to add it, or choose another model.`,
            );
          return `private:${id}`;
        };
        input.outline = {
          ...outline,
          models: outline.models.map((m) => (isSketchfab(m.reference) ? { ...m, reference: swap(m.reference) } : m)),
          sections: outline.sections.map((s) =>
            isSketchfab(s.modelReference) ? { ...s, modelReference: swap(s.modelReference) } : s,
          ),
        };
        const known = new Set(
          [
            ...(input.privateModelId ? [`private:${input.privateModelId}`] : []),
            ...(input.additionalModels ?? []).map((m) => m.reference),
          ].map((r) => r.toLowerCase()),
        );
        const added = input.outline.models
          .filter((m) => m.reference.startsWith('private:') && !known.has(m.reference.toLowerCase()))
          .map((m) => ({ reference: m.reference }));
        if (added.length) input.additionalModels = [...(input.additionalModels ?? []), ...added];
      }
      // The confirmed outline is checked here too, so a hand-crafted request cannot skip the rules
      // the wizard enforces before its Confirm button turns on.
      const problems = outlineProblems(
        input.outline,
        input.durationMinutes,
        input.outline.models.map((m) => m.reference),
      );
      if (problems.length) throw new ValidationError(problems.join(' '));
      const chosen = new Set(
        [
          ...(input.privateModelId ? [`private:${input.privateModelId}`] : []),
          ...(input.assetId ? [`asset:${input.assetId}`] : []),
          ...(input.additionalModels ?? []).map((m) => m.reference),
        ].map((r) => r.toLowerCase()),
      );
      if (
        input.outline.models.some(
          (m) => !m.reference.startsWith('sketchfab:') && !chosen.has(m.reference.toLowerCase()),
        )
      )
        throw new ValidationError(
          'Every library model in the outline must be one of your selected models.',
        );
      input.mode = 'act';
    }
    const thread = await withTenant(p.tenantId, (db) =>
      db.learningThread.findFirst({ where: { id, ownerId: p.userId } }),
    );
    if (!thread) throw new NotFoundError('Conversation');
    if (!input.outline) input.mode = resolveAgentMode(input.message, input.mode).mode;
    const messages = thread.messages as {
      role: string;
      content: string;
      eventKey?: string;
      taskId?: string;
      result?: { planId?: string };
    }[];
    const duplicate = messages.find((m) => m.eventKey === input.eventKey);
    if (duplicate) {
      if (duplicate.content !== input.message)
        throw new ConflictError('A message key cannot be reused.');
      const saved = duplicate.taskId
        ? await withTenant(p.tenantId, (db) =>
            db.learningTask.findFirst({
              where: { id: duplicate.taskId, ownerId: p.userId },
              select: { input: true },
            }),
          )
        : null;
      const savedMode = (saved?.input as { context?: { mode?: string } } | undefined)?.context
        ?.mode;
      return {
        taskId: duplicate.taskId,
        threadId: id,
        mode: savedMode ?? input.mode,
        duplicate: true,
      };
    }
    if (thread.revision !== input.revision)
      throw new ConflictError('This conversation changed. Reload before sending.');
    if (messages.length >= 100) throw new ConflictError('Start a new conversation to continue.');
    // Nothing attached, nothing to look up.
    const sources = input.sourceIds.length
      ? await withTenant(p.tenantId, (db) =>
          db.learningSource.count({
            where: { id: { in: input.sourceIds }, ownerId: p.userId, status: 'ready' },
          }),
        )
      : 0;
    if (sources !== new Set(input.sourceIds).size)
      throw new ValidationError('Choose your own ready sources.');
    let asset = input.assetId ? await lessonAsset(p, input.assetId) : null;
    let model = input.privateModelId
      ? await withTenant(p.tenantId, (db) =>
          db.learningSource.findFirst({
            where: {
              id: input.privateModelId,
              ownerId: p.userId,
              mime: 'model/gltf-binary',
              status: 'ready',
            },
          }),
        )
      : null;
    if (input.privateModelId && !model) throw new NotFoundError('Private model');
    if (input.annotationWorkspace && !model)
      throw new ValidationError('Choose a private model for the annotation workspace.');
    if (
      input.selectedAnnotationId &&
      !(model?.metadata as { labels?: { id: string }[] } | null)?.labels?.some(
        (label) => label.id === input.selectedAnnotationId,
      )
    )
      throw new ValidationError(
        'The selected annotation changed. Reload the model before asking AI to edit it.',
      );
    const contextPlanId = input.annotationWorkspace
      ? undefined
      : (input.planId ??
        [...messages].reverse().find((m) => m.role === 'assistant' && m.result?.planId)?.result
          ?.planId);
    const plan = contextPlanId
      ? await withTenant(p.tenantId, (db) =>
          db.lessonPlan.findFirst({ where: { id: contextPlanId, ownerId: p.userId } }),
        )
      : null;
    if (contextPlanId && !plan) throw new NotFoundError('Lesson draft');
    const selected = plan?.definition as
      { sourceIds?: string[]; privateModelId?: string; assetId?: string } | undefined;
    if (
      !input.privateModelId &&
      !input.assetId &&
      !['illustrations', 'none'].includes(input.visualPreference)
    ) {
      if (selected?.privateModelId)
        model = await withTenant(p.tenantId, (db) =>
          db.learningSource.findFirst({
            where: {
              id: selected.privateModelId,
              ownerId: p.userId,
              mime: 'model/gltf-binary',
              status: 'ready',
            },
          }),
        );
      else if (selected?.assetId) asset = await lessonAsset(p, selected.assetId);
    }
    const annotation = model?.metadata as
      { labelsReviewed?: boolean; labels?: { sourceRefs?: { sourceId: string }[] }[] } | undefined;
    const annotationSources = annotation?.labelsReviewed
      ? (annotation.labels ?? []).flatMap((l) => (l.sourceRefs ?? []).map((r) => r.sourceId))
      : [];
    const selectedSources = [
      ...new Set([...input.sourceIds, ...(selected?.sourceIds ?? []), ...annotationSources]),
    ];
    if (selectedSources.length > 20)
      throw new ValidationError(
        'Choose at most 20 sources across your attachments, annotations and lesson.',
      );

    let approvedPlan: unknown;
    let approvedPlanMessage: string | undefined;
    const folderIds = input.folderIds?.length
      ? input.folderIds
      : thread.folderId
        ? [thread.folderId]
        : [];
    if (
      folderIds.length &&
      (await withTenant(p.tenantId, (db) =>
        db.learningFolder.count({ where: { id: { in: folderIds }, ownerId: p.userId } }),
      )) !== new Set(folderIds).size
    )
      throw new NotFoundError('Folder');
    if (input.approvedPlanTaskId) {
      if (input.mode !== 'act') throw new ValidationError('Start a reviewed plan in Act mode.');
      const proposal = await withTenant(p.tenantId, (db) =>
        db.learningTask.findFirst({
          where: {
            id: input.approvedPlanTaskId,
            ownerId: p.userId,
            kind: 'agent_turn',
            status: 'completed',
          },
        }),
      );
      const saved = proposal?.result as { planning?: boolean; proposal?: unknown } | undefined;
      if (
        !saved?.planning ||
        !saved.proposal ||
        (proposal!.input as { threadId?: string }).threadId !== id
      )
        throw new NotFoundError('Your reviewed plan');
      approvedPlan = saved.proposal;
      // The approval click says nothing about the lesson; keep the author's original wording.
      const original = (proposal!.input as { context?: { message?: unknown } }).context?.message;
      if (typeof original === 'string' && original.trim()) approvedPlanMessage = original;
    }
    // Resolve any additional selected models (for multi-model / layered lessons like outer + inner heart).
    const availableLessonModels: {
      reference: string;
      title: string;
      role?: string;
      annotationStudio?: unknown;
      visual:
        | { kind: 'private'; sourceId: string; title: string }
        | {
            kind: 'asset';
            assetId: string;
            media: {
              versionId: string;
              cid: string;
              format: string;
              name: string;
              polycount: number | null;
            };
          };
    }[] = [];
    const seenModelRefs = new Set<string>();
    const addModelEntry = (entry: (typeof availableLessonModels)[number]) => {
      if (seenModelRefs.has(entry.reference)) return;
      seenModelRefs.add(entry.reference);
      availableLessonModels.push(entry);
    };
    if (model) {
      const primaryRole = input.additionalModels?.find(
        (m) => m.reference.toLowerCase() === `private:${model.id}`.toLowerCase(),
      )?.role;
      const studio = (model.metadata as { annotationStudio?: unknown } | null)?.annotationStudio;
      addModelEntry({
        reference: `private:${model.id}`,
        title: model.title,
        ...(primaryRole ? { role: primaryRole } : {}),
        ...(studio ? { annotationStudio: studio } : {}),
        visual: { kind: 'private', sourceId: model.id, title: model.title.slice(0, 200) },
      });
    } else if (asset?.currentVersion?.ipfsCid) {
      const primaryRole = input.additionalModels?.find(
        (m) => m.reference.toLowerCase() === `asset:${asset.id}`.toLowerCase(),
      )?.role;
      addModelEntry({
        reference: `asset:${asset.id}`,
        title: asset.name,
        ...(primaryRole ? { role: primaryRole } : {}),
        visual: {
          kind: 'asset',
          assetId: asset.id,
          media: {
            versionId: asset.currentVersion.id,
            cid: asset.currentVersion.ipfsCid,
            format: asset.currentVersion.format,
            name: asset.name,
            polycount: asset.currentVersion.polycount,
          },
        },
      });
    }
    for (const extra of input.additionalModels ?? []) {
      const refLower = extra.reference.toLowerCase();
      if (seenModelRefs.has(refLower)) continue;
      const [kind, extraId] = refLower.split(':');
      if (!extraId) continue;
      if (kind === 'private') {
        const extraModel = await withTenant(p.tenantId, (db) =>
          db.learningSource.findFirst({
            where: {
              id: extraId,
              ownerId: p.userId,
              mime: 'model/gltf-binary',
              status: 'ready',
            },
          }),
        );
        if (!extraModel) throw new NotFoundError('Private model');
        const extraStudio = (extraModel.metadata as { annotationStudio?: unknown } | null)
          ?.annotationStudio;
        addModelEntry({
          reference: `private:${extraModel.id}`,
          title: extraModel.title,
          ...(extra.role ? { role: extra.role } : {}),
          ...(extraStudio ? { annotationStudio: extraStudio } : {}),
          visual: {
            kind: 'private',
            sourceId: extraModel.id,
            title: extraModel.title.slice(0, 200),
          },
        });
      } else if (kind === 'asset') {
        const extraAsset = await lessonAsset(p, extraId);
        if (!extraAsset?.currentVersion?.ipfsCid) throw new NotFoundError('Accessible model');
        addModelEntry({
          reference: `asset:${extraAsset.id}`,
          title: extraAsset.name,
          ...(extra.role ? { role: extra.role } : {}),
          visual: {
            kind: 'asset',
            assetId: extraAsset.id,
            media: {
              versionId: extraAsset.currentVersion.id,
              cid: extraAsset.currentVersion.ipfsCid,
              format: extraAsset.currentVersion.format,
              name: extraAsset.name,
              polycount: extraAsset.currentVersion.polycount,
            },
          },
        });
      }
    }

    const task = await enqueueLearningTask(
      env,
      producer,
      p,
      'agent_turn',
      {
        threadId: id,
        context: {
          ...input,
          folderIds,
          ...(approvedPlan ? { approvedPlan } : {}),
          ...(approvedPlanMessage ? { approvedPlanMessage } : {}),
          sourceIds: selectedSources,
          ...(model ? { privateModelId: model.id } : {}),
          ...(availableLessonModels.length ? { availableLessonModels } : {}),
          asset: asset
            ? {
                id: asset.id,
                name: asset.name,
                versionId: asset.currentVersion!.id,
                cid: asset.currentVersion!.ipfsCid,
                format: asset.currentVersion!.format,
                polycount: asset.currentVersion!.polycount,
                attribution: asset.currentVersion!.sourceAttribution ?? asset.name,
              }
            : null,
          model: model ? { id: model.id, title: model.title, metadata: model.metadata } : null,
          plan: plan ? { id: plan.id, revision: plan.revision, definition: plan.definition } : null,
        },
        messages: messages
          .slice(-12)
          .map((m) => ({ role: m.role, content: m.content }))
          .concat({ role: 'user', content: input.message }),
      },
      async (db, taskId) => {
        const current = await db.learningThread.findFirst({ where: { id, ownerId: p.userId } });
        if (!current) throw new NotFoundError('Conversation');
        if (current.revision !== input.revision)
          throw new ConflictError('This conversation changed. Reload before sending.');
        if (
          await db.learningTask.count({
            where: {
              ownerId: p.userId,
              kind: 'agent_turn',
              status: { in: ['queued', 'active', 'awaiting_approval'] },
              input: { path: '$.threadId', equals: id },
            },
          })
        )
          throw new ConflictError('Wait for the agent to finish this turn.');
        await db.learningThread.update({
          where: { id },
          data: {
            revision: { increment: 1 },
            title: messages.length ? thread.title : input.message.slice(0, 90),
            messages: [
              ...messages,
              { role: 'user', content: input.message, eventKey: input.eventKey, taskId },
            ] as Prisma.InputJsonValue,
          },
        });
      },
    );
    // The LessonCloud AI service writes it straight away, once this response is sent.
    if (task.status === 'queued') startAgentTurn(env, p, task.id, lessonCampaign(env.JWT_ACCESS_SECRET, p.userId, request.headers));
    return reply
      .code(202)
      .send({ taskId: task.id, threadId: id, status: task.status, mode: input.mode });
  });
}
