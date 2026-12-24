/**
 * Writes a lesson from a confirmed outline with the LessonCloud AI service.
 *
 * The structure is never left to the model: sections, order, timings, 3D models, activities and
 * answer keys are assembled here from the outline, so the lesson always satisfies
 * `lessonPlanSchema`. The AI writes only words: the summary and objectives, each section's text and
 * teacher notes, the teach-back prompt and the quiz questions. Each answer is checked on its own
 * and replaced by plain template text when it is missing or malformed, so one weak answer never
 * loses the lesson.
 */
import {
  annotationStudioDocumentSchema,
  chooseTemplate,
  lessonLanguageName,
  presentationDeckSchema,
  presentationTemplate,
  scaffoldDeck,
  type AnnotationStudioDocument,
  type DeckSource,
  type PresentationDeck,
  lessonPlanSchema,
  lessonRoleKind,
  type ConfirmedOutline,
  type LearningActivity,
  type LessonPlan,
} from '@lessoncloud/types';
import { z } from 'zod';
import { chat, parseJsonAnswer, type AiConfig } from '../../lib/ai';


/** A model the lesson may show, as resolved by the agent route. */
export type LessonModel = {
  reference: string;
  title: string;
  annotationStudio?: unknown;
  visual:
    | { kind: 'private'; sourceId: string; title: string }
    | {
        kind: 'asset';
        assetId: string;
        media: {
          versionId: string;
          cid: string;
          format: string;
          name: string;
          polycount: number | null;
        };
      };
};

export type LessonBriefing = {
  request: string;
  audience: string;
  outline: ConfirmedOutline;
  models: LessonModel[];
  sourceIds: string[];
  /** Words from the teacher's sources, to ground the lesson (optional). */
  sourceText?: string;
  /** A change to make, when rewriting an existing lesson. */
  feedback?: string;
  previous?: LessonPlan;
};

type Progress = (id: string, label: string, status: 'working' | 'complete') => Promise<void>;

const overviewAnswer = z.object({
  summary: z.string().trim().min(10).max(2000),
  objectives: z.array(z.string().trim().min(3).max(300)).min(1).max(8),
});
const sectionsAnswer = z.object({
  sections: z.array(
    z.object({
      body: z.string().trim().min(10).max(8000),
      notes: z.string().trim().max(4000).default(''),
    }),
  ),
});
const quizAnswer = z.object({
  questions: z
    .array(
      z.object({
        question: z.string().trim().min(5).max(1500),
        choices: z.array(z.string().trim().min(1).max(300)).min(2).max(6),
        answer: z.number().int().min(0).max(5),
        explanation: z.string().trim().min(3).max(2000),
      }),
    )
    .min(1)
    .max(8),
});
const teachBackAnswer = z.object({
  task: z.string().trim().min(5).max(1500),
  guidance: z.string().trim().min(3).max(2000),
});

async function ask<T>(ai: AiConfig, schema: z.ZodType<T>, system: string, prompt: string) {
  try {
    const parsed = schema.safeParse(
      parseJsonAnswer(
        await chat(
          ai,
          [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
          { json: true, maxTokens: 3500, temperature: 0.4, timeoutMs: 90_000 },
        ),
      ),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function modelOf(briefing: LessonBriefing, reference: string | null) {
  return reference
    ? briefing.models.find((m) => m.reference.toLowerCase() === reference.toLowerCase())
    : undefined;
}

export async function writeLesson(
  ai: AiConfig,
  briefing: LessonBriefing,
  progress: Progress = async () => {},
): Promise<LessonPlan> {
  const { outline } = briefing;
  const language = lessonLanguageName(outline.language);
  const slides = outline.format === 'presentation';
  const system =
    'You write school lessons for teachers in India. Be accurate, concrete and age-appropriate for ' +
    `${briefing.audience}. Write in ${language}. Answer with one JSON object only, no prose.`;
  const context =
    `Lesson: "${outline.title}". Request: "${briefing.request}". Class: ${briefing.audience}. ` +
    (briefing.sourceText
      ? `Base the facts on the teacher's material:\n"""${briefing.sourceText.slice(0, 6000)}"""\n`
      : '') +
    (briefing.feedback ? `The teacher asked for this change: "${briefing.feedback}".\n` : '');
  const plan = outline.sections.map((s, i) => ({
    n: i + 1,
    role: s.role,
    title: s.title,
    plan: s.summary,
    minutes: s.minutes,
    model: modelOf(briefing, s.modelReference)?.title ?? null,
  }));
  const roles =
    'Roles: hook = a short opener with a surprising fact and a question for everyone; explore = the ' +
    'class studies the named 3D model on screen, so point out its parts and what they do; flipped = ' +
    'pairs teach the idea back to each other using the model; check = a short exit quiz.';

  await progress('write', 'Writing the lesson', 'working');
  const [overview, sections, quiz, teachBack] = await Promise.all([
    ask(
      ai,
      overviewAnswer,
      system,
      `${context}Write a two or three sentence summary of the lesson and three to five learning ` +
        'objectives, each starting with a verb. Answer {"summary": "...", "objectives": ["..."]}.',
    ),
    ask(
      ai,
      sectionsAnswer,
      system,
      `${context}${roles}\nSections: ${JSON.stringify(plan)}\n` +
        `For every section, in the same order, write "body": the ${
          slides
            ? 'slide text the class sees: a short heading line, then three to six short bullet points starting with "- "'
            : 'text students read: two or three short paragraphs'
        }, and "notes": what the teacher says and asks, in two to four sentences. ` +
        `Answer {"sections": [{"body": "...", "notes": "..."}]} with exactly ${plan.length} items.`,
    ),
    ask(
      ai,
      quizAnswer,
      system,
      `${context}Write four multiple-choice questions that check the key ideas of this lesson. Each has ` +
        'four choices, exactly one correct; "answer" is the index (0 to 3) of the correct choice; ' +
        '"explanation" says why. Answer {"questions": [{"question": "...", "choices": ["...", "...", ' +
        '"...", "..."], "answer": 0, "explanation": "..."}]}.',
    ),
    outline.sections.some((s) => s.role === 'flipped')
      ? ask(
          ai,
          teachBackAnswer,
          system,
          `${context}Write the teach-back task for pairs: "task" tells the pair what to explain to ` +
            'each other using the 3D model; "guidance" lists what a good explanation includes. ' +
            'Answer {"task": "...", "guidance": "..."}.',
        )
      : Promise.resolve(null),
  ]);
  await progress('write', 'Writing the lesson', 'complete');
  await progress('check', 'Checking the lesson', 'working');

  const words = sections?.sections.length === plan.length ? sections.sections : null;
  const objectives = overview?.objectives ?? [`Explain the key ideas of ${outline.title}`];
  const objectiveId = 'key_ideas';
  const objectiveList = [{ id: objectiveId, label: objectives[0]!.slice(0, 300) }];
  const drafted = (quiz?.questions ?? [])
    .filter((q) => q.answer < q.choices.length && new Set(q.choices).size === q.choices.length)
    .slice(0, 6);
  // A small model sometimes marks the wrong answer. Each question is answered again on its own,
  // and only questions whose two answers agree are kept: a wrong key misleads the whole class.
  const verdicts = await Promise.all(
    drafted.map((q) =>
      ask(
        ai,
        z.object({ answer: z.number().int().min(0).max(5) }),
        'You are a careful subject expert. Answer with one JSON object only.',
        `Question: ${q.question}\nChoices: ${JSON.stringify(q.choices.map((c, i) => `${i}: ${c}`))}\n` +
          'Which single choice is correct? Answer {"answer": <index>}.',
      ),
    ),
  );
  const questions = drafted.filter((q, i) => verdicts[i]?.answer === q.answer);

  const checkActivity: LearningActivity = {
    schemaVersion: 2,
    title: 'Exit ticket',
    summary: `A quick check of what the class learned about ${outline.title}.`.slice(0, 3000),
    level: 'beginner',
    estimatedMinutes: 5,
    objectives: objectiveList,
    blocks: [
      {
        id: 'intro',
        kind: 'check',
        title: 'Check your understanding',
        text: 'Answer each question, then read the explanation.',
        sourceRefs: [],
      },
    ],
    scene: { kind: 'none' },
    targets: [],
    steps: questions.length
      ? questions.map((q, i) => ({
          id: `q${i + 1}`,
          kind: 'choice' as const,
          title: `Question ${i + 1}`,
          instruction: q.question,
          explanation: q.explanation,
          objectiveId,
          weight: 100,
          sourceRefs: [],
          choices: q.choices.map((label, n) => ({ id: `q${i + 1}_c${n + 1}`, label })),
          correctIds: [`q${i + 1}_c${q.answer + 1}`],
        }))
      : [
          {
            id: 'reflect',
            kind: 'choice' as const,
            title: 'Self check',
            instruction: `How well can you explain ${outline.title} to a friend now?`.slice(0, 1500),
            explanation: 'Revisit the parts you found hard with your teacher.',
            objectiveId,
            weight: 100,
            sourceRefs: [],
            choices: [
              { id: 'well', label: 'I can explain it clearly' },
              { id: 'unsure', label: 'I need to review it' },
            ],
            correctIds: ['well'],
          },
        ],
    passingScore: 60,
    reviewed: false,
  };
  const teachBackActivity: LearningActivity = {
    schemaVersion: 2,
    title: 'Teach it back',
    summary: (teachBack?.guidance ?? 'Explain the idea to your partner using the 3D model.').slice(
      0,
      3000,
    ),
    level: 'beginner',
    estimatedMinutes: 5,
    objectives: objectiveList,
    blocks: [
      {
        id: 'task',
        kind: 'practice',
        title: 'Your task',
        text: teachBack?.task ?? 'Take turns explaining the lesson to your partner using the model.',
        sourceRefs: [],
      },
    ],
    scene: { kind: 'none' },
    targets: [],
    steps: [
      {
        id: 'teach_back',
        kind: 'reflection',
        title: 'Explain it to your partner',
        instruction: (
          teachBack?.task ?? 'Explain the main idea to your partner, pointing to the model.'
        ).slice(0, 1500),
        explanation: (teachBack?.guidance ?? 'A good explanation names the parts and what they do.').slice(
          0,
          2000,
        ),
        objectiveId,
        weight: 0,
        sourceRefs: [],
      },
    ],
    passingScore: 80,
    reviewed: false,
  };

  const primary = briefing.models[0];
  const definition: LessonPlan = {
    schemaVersion: 1,
    title: outline.title.slice(0, 200),
    summary: (
      overview?.summary ??
      `A ${outline.sections.reduce((n, s) => n + s.minutes, 0)}-minute lesson on ${outline.title} for ${briefing.audience}.`
    ).slice(0, 2000),
    audience: briefing.audience.slice(0, 200),
    subject: briefing.previous?.subject ?? '',
    durationMinutes: outline.sections.reduce((n, s) => n + s.minutes, 0),
    objectives: objectives.slice(0, 12).map((o) => o.slice(0, 300)),
    sourceIds: briefing.sourceIds,
    attribution: briefing.previous?.attribution ?? '',
    format: outline.format,
    language: outline.language,
    ...(primary?.visual.kind === 'private' ? { privateModelId: primary.visual.sourceId } : {}),
    ...(primary?.visual.kind === 'asset'
      ? { assetId: primary.visual.assetId, assetVersionId: primary.visual.media.versionId }
      : {}),
    sections: outline.sections.map((s, i) => {
      const model = modelOf(briefing, s.modelReference);
      const sketchfab = s.modelReference?.startsWith('sketchfab:')
        ? s.modelReference.slice('sketchfab:'.length)
        : null;
      const body = (words?.[i]?.body ?? s.summary).padEnd(10, '.').slice(0, 8000);
      return {
        id: `section_${i + 1}`,
        kind: lessonRoleKind[s.role],
        role: s.role,
        title: s.title.slice(0, 160),
        minutes: s.minutes,
        body,
        notes: (words?.[i]?.notes ?? '').slice(0, 4000),
        sourceRefs: [],
        ...(s.role === 'check' ? { activity: checkActivity } : {}),
        ...(s.role === 'flipped' ? { activity: teachBackActivity } : {}),
        ...(model ? { visual: model.visual } : {}),
        ...(!model && sketchfab
          ? { visual: { kind: 'sketchfab' as const, uid: sketchfab, title: s.title.slice(0, 200) } }
          : {}),
        // The model's saved labels travel with it, when they are a valid studio document.
        ...(model?.annotationStudio &&
        annotationStudioDocumentSchema.safeParse(model.annotationStudio).success
          ? { annotationStudio: model.annotationStudio }
          : {}),
      };
    }) as LessonPlan['sections'],
  };
  await progress('check', 'Checking the lesson', 'complete');

  // Presentations: each hook, explore and teach-back section gets a classroom slide deck from the
  // template that suits it. The deck is complete without the AI; the AI rewords it for the topic.
  if (slides) {
    await progress('slides', 'Making the slides', 'working');
    const topic = `${outline.title} ${briefing.request}`;
    definition.sections = await Promise.all(
      definition.sections.map(async (section, i) => {
        const template = chooseTemplate(section.role, topic, questions.length > 0);
        if (!template) return section;
        const question = questions.length ? questions[i % questions.length] : undefined;
        const src: DeckSource = {
          title: section.title,
          body: section.body,
          parts: partLabels(section.annotationStudio),
          ...(question ? { question } : {}),
          ...(teachBack ? { teachBack } : {}),
        };
        const base = scaffoldDeck(template, src);
        const deck = (await rewordDeck(ai, system, context, section.title, base)) ?? base;
        return { ...section, slides: deck };
      }),
    );
    await progress('slides', 'Making the slides', 'complete');
  }
  const parsed = lessonPlanSchema.safeParse(definition);
  if (!parsed.success)
    throw new Error(
      `The written lesson did not pass its checks: ${parsed.error.issues
        .slice(0, 3)
        .map((i) => i.message)
        .join('; ')}`,
    );
  return parsed.data;
}

/** The model's labelled parts, in the order the author set. */
function partLabels(doc: AnnotationStudioDocument | undefined) {
  if (!doc) return [];
  return [...doc.annotations]
    .sort((a, b) => a.order_index - b.order_index)
    .map((a) => (doc.translations.find((t) => t.annotation_id === a.id)?.title || a.label).trim())
    .filter(Boolean)
    .map((label) => label.slice(0, 80));
}

const deckAnswer = z.object({
  slides: z.array(
    z.object({
      question: z.string().trim().min(3).max(200),
      text: z.string().trim().max(400).optional(),
      say: z.string().trim().max(400).optional(),
      options: z.array(z.string().trim().min(1).max(80)).min(2).max(6).optional(),
      items: z.array(z.string().trim().min(1).max(200)).min(1).max(6).optional(),
      reveal: z.string().trim().min(3).max(600).optional(),
      board: z.tuple([z.string().trim().min(1).max(40), z.string().trim().min(1).max(40)]).optional(),
    }),
  ),
});

/**
 * Ask the AI to reword a scaffolded deck for the topic. The deck's shape (slides, steps, blocks,
 * timers) never changes; only words do. A hidden vote answer comes from a quiz question whose key
 * was checked twice, so it is kept only when the AI leaves that vote's options as they were.
 */
async function rewordDeck(
  ai: AiConfig,
  system: string,
  context: string,
  title: string,
  base: PresentationDeck,
): Promise<PresentationDeck | null> {
  const t = presentationTemplate(base.template);
  const shown = base.slides.map((slide) => {
    const find = <K extends PresentationDeck['slides'][number]['blocks'][number]['kind']>(k: K) =>
      slide.blocks.find((b) => b.kind === k) as
        | Extract<PresentationDeck['slides'][number]['blocks'][number], { kind: K }>
        | undefined;
    const vote = find('vote'),
      list = find('list'),
      reveal = find('reveal'),
      board = find('board');
    return {
      step: slide.step,
      question: slide.question,
      text: slide.text,
      say: slide.say,
      ...(vote ? { options: vote.options } : {}),
      ...(list ? { items: list.items } : {}),
      ...(reveal ? { reveal: reveal.answer } : {}),
      ...(board ? { board: [board.left, board.right] } : {}),
    };
  });
  const answer = await ask(
    ai,
    deckAnswer,
    system,
    `${context}You are writing projected classroom slides for the section "${title}", using the ` +
      `"${t.name}" template: ${t.headline}. Students answer by raising hands or talking in pairs; ` +
      'they have no devices. Rules: each slide asks ONE question in at most 15 words, readable from ' +
      'the back row; "text" is one optional short line; "say" tells the teacher, in one sentence, ' +
      'what to do or ask; "options" are short vote choices (keep exactly one correct one if the ' +
      'slide checks a fact); "items" are short prompts; "reveal" is the hidden answer, one or two ' +
      'sentences; "board" names the two columns the teacher fills in. Keep every slide, its order ' +
      'and its purpose (its "step"), and keep only the fields each slide already has. Make it ' +
      `specific to this topic.\nSlides: ${JSON.stringify(shown)}\n` +
      `Answer {"slides": [...]} with exactly ${shown.length} items, without "step".`,
  );
  if (!answer || answer.slides.length !== base.slides.length) return null;
  // One vote id may appear on several slides (predict, persuade, run): take its options once.
  const voteOptions = new Map<string, string[]>();
  answer.slides.forEach((a, i) => {
    const vote = base.slides[i]!.blocks.find((b) => b.kind === 'vote');
    if (vote?.kind === 'vote' && a.options && !voteOptions.has(vote.id)) voteOptions.set(vote.id, a.options);
  });
  const deck: PresentationDeck = {
    template: base.template,
    slides: base.slides.map((slide, i) => {
      const a = answer.slides[i]!;
      return {
        ...slide,
        question: a.question,
        text: a.text ?? slide.text,
        say: a.say ?? slide.say,
        blocks: slide.blocks.map((b) => {
          if (b.kind === 'vote') {
            const options = voteOptions.get(b.id);
            if (!options) return b;
            const same =
              options.length === b.options.length && options.every((o, n) => o === b.options[n]);
            const { answer: key, ...rest } = b;
            return same && key !== undefined ? { ...rest, options, answer: key } : { ...rest, options };
          }
          if (b.kind === 'list' && a.items) return { ...b, items: a.items };
          if (b.kind === 'reveal' && a.reveal) return { ...b, answer: a.reveal };
          if (b.kind === 'board' && a.board) return { ...b, left: a.board[0], right: a.board[1] };
          return b;
        }),
      };
    }),
  };
  const checked = presentationDeckSchema.safeParse(deck);
  return checked.success ? checked.data : null;
}
