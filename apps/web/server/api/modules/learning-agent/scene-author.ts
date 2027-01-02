import { z } from 'zod';
import { withTenant } from '@lessoncloud/db';
import { detectLessonLanguage, LESSON_LANGUAGES } from '@lessoncloud/types';
import { mergeSceneOps, NOTHING_VISIBLE, readSceneAnswer, reviewSceneAnswer, sceneProgress, simLayer, vec3, type ProjectLike, type SceneAnswerReview, type SceneBuildEvent } from '@lessoncloud/types/scene';
import type { ApiApp } from '../../lib/router';
import type { ApiEnv } from '../../env';
import { AiError, aiConfig, chat, requireAi, type ChatMessage } from '../../lib/ai';
import { AppError, ConflictError } from '../../lib/errors';
import { requirePrivateAuthor } from '../learning-hub/access';
import { prompt as promptOf } from '@lessoncloud/db/ai-prompt-store';
import { SCENE_AUTHOR_VERSION, sceneAuthorValues } from './scene-author-prompt';

/**
 * POST /learning/scenes/author — the AI builds or changes a Scene Builder scene.
 *
 * The browser sends the teacher's request, the scene, and an outline of its objects and model
 * pieces. The AI answers with a list of changes (packages/types/src/scene/ops.ts). The server
 * applies them to a copy of the scene and checks the result (broken references, bad formulas,
 * unknown components, too many particles); if anything is wrong it asks the AI once for corrections.
 * The browser then applies the same changes itself, as one undo step.
 *
 * With `Accept: application/x-ndjson` it answers with one `SceneBuildEvent` per line as the work
 * happens, then a last line `{ status, result }`.
 */

const part = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().max(200),
    shape: z.string().max(20),
    color: z.string().max(20),
    position: vec3,
    rotation: vec3,
    scale: vec3,
    visible: z.boolean(),
    locked: z.boolean().default(false),
    label: z.string().max(200).default(''),
    source: z.string().uuid().optional(),
  })
  .passthrough();
const shot = z
  .object({
    id: z.string().max(64).optional(),
    title: z.string().max(200),
    note: z.string().max(4000).default(''),
    position: vec3,
    target: vec3,
    ortho: z.boolean().default(false),
    zoom: z.number().finite().default(1),
    fov: z.number().finite().default(42),
  })
  .passthrough();
const piece = z.object({ name: z.string().max(200), center: z.array(z.number()).max(3), size: z.array(z.number()).max(3) });
const requestBody = z.object({
  request: z.string().trim().min(2).max(2000),
  project: z.object({
    title: z.string().max(200).default('Untitled experience'),
    goal: z.string().max(2000).optional(),
    parts: z.array(part).max(64),
    shots: z.array(shot).max(100),
    sky: z.string().max(20).default('#edf1fb'),
    light: z.number().finite().default(2.6),
    ambient: z.number().finite().default(1.65),
    ground: z.boolean().default(false),
    sim: simLayer.optional(),
  }),
  outline: z
    .array(
      z
        .object({ id: z.string().max(64), pieces: z.array(piece).max(80).default([]) })
        .passthrough(),
    )
    .max(64)
    .default([]),
  pieces: z.record(z.string().max(64), z.array(z.string().max(200)).max(400)).default({}),
});

function languageName(code: string) {
  return LESSON_LANGUAGES.find((lang) => lang.code === code)?.label ?? 'English';
}

/** Short JSON for the prompt: numbers rounded, no empty lists. */
function compact(value: unknown) {
  return JSON.stringify(value, (_, v) =>
    typeof v === 'number' ? Math.round(v * 1000) / 1000 : Array.isArray(v) && !v.length ? undefined : v,
  );
}

type Attempt = SceneAnswerReview & { text: string; title?: string };

/** Railway closes a request that is silent for 5 minutes: finish before that, and only start a repair it leaves time for. */
const BUDGET_MS = 280_000;
const REPAIR_NEEDS_MS = 60_000;

/** Reads one answer: which changes are usable, and everything wrong with the result. */
function judge(text: string, project: ProjectLike, pieces: Record<string, string[]>, library: Set<string>, request: string, first?: Attempt): Attempt {
  const answer = readSceneAnswer(text);
  const title = answer.title ?? first?.title;
  const review = reviewSceneAnswer(
    {
      title,
      summary: first?.summary || answer.summary,
      ops: (first ? mergeSceneOps(first.ops, answer.ops) : answer.ops).slice(0, 400),
    },
    project, pieces, library, request,
  );
  const unread = answer.unread.slice(0, 8).map((line) => `This line is not valid JSON: ${line}`);
  return { text, title, ...review, problems: [...review.problems, ...unread] };
}

export function sceneAuthorRoutes(app: ApiApp, env: ApiEnv) {
  app.post(
    '/learning/scenes/author',
    { preHandler: app.authenticate, bodyLimit: 2_097_152, config: { rateLimit: { max: 12, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const p = request.principal!;
      requirePrivateAuthor(p);
      const deadline = Date.now() + BUDGET_MS;
      const ai = { ...requireAi(aiConfig(env, p)), deadline };
      const input = requestBody.parse(request.body);
      const project = input.project as unknown as ProjectLike;

      const build = async (tell: (event: SceneBuildEvent) => void) => {

        const libraryRows = await withTenant(p.tenantId, (db) =>
          db.learningSource.findMany({
            where: { ownerId: p.userId, mime: 'model/gltf-binary', status: 'ready', storagePath: 'mss:glb' },
            select: { id: true, title: true },
            orderBy: { createdAt: 'desc' },
            take: 60,
          }),
        );
        const library = new Set(libraryRows.map((row) => row.id));
        const detected = detectLessonLanguage(input.request);
        const languageLine = detected
          ? `Write all text people read in ${languageName(detected)}.`
          : 'Write all text people read in the same language as the REQUEST.';

        const outline = input.outline.length
          ? input.outline
          : project.parts.map(({ id, name, shape, position, rotation, scale, label }) => ({ id, name, shape, position, rotation, scale, label }));
        const simText = project.sim ? compact(project.sim) : '';
        const user = [
          `REQUEST: ${input.request}`,
          languageLine,
          `SCENE: ${compact({ title: project.title, goal: project.goal, sky: project.sky, ground: project.ground, shots: project.shots.map((s) => ({ id: s.id, title: s.title })) })}`,
          outline.length
            ? `OUTLINE of existing scene objects (ids for "part:<id>"; centre/size are world space; rotation in degrees):\n${compact(outline)}`
            : 'The scene has no models or shapes yet.',
          simText
            ? simText.length < 60_000
              ? `CURRENT SIMULATION LAYER (edit it with update/remove using these ids):\n${simText}`
              : `CURRENT SIMULATION LAYER is large; its ids: ${compact({
                  entities: project.sim!.entities.map((e) => e.id),
                  paths: project.sim!.paths.map((x) => x.id),
                  behaviours: project.sim!.behaviours.map((b) => b.id),
                  controls: project.sim!.controls.map((c) => c.id),
                  hotspots: project.sim!.hotspots.map((h) => h.id),
                  state: project.sim!.state,
                  derived: project.sim!.derived,
                })}`
            : 'There is no simulation layer yet.',
          libraryRows.length
            ? `LIBRARY (the teacher's own 3D models; use with addLibraryModel only when they fit):\n${libraryRows.map((r) => `${r.id}: ${r.title}`).join('\n')}`
            : 'LIBRARY: empty.',
        ].join('\n\n');

        const system = await promptOf('scene.author', sceneAuthorValues());
        const messages: ChatMessage[] = [
          { role: 'system', content: system.text },
          { role: 'user', content: user },
        ];
        const asked = Date.now();
        const onUpdate = ({ started, text }: { started: boolean; text: string }) => {
          if (text) tell({ step: 'progress', progress: sceneProgress(text) });
          else if (started) tell({ step: 'writing' });
          // Every worker is busy with someone else's request.
          else if (Date.now() - asked > 5_000) tell({ step: 'waiting' });
        };
        const ask = async (list: ChatMessage[], temperature: number, follow = false) => {
          try {
            return await chat(ai, list, { maxTokens: 8000, temperature, timeoutMs: 230_000, feature: 'scene_author', prompts: [system], ...(follow ? { onUpdate } : {}) });
          } catch (error) {
            if (error instanceof AiError)
              throw new ConflictError(
                error.status === 503
                  ? error.message
                  : error.retryable
                    ? 'The AI is busy right now. Try again in a minute.'
                    : 'The AI could not build this simulation.',
                'AI_UNAVAILABLE',
              );
            throw error;
          }
        };

        const written = await ask(messages, 0.4, true);
        tell({ step: 'progress', progress: sceneProgress(written) });
        tell({ step: 'checking' });
        let best = judge(written, project, input.pieces, library, input.request);
        const usable = best.ops.length > 0 && !best.problems.includes(NOTHING_VISIBLE);
        if (best.problems.length && (!usable || deadline - Date.now() > REPAIR_NEEDS_MS)) {
          tell({ step: 'fixing', problems: best.problems.length });
          // One repair pass: only the corrections, put on top of what was already right.
          const again = ask(
              [
                ...messages,
                { role: 'assistant', content: best.text.slice(0, 60_000) },
                {
                  role: 'user',
                  content: `The app found these problems:\n- ${best.problems.join('\n- ')}\n\nReply with only the corrected and missing changes, one JSON object per line. To correct something you added, add it again with the same id. Don't repeat changes that were fine.`,
                },
              ],
              0.2,
          );
          // If the repair fails, a first answer that already shows something is kept.
          const text = await (usable ? again.catch(() => null) : again);
          const repaired = text === null ? best : judge(text, project, input.pieces, library, input.request, best);
          if (repaired.ops.length && (repaired.problems.length < best.problems.length || !best.ops.length)) best = repaired;
        }
        if (!best.ops.length || best.problems.includes(NOTHING_VISIBLE))
          throw new ConflictError(
            'The AI did not build anything you can see. Try again, or describe the objects you want in the simulation.',
            'AI_BAD_ANSWER',
          );
        return {
          summary: best.summary,
          ops: best.ops,
          warnings: best.problems.slice(0, 10),
          provenance: {
            service: SCENE_AUTHOR_VERSION.service,
            contractVersion: SCENE_AUTHOR_VERSION.contractVersion,
            promptSetVersion: SCENE_AUTHOR_VERSION.promptSetVersion,
            formatVersion: SCENE_AUTHOR_VERSION.formatVersion,
            at: new Date().toISOString(),
          },
        };
      };

      if (request.headers.accept !== 'application/x-ndjson') return build(() => {});
      const encoder = new TextEncoder();
      let closed = false;
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          let last = '';
          const send = (line: object) => {
            const text = JSON.stringify(line);
            if (closed || text === last) return;
            last = text;
            controller.enqueue(encoder.encode(text + '\n'));
          };
          try {
            send({ status: 200, result: await build(send) });
          } catch (error) {
            const known = error instanceof AppError && error.expose;
            if (!known) request.log.error({ err: error }, 'scene build failed');
            send({
              status: known ? error.statusCode : 500,
              result: {
                message: known ? error.message : 'The simulation could not be built. Try again.',
                code: known ? error.code : 'INTERNAL',
              },
            });
          } finally {
            if (!closed) controller.close();
          }
        },
        cancel() {
          closed = true;
        },
      });
      reply
        .header('Cache-Control', 'no-store')
        .header('X-Accel-Buffering', 'no')
        .type('application/x-ndjson');
      return reply.send(stream);
    },
  );
}
