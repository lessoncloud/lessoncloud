/**
 * Lesson creation as a conversation.
 *
 * POST /api/v1/learning/lesson-wizard/turn — reads one thing the teacher said. Trusted rules work
 * out the topic, class, length, language and format, merge only what the teacher actually stated and
 * decide the next step (`nextLessonStep`). Leo reads whether the message is a question, a change or a
 * model search, and answers questions; the rules decide alone when Leo is not available. Only the
 * teacher's own go-ahead starts a build.
 *
 * POST /api/v1/learning/lesson-wizard/outline — turns the brief and chosen models into a timed
 * outline (hook → 3D explore → flipped → check). The outline is a proposal: only once it is
 * confirmed is the lesson built.
 *
 * The outline is written by the LessonCloud AI service when it is set up: the rules fix the
 * structure and timings, the AI writes the wording. Anything the AI returns that breaks the outline
 * rules is discarded for the rule-based template, which is also used when AI is not available.
 */
import { ABANDONED_TURN_MS } from '../learning-hub/tasks';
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
  settleIntent,
  lessonReadings,
  topicFromPrompt,
  type BriefField,
  type LessonBrief,
  type LessonOutline,
  type LessonTurn,
  type LessonTurnAction,
  type LessonReading,
  type LessonTurnRequest,
  type LessonTurnStage,
  type OutlineRequest,
} from '@lessoncloud/types';
import { z } from 'zod';
import type { AuthPrincipal } from '@lessoncloud/types';
import type { ApiApp } from '@/server/api/lib/router';

import { NotFoundError, ValidationError } from '../../lib/errors';
import { aiConfig, chat, parseJsonAnswer, type AiConfig } from '../../lib/ai';
import { prompt as promptOf } from '@lessoncloud/db/ai-prompt-store';
import { textbookSearch, type TeacherBoard } from '../../lib/textbooks';
import { teacherBoard } from '../../lib/teacher-board';
import type { ApiEnv } from '../../env';
import { parseBody } from '../../lib/http';
import { sourcePrompt, type SourceText } from '../../lib/source-excerpt';
import { attachedSources, chatReference } from '../../lib/source-text';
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
async function aiOutline(
  ai: AiConfig,
  input: OutlineRequest,
  sources: readonly SourceText[],
  teacher?: TeacherBoard,
): Promise<LessonOutline | null> {
  const skeleton = input.previous ?? fallbackOutline(input);
  const language = lessonLanguageName(input.language);
  const models = input.models.map((m) => `${m.reference} = "${m.title}"`).join('; ') || 'none';
  const hasModels = input.models.length > 0;
  const system = await promptOf('lesson.outline', { language, hasModels });
  const restructure = Boolean(input.feedback && input.previous);
  const material = sourcePrompt(
    sources,
    [input.prompt, input.goal?.topic, ...(input.goal?.objectives ?? []), input.feedback].filter(Boolean).join(' '),
    4000,
  );
  const task = restructure
    ? await promptOf('lesson.outline.change', {
        outline: JSON.stringify(skeleton),
        feedback: input.feedback,
        audience: input.audience,
        minutes: input.minutes,
        models,
        hasModels,
      })
    : await promptOf('lesson.outline.draft', {
        request: input.prompt,
        audience: input.audience,
        minutes: input.minutes,
        hasGoal: !!input.goal,
        objectives: input.goal?.objectives.map((o) => `"${o}"`).join('; '),
        subject: input.goal?.subject,
        goalDetails: input.goal
          ? JSON.stringify({ topic: input.goal.topic, template: input.goal.templateId,
              outcomes: input.goal.objectives.map((objective, i) => {
                const level = input.goal?.bloomLevels?.[i] ?? inferBloom(objective);
                return { objective, level, task: bloomEvidence[level] };
              }) })
          : '',
        sections: JSON.stringify(
          skeleton.sections.map((s) => ({
            ...(input.flow ? { purpose:s.title, teachingPlan:s.summary, objective:input.flow.objective, subject:input.flow.subject, gradeBand:input.flow.band } : {}),
            role: s.role,
            minutes: s.minutes,
            model: input.models.find((m) => m.reference === s.modelReference)?.title ?? null,
          })),
        ),
      });
  const answer = parseJsonAnswer(
    await chat(
      ai,
      [
        { role: 'system', content: system.text },
        { role: 'user', content: material + task.text },
      ],
      {
        json: true,
        maxTokens: 1800,
        temperature: 0.4,
        timeoutMs: 75_000,
        feature: 'lesson_outline',
        prompts: [system, task],
        library: textbookSearch({
          topic: topicFromPrompt(input.prompt),
          request: input.prompt,
          audience: input.audience,
          language: input.language,
          subject: input.goal?.subject,
          curriculum: input.curriculum,
          teacher,
        }),
      },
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
  sources: readonly SourceText[] = [],
  teacher?: TeacherBoard,
): Promise<OutlineResult> {
  const generated = ai ? await aiOutline(ai, input, sources, teacher).catch(() => null) : null;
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

const briefText = (brief: LessonBrief) =>
  [brief.audience, brief.minutes ? `${brief.minutes} minutes` : null].filter(Boolean).join(', ');

/** The wizard's reply for each next step. */
function ruleReply(
  action: LessonTurnAction,
  ask: readonly BriefField[],
  brief: LessonBrief,
  stage: LessonTurnStage,
  changed: boolean,
) {
  const topic = brief.topic.charAt(0).toLowerCase() + brief.topic.slice(1);
  switch (action) {
    case 'ask':
      return ask.includes('audience')
        ? `A lesson on ${topic}. Who is it for?`
        : `A lesson on ${topic} for ${brief.audience}. How long is the class?`;
    case 'find_models':
      return `${brief.topic} for ${brief.audience}, ${brief.minutes} minutes. Here are 3D models that could work; pick up to ${maxModelsFor(brief.minutes)}.`;
    // Said before the work is done, so it must not claim the result.
    case 'draft_outline':
      return 'Planning the class with your models.';
    case 'revise_outline':
      return 'On it. I’m reworking the outline with that change.';
    case 'revise_lesson':
      return 'On it. I’m making that change to your lesson.';
    case 'build':
      return 'Building the lesson from this outline.';
    default:
      if (stage === 'built')
        return 'Your lesson is ready. Tell me what to change, or open it to edit it yourself.';
      if (changed)
        return `Got it: ${briefText(brief)}. Choose your 3D models when you’re ready.`;
      return 'I can change the class, length, language or format, swap the models, or rework any section of the outline.';
  }
}

export function lessonTurn(
  input: LessonTurnRequest,
  said: { reading: LessonReading; reply: string } | null = null,
): LessonTurn {
  const { message, stage, brief: before } = input;
  const intent = settleIntent(ruleIntent(message, stage), said?.reading ?? null, stage);
  // "What does the PDF say?" refers to the input, not a change to the output format.
  const brief =
    before && (stage === 'built' || (input.sourceIds?.length && intent === 'question'))
      ? before
      : mergeBrief(before, message, before?.topic ?? topicFromPrompt(message));
  const next = nextLessonStep(stage, before, brief, intent);
  const changed =
    !!before && (['audience', 'minutes', 'language', 'format'] as const).some((k) => before[k] !== brief[k]);
  // Leo's own words are used only when nothing else happens; a step always says what it does.
  const spoken = next.action === 'reply' && !changed ? said?.reply.trim() : '';
  return {
    reply: spoken || ruleReply(next.action, next.ask, brief, stage, changed),
    brief,
    ...next,
    searchTerms: searchTermsFor(intent === 'search' ? message : brief.topic),
    mode: said ? 'ai' : 'rules',
  };
}

const saidAnswer = z.object({
  kind: z.enum(lessonReadings),
  reply: z.string().trim().max(900).default(''),
});

/** Whether the rules alone can't be sure what a message means, or it needs a real answer. */
function needsReading(input: LessonTurnRequest, rules: LessonTurn) {
  if (rules.action === 'ask' || rules.action === 'build') return false;
  if (input.stage === 'start' || input.stage === 'details') return rules.action === 'reply';
  return true;
}

/**
 * One turn, with Leo reading the message: is it a question to answer, a change to make, or a search
 * for models? Leo never starts a build, and any failure falls back to the rules.
 */
export async function converse(input: LessonTurnRequest, ai: AiConfig | null, reference = ''): Promise<LessonTurn> {
  const rules = lessonTurn(input);
  if (!needsReading(input, rules)) return rules;
  const fallback: LessonTurn = reference
    ? {
        ...rules, brief: input.brief ?? rules.brief, action: 'reply', ask: [],
        reply: 'I couldn’t answer from your attachments. Please try again.',
      }
    : rules;
  if (!ai) return fallback;
  const { context, stage } = input;
  const where = {
    start: 'They are describing the lesson.',
    details: 'They are filling in the class, length, language and format.',
    models: 'They are choosing 3D models for the lesson. The outline comes next.',
    outline: 'They are reviewing the timed outline. The lesson is not written yet.',
    built: 'The lesson is finished and saved.',
  }[stage];
  try {
    const system = await promptOf('lesson.chat', { where });
    const text = await chat(
      ai,
      [
        { role: 'system', content: system.text },
        ...(reference ? [{ role: 'user' as const, content: reference }] : []),
        {
          role: 'user',
          content:
            `Lesson: ${JSON.stringify({
              topic: rules.brief.topic,
              class: rules.brief.audience,
              minutes: rules.brief.minutes,
              objectives: rules.brief.goal?.objectives,
              title: context?.title,
              sections: context?.sections,
              models: context?.models,
            })}\n` +
            `Earlier messages: ${JSON.stringify(context?.history ?? [])}\n` +
            `Last message: ${input.message}`,
        },
      ],
      { json: true, maxTokens: 350, temperature: 0.2, timeoutMs: 20_000, feature: 'lesson_chat', prompts: [system] },
    );
    const said = saidAnswer.safeParse(parseJsonAnswer(text));
    if (!said.success || (reference && said.data.kind === 'question' && !said.data.reply)) return fallback;
    return lessonTurn(input, { reading: said.data.kind, reply: said.data.reply });
  } catch {
    return fallback;
  }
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
            brief: unknown;
            plan_id: string | null;
            has_outline: number | boolean | null;
            building: number | boolean | null;
            task_status: string | null;
            task_plan_id: string | null;
            task_idle: number | bigint | null;
          }[]
        >`
        SELECT th.id, th.title, th.updated_at,
          t.status AS task_status, JSON_VALUE(t.result, '$.planId') AS task_plan_id,
          TIMESTAMPDIFF(SECOND, t.updated_at, UTC_TIMESTAMP()) AS task_idle,
          lesson_session IS NOT NULL AS has_session,
          JSON_EXTRACT(lesson_session, '$.brief') AS brief,
          JSON_VALUE(lesson_session, '$.planId') AS plan_id,
          COALESCE(JSON_TYPE(JSON_EXTRACT(lesson_session, '$.outline')) = 'OBJECT', 0) AS has_outline,
          COALESCE(JSON_CONTAINS(JSON_EXTRACT(lesson_session, '$.entries[*].kind'), '"build"'), 0) AS building
        FROM learning_threads th
        LEFT JOIN learning_tasks t ON t.owner_id = th.owner_id AND t.id = JSON_UNQUOTE(
          JSON_EXTRACT(JSON_EXTRACT(th.lesson_session, '$.entries[*].taskId'), '$[last]'))
        WHERE th.tenant_id = ${p.tenantId} AND th.owner_id = ${p.userId}
        ORDER BY th.updated_at DESC, th.id DESC
        LIMIT 60`,
    );
    const sessions: LessonSessionSummary[] = rows.map((row) => {
      const base = { id: row.id, title: row.title, updatedAt: row.updated_at.toISOString() };
      if (!row.has_session) return { ...base, kind: 'chat' };
      // JSON null can come back as the text "null" from MariaDB's JSON_VALUE.
      const made = row.task_status === 'completed' ? row.task_plan_id : null;
      const planId = [row.plan_id, made].find((id) => id && id !== 'null') || null;
      // The page may have been closed when a build ended, so ask the build itself.
      const stopped =
        ['failed', 'expired', 'cancelled'].includes(row.task_status ?? '') ||
        (row.task_status === 'active' && Number(row.task_idle) * 1000 > ABANDONED_TURN_MS);
      // MySQL returns JSON already read; MariaDB returned its text.
      const brief = lessonBriefSchema
        .nullable()
        .safeParse(typeof row.brief === 'string' ? JSON.parse(row.brief) : (row.brief ?? null));
      const audience = brief.success ? brief.data?.audience : null;
      const minutes = brief.success ? brief.data?.minutes : null;
      return {
        ...base,
        kind: 'lesson',
        status: planId
          ? 'ready'
          : row.building
            ? stopped || !row.task_status
              ? 'stopped'
              : 'building'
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
      const input = parseBody(lessonTurnRequestSchema, request.body);
      const reference = needsReading(input, lessonTurn(input))
        ? (await chatReference(p, input.sourceIds, input.message)).reference
        : '';
      return converse(input, aiConfig(env, p), reference);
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
      const [attached, teacher] = await Promise.all([attachedSources(p, input.sourceIds ?? []), teacherBoard(p)]);
      const names = (titles: string[]) => titles.map((t) => `“${t}”`).join(', ');
      // Planning without a file the teacher is counting on would quietly ignore it.
      if (attached.waiting.length)
        throw new ValidationError(
          `I’m still reading ${names(attached.waiting)}. Try again in a moment, or remove it to go on without it.`,
        );
      if (attached.failed.length || attached.missing)
        throw new ValidationError(
          attached.failed.length
            ? `I couldn’t read ${names(attached.failed)}. Remove it to go on, or attach it again.`
            : 'One of your attached files is no longer available. Remove it to go on.',
        );
      const result = await draftLessonOutline(input, aiConfig(env, p), attached.texts, teacher);
      return { ...result, sources: { used: attached.texts.map((s) => s.title), unread: attached.unread } };
    },
  );
}
