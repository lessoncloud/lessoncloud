/**
 * Lesson creation as a conversation.
 *
 * POST /api/v1/learning/lesson-wizard/turn — reads one thing the teacher said. Trusted rules work
 * out what they mean (topic, class, length, language, format, and whether they want a change, a
 * different model, an answer or the lesson built), merge only what the teacher actually stated and
 * decide the next step (`nextLessonStep`).
 *
 * POST /api/v1/learning/lesson-wizard/outline — turns the brief and chosen models into a timed
 * outline (hook → 3D explore → flipped → check). The outline is a proposal: only once it is
 * confirmed is the lesson built.
 *
 * The outline is written by the LessonCloud AI service when it is set up: the rules fix the
 * structure and timings, the AI writes the wording. Anything the AI returns that breaks the outline
 * rules is discarded for the rule-based template, which is also used when AI is not available.
 */
import { withTenant, type Prisma } from '@lessoncloud/db';
import {
  fallbackOutline,
  sectionBloom, inferBloom, bloomEvidence, LESSON_OUTLINE_VERSION,
  lessonOutlineSchema,
  outlineProblems,
  lessonSessionSchema,
  lessonBriefSchema,
  type LessonSessionState,
  type LessonSessionSummary,
  lessonTurnRequestSchema,
  maxModelsFor,
  mergeBrief,
  nextLessonStep,
  lessonLanguageName,
  outlineRequestSchema,
  ruleIntent,
  topicFromPrompt,
  type BriefField,
  type LessonBrief,
  type LessonOutline,
  type LessonTurn,
  type LessonTurnAction,
  type LessonTurnRequest,
  type OutlineRequest,
} from '@lessoncloud/types';
import { z } from 'zod';
import type { AuthPrincipal } from '@lessoncloud/types';
import type { ApiApp } from '@/server/api/lib/router';

import { NotFoundError, ValidationError } from '../../lib/errors';
import { aiConfig, chat, parseJsonAnswer, type AiConfig } from '../../lib/ai';
import type { ApiEnv } from '../../env';
import { parseBody } from '../../lib/http';
import { requirePrivateAuthor } from '../learning-hub/access';

export interface OutlineResult {
  readonly outline: LessonOutline;
  readonly mode: 'ai' | 'template';
}


const outlineWording = z.object({
  title: z.string().trim().min(3).max(200),
  sections: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(160),
        summary: z.string().trim().min(3).max(400),
      }),
    )
    .min(3)
    .max(10),
});

/**
 * Ask the AI for a teacher's outline. A first draft keeps the rule-based structure and timings
 * and takes only the AI's wording; a revision may restructure, if the result passes every rule.
 */
async function aiOutline(ai: AiConfig, input: OutlineRequest): Promise<LessonOutline | null> {
  const skeleton = input.previous ?? fallbackOutline(input);
  const language = lessonLanguageName(input.language);
  const models = input.models.map((m) => `${m.reference} = "${m.title}"`).join('; ');
  const system =
    'You plan lessons for school teachers and college and university lecturers. Answer with one JSON object only, no prose. ' +
    `Write every title and summary in ${language}. Keep summaries to one or two short sentences ` +
    'saying what the teacher and class do in that section. Section roles: hook = a short opener ' +
    'with a surprising fact and a question for everyone; explore = the class studies the named 3D ' +
    'model on screen; flipped = "teach it back": pairs explain the idea to each other using the ' +
    'model, in class; check = a short exit quiz. Do not start titles with the role name.';
  const restructure = Boolean(input.feedback && input.previous);
  const prompt = restructure
    ? `Current outline: ${JSON.stringify(skeleton)}\n` +
      `Teacher's change: "${input.feedback}"\n` +
      `Class: ${input.audience}, ${input.minutes} minutes in total. 3D models: ${models}.\n` +
      'Apply the change. Rules: sections are objects {"role","title","summary","minutes","modelReference"}; ' +
      'role is hook, explore, flipped or check; start with a hook and end with a check; every explore ' +
      'section has the modelReference of one listed model, other sections have null; minutes are whole ' +
      `numbers adding up to exactly ${input.minutes}; 3 to 10 sections. ` +
      'Answer {"title": "...", "sections": [...]}.'
    : `Lesson request: "${input.prompt}". Class: ${input.audience}, ${input.minutes} minutes.\n` +
      (input.goal
        ? `Learning objectives: ${input.goal.objectives.map((o) => `"${o}"`).join('; ')}. Subject: ${input.goal.subject}. ` +
          'Align each section with the selected outcomes. Use the observable Bloom task in the plan. ' +
          JSON.stringify({ topic: input.goal.topic, template: input.goal.templateId,
            outcomes: input.goal.objectives.map((objective, i) => {
              const level = input.goal?.bloomLevels?.[i] ?? inferBloom(objective);
              return { objective, level, task: bloomEvidence[level] };
            }) }) + '\n'
        : '') +
      'Fill in this outline: keep the same number of sections in the same order, and write a short lesson ' +
      'title (at most 8 words, like a textbook chapter title; never copy the request) plus a specific ' +
      'title (at most 10 words) and summary for each section, about this topic and the named 3D model ' +
      `where there is one.\nSections: ${JSON.stringify(
        skeleton.sections.map((s) => ({
          ...(input.flow ? { purpose:s.title, teachingPlan:s.summary, objective:input.flow.objective, subject:input.flow.subject, gradeBand:input.flow.band } : {}),
          role: s.role,
          minutes: s.minutes,
          model: input.models.find((m) => m.reference === s.modelReference)?.title ?? null,
        })),
      )}\n` +
      'Answer {"title": "...", "sections": [{"title": "...", "summary": "..."}]}.';
  const answer = parseJsonAnswer(
    await chat(
      ai,
      [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
      { json: true, maxTokens: 1800, temperature: 0.4, timeoutMs: 75_000, feature: 'lesson_outline' },
    ),
  );
  const references = input.models.map((m) => m.reference);
  if (restructure) {
    const parsed = lessonOutlineSchema.safeParse(answer);
    if (parsed.success && !outlineProblems(parsed.data, input.minutes, references).length)
      return parsed.data;
  }
  const wording = outlineWording.safeParse(answer);
  if (!wording.success || wording.data.sections.length !== skeleton.sections.length) return null;
  // A title that copies the request is no title: use the topic instead.
  const aiTitle = wording.data.title.trim();
  const outline: LessonOutline = {
    title:
      aiTitle.split(/\s+/).length <= 14 && aiTitle.length <= 90
        ? aiTitle
        : topicFromPrompt(input.prompt),
    sections: skeleton.sections.map((section, i) => ({
      ...section,
      title: wording.data.sections[i]!.title,
      summary: wording.data.sections[i]!.summary,
    })),
  };
  return outlineProblems(outline, input.minutes, references).length ? null : outline;
}

export async function draftLessonOutline(
  input: OutlineRequest,
  ai: AiConfig | null = null,
): Promise<OutlineResult> {
  const generated = ai ? await aiOutline(ai, input).catch(() => null) : null;
  const outline = generated ?? fallbackOutline(input);
  if (generated) outline.outlineProvenance = { ...LESSON_OUTLINE_VERSION, generatedAt: new Date().toISOString() };
  const levels = input.goal?.bloomLevels ?? input.goal?.objectives.map(inferBloom);
  if (levels?.length) {
    let explore = 0;
    outline.sections = outline.sections.map(section => ({
      ...section,
      bloomLevel: section.bloomLevel ?? sectionBloom(section.role, levels, section.role === 'explore' ? explore++ : 0),
    }));
  }
  return { outline, mode: generated ? 'ai' : 'template' };
}

/* ——— One turn of the conversation ——————————————————————————————————————————————— */

export function searchTermsFor(text: string) {
  const stop = new Set(
    'a an and the of for to in on with how it its is are what why teach teaching explain lesson about class grade year std students learners minutes minute min hour hindi odia english marathi telugu tamil kannada gujarati bengali malayalam punjabi indonesian malay flows through using into from by 1st 2nd 3rd 4th first second third ug pg engineering mechanical slides presentation document handout forms form formed works work working makes make made happens happen does do use uses used basics introduction intro understanding understand process different types simple'.split(
      ' ',
    ),
  );
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2 && !stop.has(word) && !/^\d+$/.test(word))
    .slice(0, 2)
    .join(' ');
}

/** The wizard's reply for each next step. */
function ruleReply(action: LessonTurnAction, ask: readonly BriefField[], brief: LessonBrief) {
  const topic = brief.topic.charAt(0).toLowerCase() + brief.topic.slice(1);
  switch (action) {
    case 'ask':
      return ask.includes('audience')
        ? `A lesson on ${topic}. Who is it for?`
        : `A lesson on ${topic} for ${brief.audience}. How long is the class?`;
    case 'find_models':
      return `${brief.topic} for ${brief.audience}, ${brief.minutes} minutes. Here are 3D models that could work; pick up to ${maxModelsFor(brief.minutes)}, or skip this.`;
    case 'draft_outline':
    case 'revise_outline':
      return 'Here’s the plan with that change.';
    case 'build':
      return 'Building the lesson from this outline.';
    default:
      return 'I can change the class, length, language or format, swap the models, or rework any section of the outline.';
  }
}

export function lessonTurn(input: LessonTurnRequest): LessonTurn {
  const { message, stage, brief: before } = input;
  const brief = mergeBrief(before, message, before?.topic ?? topicFromPrompt(message));
  const intent = ruleIntent(message, stage);
  const next = nextLessonStep(stage, before, brief, intent);
  return {
    reply: ruleReply(next.action, next.ask, brief),
    brief,
    ...next,
    searchTerms: searchTermsFor(intent === 'search' ? message : brief.topic),
    mode: 'rules',
  };
}

const SESSION_BYTES = 400_000;
const sessionParams = z.object({ id: z.string().uuid() });

function parseSession(body: unknown): LessonSessionState {
  const session = parseBody(lessonSessionSchema, body);
  if (JSON.stringify(session).length > SESSION_BYTES)
    throw new ValidationError('This conversation is too long to save. Start a new lesson.');
  return session;
}

function sessionTitle(session: LessonSessionState, fallback = 'New lesson') {
  return (session.outline?.title ?? session.brief?.topic ?? fallback).slice(0, 200);
}

export function lessonWizardRoutes(app: ApiApp, env: ApiEnv) {
  const auth = { preHandler: app.authenticate };

  /** History: lesson conversations to continue here, and agent chats to open in the agent. */
  app.get('/learning/lesson-wizard/sessions', auth, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const p = request.principal!;
    // Only what the list shows is read from each saved conversation (it can be hundreds of KB):
    // the brief, whether an outline exists, whether a build started, and the lesson it made.
    const rows = await withTenant(
      p.tenantId,
      (db) =>
        db.$queryRaw<
          {
            id: string;
            title: string;
            updated_at: Date;
            has_session: number | boolean;
            brief: string | null;
            plan_id: string | null;
            has_outline: number | boolean | null;
            building: number | boolean | null;
          }[]
        >`
        SELECT id, title, updated_at,
          lesson_session IS NOT NULL AS has_session,
          JSON_EXTRACT(lesson_session, '$.brief') AS brief,
          JSON_VALUE(lesson_session, '$.planId') AS plan_id,
          COALESCE(JSON_TYPE(JSON_EXTRACT(lesson_session, '$.outline')) = 'OBJECT', 0) AS has_outline,
          COALESCE(JSON_CONTAINS(JSON_EXTRACT(lesson_session, '$.entries[*].kind'), '"build"'), 0) AS building
        FROM learning_threads
        WHERE tenant_id = ${p.tenantId} AND owner_id = ${p.userId}
        ORDER BY updated_at DESC, id DESC
        LIMIT 60`,
    );
    const sessions: LessonSessionSummary[] = rows.map((row) => {
      const base = { id: row.id, title: row.title, updatedAt: row.updated_at.toISOString() };
      if (!row.has_session) return { ...base, kind: 'chat' };
      // JSON null can come back as the text "null" from MariaDB's JSON_VALUE.
      const planId = row.plan_id && row.plan_id !== 'null' ? row.plan_id : null;
      const brief = lessonBriefSchema
        .nullable()
        .safeParse(row.brief ? JSON.parse(row.brief) : null);
      const audience = brief.success ? brief.data?.audience : null;
      const minutes = brief.success ? brief.data?.minutes : null;
      return {
        ...base,
        kind: 'lesson',
        status: planId
          ? 'ready'
          : row.building
            ? 'building'
            : row.has_outline
              ? 'outline'
              : 'started',
        ...(planId ? { planId } : {}),
        ...(audience
          ? { detail: [audience, minutes ? `${minutes} min` : ''].filter(Boolean).join(' · ') }
          : {}),
      };
    });
    return { sessions };
  });

  app.get('/learning/lesson-wizard/sessions/:id', auth, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const p = request.principal!;
    const { id } = sessionParams.parse(request.params);
    const row = await withTenant(p.tenantId, (db) =>
      db.learningThread.findFirst({
        where: { id, ownerId: p.userId },
        select: { id: true, title: true, lessonSession: true },
      }),
    );
    const saved = lessonSessionSchema.safeParse(row?.lessonSession);
    if (!row || !saved.success) throw new NotFoundError('Lesson conversation');
    return { id: row.id, title: row.title, session: saved.data };
  });

  app.post('/learning/lesson-wizard/sessions', auth, async (request, reply) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const session = parseSession(request.body);
    const thread = await withTenant(p.tenantId, (db) =>
      db.learningThread.create({
        data: {
          tenantId: p.tenantId,
          ownerId: p.userId,
          title: sessionTitle(session),
          messages: [],
          lessonSession: session as unknown as Prisma.InputJsonValue,
        },
        select: { id: true, revision: true },
      }),
    );
    return reply.code(201).send(thread);
  });

  app.put('/learning/lesson-wizard/sessions/:id', auth, async (request) => {
    const p = request.principal!;
    requirePrivateAuthor(p);
    const { id } = sessionParams.parse(request.params);
    const session = parseSession(request.body);
    const updated = await withTenant(p.tenantId, (db) =>
      db.learningThread.updateMany({
        where: { id, ownerId: p.userId },
        data: {
          title: sessionTitle(session),
          lessonSession: session as unknown as Prisma.InputJsonValue,
        },
      }),
    );
    if (!updated.count) throw new NotFoundError('Lesson conversation');
    return { saved: true };
  });

  app.post(
    '/learning/lesson-wizard/turn',
    {
      preHandler: app.authenticate,
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const p: AuthPrincipal = request.principal!;
      requirePrivateAuthor(p);
      return lessonTurn(parseBody(lessonTurnRequestSchema, request.body));
    },
  );

  app.post(
    '/learning/lesson-wizard/outline',
    {
      preHandler: app.authenticate,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const p: AuthPrincipal = request.principal!;
      requirePrivateAuthor(p);
      const input = parseBody(outlineRequestSchema, request.body);
      // One model per 10 minutes of class, so each explore section is long enough to use.
      const limit = maxModelsFor(input.minutes);
      if (input.models.length > limit)
        throw new ValidationError(
          `A ${input.minutes}-minute class fits up to ${limit} model${limit === 1 ? '' : 's'}. Remove ${input.models.length - limit} or make the class longer.`,
        );
      return draftLessonOutline(input, aiConfig(env, p));
    },
  );
}
