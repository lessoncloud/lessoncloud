import { after } from 'next/server';
import { gatewayQuery } from '@lessoncloud/db/db-gateway';
import { THUMBNAIL_CREDITS } from '@/lib/credit-rates';
import { aiConfig, runAiJob } from './ai';
import { chargeCredits, creditBalanceOf } from './credit-ledger';

/**
 * AI cover pictures for lessons and simulations. The AI worker draws a 16:9 picture from the
 * content; it is stored as WebP (well under 1 MB) in `content_thumbnails` and served by
 * `/api/v1/thumbnails/:type/:id`. Version the prompt in docs/AI-SERVICES-VERSIONING.md
 * (`thumbnail.cover`).
 */
export const THUMBNAIL_PROMPT_VERSION = '1.1.0';
export const THUMBNAIL_SIZE = { width: 1024, height: 576 } as const;
/** Hard ceiling for a stored picture. */
export const THUMBNAIL_MAX_BYTES = 1024 * 1024;

export type ThumbnailType = 'lesson' | 'scene';
type Who = { tenantId: string; userId: string };

// No audience words ("Class 6", "students"): they made the model draw schoolchildren instead of
// the topic. No quoted titles or object lists: they invited drawn labels.
export const STYLE =
  'Detailed, bright educational illustration with soft lighting on a simple light background, ' +
  '16:9 composition with one clear focal subject. Absolutely no text, words, letters, numbers, ' +
  'labels, captions, signs or watermarks anywhere in the image.';
const NO_PEOPLE = 'Only the model on the table is in view, in an empty, tidy room.';

const clip = (s: unknown, n: number) =>
  typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '';
/** "a, b and c". */
const listed = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/**
 * What a lesson is about, for the picture brief: topic, subject, summary and key ideas. Lessons
 * are described for teachers ("introduces Class 6 students to…"), so this text goes to the text
 * model first (`pictureBrief`), never straight to the image model.
 */
export function lessonThumbnailPrompt(definition: unknown) {
  const d = (definition ?? {}) as Record<string, unknown>;
  const ideas = (Array.isArray(d.objectives) ? d.objectives : [])
    .map((o) => clip(o, 160))
    .filter(Boolean)
    .slice(0, 4);
  return [
    `Topic: ${clip(d.title, 200) || 'a science topic'}`,
    clip(d.subject, 80) && `Subject: ${clip(d.subject, 80)}`,
    clip(d.summary, 500) && `Summary: ${clip(d.summary, 500)}`,
    ideas.length ? `Key ideas: ${ideas.join('; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

const BRIEF_SYSTEM =
  'You describe a cover picture for an educational topic, for an image model. Answer with one ' +
  'paragraph of at most 60 words describing only what is visible: the concrete objects, materials, ' +
  'living things, places or natural processes of the topic, arranged as one clear scene. Never ' +
  'include children, students, teachers or people posing; include people only when the topic is ' +
  'about people, history or the human body, and then as part of the subject. Never mention ' +
  'classes, grades, lessons, learners, text, labels or words. No preamble.';

/** One concrete picture description for a lesson, from the text model. Falls back to null. */
async function pictureBrief(ai: NonNullable<ReturnType<typeof aiConfig>>, about: string) {
  try {
    const r = await runAiJob<{ text?: string }>(
      ai,
      {
        type: 'chat',
        messages: [
          { role: 'system', content: BRIEF_SYSTEM },
          { role: 'user', content: about },
        ],
        json: false,
        maxTokens: 200,
        temperature: 0.6,
        timeoutSeconds: 60,
      },
      60_000,
    );
    const text = clip(r.text, 600)
      .replace(/^["'“]|["'”]$/g, '')
      .trim();
    return text.length > 20 ? text : null;
  } catch {
    return null;
  }
}

/** The picture prompt for a simulation: its objects and what happens, as a tabletop model. */
export function sceneThumbnailPrompt(title: string, project: unknown) {
  const sim = ((project ?? {}) as { sim?: Record<string, unknown> }).sim ?? {};
  const names = [
    ...new Set(
      ((sim.entities as { name?: unknown; kind?: unknown }[] | undefined) ?? [])
        // "Bulb 1", "Bulb 2" → "bulb": numbers would only invite drawn text.
        .map((e) => (clip(e.name, 60) || '').replace(/\s*\d+$/, '').toLowerCase())
        .filter(Boolean),
    ),
  ].slice(0, 10);
  const caption = clip(((sim.captions as { text?: unknown }[] | undefined) ?? [])[0]?.text, 240)
    // Captions may hold {placeholders} for live values; they mean nothing in a picture.
    .replace(/\{[^}]*\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [
    `A tidy, realistic tabletop model of ${clip(title, 200) || 'a science experiment'}` +
      (names.length ? `, made of ${listed(names)}, all clearly visible and unlabelled.` : '.'),
    caption && `What it shows: ${caption}`,
    'It looks ready to be explored, like a hands-on science demonstration.',
    NO_PEOPLE,
    STYLE,
  ]
    .filter(Boolean)
    .join(' ');
}

/** A picture to WebP: best quality that fits under the ceiling. */
export async function compressThumbnail(png: Buffer) {
  const sharp = (await import('sharp')).default;
  const base = sharp(png).resize(THUMBNAIL_SIZE.width, THUMBNAIL_SIZE.height, {
    fit: 'cover',
    position: 'attention',
  });
  for (const quality of [90, 84, 76, 68, 60]) {
    const out = await base.clone().webp({ quality, effort: 5, smartSubsample: true }).toBuffer();
    if (out.length <= THUMBNAIL_MAX_BYTES) return { bytes: out, quality };
  }
  throw new Error('The picture could not be made small enough.');
}

export async function hasThumbnail(type: ThumbnailType, targetId: string) {
  const [r] = await gatewayQuery([
    {
      sql: 'SELECT 1 FROM content_thumbnails WHERE target_type = ? AND target_id = ?',
      params: [type, targetId],
    },
  ]);
  return (r?.rows?.length ?? 0) > 0;
}

/**
 * Draws, compresses and saves one cover picture. Charges `THUMBNAIL_CREDITS` to `who` only once
 * the picture is saved (`charge: false` for the one-off fill of existing items). Returns false
 * when skipped: one exists already (unless `replace`), AI is off, or the balance is too low.
 */
export async function createThumbnail(input: {
  who: Who;
  type: ThumbnailType;
  targetId: string;
  ownerId: string;
  prompt: string;
  charge: boolean;
  replace?: boolean;
  lessonPlanId?: string;
}) {
  const { who, type, targetId } = input;
  if (!input.replace && (await hasThumbnail(type, targetId))) return false;
  const ai = aiConfig({ AI_JOBS: process.env.AI_JOBS }, who, { checkBalance: false });
  if (!ai) return false;
  if (input.charge && (await creditBalanceOf(who)) < THUMBNAIL_CREDITS) return false;
  // Lessons: the text model first turns the lesson into a concrete picture description.
  const brief = type === 'lesson' ? await pictureBrief(ai, input.prompt) : null;
  const prompt =
    type === 'lesson'
      ? `${brief ?? `An illustration of the real subject matter of this topic. ${input.prompt.replace(/\n/g, '. ')}`} ${STYLE}`
      : input.prompt;
  const result = await runAiJob<{ mime?: string; base64?: string }>(
    ai,
    {
      type: 'image',
      prompt,
      size: `${THUMBNAIL_SIZE.width}x${THUMBNAIL_SIZE.height}`,
    },
    240_000,
  );
  if (!result.base64) throw new Error('The AI service returned no picture.');
  const { bytes, quality } = await compressThumbnail(Buffer.from(result.base64, 'base64'));
  const provenance = {
    service: 'thumbnail.cover',
    promptVersion: THUMBNAIL_PROMPT_VERSION,
    ...(brief ? { brief } : {}),
    quality,
    createdAt: new Date().toISOString(),
  };
  await gatewayQuery([
    {
      sql: `INSERT INTO content_thumbnails
          (target_type, target_id, tenant_id, owner_id, mime, width, height, bytes, image, provenance)
        VALUES (?, ?, ?, ?, 'image/webp', ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE mime = VALUES(mime), width = VALUES(width), height = VALUES(height),
          bytes = VALUES(bytes), image = VALUES(image), provenance = VALUES(provenance),
          updated_at = CURRENT_TIMESTAMP(3)`,
      params: [
        type,
        targetId,
        who.tenantId,
        input.ownerId,
        THUMBNAIL_SIZE.width,
        THUMBNAIL_SIZE.height,
        bytes.length,
        bytes.toString('base64'),
        JSON.stringify(provenance),
      ],
    },
  ]);
  if (input.charge)
    await chargeCredits(
      who,
      `thumbnail:${type}:${targetId}:${Date.now().toString(36)}`,
      THUMBNAIL_CREDITS,
      input.lessonPlanId ? { lessonPlanId: input.lessonPlanId } : {},
    );
  return true;
}

/** Fire-and-forget form for save handlers: a failure never affects the save. */
export function thumbnailInBackground(input: Parameters<typeof createThumbnail>[0]) {
  const work = () =>
    createThumbnail(input)
      .then(() => undefined)
      .catch((e: Error) => console.warn('[thumbnails]', input.type, input.targetId, e.message));
  try {
    after(work);
  } catch {
    void work();
  }
}
