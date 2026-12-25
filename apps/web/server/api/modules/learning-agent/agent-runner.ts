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
  type AuthPrincipal,
  type ConfirmedOutline,
} from '@lessoncloud/types';
import { aiConfig, type AiConfig } from '../../lib/ai';
import type { ApiEnv } from '../../env';
import { validatePlan } from '../lesson-plans/service';
import { draftLessonOutline } from './lesson-wizard';
import { writeLesson, type LessonModel } from './lesson-writer';

type Step = { id: string; label: string; status: 'working' | 'complete' | 'failed'; updatedAt: string };

type TurnInput = {
  threadId: string;
  context: {
    message: string;
    audience: string;
    durationMinutes: number;
    sourceIds: string[];
    outline?: unknown;
    availableLessonModels?: LessonModel[];
    plan?: { id: string; revision: number; definition: unknown } | null;
  };
};

/** Run work after the response, inside the request's time budget; plain background elsewhere. */
export function inBackground(work: () => Promise<void>) {
  try {
    after(work);
  } catch {
    void work().catch(() => undefined);
  }
}

export function startAgentTurn(env: ApiEnv, p: AuthPrincipal, taskId: string) {
  const ai = aiConfig(env, p.tenantId);
  if (!ai) return; // AI turned off: the task waits in the jobs table.
  inBackground(() => runAgentTurn(ai, p, taskId));
}

export async function runAgentTurn(ai: AiConfig, p: AuthPrincipal, taskId: string) {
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
  const progress = async (id: string, label: string, status: Step['status']) => {
    const at = steps.findIndex((s) => s.id === id);
    const step = { id, label, status, updatedAt: new Date().toISOString() };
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
    const models = context.availableLessonModels ?? [];
    const previous = context.plan ? lessonPlanSchema.safeParse(context.plan.definition) : null;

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
        language: (['en', 'hi', 'or'].includes(plan.language ?? '') ? plan.language : 'en') as
          | 'en'
          | 'hi'
          | 'or',
        models: models.map((m) => ({ reference: m.reference, title: m.title.slice(0, 200) })),
        sections: plan.sections.map((s) => ({
          role: s.role ?? (s.kind === 'quiz' ? 'check' : s.kind === 'exploration' ? 'explore' : s.kind === 'practice' ? 'flipped' : 'hook'),
          title: s.title,
          summary: s.body.slice(0, 400).padEnd(3, '.'),
          minutes: s.minutes,
          modelReference:
            s.visual?.kind === 'private'
              ? `private:${s.visual.sourceId}`
              : s.visual?.kind === 'asset'
                ? `asset:${s.visual.assetId}`
                : null,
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

    await progress('save', 'Saving to Teaching materials', 'working');
    const planId = await withTenant(p.tenantId, async (tx) => {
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
    await progress('save', 'Saving to Teaching materials', 'complete');

    const message = context.plan
      ? `Updated “${definition.title}”.`
      : `Wrote “${definition.title}”: ${definition.sections.length} sections, ${definition.durationMinutes} minutes.`;
    const result = { planId, message, format: definition.format };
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
      const thread = await tx.learningThread.findFirst({
        where: { id: input.threadId, ownerId: p.userId },
      });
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
