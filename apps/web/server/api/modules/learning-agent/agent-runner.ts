import { firstLesson } from '../../lib/campaign';
/**
 * Runs a lesson-agent turn with the LessonCloud AI service, in place of the Leo worker.
 *
 * The agent route saves the task and its `jobs` row as before, then calls `startAgentTurn`, which
 * runs after the response is sent (Next's `after`). The run claims the task (so it is done once),
 * writes or rewrites the lesson, saves it, and completes the task with `{ planId }` — the result
 * the wizard's build card waits for. Progress steps are saved on the task as they happen.
 */
import { after } from 'next/server';
import { withTenant, type Prisma } from '@lessoncloud/db';
import {
  confirmedOutlineSchema,
  lessonPlanSchema,
  maxModelsFor,
  lessonLanguageSchema,
  type AuthPrincipal,
  type ConfirmedOutline,
  type LessonPlan,
} from '@lessoncloud/types';
import { aiConfig, type AiConfig } from '../../lib/ai';
import { attachedSources } from '../../lib/source-text';
import { teacherBoard } from '../../lib/teacher-board';
import { tagLessonCharges } from '../../lib/credit-ledger';
import type { ApiEnv } from '../../env';
import { appOrigin, sendTemplateEmail } from '../../lib/emails';
import { lessonAsset, validatePlan } from '../lesson-plans/service';
import { draftLessonOutline } from './lesson-wizard';
import { writeLesson, type LessonModel } from './lesson-writer';
import { createThumbnail, lessonThumbnailPrompt } from '../../lib/thumbnails';

type Step = {
  id: string;
  label: string;
  status: 'working' | 'complete' | 'failed';
  updatedAt: string;
  detail?: string;
  items?: string[];
};

type TurnInput = {
  threadId: string;
  context: {
    message: string;
    audience: string;
    durationMinutes: number;
    sourceIds: string[];
    proposalOnly?: boolean;
    outline?: unknown;
    availableLessonModels?: LessonModel[];
    plan?: { id: string; revision: number; definition: unknown } | null;
  };
};

type PlanSection = LessonPlan['sections'][number];

function modelReferenceForSection(section: PlanSection, models: LessonModel[]) {
  const visual = section.visual;
  if (visual?.kind === 'private') return `private:${visual.sourceId}`;
  if (visual?.kind === 'asset') return `asset:${visual.assetId}`;
  const scene = section.activity?.scene;
  if (scene?.kind === 'model') {
    if (scene.privateModelId) return `private:${scene.privateModelId}`;
    if (scene.assetId) return `asset:${scene.assetId}`;
  }
  return section.role === 'explore' ? models[0]?.reference ?? null : null;
}

/** Rebuild the writer's model references from the saved plan so revisions retain its 3D choices. */
async function modelsFromPlan(p: AuthPrincipal, plan: LessonPlan): Promise<LessonModel[]> {
  const models: LessonModel[] = [];
  const seen = new Set<string>();
  const add = (model: LessonModel) => {
    if (seen.has(model.reference)) return;
    seen.add(model.reference);
    models.push(model);
  };

  for (const section of plan.sections) {
    const visual = section.visual;
    if (visual?.kind === 'private') {
      add({
        reference: `private:${visual.sourceId}`,
        title: visual.title,
        visual,
        ...(section.annotationStudio ? { annotationStudio: section.annotationStudio } : {}),
      });
    } else if (visual?.kind === 'asset') {
      add({
        reference: `asset:${visual.assetId}`,
        title: visual.media.name,
        visual,
        ...(section.annotationStudio ? { annotationStudio: section.annotationStudio } : {}),
      });
    }
    const scene = section.activity?.scene;
    if (scene?.kind !== 'model') continue;
    if (scene.privateModelId && !seen.has(`private:${scene.privateModelId}`)) {
      const source = await withTenant(p.tenantId, (db) =>
        db.learningSource.findFirst({
          where: { id: scene.privateModelId, ownerId: p.userId, status: 'ready', mime: 'model/gltf-binary' },
          select: { id: true, title: true, metadata: true },
        }),
      );
      if (source) {
        const studio = (source.metadata as { annotationStudio?: unknown } | null)?.annotationStudio;
        add({
          reference: `private:${source.id}`,
          title: source.title,
          visual: { kind: 'private', sourceId: source.id, title: source.title.slice(0, 200) },
          ...(section.annotationStudio ? { annotationStudio: section.annotationStudio } : studio ? { annotationStudio: studio } : {}),
        });
      }
    } else if (scene.assetId && scene.media && !seen.has(`asset:${scene.assetId}`)) {
      add({
        reference: `asset:${scene.assetId}`,
        title: scene.media.name,
        visual: {
          kind: 'asset',
          assetId: scene.assetId,
          media: {
            versionId: scene.media.versionId,
            cid: scene.media.cid,
            format: scene.media.format,
            name: scene.media.name,
            polycount: scene.media.polycount,
          },
        },
        ...(section.annotationStudio ? { annotationStudio: section.annotationStudio } : {}),
      });
    }
  }

  if (plan.privateModelId && !seen.has(`private:${plan.privateModelId}`)) {
    const source = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({
        where: { id: plan.privateModelId, ownerId: p.userId, status: 'ready', mime: 'model/gltf-binary' },
        select: { id: true, title: true, metadata: true },
      }),
    );
    if (source) {
      const studio = (source.metadata as { annotationStudio?: unknown } | null)?.annotationStudio;
      add({
        reference: `private:${source.id}`,
        title: source.title,
        visual: { kind: 'private', sourceId: source.id, title: source.title.slice(0, 200) },
        ...(studio ? { annotationStudio: studio } : {}),
      });
    }
  }
  if (plan.assetId && !seen.has(`asset:${plan.assetId}`)) {
    const asset = await lessonAsset(p, plan.assetId);
    if (asset.currentVersion?.ipfsCid) {
      add({
        reference: `asset:${asset.id}`,
        title: asset.name,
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
  }
  return models;
}

/** Run work after the response, inside the request's time budget; plain background elsewhere. */
export function inBackground(work: () => Promise<void>) {
  try {
    after(work);
  } catch {
    void work().catch(() => undefined);
  }
}

export function startAgentTurn(env: ApiEnv, p: AuthPrincipal, taskId: string, campaign?: string) {
  // The balance was checked when the turn was queued; a running lesson build is never cut off.
  const ai = aiConfig(env, p, { checkBalance: false });
  if (!ai) return; // AI turned off: the task waits in the jobs table.
  inBackground(() => runAgentTurn(ai, p, taskId, env, campaign));
}

const RUN_BUDGET_MS = 245_000;

export async function runAgentTurn(aiFor: AiConfig, p: AuthPrincipal, taskId: string, env?: ApiEnv, campaign?: string) {
  // Charges are tagged with the task until the lesson exists, then moved onto it.
  // Railway closes a request that is silent for 5 minutes, and a task without progress expires after 6. So AI
  // steps stop early enough to save the lesson with what is written.
  let ai: AiConfig = {
    ...aiFor,
    lessonPlanId: aiFor.lessonPlanId ?? taskId,
    runId: taskId,
    deadline: Date.now() + RUN_BUDGET_MS,
  };
  // Claim it: only one run may move it from queued to active.
  const claimed = await withTenant(p.tenantId, (tx) =>
    tx.learningTask.updateMany({
      where: { id: taskId, ownerId: p.userId, status: 'queued' },
      data: { status: 'active' },
    }),
  );
  if (claimed.count !== 1) return;
  await withTenant(p.tenantId, (tx) =>
    tx.job.updateMany({
      where: { id: taskId, status: 'queued' },
      data: { status: 'active', attempts: { increment: 1 }, startedAt: new Date() },
    }),
  );
  const steps: Step[] = [];
  const progress = async (
    id: string,
    label: string,
    status: Step['status'],
    extra: { detail?: string; item?: string } = {},
  ) => {
    const at = steps.findIndex((s) => s.id === id);
    const before = at >= 0 ? steps[at] : undefined;
    const items = extra.item ? [...(before?.items ?? []), extra.item].slice(-40) : before?.items;
    const step: Step = {
      id,
      label,
      status,
      updatedAt: new Date().toISOString(),
      ...(extra.detail ?? before?.detail ? { detail: extra.detail ?? before?.detail } : {}),
      ...(items ? { items } : {}),
    };
    if (at >= 0) steps[at] = step;
    else steps.push(step);
    await withTenant(p.tenantId, (tx) =>
      tx.learningTask.updateMany({
        where: { id: taskId, status: 'active' },
        data: { progress: steps as unknown as Prisma.InputJsonValue },
      }),
    ).catch(() => undefined);
  };
  try {
    const task = await withTenant(p.tenantId, (tx) =>
      tx.learningTask.findFirst({ where: { id: taskId, ownerId: p.userId } }),
    );
    const input = task?.input as TurnInput | undefined;
    if (!input?.context) throw new Error('This request is missing its details.');
    const { context } = input;
    if (context.plan?.id) ai = { ...ai, lessonPlanId: context.plan.id };
    const previous = context.plan ? lessonPlanSchema.safeParse(context.plan.definition) : null;
    const models = context.availableLessonModels ?? (previous?.success
      ? await modelsFromPlan(p, previous.data)
      : []);

    const [attached, teacher] = await Promise.all([attachedSources(p, context.sourceIds ?? []), teacherBoard(p)]);
    const files = attached.texts.length + attached.unread.length + attached.waiting.length + attached.failed.length;
    if (files) {
      for (const { title } of attached.texts) await progress('sources', 'Reading your material', 'working', { item: title });
      await progress(
        'sources',
        attached.texts.length ? 'Read your material' : 'Your files had no words I could read',
        'complete',
        { detail: `${attached.texts.length} of ${files} ${files === 1 ? 'file' : 'files'}` },
      );
    }

    // The outline: the teacher's confirmed one; for a change to a lesson, the lesson's own sections;
    // otherwise drafted from the request.
    let outline: ConfirmedOutline;
    const confirmed = confirmedOutlineSchema.safeParse(context.outline);
    if (confirmed.success) outline = confirmed.data;
    else if (previous?.success) {
      const plan = previous.data;
      outline = {
        title: plan.title,
        format: plan.format ?? 'presentation',
        language: lessonLanguageSchema.parse(plan.language ?? 'en'),
        models: models.map((m) => ({ reference: m.reference, title: m.title.slice(0, 200) })),
        sections: plan.sections.map((s) => ({
          role: s.role ?? (s.kind === 'quiz' ? 'check' : s.kind === 'exploration' ? 'explore' : s.kind === 'practice' ? 'flipped' : 'hook'),
          title: s.title,
          summary: s.body.slice(0, 400).padEnd(3, '.'),
          minutes: s.minutes,
          bloomLevel: s.bloomLevel,
          modelReference: modelReferenceForSection(s, models),
        })),
      };
    } else {
      await progress('outline', 'Planning the class', 'working');
      const minutes = context.durationMinutes;
      const picked = models.slice(0, maxModelsFor(minutes));
      const { outline: drafted } = await draftLessonOutline(
        {
          prompt: context.message.slice(0, 2000).padEnd(3, '.'),
          format: 'presentation',
          audience: context.audience,
          minutes,
          language: 'en',
          models: picked.map((m) => ({ reference: m.reference, title: m.title.slice(0, 200) })),
        },
        ai,
        attached.texts,
        teacher,
      );
      outline = {
        ...drafted,
        format: 'presentation',
        language: 'en',
        models: picked.map((m) => ({ reference: m.reference, title: m.title.slice(0, 200) })),
      };
      await progress('outline', 'Planning the class', 'complete');
    }

    const definition = await writeLesson(
      ai,
      {
        request: context.message,
        audience: context.audience,
        outline,
        models,
        sourceIds: context.sourceIds ?? [],
        sources: attached.texts,
        teacher,
        ...(previous?.success ? { previous: previous.data, feedback: context.message } : {}),
      },
      progress,
    );
    await validatePlan(p, definition);

    // Stop if the teacher cancelled while it was being written.
    const live = await withTenant(p.tenantId, (tx) =>
      tx.learningTask.findFirst({ where: { id: taskId }, select: { status: true } }),
    );
    if (live?.status !== 'active') return;

    let planId: string;
    if (context.proposalOnly && context.plan && previous?.success) {
      planId = context.plan.id;
      await progress('proposal', 'Preparing the full presentation update for review', 'complete');
    } else {
      await progress('save', 'Saving to Teaching materials', 'working');
      planId = await withTenant(p.tenantId, async (tx) => {
        if (context.plan && previous?.success) {
          const updated = await tx.lessonPlan.updateMany({
            where: { id: context.plan.id, ownerId: p.userId, revision: context.plan.revision },
            data: {
              definition: definition as unknown as Prisma.InputJsonValue,
              title: definition.title,
              revision: { increment: 1 },
              review: {},
            },
          });
          if (updated.count !== 1)
            throw new Error('The lesson changed while this was being written. Ask again.');
          return context.plan.id;
        }
        const created = await tx.lessonPlan.create({
          data: {
            tenantId: p.tenantId,
            ownerId: p.userId,
            title: definition.title,
            definition: definition as unknown as Prisma.InputJsonValue,
          },
        });
        return created.id;
      });
      if (campaign && !(context.plan && previous?.success)) inBackground(() => firstLesson(campaign, p.userId, planId));
      await progress('save', 'Saving to Teaching materials', 'complete');
    }
    await tagLessonCharges(p, taskId, planId);

    const message = context.plan
      ? `Updated “${definition.title}”.`
      : `Wrote “${definition.title}”: ${definition.sections.length} sections, ${definition.durationMinutes} minutes.`;
    const result = context.proposalOnly && context.plan
      ? {
          planId,
          baseRevision: context.plan.revision,
          proposal: true,
          definition,
          message: `Prepared a full presentation update for “${definition.title}”.`,
          format: definition.format,
        }
      : { planId, message, format: definition.format };
    await withTenant(p.tenantId, async (tx) => {
      await tx.learningTask.updateMany({
        where: { id: taskId, status: 'active' },
        data: { status: 'completed', result: result as Prisma.InputJsonValue, error: null },
      });
      await tx.job.updateMany({
        where: { id: taskId },
        data: { status: 'completed', result: result as Prisma.InputJsonValue, finishedAt: new Date() },
      });
      // The conversation remembers the lesson, so a follow-up change applies to it.
      const thread = input.threadId
        ? await tx.learningThread.findFirst({
            where: { id: input.threadId, ownerId: p.userId },
          })
        : null;
      if (thread)
        await tx.learningThread.update({
          where: { id: thread.id },
          data: {
            revision: { increment: 1 },
            messages: [
              ...(thread.messages as Prisma.JsonArray),
              { role: 'assistant', content: message, taskId, result: { planId } },
            ] as Prisma.InputJsonValue,
          },
        });
    });
    // A new lesson gets its cover picture once it is saved and the teacher has the result.
    if (!context.plan)
      await createThumbnail({
        who: p,
        type: 'lesson',
        targetId: planId,
        ownerId: p.userId,
        prompt: lessonThumbnailPrompt(definition),
        charge: true,
        lessonPlanId: planId,
      }).catch((e: Error) => console.warn('[thumbnails] lesson', planId, e.message));
    if (env && !context.plan && !context.proposalOnly)
      await sendTemplateEmail(env, 'lesson_created', { userId: p.userId }, {
        lessonTitle: definition.title,
        lessonUrl: `${appOrigin(env)}/workspace/drafts/${planId}`,
      });
  } catch (error) {
    const reason = ((error as Error).message || 'The lesson could not be written.').slice(0, 180);
    await progress('error', reason, 'failed').catch(() => undefined);
    await withTenant(p.tenantId, async (tx) => {
      await tx.learningTask.updateMany({
        where: { id: taskId, status: 'active' },
        data: { status: 'failed', error: reason },
      });
      await tx.job.updateMany({
        where: { id: taskId },
        data: { status: 'failed', error: reason, finishedAt: new Date() },
      });
    }).catch(() => undefined);
  }
}
