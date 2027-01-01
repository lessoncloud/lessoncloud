import { after } from 'next/server';
import { firstLesson, lessonCampaign } from '../../lib/campaign';
import { teamRoutes } from './teams';
import { redirectModel } from '../learning-agent/model-storage';
import { isScene, sendScene } from '../learning-agent/scenes';
import { isStoredImage, sendPicture } from '../learning-agent/pictures';
import { assertPublishAllowed, changeLessonAudience } from './licensing';
import { lessonLicenseTypeSchema } from '@lessoncloud/types';
import { sendAssetContent } from '../content/routes';
import { sendPrivateFile } from '../../lib/private-files';
import { readLearningFile, isLearningStoragePath } from '@lessoncloud/db';
import { lessonAnnotationRoutes } from './annotations';
import { startAgentTurn } from '../learning-agent/agent-runner';
import { lessonPreview } from './preview';
import { lessonRefill, syncLessonRefill } from '../../lib/lesson-refill';
import {
  createLessonShare,
  ensureLessonShare,
  lessonImpact,
  lessonShares,
  noteFirstCompletion,
} from './publishing';

import { resolve } from 'node:path';
import { withTenant, learningStorageRoot, recordAudit } from '@lessoncloud/db';
import {
  lessonPlanSchema,
  lessonPlanRequestSchema,
  lessonReviewSchema,
  learnerLessonPlan,
  learningActionSchema,
  initialLessonActivityState,
  experienceStateSchema,
  type AuthPrincipal,
  type ExperienceState,
  lessonTemplate,
  textbookReferences,
} from '@lessoncloud/types';
import { z } from 'zod';
import type { ApiApp } from '@/server/api/lib/router';
import type { ApiEnv } from '../../env';
import type { JobProducer } from '../../lib/jobs';
import { parseBody } from '../../lib/http';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors';
import { requirePrivateAuthor, requireTeacher } from '../learning-hub/access';
import { enqueueLearningTask } from '../learning-hub/tasks';
import { advanceLearning } from '../learning-hub/runtime';
import { starterActivity } from '../learning-hub/starters';
import {
  accessibleRelease,
  activeLessonShareId,
  digest,
  json,
  lessonAsset,
  ownedPlan,
  parsePlan,
  validatePlan,
} from './service';
import { lessonThumbnailPrompt, thumbnailInBackground } from '../../lib/thumbnails';
const idParams = z.object({ id: z.string().uuid() });
const releaseQuery = z.object({ tenant: z.string().uuid() });
interface StudyState {
  completed: string[];
  currentSection: string;
  activities: Record<string, ExperienceState>;
  events: Record<string, { hash: string; feedback: string }>;
  feedback: string;
}
const freshState = (section: string): StudyState => ({
  completed: [],
  currentSection: section,
  activities: {},
  events: {},
  feedback: '',
});
const publicState = (s: StudyState) => {
  const { events: _events, ...safe } = s;
  return safe;
};
export async function lessonPlanRoutes(
  app: ApiApp,
  { env, producer }: { env: ApiEnv; producer: JobProducer },
) {
  teamRoutes(app);
  lessonAnnotationRoutes(app, { env, producer });
  const auth = { preHandler: app.authenticate };
  const enqueue = (p: AuthPrincipal, kind: string, input: unknown) =>
    enqueueLearningTask(env, producer, p, kind, input);
  const owned = (p: AuthPrincipal, id: string) =>
    withTenant(p.tenantId, (db) => ownedPlan(db, p, id));
  app.get('/learning/lesson-plans', auth, async (request) => {
    const p = request.principal!;
    const [plans, grants] = await Promise.all([
      withTenant(p.tenantId, (db) =>
        db.lessonPlan.findMany({
          where: { ownerId: p.userId },
          select: {
            id: true,
            title: true,
            revision: true,
            updatedAt: true,
            definition: true,
            releases: {
              select: { id: true, revision: true, reviewed: true, visibility: true },
              orderBy: [{ reviewed: 'desc' }, { revision: 'desc' }],
              take: 1,
            },
          },
          orderBy: { updatedAt: 'desc' },
          take: 100,
        }),
      ),
      withTenant(p.tenantId, (db) =>
        db.lessonGrant.findMany({
          where: { ownerId: p.userId },
          take: 100,
          orderBy: { createdAt: 'desc' },
        }),
      ),
    ]);
    const shared = [];
    for (const g of grants) {
      try {
        const r = await accessibleRelease(p, g.releaseTenantId, g.releaseId);
        const study = await withTenant(r.tenantId, (db) =>
          db.lessonStudy.findUnique({
            where: { releaseId_ownerId: { releaseId: r.id, ownerId: p.userId } },
          }),
        );
        const def = parsePlan(r.definition);
        shared.push({
          id: r.id,
          tenantId: r.tenantId,
          title: def.title,
          durationMinutes: def.durationMinutes,
          preview: lessonPreview(def),
          completed: (study?.state as unknown as StudyState)?.completed.length ?? 0,
          total: def.sections.length,
        });
      } catch (e) {
        if (!(e instanceof NotFoundError)) throw e;
      }
    }
    const legacyLessons = await withTenant(p.tenantId, (db) =>
      db.lesson.findMany({
        where: { OR: [{ createdById: p.userId }, { isPublished: true }] },
        select: { id: true, title: true, isPublished: true },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
    );
    return {
      plans: plans.map(({ definition, ...p }) => ({
        ...p,
        preview: lessonPreview(parsePlan(definition)),
      })),
      shared,
      legacyLessons,
    };
  });
  app.post('/learning/lesson-plans/from-lesson/:id', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    requirePrivateAuthor(p);
    const legacy = await withTenant(p.tenantId, (db) =>
      db.lesson.findFirst({
        where: { id, OR: [{ createdById: p.userId }, { isPublished: true }] },
      }),
    );
    if (!legacy) throw new NotFoundError('Earlier lesson');
    const def = lessonTemplate({
      topic: legacy.title,
      audience: 'Learners aged 13+',
      durationMinutes: 30,
      instructions: '',
      sourceIds: [],
    });
    def.summary = legacy.summary;
    def.sections[1]!.body = legacy.narration;
    def.sections[4]!.body = legacy.summary;
    const questions = z
      .array(
        z.object({
          id: z.string(),
          prompt: z.string(),
          options: z.array(z.string()).min(2),
          correctOption: z.number().int().min(0),
          explanation: z.string(),
        }),
      )
      .safeParse(legacy.questions);
    if (!questions.success || questions.data.some((q) => q.correctOption >= q.options.length))
      throw new ValidationError(
        'The original quiz has an invalid answer key. Correct it before copying.',
      );
    if (questions.data.length) {
      const a = def.sections[3]!.activity!;
      a.steps = questions.data.slice(0, 30).map((q, i) => ({
        id: `legacy_${i}`,
        kind: 'choice',
        title: `Knowledge check ${i + 1}`,
        instruction: q.prompt,
        explanation: q.explanation,
        objectiveId: 'evidence',
        weight: 100,
        sourceRefs: [],
        choices: q.options.map((label, n) => ({ id: `option_${n}`, label })),
        correctIds: [`option_${q.correctOption}`],
      }));
      a.objectives = [{ id: 'evidence', label: `Explain the key ideas in ${legacy.title}` }];
    }
    const plan = await withTenant(p.tenantId, (db) =>
      db.lessonPlan.create({
        data: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          title: def.title,
          definition: json(parsePlan(def)),
        },
      }),
    );
    const campaign = lessonCampaign(env.JWT_ACCESS_SECRET, p.userId, request.headers);
    if (campaign) after(() => firstLesson(campaign, p.userId, plan.id));
    thumbnailInBackground({
      who: p,
      type: 'lesson',
      targetId: plan.id,
      ownerId: p.userId,
      prompt: lessonThumbnailPrompt(plan.definition),
      charge: true,
      lessonPlanId: plan.id,
    });
    return reply.code(201).send({ plan });
  });
  app.post('/learning/lesson-plans/examples/:key', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const { key } = z
      .object({ key: z.enum(['geometry', 'diagram', 'process']) })
      .parse(request.params);
    const activity = starterActivity(key)!;
    // First-party example text is embedded in the lesson rather than citing a nonexistent upload.
    for (const node of [...activity.blocks, ...activity.targets, ...activity.steps])
      node.sourceRefs = [];
    const def = lessonTemplate(
      {
        topic: activity.title,
        audience: 'Learners aged 13+',
        durationMinutes: 30,
        instructions: '',
        sourceIds: [],
      },
      activity,
    );
    def.summary = activity.summary;
    def.objectives = activity.objectives.map((x) => x.label);
    def.sections[1]!.body = activity.blocks.map((b) => b.text).join('\n\n');
    def.sections[2]!.kind = 'practice';
    def.sections[4]!.body =
      activity.targets.map((t) => `${t.label}: ${t.explanation}`).join('\n') || activity.summary;
    const plan = await withTenant(p.tenantId, (db) =>
      db.lessonPlan.create({
        data: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          title: def.title,
          definition: json(parsePlan(def)),
        },
      }),
    );
    const campaign = lessonCampaign(env.JWT_ACCESS_SECRET, p.userId, request.headers);
    if (campaign) after(() => firstLesson(campaign, p.userId, plan.id));
    thumbnailInBackground({
      who: p,
      type: 'lesson',
      targetId: plan.id,
      ownerId: p.userId,
      prompt: lessonThumbnailPrompt(plan.definition),
      charge: true,
      lessonPlanId: plan.id,
    });
    return reply.code(201).send({ plan });
  });
  app.post(
    '/learning/lesson-plans',
    { ...auth, bodyLimit: 8 * 1024 * 1024 },
    async (request, reply) => {
      const p = request.principal!;
      requirePrivateAuthor(p);
      const definition = parseBody(lessonPlanSchema, request.body);
      await validatePlan(p, definition);
      const plan = await withTenant(p.tenantId, (db) =>
        db.lessonPlan.create({
          data: {
            tenantId: p.tenantId,
            ownerId: p.userId,
            title: definition.title,
            definition: json(definition),
          },
        }),
      );
      const campaign = lessonCampaign(env.JWT_ACCESS_SECRET, p.userId, request.headers);
      if (campaign) after(() => firstLesson(campaign, p.userId, plan.id));
      thumbnailInBackground({
        who: p,
        type: 'lesson',
        targetId: plan.id,
        ownerId: p.userId,
        prompt: lessonThumbnailPrompt(definition),
        charge: true,
        lessonPlanId: plan.id,
      });
      return reply.code(201).send({ plan });
    },
  );
  app.get('/learning/lesson-plans/assets/:id', auth, async (request) => {
    const { id } = idParams.parse(request.params);
    const a = await lessonAsset(request.principal!, id);
    const v = a.currentVersion!;
    return {
      asset: {
        id: a.id,
        name: a.name,
        description: a.description,
        versionId: v.id,
        cid: v.ipfsCid,
        format: v.format,
        polycount: v.polycount,
        meshCount: (v.meshMetadata as { meshCount?: number } | null)?.meshCount ?? null,
        attribution: v.sourceAttribution ?? a.name,
        sourceUrl: v.sourceUrl,
        sourceLicense: v.sourceLicense,
      },
    };
  });
  app.post('/learning/lesson-plans/generate', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = parseBody(lessonPlanRequestSchema, request.body);
    if (!input.assetId && !input.privateModelId && !input.sketchfabUrl)
      throw new ValidationError(
        'Choose a 3D model before generating a lesson. Supporting images can be added around it.',
      );
    const asset = input.assetId ? await lessonAsset(p, input.assetId) : null;
    const sources = await withTenant(p.tenantId, (db) =>
      db.learningSource.count({
        where: { id: { in: input.sourceIds }, ownerId: p.userId, status: 'ready' },
      }),
    );
    if (sources !== new Set(input.sourceIds).size)
      throw new ValidationError('Choose ready private sources.');
    return reply.code(202).send({
      task: await enqueue(p, 'plan_generate', {
        request: input,
        asset: asset
          ? {
              id: asset.id,
              name: asset.name,
              description: asset.description,
              versionId: asset.currentVersion!.id,
              cid: asset.currentVersion!.ipfsCid,
              format: asset.currentVersion!.format,
              polycount: asset.currentVersion!.polycount,
              attribution: asset.currentVersion!.sourceAttribution ?? asset.name,
            }
          : null,
      }),
    });
  });
  app.get('/learning/lesson-plans/:id', auth, async (request) => {
    const p = request.principal!,
      plan = await owned(p, idParams.parse(request.params).id);
    const release = await withTenant(p.tenantId, (db) =>
      db.lessonPlanRelease.findFirst({
        where: { planId: plan.id },
        orderBy: [{ reviewed: 'desc' }, { revision: 'desc' }],
        select: {
          id: true,
          tenantId: true,
          revision: true,
          reviewed: true,
          visibility: true,
          licensing: true,
        },
      }),
    );
    const shared =
      !!release?.reviewed &&
      (await withTenant(p.tenantId, (db) =>
        db.lessonShare.count({ where: { releaseId: release.id, revokedAt: null } }),
      )) > 0;
    return { plan: { ...plan, release: release && { ...release, shared } } };
  });
  app.get('/learning/lesson-plans/:id/impact', auth, async (request) => {
    const p = request.principal!,
      plan = await owned(p, idParams.parse(request.params).id);
    return lessonImpact(p, plan.id);
  });
  /** Every saved version of a lesson: published releases and Study previews, oldest first. */
  app.get('/learning/lesson-plans/:id/history', auth, async (request) => {
    const p = request.principal!,
      plan = await owned(p, idParams.parse(request.params).id);
    const releases = await withTenant(p.tenantId, (db) =>
      db.lessonPlanRelease.findMany({
        where: { planId: plan.id },
        orderBy: [{ revision: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          tenantId: true,
          revision: true,
          reviewed: true,
          visibility: true,
          licensing: true,
          createdAt: true,
        },
      }),
    );
    return {
      plan: { revision: plan.revision, createdAt: plan.createdAt, updatedAt: plan.updatedAt },
      releases: releases.map(({ licensing, ...r }) => ({
        ...r,
        licenseStatus: (licensing as { status?: string } | null)?.status ?? null,
      })),
    };
  });
  app.patch(
    '/learning/lesson-plans/:id',
    { ...auth, bodyLimit: 8 * 1024 * 1024 },
    async (request) => {
      const p = request.principal!,
        { id } = idParams.parse(request.params);
      requirePrivateAuthor(p);
      const input = parseBody(
        z.object({ revision: z.number().int().min(0), definition: lessonPlanSchema }).strict(),
        request.body,
      );
      await validatePlan(p, input.definition);
      return withTenant(p.tenantId, async (db) => {
        const plan = await ownedPlan(db, p, id);
        if (plan.revision !== input.revision)
          throw new ConflictError('This draft changed in another tab. Reload it before saving.');
        return {
          plan: await db.lessonPlan.update({
            where: { id },
            data: {
              definition: json(input.definition),
              title: input.definition.title,
              revision: { increment: 1 },
              review: json({}),
            },
          }),
        };
      });
    },
  );
  // Deletes a lesson and its releases. The 3D models it uses stay in the library, and the markers
  // the lesson put on a model are copied onto that library model when it has none of its own.
  app.delete('/learning/lesson-plans/:id', auth, async (request) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    requirePrivateAuthor(p);
    return withTenant(p.tenantId, async (db) => {
      const plan = await ownedPlan(db, p, id);
      const published = await db.lessonPlanRelease.findFirst({
        where: { planId: id, visibility: { not: 'private' } },
        select: { id: true },
      });
      if (published)
        throw new ConflictError('This lesson is published. Make it private before deleting it.');
      const parsed = lessonPlanSchema.safeParse(plan.definition);
      let markersKept = 0;
      if (parsed.success) {
        for (const section of parsed.data.sections) {
          const studio = section.annotationStudio;
          const modelId =
            section.visual?.kind === 'private'
              ? section.visual.sourceId
              : section.activity?.scene.kind === 'model'
                ? section.activity.scene.privateModelId
                : section.kind === 'exploration'
                  ? parsed.data.privateModelId
                  : undefined;
          if (!studio?.annotations.length || !modelId) continue;
          const model = await db.learningSource.findFirst({
            where: { id: modelId, ownerId: p.userId, mime: 'model/gltf-binary' },
            select: { id: true, metadata: true },
          });
          if (!model) continue;
          const metadata = (model.metadata ?? {}) as Record<string, unknown>;
          const existing = metadata.annotationStudio as { annotations?: unknown[] } | undefined;
          if (existing?.annotations?.length) continue;
          await db.learningSource.update({
            where: { id: model.id },
            data: {
              metadata: json({
                ...metadata,
                annotationStudio: { ...studio, scene: { ...studio.scene, model_url: '' } },
                studioRevision: Number(metadata.studioRevision ?? 0) + 1,
              }),
            },
          });
          markersKept += studio.annotations.length;
        }
      }
      await db.lessonPlan.delete({ where: { id } });
      return { deleted: true, markersKept };
    });
  });
  app.post('/learning/lesson-plans/:id/study', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params),
      before = await owned(p, id),
      def = parsePlan(before.definition),
      excerpts = await validatePlan(p, def);
    if (
      def.sections.some((s) =>
        s.activity?.targets.some((t) => t.placement && t.placement !== 'confirmed'),
      )
    )
      throw new ValidationError(
        'Confirm or remove proposed annotation positions in the lesson before publishing.',
      );
    const release = await withTenant(p.tenantId, async (db) => {
      const plan = await ownedPlan(db, p, id);
      if (plan.revision !== before.revision)
        throw new ConflictError('Save or reload the draft before starting study.');
      return db.lessonPlanRelease.upsert({
        where: { planId_revision: { planId: id, revision: plan.revision } },
        create: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          planId: id,
          revision: plan.revision,
          definition: json(def),
          sourceExcerpts: json(excerpts),
          reviewed: false,
        },
        update: {},
      });
    });
    return reply.code(201).send({
      release: {
        id: release.id,
        tenantId: release.tenantId,
        revision: release.revision,
        visibility: release.visibility,
        licensing: release.licensing,
      },
    });
  });
  app.post('/learning/lesson-plans/:id/revise', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    requirePrivateAuthor(p);
    const input = parseBody(
      z
        .object({
          revision: z.number().int().min(0),
          instruction: z.string().trim().min(5).max(3000),
          sectionId: z.string().max(80).optional(),
        })
        .strict(),
      request.body,
    );
    const plan = await owned(p, id);
    if (plan.revision !== input.revision)
      throw new ConflictError('Save or reload the current draft first.');
    if (
      input.sectionId &&
      !parsePlan(plan.definition).sections.some((s) => s.id === input.sectionId)
    )
      throw new ValidationError('Choose a lesson section.');
    return reply.code(202).send({
      task: await enqueue(p, 'plan_generate', {
        planId: id,
        baseRevision: plan.revision,
        instruction: input.instruction,
        sectionId: input.sectionId,
        definition: plan.definition,
      }),
    });
  });
  app.post('/learning/lesson-plans/:id/update-presentation', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    requirePrivateAuthor(p);
    if (env.AI_JOBS === 'off')
      throw new ConflictError('Lesson writing is unavailable right now. Try again when the AI service is enabled.');
    const input = parseBody(z.object({ revision: z.number().int().min(0) }).strict(), request.body);
    const plan = await owned(p, id);
    if (plan.revision !== input.revision)
      throw new ConflictError('Save or reload the current draft first.');
    const definition = parsePlan(plan.definition);
    if (definition.format === 'document')
      throw new ValidationError('Only presentations can be updated in the slide editor.');
    if (definition.presentationEditorVersion === 2)
      throw new ConflictError('This presentation already uses the current slide editor.');

    const instruction =
      'Regenerate the entire lesson presentation for the current 3D-first slide editor. Rewrite the full lesson and every section slide deck, not only one section. Preserve the lesson topic, audience, subject, objectives, total duration, language, chosen 3D models, and confirmed model annotations. Populate every slide with concise, accurate student-facing content, a useful visual direction, and a practical classroom action. Match the selected grade band and do not invent model details or unsupported facts.';
    const task = await enqueue(p, 'agent_turn', {
      threadId: '',
      context: {
        message: instruction,
        audience: definition.audience,
        durationMinutes: definition.durationMinutes,
        sourceIds: definition.sourceIds,
        proposalOnly: true,
        plan: { id, revision: plan.revision, definition },
      },
      messages: [],
    });
    startAgentTurn(env, p, task.id);
    return reply.code(202).send({ task });
  });
  app.post('/learning/lesson-plans/:id/apply', auth, async (request) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    requirePrivateAuthor(p);
    const input = parseBody(
      z.object({ taskId: z.string().uuid(), revision: z.number().int().min(0) }).strict(),
      request.body,
    );
    const task = await withTenant(p.tenantId, (db) =>
      db.learningTask.findFirst({
        where: {
          id: input.taskId,
          ownerId: p.userId,
          kind: { in: ['plan_generate', 'plan_annotate', 'agent_turn'] },
          status: 'completed',
        },
      }),
    );
    const result = task?.result as {
      definition?: unknown;
      planId?: string;
      baseRevision?: number;
    } | null;
    if (!result || result.planId !== id || result.baseRevision !== input.revision)
      throw new ValidationError('This proposal does not apply to the current draft.');
    const def = parsePlan(result.definition);
    // A proposal made without the textbooks still builds on a lesson that used them.
    const kept = parsePlan((await owned(p, id)).definition).references;
    def.references = textbookReferences([], [...(def.references ?? []), ...(kept ?? [])]);
    await validatePlan(p, def);
    return withTenant(p.tenantId, async (db) => {
      const plan = await ownedPlan(db, p, id);
      if (plan.revision !== input.revision)
        throw new ConflictError('This draft changed. Generate a fresh proposal.');
      // Proposals made elsewhere may not carry the teacher's voice for the lesson.
      const voice = def.voice ?? (plan.definition as { voice?: string } | null)?.voice;
      if (voice) def.voice = voice;
      return {
        plan: await db.lessonPlan.update({
          where: { id },
          data: {
            definition: json(def),
            title: def.title,
            revision: { increment: 1 },
            review: json({}),
          },
        }),
      };
    });
  });
  app.post('/learning/lesson-plans/:id/publish', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    requirePrivateAuthor(p);
    const input = parseBody(
      z
        .object({
          revision: z.number().int().min(0),
          review: lessonReviewSchema,
          // 'link': private release plus a link students sign in to open.
          visibility: z.enum(['private', 'link', 'institution', 'public']).default('private'),
          licenseType: lessonLicenseTypeSchema.default('All-Rights-Reserved'),
        })
        .strict(),
      request.body,
    );
    if (input.visibility === 'institution') requireTeacher(p);
    const visibility = input.visibility === 'link' ? 'private' : input.visibility;
    const before = await owned(p, id),
      def = parsePlan(before.definition),
      excerpts = await validatePlan(p, def, input.visibility !== 'private');
    if (
      def.sections.some((s) =>
        s.activity?.targets.some((t) => t.placement && t.placement !== 'confirmed'),
      )
    )
      throw new ValidationError(
        'Confirm or remove proposed annotation positions in the lesson before publishing.',
      );
    if (visibility === 'public') await assertPublishAllowed(id);
    const release = await withTenant(p.tenantId, async (db) => {
      const plan = await ownedPlan(db, p, id);
      if (plan.revision !== input.revision || plan.revision !== before.revision)
        throw new ConflictError('The draft changed. Review the latest version.');
      const existing = await db.lessonPlanRelease.findUnique({
        where: { planId_revision: { planId: id, revision: plan.revision } },
      });
      if (existing?.reviewed) {
        const latest = await db.lessonPlanRelease.findUniqueOrThrow({ where: { id: existing.id } });
        return changeLessonAudience(db, latest, visibility, input.licenseType);
      }
      const releaseRevision = existing ? plan.revision + 1 : plan.revision;
      await db.lessonPlan.update({
        where: { id },
        data: { review: json(input.review), revision: releaseRevision },
      });
      const created = await db.lessonPlanRelease.create({
        data: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          planId: id,
          revision: releaseRevision,
          definition: json(def),
          sourceExcerpts: json(excerpts),
          reviewed: true,
          visibility: 'private',
        },
      });
      await recordAudit(
        {
          action: 'lesson.published',
          entityType: 'lesson-release',
          entityId: created.id,
          actorId: p.userId,
          afterState: { planId: id, revision: releaseRevision, audience: input.visibility },
        },
        db,
      );
      return changeLessonAudience(db, created, visibility, input.licenseType);
    });
    // "Only me": links to this version stop working.
    if (input.visibility === 'private')
      await withTenant(p.tenantId, (db) =>
        db.lessonShare.updateMany({
          where: { releaseId: release.id, ownerId: p.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      );
    const share =
      input.visibility === 'link' ? await ensureLessonShare(p, release.id, env.JWT_REFRESH_SECRET) : null;
    // Publish & Refill: public on Discover starts a refill; any other audience withdraws one.
    const refill = await syncLessonRefill(p, id, def.title);
    return reply.code(201).send({
      release: {
        id: release.id,
        tenantId: release.tenantId,
        revision: release.revision,
        visibility: release.visibility,
        licensing: release.licensing,
        shared: !!share || undefined,
      },
      share,
      refill: refill?.started ?? null,
    });
  });
  // Publish & Refill: what the lesson's AI work used and how much of it is coming back.
  app.get('/learning/lesson-plans/:id/refill', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    await owned(p, id);
    reply.header('Cache-Control', 'private, no-store');
    return lessonRefill(p, id);
  });
  app.get('/learning/lesson-plans/releases/:id', auth, async (request) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params),
      { tenant } = releaseQuery.parse(request.query);
    const r = await accessibleRelease(p, tenant, id),
      def = parsePlan(r.definition),
      owner = r.ownerId === p.userId;
    if ((request.query as { present?: string }).present === 'true' && !owner)
      throw new ForbiddenError('Presentation notes are available only to the lesson owner.');
    const study = await withTenant(tenant, (db) =>
      db.lessonStudy.findUnique({
        where: { releaseId_ownerId: { releaseId: id, ownerId: p.userId } },
      }),
    );
    return {
      release: {
        id,
        tenantId: tenant,
        owner,
        ...(owner ? { planId: r.planId } : {}),
        reviewed: r.reviewed,
        visibility: r.visibility,
        licensing: r.licensing,
        definition:
          owner && z.object({ present: z.literal('true') }).safeParse(request.query).success
            ? def
            : learnerLessonPlan(def),
        sourceExcerpts: r.sourceExcerpts,
      },
      progress: study
        ? { revision: study.revision, state: publicState(study.state as unknown as StudyState) }
        : { revision: 0, state: publicState(freshState(def.sections[0]!.id)) },
    };
  });
  app.post('/learning/lesson-plans/releases/:id/shares', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    requirePrivateAuthor(p);
    const r = await accessibleRelease(p, p.tenantId, id);
    if (r.ownerId !== p.userId || !r.reviewed)
      throw new ForbiddenError('Publish a reviewed lesson before sharing.');
    return reply.code(201).send(await createLessonShare(p, id, env.JWT_REFRESH_SECRET));
  });
  app.get('/learning/lesson-plans/releases/:id/shares', auth, async (request) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    const r = await accessibleRelease(p, p.tenantId, id);
    if (r.ownerId !== p.userId) throw new ForbiddenError();
    return { shares: await lessonShares(p, id, env.JWT_REFRESH_SECRET) };
  });
  app.delete('/learning/lesson-plans/shares/:id', auth, async (request) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    const result = await withTenant(p.tenantId, (db) =>
      db.lessonShare.updateMany({
        where: { id, ownerId: p.userId },
        data: { revokedAt: new Date() },
      }),
    );
    if (!result.count) throw new NotFoundError('Lesson link');
    return { revoked: true };
  });
  app.post(
    '/learning/lesson-plans/join',
    { ...auth, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request) => {
      const p = request.principal!;
      const { code } = parseBody(z.object({ code: z.string().max(160) }).strict(), request.body);
      const parts = code.trim().split('.');
      const [tenant, shareId, secret] = z
        .tuple([z.string().uuid(), z.string().uuid(), z.string().regex(/^[a-f0-9]{48}$/)])
        .parse(parts);
      const share = await withTenant(tenant, async (db) => {
        const s = await db.lessonShare.findFirst({
          where: { id: shareId, tokenHash: digest(secret), revokedAt: null },
        });
        if (!s) throw new NotFoundError('Active lesson link');
        const release = await db.lessonPlanRelease.findUniqueOrThrow({
          where: { id: s.releaseId },
        });
        if (release.visibility === 'institution' && p.tenantId !== tenant)
          throw new NotFoundError('Institution membership');
        return s;
      });
      await withTenant(p.tenantId, (db) =>
        db.lessonGrant.upsert({
          where: { ownerId_shareId: { ownerId: p.userId, shareId } },
          create: {
            tenantId: p.tenantId,
            ownerId: p.userId,
            releaseTenantId: tenant,
            releaseId: share.releaseId,
            shareId,
          },
          update: {},
        }),
      );
      return { releaseId: share.releaseId, tenantId: tenant };
    },
  );
  app.get('/learning/lesson-plans/releases/:id/visual', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params),
      { tenant, section } = z
        .object({ tenant: z.string().uuid(), section: z.string() })
        .parse(request.query);
    const release = await accessibleRelease(p, tenant, id),
      chosen = parsePlan(release.definition).sections.find((s) => s.id === section),
      a = chosen?.activity;
    if (chosen?.visual?.kind === 'asset')
      return sendAssetContent(request, reply, chosen.visual.media.cid);
    const imageId =
      chosen?.visual?.kind === 'private' || chosen?.visual?.kind === 'picture'
        ? chosen.visual.sourceId
        : a?.scene.kind === 'diagram'
          ? a.scene.imageSourceId
          : a?.scene.kind === 'model'
            ? a.scene.privateModelId
            : undefined;
    if (
      a?.scene.kind === 'model' &&
      !a.scene.privateModelId &&
      !a.scene.builtin &&
      a.scene.assetId &&
      a.scene.media?.cid
    )
      return sendAssetContent(request, reply, a.scene.media.cid);
    if (!imageId) throw new NotFoundError('Lesson visual');
    const source = await withTenant(tenant, (db) =>
      db.learningSource.findFirst({
        where: { id: imageId, ownerId: release.ownerId, status: 'ready' },
      }),
    );
    if (isStoredImage(source)) return sendPicture(request, reply, source!);
    if (isScene(source) && source!.status === 'ready' && source!.mime === 'model/gltf-binary')
      return sendScene(env, request, reply, source!);
    if (
      source?.storagePath === 'mss:glb' &&
      source.status === 'ready' &&
      source.mime === 'model/gltf-binary'
    )
      return redirectModel(env, source, reply, request.method);
    if (
      !source?.storagePath ||
      !['image/png', 'image/jpeg', 'image/webp', 'model/gltf-binary'].includes(source.mime) ||
      !isLearningStoragePath(source.storagePath, env.STAGING_DIR)
    )
      throw new NotFoundError('Lesson visual');
    return sendPrivateFile(request, reply, source.storagePath, source.mime, env.STAGING_DIR);
  });
  app.post('/learning/lesson-plans/releases/:id/events', auth, async (request) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params),
      { tenant } = releaseQuery.parse(request.query);
    const r = await accessibleRelease(p, tenant, id),
      def = parsePlan(r.definition);
    const input = parseBody(
      z
        .object({
          eventKey: z.string().uuid(),
          revision: z.number().int().min(0),
          sectionId: z.string().max(80),
          kind: z.enum(['complete', 'activity']),
          action: learningActionSchema.optional(),
        })
        .strict(),
      request.body,
    );
    const section = def.sections.find((s) => s.id === input.sectionId);
    if (!section) throw new ValidationError('Unknown lesson section');
    const activeShare =
      r.ownerId !== p.userId && r.visibility === 'private'
        ? await activeLessonShareId(p, tenant, id)
        : null;
    return withTenant(tenant, async (db) => {
      // Serialize the first creation and subsequent updates, including submissions from stale tabs.
      const live = await db.lessonPlanRelease.findUniqueOrThrow({ where: { id } });
      if (
        live.ownerId !== p.userId &&
        !(live.reviewed && live.visibility === 'institution' && p.tenantId === tenant) &&
        !(
          live.reviewed &&
          live.visibility === 'public' &&
          (await db.publicLessonEntry.findUnique({ where: { id } }))
        )
      ) {
        if (activeShare)
          if (
            live.visibility !== 'private' ||
            !activeShare ||
            !(await db.lessonShare.findFirst({ where: { id: activeShare, revokedAt: null } }))
          )
            throw new NotFoundError('Active lesson access');
      }
      await db.lessonStudy.upsert({
        where: { releaseId_ownerId: { releaseId: id, ownerId: p.userId } },
        create: {
          tenantId: tenant,
          ownerId: p.userId,
          releaseId: id,
          state: json(freshState(def.sections[0]!.id)),
        },
        update: {},
      }).catch((error: { code?: string }) => {
        // Another tab or device made it at the same moment. It is read below.
        if (error.code !== 'P2002') throw error;
      });
      const study = await db.lessonStudy.findUniqueOrThrow({
          where: { releaseId_ownerId: { releaseId: id, ownerId: p.userId } },
        }),
        state = study.state as unknown as StudyState,
        hash = digest(JSON.stringify({ ...input, revision: 0 }));
      const seen = state.events[input.eventKey];
      if (seen) {
        if (seen.hash !== hash)
          throw new ConflictError('An event key cannot be reused for another answer.');
        return { revision: study.revision, state: publicState(state), duplicate: true };
      }
      if (study.revision !== input.revision)
        throw new ConflictError('Progress changed in another tab. Reload to continue.');
      if (Object.keys(state.events).length >= 2000)
        throw new ConflictError(
          'This lesson has reached its saved interaction limit. Contact the author.',
        );
      state.currentSection = section.id;
      let finishedNow = false;
      if (input.kind === 'activity') {
        if (!section.activity || !input.action)
          throw new ValidationError('This section has no activity action.');
        const previous = experienceStateSchema.parse(
          state.activities[section.id] ?? initialLessonActivityState(),
        );
        const next = advanceLearning(section.activity, previous, input.action, 'practice');
        state.activities[section.id] = next.state;
        state.feedback = next.state.feedback;
      } else {
        if (
          ['quiz', 'practice'].includes(section.kind) &&
          state.activities[section.id]?.status !== 'completed'
        )
          throw new ValidationError('Complete the inline activity before finishing this section.');
        const wasDone = def.sections.every((s) => state.completed.includes(s.id));
        if (!state.completed.includes(section.id)) state.completed.push(section.id);
        finishedNow =
          !wasDone && def.sections.every((s) => state.completed.includes(s.id));
        const next = def.sections[def.sections.findIndex((s) => s.id === section.id) + 1];
        if (next) state.currentSection = next.id;
        state.feedback = next
          ? 'Section saved. Continue with the next part.'
          : 'Lesson saved. Your recap is ready.';
      }
      state.events[input.eventKey] = { hash, feedback: state.feedback };
      const saved = await db.lessonStudy.update({
        where: { id: study.id },
        data: { revision: { increment: 1 }, state: json(state) },
      });
      if (finishedNow && live.reviewed) await noteFirstCompletion(db, live, p.userId);
      return { revision: saved.revision, state: publicState(state) };
    });
  });
  app.post('/learning/lesson-plans/releases/:id/exports', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params),
      { tenant } = releaseQuery.parse(request.query),
      r = await accessibleRelease(p, tenant, id);
    const input = parseBody(
      z
        .object({
          format: z.enum(['pdf', 'pptx']),
          audience: z.enum(['student', 'teacher']).default('student'),
        })
        .strict(),
      request.body,
    );
    if ((input.audience === 'teacher' || input.format === 'pptx') && r.ownerId !== p.userId)
      throw new ForbiddenError('Teacher exports require lesson ownership.');
    const study = await withTenant(tenant, (db) =>
      db.lessonStudy.findUnique({
        where: { releaseId_ownerId: { releaseId: id, ownerId: p.userId } },
      }),
    );
    return reply.code(202).send({
      task: await enqueue(p, 'plan_export', {
        releaseId: id,
        releaseTenantId: tenant,
        shareId:
          r.ownerId === p.userId || r.visibility !== 'private'
            ? null
            : await activeLessonShareId(p, tenant, id),
        ...input,
        progress: study ? publicState(study.state as unknown as StudyState) : null,
      }),
    });
  });
  app.get('/learning/lesson-plans/exports/:id/file', auth, async (request, reply) => {
    const p = request.principal!,
      { id } = idParams.parse(request.params);
    const t = await withTenant(p.tenantId, (db) =>
      db.learningTask.findFirst({
        where: { id, ownerId: p.userId, kind: 'plan_export', status: 'completed' },
      }),
    );
    if (!t) throw new NotFoundError('Lesson export');
    const input = t.input as { releaseId: string; releaseTenantId: string };
    await accessibleRelease(p, input.releaseTenantId, input.releaseId);
    const result = t.result as { path: string; format: 'pdf' | 'pptx' };
    const root = resolve(learningStorageRoot(env.STAGING_DIR), p.tenantId, 'exports');
    if (
      !isLearningStoragePath(result.path, env.STAGING_DIR) ||
      (!result.path.startsWith('s3://') && !resolve(result.path).startsWith(root + '/'))
    )
      throw new NotFoundError('Export file');
    reply
      .header('cache-control', 'private, no-store')
      .header('x-content-type-options', 'nosniff')
      .header('content-disposition', `attachment; filename="lessoncloud-lesson.${result.format}"`);
    return reply
      .type(
        result.format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      )
      .send(await readLearningFile(result.path, env.STAGING_DIR));
  });
}
