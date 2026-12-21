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
 * No AI runs on the web app. The textbook-grounded outline and the lesson itself are written by
 * Leo from the jobs table; until then the outline here is the rule-based template.
 */
import { withTenant, type Prisma } from '@lessoncloud/db';
import {
  fallbackOutline,
  lessonSessionSchema,
  lessonBriefSchema,
  type LessonSessionState,
  type LessonSessionSummary,
  lessonTurnRequestSchema,
  mergeBrief,
  nextLessonStep,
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
import { parseBody } from '../../lib/http';
import { requirePrivateAuthor } from '../learning-hub/access';

export interface OutlineResult {
  readonly outline: LessonOutline;
  readonly mode: 'template';
}

export function draftLessonOutline(input: OutlineRequest): OutlineResult {
  return { outline: fallbackOutline(input), mode: 'template' };
}

/* ——— One turn of the conversation ——————————————————————————————————————————————— */

export function searchTermsFor(text: string) {
  const stop = new Set(
    'a an and the of for to in on with how it its is are what why teach teaching explain lesson about class grade year std students learners minutes minute min hour hindi odia english flows through using into from by 1st 2nd 3rd 4th first second third ug pg engineering mechanical slides presentation document handout forms form formed works work working makes make made happens happen does do use uses used basics introduction intro understanding understand process different types simple'.split(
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
      return `${brief.topic} for ${brief.audience}, ${brief.minutes} minutes. Here are 3D models that could work; pick up to four, or skip this.`;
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

export function lessonWizardRoutes(app: ApiApp) {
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
      return draftLessonOutline(parseBody(outlineRequestSchema, request.body));
    },
  );
}
