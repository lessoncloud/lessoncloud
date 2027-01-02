/**
 * Learning pictures the AI draws for lesson sections that have no 3D model.
 *
 * A picture has to teach, not decorate. Leo plans it (an object with named parts, the stages of a
 * process, or cases side by side), the image model draws it without any writing, and Leo then looks
 * at the result: a wrong picture is drawn once more and otherwise left out, and each part gets a
 * label only where it was really seen. The words stay text, because image models misspell them.
 *
 * A picture is a small WebP (about 60 KB) kept in its own `learning_sources` row, so it needs no
 * file storage. Its own mime type keeps it out of the teacher's sources, folders and model lists.
 */
import { createHash } from 'node:crypto';
import { withTenant, type Prisma } from '@lessoncloud/db';
import { prompt as promptOf, type PromptText } from '@lessoncloud/db/ai-prompt-store';
import {
  lessonLanguageName,
  lessonLanguageSchema,
  LEARNING_PICTURE_VERSION,
  confirmedPoints,
  distinctPoints,
  letteredPoints,
  partPointsSchema,
  pictureCheckSchema,
  pictureMarksSchema,
  picturePlanSchema,
  placedLabels,
  usablePlan,
  type LessonPlan,
  type PartPoint,
  type PicturePlan,
} from '@lessoncloud/types';
import { z } from 'zod';
import { parseBody } from '../../lib/http';
import type { ApiApp, ApiReply, ApiRequest } from '../../lib/router';
import { AiError, aiConfig, chat, parseJsonAnswer, requireAi, runAiJob, type AiConfig } from '../../lib/ai';
import { chargeCredits, requireCredits } from '../../lib/credit-ledger';
import { ConflictError, NotFoundError, ValidationError } from '../../lib/errors';
import { TASK_CREDITS } from '../../../../lib/credit-rates';
import { requirePrivateAuthor } from '../learning-hub/access';

export const PICTURE_MIME = 'application/x-lessoncloud-picture';
export const PICTURE_PLANNER =
  'You plan pictures for lessons in schools, colleges and universities. Answer with one JSON object only.';
export const picturesAnswer = z.object({
  // One unusable plan must not cost the others.
  pictures: z.array(z.unknown()).transform((all) =>
    all.flatMap((value) => {
      const plan = picturePlanSchema.safeParse(value);
      return plan.success ? [plan.data] : [];
    }),
  ),
});
type Picture = Extract<NonNullable<LessonPlan['sections'][number]['visual']>, { kind: 'picture' }>;

/** A picture takes about 15 seconds, or longer when other jobs are waiting. */
const PICTURE_MS = 80_000;
const SIZE = '1280x720';

type Row = { mime: string; metadata: Prisma.JsonValue | null };

/** An AI picture, or an image the teacher uploaded: both keep their bytes in the row. */
export const isStoredImage = (source: Row | null | undefined) =>
  source?.mime === PICTURE_MIME ||
  (!!source?.mime.startsWith('image/') && typeof (source.metadata as { data?: unknown } | null)?.data === 'string');

/** Call only after access to the lesson or the picture was checked. */
export function sendPicture(request: ApiRequest, reply: ApiReply, source: Row) {
  const data = (source.metadata as { data?: unknown } | null)?.data;
  if (typeof data !== 'string') throw new NotFoundError('Picture');
  const bytes = Buffer.from(data, 'base64');
  const etag = `"${createHash('sha256').update(bytes).digest('base64url').slice(0, 32)}"`;
  reply.header('ETag', etag).header('Cache-Control', 'private, no-cache').header('X-Content-Type-Options', 'nosniff');
  if (request.headers['if-none-match'] === etag) return reply.code(304).send();
  return reply.header('Content-Length', bytes.length).type('image/webp').send(bytes);
}

const timeLeft = (ai: AiConfig) => (ai.deadline ? ai.deadline - Date.now() : Infinity);

/** One drawing of the plan, as the PNG the image model returns. */
async function draw(ai: AiConfig, plan: PicturePlan, fix: string) {
  const style = await promptOf('pictures.style', {
    scene: plan.scene,
    panels: plan.kind === 'parts' ? undefined : plan.labels.length,
    fix: fix || undefined,
  });
  const made = await runAiJob<{ base64?: string }>(
    ai,
    {
      type: 'image',
      prompt: style.text,
      prompts: [style.id].filter(Boolean),
      size: SIZE,
      ...(ai.trace ? { trace: { ...ai.trace, run: ai.runId ?? ai.lessonPlanId } } : {}),
    },
    Math.min(PICTURE_MS, timeLeft(ai)),
    // The picture is kept with the lesson. Left here it would be a megabyte in every look at the queue.
    async (_, id) => {
      await withTenant(ai.tenantId, (db) =>
        db.job.updateMany({
          where: {
            tenantId: ai.tenantId,
            // Also the person's older ones, left behind when the connection broke at this point.
            OR: [
              { id },
              {
                entityType: 'ai_call',
                entityId: `${ai.userId}:lesson_picture`,
                status: 'completed',
                finishedAt: { lt: new Date(Date.now() - 10 * 60_000) },
              },
            ],
          },
          data: { result: { stored: true } },
        }),
      );
    },
    'lesson_picture',
  );
  if (!made.base64) return null;
  // The model rounds the height. Pages show a picture at exactly 16:9, and its points must fit that.
  const { default: sharp } = await import('sharp');
  return sharp(Buffer.from(made.base64, 'base64')).resize(1280, 720, { fit: 'cover' }).png().toBuffer();
}

/** One question about a picture, answered as JSON. */
async function look<T>(ai: AiConfig, jpeg: Buffer, task: PromptText, schema: z.ZodType<T, z.ZodTypeDef, unknown>, temperature = 0): Promise<T> {
  const answer = await chat(
    ai,
    [
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg.toString('base64')}` } },
          { type: 'text', text: task.text },
        ],
      },
    ],
    { json: true, maxTokens: 800, temperature, timeoutMs: 45_000, feature: 'picture_check', prompts: [task] },
  );
  return schema.parse(parseJsonAnswer(answer));
}

/** Letters as strokes: the server that runs this may have no fonts. Each is 10 wide and 14 high. */
const LETTERS: Record<string, string> = {
  A: 'M0 14L5 0L10 14M2 9H8',
  B: 'M0 0V14H6Q10 14 10 10.5Q10 7 6 7H0M6 7Q9 7 9 3.5Q9 0 6 0H0',
  C: 'M10 2Q8 0 5 0Q0 0 0 7Q0 14 5 14Q8 14 10 12',
  D: 'M0 0V14H4Q10 14 10 7Q10 0 4 0Z',
  E: 'M10 0H0V14H10M0 7H8',
  F: 'M10 0H0V14M0 7H8',
};
async function marked(jpeg: Buffer, points: readonly PartPoint[]) {
  const { default: sharp } = await import('sharp');
  const { width = 960, height = 540 } = await sharp(jpeg).metadata();
  const shapes = letteredPoints(points).map(({ letter, point }) => {
    const x = point.x * width, y = point.y * height;
    // The letter goes to the side with room.
    const at = `translate(${x + (x > width - 40 ? -26 : 16)} ${y + (y < 30 ? 8 : -24)})`;
    return `<circle cx="${x}" cy="${y}" r="11"/><path transform="${at}" d="${LETTERS[letter] ?? ''}"/>`;
  }).join('');
  const layer = (color: string, size: number) => `<g fill="none" stroke="${color}" stroke-width="${size}" stroke-linecap="round" stroke-linejoin="round">${shapes}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${layer('#fff', 7)}${layer('#e11d1d', 3)}</svg>`;
  return sharp(jpeg).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 85 }).toBuffer();
}

/**
 * Where each part is. A first look points at the parts; a second look, which is not told what each
 * point should be on, confirms them. Parts it can't confirm get one more try.
 */
async function findParts(ai: AiConfig, plan: PicturePlan, jpeg: Buffer): Promise<PartPoint[]> {
  const parts = plan.labels.map((l, i) => `${i + 1}. ${l.name}: ${l.look || l.note}`);
  let found: PartPoint[] = [];
  for (const retry of [undefined, true]) {
    const asked = parts.map((_, i) => i + 1).filter((n) => !found.some((p) => p.n === n));
    const missing = asked.map((n) => parts[n - 1]!);
    if (!missing.length || timeLeft(ai) < 20_000) break;
    try {
      const task = await promptOf('pictures.find', { parts: missing.join('\n'), retry });
      const points = distinctPoints(plan, await look(ai, jpeg, task, partPointsSchema(plan.labels.map((l) => l.name), asked), retry ? 0.4 : 0), found);
      if (!points.length) continue;
      const verify = await promptOf('pictures.verify', {
        parts: parts.join('\n'),
        letters: letteredPoints(points).map((m) => m.letter).join(', '),
        count: points.length,
      });
      found = [...found, ...confirmedPoints(points, await look(ai, await marked(jpeg, points), verify, pictureMarksSchema))];
    } catch {
      // Keep the parts found so far.
    }
  }
  return found;
}

/** Whether the drawing is right, and the labels it can carry. */
async function check(ai: AiConfig, plan: PicturePlan, png: Buffer, audience: string) {
  const { default: sharp } = await import('sharp');
  const jpeg = await sharp(png).resize(960).jpeg({ quality: 82 }).toBuffer();
  const task = await promptOf('pictures.check', {
    audience,
    scene: plan.scene,
    panels: plan.kind === 'parts' ? undefined : plan.labels.map((l, i) => `${i + 1}. ${l.name}: ${l.note}`).join('; '),
  });
  const [verdict, points] = await Promise.all([
    look(ai, jpeg, task, pictureCheckSchema).catch(() => null),
    plan.kind === 'parts' ? findParts(ai, plan, jpeg) : [],
  ]);
  const labels = placedLabels(plan, points);
  return { checked: !!verdict, labels, problem: verdict?.problem ?? '', wrong: verdict?.correct === false, teaches: verdict?.correct !== false && labels.length >= 2 };
}

/**
 * Draws, checks and stores one picture. Returns null when it can't, or when the picture would not
 * teach: a lesson never waits on or fails for one, and a wrong picture is worse than none.
 */
export async function drawPicture(ai: AiConfig, plan: PicturePlan, audience: string): Promise<Picture | null> {
  // Less time than a picture usually takes would only spend the credits.
  if (timeLeft(ai) < 30_000) return null;
  try {
    const price = TASK_CREDITS.image_generate!;
    if (ai.checkBalance) await requireCredits(ai, price);
    let png = await draw(ai, plan, '');
    if (!png) return null;
    let seen = await check(ai, plan, png, audience);
    if (!seen.teaches && seen.checked && timeLeft(ai) > 45_000) {
      const fix = seen.problem || `every one of these is large, clearly separate and easy to see: ${plan.labels.map((l) => l.look || l.name).join('; ')}`;
      const again = await draw(ai, plan, fix.slice(0, 600));
      if (again) {
        const second = await check(ai, plan, again, audience);
        // Only a drawing that was seen to be right replaces the first one.
        if (second.checked && !second.wrong && (seen.wrong || second.labels.length >= seen.labels.length)) {
          png = again;
          seen = second;
        }
      }
    }
    // With nothing to point at, a picture is decoration.
    if (seen.wrong || (seen.checked && !seen.labels.length)) return null;
    const { default: sharp } = await import('sharp');
    const bytes = await sharp(png).webp({ quality: 84 }).toBuffer();
    const title = (plan.alt || plan.caption || plan.labels.map((l) => l.name).join(', ')).slice(0, 200);
    const { labels } = seen;
    const row = await withTenant(ai.tenantId, (db) =>
      db.learningSource.create({
        data: {
          tenantId: ai.tenantId,
          ownerId: ai.userId,
          title,
          mime: PICTURE_MIME,
          status: 'ready',
          passages: [],
          metadata: {
            generated: true,
            size: bytes.length,
            provenance: { ...LEARNING_PICTURE_VERSION, checked: seen.checked, generatedAt: new Date().toISOString() },
            data: bytes.toString('base64'),
          },
        },
        select: { id: true },
      }),
    );
    // Charged only for a picture that was saved, and once even when it was drawn twice.
    await chargeCredits(ai, `ai:lesson_picture:${row.id}`, price, { lessonPlanId: ai.lessonPlanId });
    return {
      kind: 'picture',
      sourceId: row.id,
      title,
      form: plan.kind,
      ...(labels.length ? { labels } : {}),
      ...(plan.caption ? { caption: plan.caption } : {}),
    };
  } catch (error) {
    console.warn('[pictures] skipped:', (error as Error).message);
    return null;
  }
}

const drawRequest = z
  .object({
    topic: z.string().trim().min(3).max(200),
    audience: z.string().trim().min(3).max(200),
    language: lessonLanguageSchema.catch('en'),
    title: z.string().trim().min(1).max(200),
    text: z.string().trim().max(2000).default(''),
    /** What the teacher wants to see, in their own words. */
    request: z.string().trim().max(500).default(''),
    lessonPlanId: z.string().uuid().optional(),
  })
  .strict();

export function pictureRoutes(app: ApiApp) {
  app.get('/learning/pictures/:id', { preHandler: app.authenticate }, async (request, reply) => {
    const p = request.principal!,
      { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const source = await withTenant(p.tenantId, (db) =>
      db.learningSource.findFirst({ where: { id, ownerId: p.userId, status: 'ready', mime: PICTURE_MIME } }),
    );
    if (!source) throw new NotFoundError('Picture');
    return sendPicture(request, reply, source);
  });
  /** Draws one learning picture for a section in the lesson editor. */
  app.post('/learning/pictures', { preHandler: app.authenticate }, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const input = parseBody(drawRequest, request.body);
    let lessonPlanId: string | undefined;
    if (input.lessonPlanId) {
      const own = await withTenant(p.tenantId, (db) =>
        db.lessonPlan.findFirst({ where: { id: input.lessonPlanId, ownerId: p.userId }, select: { id: true } }),
      );
      lessonPlanId = own?.id;
    }
    // Railway closes a request that is silent for 5 minutes.
    const ai: AiConfig = {
      ...requireAi(aiConfig({ AI_JOBS: process.env.AI_JOBS }, p, { lessonPlanId })),
      deadline: Date.now() + 240_000,
    };
    await requireCredits(ai, TASK_CREDITS.image_generate!);
    const task = await promptOf('pictures.plan', {
      topic: input.topic,
      audience: input.audience,
      sections: JSON.stringify([{ n: 1, title: input.title, text: input.text }]),
      max: 1,
      language: lessonLanguageName(input.language),
      request: input.request || undefined,
    });
    const answer = await chat(
      ai,
      [
        { role: 'system', content: PICTURE_PLANNER },
        { role: 'user', content: task.text },
      ],
      { json: true, maxTokens: 1800, temperature: 0.4, timeoutMs: 75_000, feature: 'picture_plan', prompts: [task] },
    ).catch((error: unknown) => {
      if (error instanceof AiError)
        throw new ConflictError('Leo is busy right now. Try again in a minute.', 'AI_UNAVAILABLE');
      throw error;
    });
    let plan: PicturePlan | undefined;
    try {
      plan = picturesAnswer.parse(parseJsonAnswer(answer)).pictures.find(usablePlan);
    } catch {
      // Unreadable, so there is no plan.
    }
    if (!plan)
      throw new ValidationError('Leo couldn’t think of a picture that explains this section. Say what it should show and try again.');
    const visual = await drawPicture(ai, plan, input.audience);
    if (!visual)
      throw new ValidationError('The picture didn’t come out right, so it wasn’t kept and the drawing wasn’t charged. Try again, or describe it differently.');
    return { visual };
  });
}
