import { classifyLearningRequest, LEARNING_SCOPE_REDIRECT } from '@/lib/ai/learning-scope';
import { withGenerationScope } from '@/lib/ai/governance';
import { evaluateHarness, proposeHarnessCandidate } from '../learning/evaluation';
import { answerLessonQuestion } from '@/lib/ai/mentor';
import { executeHarnessStep, governedCheckpoint } from '../learning/harness';
import { HarnessPause } from '@/lib/db';
import { textAiFailureMessage, type TextAiConfig } from '@/lib/ai/text';
import {
  isLearningStoragePath,
  learningStorageRoot,
  readLearningFile,
  withTenant,
  withPlatform,
  writeLearningFile,
  type Prisma,
} from '@/lib/db';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { z } from 'zod/v3';
import { processLearningAgent } from '../learning/agent';
import { ensureDomMatrix } from '../lib/dom-matrix';
import { generateLearningImage } from '../learning/images';
import { exportLessonPlanTask, generateLessonPlanTask } from '../learning/lesson-plans';
import type { Checkpoint } from '../learning/network';
import { extractOffice, extractWebPage, textPassages } from '../learning/sources/documents';
import { downloadPublicSource } from '../learning/sources/download';
import {
  attemptOf,
  createJobContext,
  isTerminalFailure,
  UnrecoverableError,
  type JobExecution,
} from '../lib/job-tracking';

/**
 * pdf.js's standard fonts, found on disk. Bundlers rewrite `require.resolve` into module ids,
 * so look the folder up from the working directory instead. Fonts are optional for text.
 */
function pdfStandardFontsDirectory(): string | undefined {
  const modules = join(process.cwd(), 'node_modules');
  const candidates = [join(modules, 'pdfjs-dist', 'standard_fonts')];
  try {
    // pnpm keeps the real package under .pnpm; serverless tracing copies that path.
    for (const entry of readdirSync(join(modules, '.pnpm')))
      if (entry.startsWith('pdfjs-dist@'))
        candidates.push(
          join(modules, '.pnpm', entry, 'node_modules', 'pdfjs-dist', 'standard_fonts'),
        );
  } catch {
    // No pnpm store layout here.
  }
  try {
    const resolved = createRequire(import.meta.url).resolve('pdfjs-dist/package.json');
    if (typeof resolved === 'string') candidates.unshift(join(dirname(resolved), 'standard_fonts'));
  } catch {
    // Fall through to the working-directory candidate.
  }
  const found = candidates.find((dir) => existsSync(dir));
  return found ? `${found}/` : undefined;
}

export async function extractLearningPdf(bytes: Uint8Array) {
  ensureDomMatrix();
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const fonts = pdfStandardFontsDirectory();
  const task = getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    useSystemFonts: false,
    ...(fonts ? { standardFontDataUrl: fonts } : {}),
  });
  const pdf = await task.promise;
  try {
    if (pdf.numPages > 50)
      throw new UnrecoverableError(
        'Use a PDF with at most 50 pages. Split larger sources before uploading.',
      );
    const passages: { id: string; page: number; text: string }[] = [];
    let size = 0;
    for (let page = 1; page <= pdf.numPages; page++) {
      const content = await (await pdf.getPage(page)).getTextContent();
      const text = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .trim();
      size += text.length;
      if (size > 100000)
        throw new UnrecoverableError(
          'Source exceeds 100,000 extracted characters. Upload a shorter section.',
        );
      for (const [i, chunk] of (text.match(/[\s\S]{1,2500}/g) ?? []).entries())
        passages.push({ id: `page${page}_${i + 1}`, page, text: chunk });
    }
    if (passages.reduce((n, p) => n + p.text.length, 0) < 20)
      throw new UnrecoverableError(
        'This PDF has no usable text layer. Upload a text PDF or paste notes; scanned PDFs need OCR, which is not available yet.',
      );
    return passages;
  } finally {
    await pdf.destroy();
  }
}
export function createLearningProcessor({
  textAi,
  stagingDir,
  checkpoint,
}: {
  textAi: TextAiConfig;
  stagingDir: string;
  checkpoint?: Checkpoint;
}) {
  const processJob = async (job: JobExecution<{ tenantId: string; taskId: string }>) => {
    const { tenantId, taskId } = job.data;
    const ctx = createJobContext({
      jobId: String(job.id),
      tenantId,
      queue: 'learning',
      payload: job.data,
      attempt: attemptOf(job),
      maxAttempts: job.opts.attempts ?? 2,
    });
    let trackedTask: Prisma.LearningTaskGetPayload<Record<string, never>> | undefined;
    await ctx.markActive();
    try {
      const task = await withTenant(tenantId, (db) =>
        db.learningTask.findUniqueOrThrow({ where: { id: taskId } }),
      );
      trackedTask = task;
      if (task.status === 'cancelled') {
        await ctx.succeed({ cancelled: true });
        return { cancelled: true };
      }
      if (task.status === 'completed') {
        await ctx.succeed(task.result as Record<string, unknown>);
        return task.result;
      }
      await withTenant(tenantId, (db) =>
        db.learningTask.updateMany({
          where: { id: taskId, status: { not: 'cancelled' } },
          data: { status: 'active', error: null },
        }),
      );
      const run = await withTenant(tenantId, (db) =>
        db.learningAgentRun.findUnique({ where: { id: taskId } }),
      );
      const v2 = run?.workflowVersion === 2;
      if (v2 && process.env.LEARNING_HARNESS_VERSION !== '2') throw new HarnessPause();
      const execute = async (kind: string, action: () => Promise<Record<string, unknown>>) =>
        v2
          ? executeHarnessStep(tenantId, task.ownerId, taskId, 'content', kind, task.input, action)
          : action();
      let result: Record<string, unknown>;
      if (task.kind === 'harness_proposal') {
        result = await proposeHarnessCandidate(tenantId, task.ownerId, taskId);
      } else if (task.kind === 'harness_evaluation') {
        result = await evaluateHarness(tenantId, task.ownerId, taskId);
      } else if (task.kind === 'mentor_answer') {
        const input = z
          .object({
            context: z.object({
              title: z.string().optional(),
              summary: z.string(),
              narration: z.string(),
              outline: z.array(z.string()),
            }),
            question: z.string().min(2).max(1500),
          })
          .parse(task.input);
        result = await execute(task.kind, () =>
          answerLessonQuestion(input.context, input.question, textAi),
        );
      } else if (task.kind === 'plan_annotate') {
        throw new UnrecoverableError(
          'The previous annotation editor has been removed. This annotation job cannot run. Saved annotations are preserved.',
        );
      } else if (task.kind === 'agent_turn') {
        result = await processLearningAgent(
          tenantId,
          taskId,
          task.ownerId,
          task.input,
          textAi,
          v2 ? governedCheckpoint(tenantId, task.ownerId, taskId, checkpoint) : checkpoint,
        );
      } else if (task.kind === 'image_generate') {
        const input = z
          .object({
            prompt: z.string().trim().min(5).max(2000),
            title: z.string().max(200).optional(),
          })
          .parse(task.input);
        // Scope assessment is planning authorized by Send. Do not spend the image
        // step's image-only provider grant on a text classification request.
        const classify = () => classifyLearningRequest(input.prompt, textAi);
        const classification = v2
          ? await governedCheckpoint(
              tenantId,
              task.ownerId,
              taskId,
              checkpoint,
            )('image-scope', classify)
          : checkpoint
            ? await checkpoint('image-scope', classify)
            : await classify();
        result =
          classification.scope !== 'learning'
            ? { scope: 'out_of_scope', message: LEARNING_SCOPE_REDIRECT, image: false }
            : await execute(task.kind, () =>
                generateLearningImage(tenantId, taskId, task.ownerId, input, stagingDir),
              );
      } else if (task.kind === 'plan_generate') {
        result = await execute(task.kind, () =>
          generateLessonPlanTask(
            tenantId,
            taskId,
            task.ownerId,
            task.input,
            textAi,
            v2 && !(task.input && typeof task.input === 'object' && 'definition' in task.input),
          ),
        );
      } else if (task.kind === 'plan_export') {
        result = await exportLessonPlanTask(tenantId, taskId, task.ownerId, task.input, stagingDir);
      } else if (task.kind === 'extract') {
        const { sourceId } = z.object({ sourceId: z.string().uuid() }).parse(task.input);
        const source = await withTenant(tenantId, (db) =>
          db.learningSource.findFirstOrThrow({ where: { id: sourceId, ownerId: task.ownerId } }),
        );
        const metadata = (source.metadata ?? {}) as Record<string, unknown>;
        let bytes: Buffer;
        let mime = source.mime;
        let storagePath = source.storagePath;
        if (typeof metadata.url === 'string') {
          const downloaded = await downloadPublicSource(metadata.url);
          bytes = downloaded.bytes;
          mime = downloaded.mime;
          metadata.resolvedUrl = downloaded.url;
          const directory = join(learningStorageRoot(stagingDir), tenantId);
          storagePath = await writeLearningFile(join(directory, sourceId), bytes, stagingDir, mime);
        } else {
          if (!storagePath || !isLearningStoragePath(storagePath, stagingDir))
            throw new UnrecoverableError('Private source is missing. Upload it again.');
          bytes = await readLearningFile(storagePath, stagingDir, 10 * 1024 * 1024);
        }
        if (bytes.length > 10 * 1024 * 1024) throw new UnrecoverableError('Source exceeds 10 MB');
        const passages =
          mime === 'application/pdf' && bytes.subarray(0, 5).toString() === '%PDF-'
            ? await extractLearningPdf(bytes)
            : mime.includes('openxmlformats-officedocument')
              ? extractOffice(bytes, mime)
              : mime === 'text/html'
                ? extractWebPage(bytes)
                : mime === 'text/plain'
                  ? textPassages(bytes.toString('utf8'))
                  : (() => {
                      throw new UnrecoverableError(
                        'Unsupported link content. Upload a PDF, DOCX, PPTX or text file instead. Videos can be used as reference links in your lesson.',
                      );
                    })();
        if (passages.reduce((n, p) => n + p.text.length, 0) < 20)
          throw new UnrecoverableError(
            'This source has too little readable text. Upload a text document or paste at least 20 characters of notes.',
          );
        // A link starts out named by its address; once the page is read, use the page's own title,
        // unless the teacher has renamed it in the meantime.
        const linkTitle =
          typeof metadata.url === 'string' && mime === 'text/html' ? htmlTitle(bytes) : null;
        const urlTitle = (() => {
          try {
            const url = new URL(String(metadata.url));
            return url.hostname + url.pathname.slice(0, 120);
          } catch {
            return null;
          }
        })();
        await withTenant(tenantId, (db) =>
          db.learningSource.update({
            where: { id: sourceId },
            data: {
              ...(linkTitle && source.title === urlTitle ? { title: linkTitle } : {}),
              passages: passages as unknown as Prisma.InputJsonValue,
              status: 'ready',
              error: null,
              mime,
              storagePath,
              metadata: {
                ...metadata,
                sha256: createHash('sha256').update(bytes).digest('hex'),
                extractionVersion: 1,
              } as Prisma.InputJsonValue,
            },
          }),
        );
        result = { sourceId, passages: passages.length };
      } else {
        throw new UnrecoverableError(
          'This legacy activity task is retired. Create a lesson plan instead.',
        );
      }
      await withTenant(tenantId, (db) =>
        db.learningTask.updateMany({
          where: { id: taskId, status: { not: 'cancelled' } },
          data: { status: 'completed', result: result as Prisma.InputJsonValue },
        }),
      );
      await ctx.succeed(result);
      return result;
    } catch (error) {
      if (error instanceof HarnessPause) {
        if (
          error.status === 'queued' &&
          trackedTask &&
          ['agent_turn', 'harness_evaluation', 'harness_proposal'].includes(trackedTask.kind)
        ) {
          const resumeAt = new Date(Date.now() + 3000);
          const operationKey = `resume-${taskId}-${crypto.randomUUID()}`;
          let createdOutboxId: string | undefined;
          await withTenant(tenantId, async (db) => {
            if (!(await db.harnessStep.count({ where: { runId: taskId, status: 'approved' } }))) {
              const created = await db.harnessOutbox.create({
                data: {
                  tenantId,
                  ownerId: trackedTask!.ownerId,
                  runId: taskId,
                  operationKey,
                  availableAt: resumeAt,
                },
              });
              createdOutboxId = created.id;
            }
          });
          if (createdOutboxId) {
            const { learningInngest, inngestEventForJob } = await import('../learning/durable');
            await learningInngest
              .send(
                inngestEventForJob({
                  id: createdOutboxId,
                  queue: 'learning',
                  tenantId,
                  entityType: 'learning_task',
                  entityId: taskId,
                  payload: { tenantId, taskId, ownerId: trackedTask.ownerId },
                  maxAttempts: 2,
                  ts: resumeAt.getTime(),
                }),
              )
              .then(() =>
                withPlatform((db) =>
                  db.harnessOutbox.update({
                    where: { id: createdOutboxId },
                    data: { status: 'dispatched', dispatchedAt: new Date() },
                  }),
                ),
              )
              .catch(() => undefined);
          }
        }
        await withTenant(tenantId, (db) =>
          db.learningTask.updateMany({
            where: { id: taskId, status: { not: 'cancelled' } },
            data: { status: error.status, error: error.status === 'failed' ? error.message : null },
          }),
        );
        await ctx.succeed({ paused: true, status: error.status });
        return { paused: true, status: error.status };
      }
      const terminal = isTerminalFailure(error, ctx);
      if (
        terminal &&
        trackedTask &&
        ['harness_proposal', 'harness_evaluation'].includes(trackedTask.kind)
      )
        await withPlatform((db) =>
          db.harnessGovernance.updateMany({
            where: { id: taskId, status: 'queued' },
            data: { status: 'failed' },
          }),
        );
      const message = textAiFailureMessage(error);
      let cancelled = false;
      await withTenant(tenantId, async (db) => {
        await db.$queryRaw`SELECT id FROM learning_tasks WHERE id=${taskId}::uuid FOR UPDATE`;
        const latest = await db.learningTask.findUnique({ where: { id: taskId } });
        if (latest?.status === 'cancelled') {
          cancelled = true;
          return;
        }
        if (latest?.status === 'completed') return;
        const steps = Array.isArray(latest?.progress)
          ? (latest.progress as unknown as { status: string }[])
          : [];
        await db.learningTask.update({
          where: { id: taskId },
          data: {
            status: terminal ? 'failed' : 'queued',
            error: message.slice(0, 2000),
            progress: steps.map((s) =>
              s.status === 'working' ? { ...s, status: terminal ? 'failed' : 'working' } : s,
            ) as Prisma.InputJsonValue,
          },
        });
        if (trackedTask?.kind === 'extract' && terminal) {
          const sourceId = (trackedTask.input as { sourceId: string }).sourceId;
          await db.learningSource.updateMany({
            where: { id: sourceId, ownerId: trackedTask.ownerId },
            data: { status: 'failed', error: message.slice(0, 2000) },
          });
        }
      });
      if (cancelled) {
        await ctx.succeed({ cancelled: true });
        return { cancelled: true };
      }
      await ctx.fail(new Error(message), terminal);
      throw error;
    }
  };
  return async (job: JobExecution<{ tenantId: string; taskId: string }>) => {
    const run = await withTenant(job.data.tenantId, (db) =>
      db.learningAgentRun.findUnique({ where: { id: job.data.taskId } }),
    );
    // Accepted v1 runs keep their original execution contract during the migration.
    if (run?.workflowVersion === 1 && process.env.LEARNING_HARNESS_VERSION === '2')
      return withGenerationScope(
        { mode: 'legacy', reserve: async () => '', finish: async () => {} },
        () => processJob(job),
      );
    return processJob(job);
  };
}

/** The title a web page gives itself (og:title, else <title>), as plain text, or null. */
export function htmlTitle(bytes: Buffer): string | null {
  const head = bytes.subarray(0, 200_000).toString('utf8');
  const raw =
    head.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] ??
    head.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:title["']/i)?.[1] ??
    head.match(/<title[^>]*>([^<]{1,400})<\/title>/i)?.[1];
  if (!raw) return null;
  const text = raw
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, 200) : null;
}
