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
import { deckAnswer, freeformAnswer, quizAnswer, readAnswer } from './lesson-answers';
import {
  annotationStudioDocumentSchema,
  chooseTemplate,
  flowBandFor,
  inferBloom, bloomEvidence, sectionBloom, classifyTopic,
  guidedSlides,
  factFromNote,
  withNoteFacts,
  withoutVisualStage,
  besidePicture,
  enrichDeck,
  lessonLanguageName,
  LESSON_CONTENT_GENERATION_VERSION,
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
import { textbookSearch, type TextbookSearch } from '../../lib/textbooks';
import { drawPicture } from './pictures';
import { sourcePrompt, type SourceText } from '../../lib/source-excerpt';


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
  /** The words of the teacher's sources. Each AI call gets the parts that matter to it. */
  sources?: readonly SourceText[];
  /** A change to make, when rewriting an existing lesson. */
  feedback?: string;
  previous?: LessonPlan;
};

type Progress = (
  id: string,
  label: string,
  status: 'working' | 'complete',
  extra?: { detail?: string; item?: string },
) => Promise<void>;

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
const teachBackAnswer = z.object({
  task: z.string().trim().min(5).max(1500),
  guidance: z.string().trim().min(3).max(2000),
});

async function ask<T>(
  ai: AiConfig,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  system: string,
  prompt: string,
  temperature = 0.4,
  library?: TextbookSearch,
): Promise<T | null> {
  // One retry: a job that no worker picked up in time, or an answer in the wrong shape, would
  // otherwise leave a placeholder in the lesson.
  return (await askOnce(ai, schema, system, prompt, temperature, library)) ??
    askOnce(ai, schema, system, prompt, temperature, library);
}
async function askOnce<T>(
  ai: AiConfig,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  system: string,
  prompt: string,
  temperature: number,
  library?: TextbookSearch,
) {
  try {
    return readAnswer(
      schema,
      parseJsonAnswer(
        await chat(
          ai,
          [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
          { json: true, maxTokens: 3500, temperature, timeoutMs: 90_000, feature: 'lesson_writer', library },
        ),
      ),
    );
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
  const goal = outline.goal ?? briefing.previous;
  const topicName = goal?.topic ?? outline.title.slice(0, 160);
  const templateId = goal?.templateId;
  const classification = goal?.classification ?? classifyTopic(topicName);
  const outcomes = goal?.objectives.map((objective, i) => {
    const level = goal.bloomLevels?.[i] ?? inferBloom(objective);
    return { objectiveIndex: i, objective, level, evidence: bloomEvidence[level] };
  }) ?? [];
  // How to design slides goes only to the calls that write them. In the quiz call it made the AI
  // write a whole slide lesson around its questions, which took over a minute.
  const writer =
    'You write lessons for school teachers and for college and university lecturers, mostly in India and South-East Asia. ' +
    `Be accurate, concrete and pitched at the depth and vocabulary right for ${briefing.audience}` +
    (flowBandFor(briefing.audience) === 'higher'
      ? ' (higher education: use discipline terms, real cases or data, and expect students to reason, apply and critique)'
      : '') +
    `. Write in ${language}. Answer with one JSON object only, no prose.`;
  const system =
    writer +
    (slides
      ? ` For presentations, design each slide to support the teacher-led explanation${outline.sections.some((s) => s.modelReference) ? ' and the 3D model' : ''}: keep on-slide reading short, make ${outline.sections.some((s) => s.modelReference) ? 'the model or a clear diagram' : 'the words and any picture'} do meaningful explanatory work, name what learners should notice, and include a practical spoken, written, partner or whole-class response. Use only visuals and model details supported by the supplied lesson materials. Do not add games, animation or trivia by default.`
      : ' Keep student reading in short, well-grouped chunks and distinguish learner-facing content from private teacher notes.');
  const at = (step: string, label: string): AiConfig => ({ ...ai, trace: { step, label: label.slice(0, 80) } });
  const material = (about: string, limit: number) => sourcePrompt(briefing.sources ?? [], about, limit);
  const lessonContext =
    `Lesson: "${outline.title}". Request: "${briefing.request}". Class: ${briefing.audience}. ` +
    (briefing.feedback ? `The teacher asked for this change: "${briefing.feedback}".\n` : '') +
    'Focus on ' + JSON.stringify({ topic: topicName, subject: goal?.subject, outcomes,
      template: slides ? templateId : undefined }) +
    '. Align teaching, practice and assessment with each objective and Bloom level. ' +
    'For Evaluate ask for a criterion and evidence. For Create ask for an original product and a design rationale.\n';
  const context =
    lessonContext +
    material(
      [topicName, ...(goal?.objectives ?? []), ...outline.sections.map((s) => `${s.title} ${s.summary}`), briefing.feedback ?? ''].join(' '),
      6000,
    );
  // The facts come from the class's own textbooks, where the library has them.
  const library = textbookSearch({
    topic: outline.title,
    request: briefing.request,
    audience: briefing.audience,
    language: outline.language,
    subject: outline.goal?.subject,
    curriculum: outline.curriculum,
  });
  const plan = outline.sections.map((s, i) => ({
    n: i + 1,
    role: s.role,
    title: s.title,
    plan: s.summary,
    bloomLevel: s.bloomLevel,
    minutes: s.minutes,
    model: modelOf(briefing, s.modelReference)?.title ?? null,
  }));
  const roles =
    'Roles: hook = a short opener with a surprising fact and a question for everyone; ' +
    (plan.some((s) => s.model)
      ? 'explore = the class studies the named 3D model on screen, so point out its parts and what they do; ' +
        'flipped = pairs teach the idea back to each other using the model; '
      : 'explore = the class studies pictures and real examples of the idea, so describe what to look for; ' +
        'flipped = pairs teach the idea back to each other in words and sketches; ') +
    'check = a short exit quiz.' +
    (plan.some((s) => s.model) ? '' : ' There is no 3D model in this lesson: never mention one.');

  await progress('write', 'Writing the lesson', 'working');
  // Each part reports as it arrives, so the teacher sees the lesson come together.
  const parts = outline.sections.some((s) => s.role === 'flipped') ? 4 : 3;
  let partsDone = 0;
  const wrote = <T,>(item: string) => async (value: T) => {
    partsDone++;
    await progress('write', 'Writing the lesson', 'working', {
      item: value ? item : `${item} (kept the outline's wording)`,
      detail: `${partsDone} of ${parts} parts`,
    });
    return value;
  };
  // A small model sometimes marks the wrong answer. Each question is answered again on its own,
  // and only questions whose two answers agree are kept: a wrong key misleads the whole class.
  // This starts as soon as the questions arrive, while the other parts are still being written.
  const checked = async (quiz: z.infer<typeof quizAnswer> | null) => {
    const drafted = (quiz?.questions ?? [])
      .filter((q) => q.answer < q.choices.length && new Set(q.choices).size === q.choices.length)
      .slice(0, 6);
    const verdicts = await Promise.all(
      drafted.map((q, i) =>
        ask(
          at('check', `Question ${i + 1}`),
          z.object({ answer: z.number().int().min(0).max(5) }),
          'You are a careful subject expert. Answer with one JSON object only.',
          material(`${q.question} ${q.choices.join(' ')}`, 1500) +
            `Question: ${q.question}\nChoices: ${JSON.stringify(q.choices.map((c, i) => `${i}: ${c}`))}\n` +
            'Which single choice is correct? Answer {"answer": <index>}.',
        ),
      ),
    );
    return drafted.filter((q, i) => verdicts[i]?.answer === q.answer);
  };
  // Whether a section gets a picture is only known later, and a slide can't point at one that isn't there.
  const noPointing =
    'Never point at a photo, picture, diagram or video ("look at this photo") in a section without a 3D model: none may be on screen. Describe the case in words instead. ';
  // Pictures need only the section texts. Drawing starts as soon as those arrive, beside the quiz
  // and the slides, so a slow build doesn't run out of time for them.
  let drawing: ReturnType<typeof drawPictures> | undefined;
  const [overview, sections, questions, teachBack] = await Promise.all([
    ask(
      at('write', 'Summary and objectives'),
      overviewAnswer,
      writer,
      `${context}Write a two or three sentence summary of the lesson and three to five learning ` +
        'objectives, each starting with a verb. Answer {"summary": "...", "objectives": ["..."]}.',
      undefined,
      library,
    ).then(wrote('Summary and learning objectives')),
    ask(
      at('write', 'Sections and notes'),
      sectionsAnswer,
      system,
      `${context}${roles}\nSections: ${JSON.stringify(plan)}\n` +
        `For every section, in the same order, write "body": the ${
          slides
            ? 'slide text the class sees: a short heading line, then three to six short bullet points starting with "- "'
            : 'text students read: two or three short paragraphs'
        }, and "notes": what the teacher says and asks, in two to four sentences. ` +
        noPointing +
        `Answer {"sections": [{"body": "...", "notes": "..."}]} with exactly ${plan.length} items.`,
      undefined,
      library,
    )
      .then(wrote(`Text and teacher notes for ${plan.length} sections`))
      .then((written) => {
        const bodies = written?.sections.length === plan.length ? written.sections : null;
        drawing = drawPictures(
          ai, briefing,
          outline.sections.map((s, i) => ({
            id: `section_${i + 1}`,
            title: s.title.slice(0, 160),
            body: bodies?.[i]?.body ?? s.summary,
            open: s.role !== 'check' && !modelOf(briefing, s.modelReference),
          })),
          topicName, at, progress,
        );
        // Awaited after the slides. A failure before then must not end the build.
        drawing.catch(() => undefined);
        return written;
      }),
    ask(
      at('write', 'Quiz questions'),
      quizAnswer,
      writer,
      `${context}Write four multiple-choice questions to check key ideas, using a new case where appropriate. Include the matching zero-based objectiveIndex. Test prerequisite knowledge for creative tasks. Each has ` +
        'four choices, exactly one correct; "answer" is the index (0 to 3) of the correct choice; ' +
        '"explanation" says why in one sentence. Answer {"questions": [{"objectiveIndex": 0, "question": "...", "choices": ["...", "...", ' +
        '"...", "..."], "answer": 0, "explanation": "..."}]}.',
      undefined,
      library,
    ).then(wrote('Four quiz questions with explanations')).then(checked),
    outline.sections.some((s) => s.role === 'flipped')
      ? ask(
          at('write', 'Teach-back task'),
          teachBackAnswer,
          writer,
          `${context}Write the teach-back task for pairs: "task" tells the pair what to explain to ` +
            `each other${plan.some((s) => s.model) ? ' using the 3D model' : ' in words and a quick sketch'}; "guidance" lists what a good explanation includes. ` +
            'Answer {"task": "...", "guidance": "..."}.',
          undefined,
          library,
        ).then(wrote('The teach-back task for pairs'))
      : Promise.resolve(null),
  ]);
  await progress('write', 'Writing the lesson', 'complete');
  await progress('check', 'Checking the lesson', 'working');

  const words = sections?.sections.length === plan.length ? sections.sections : null;
  // The teacher's own objectives win; Leo's are used only when the teacher chose none.
  const objectives = goal?.objectives.length
    ? goal.objectives
    : (overview?.objectives ?? [`Explain the key ideas of ${outline.title}`]);
  const levels = objectives.map((o, i) => outcomes[i]?.level ?? inferBloom(o));
  const objectiveList = objectives.map((o, i) => ({ id: 'goal_' + (i + 1), label: o.slice(0, 300).padEnd(3, '.') }));
  const objectiveId = objectiveList[0]!.id;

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
          objectiveId: objectiveList[q.objectiveIndex ?? 0]?.id ?? objectiveId,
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
      ...objectiveList.map((objective, i) => ({
        id: 'practice_' + (i + 1),
        kind: 'reflection' as const,
        title: levels[i]!,
        instruction: objective.label + ' — ' + bloomEvidence[levels[i]!],
        explanation: bloomEvidence[levels[i]!],
        objectiveId: objective.id, weight: 0 as const, sourceRefs: [],
      })),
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
    topic: topicName,
    focusProvenance: goal?.focusProvenance,
    outlineProvenance: outline.outlineProvenance ?? briefing.previous?.outlineProvenance,
    classification,
    templateId,
    bloomLevels: levels,
    title: outline.title.slice(0, 200),
    summary: (
      overview?.summary ??
      `A ${outline.sections.reduce((n, s) => n + s.minutes, 0)}-minute lesson on ${outline.title} for ${briefing.audience}.`
    ).slice(0, 2000),
    audience: briefing.audience.slice(0, 200),
    subject: (
      outline.goal?.subject ??
      outline.curriculum?.subject ??
      briefing.previous?.subject ??
      ''
    ).slice(0, 100),
    ...((outline.curriculum ?? briefing.previous?.curriculum)
      ? { curriculum: outline.curriculum ?? briefing.previous?.curriculum }
      : {}),
    durationMinutes: outline.sections.reduce((n, s) => n + s.minutes, 0),
    objectives: objectiveList.map(o => o.label),
    sourceIds: briefing.sourceIds,
    attribution: briefing.previous?.attribution ?? '',
    format: outline.format,
    generationProvenance: {
      ...LESSON_CONTENT_GENERATION_VERSION,
      generatedAt: new Date().toISOString(),
    },
    ...(outline.format === 'document' ? {} : { presentationEditorVersion: 2 as const }),
    language: outline.language,
    ...(primary?.visual.kind === 'private' ? { privateModelId: primary.visual.sourceId } : {}),
    ...(primary?.visual.kind === 'asset'
      ? { assetId: primary.visual.assetId, assetVersionId: primary.visual.media.versionId }
      : {}),
    sections: outline.sections.map((s, i) => {
      const model = modelOf(briefing, s.modelReference);
      const body = (words?.[i]?.body ?? s.summary).padEnd(10, '.').slice(0, 8000);
      return {
        id: `section_${i + 1}`,
        kind: lessonRoleKind[s.role],
        role: s.role,
        bloomLevel: s.bloomLevel ?? briefing.previous?.sections[i]?.bloomLevel ?? sectionBloom(s.role, levels, Math.max(0, i - 1)),
        title: s.title.slice(0, 160),
        minutes: s.minutes,
        body,
        notes: (words?.[i]?.notes ?? '').slice(0, 4000),
        sourceRefs: [],
        ...(s.role === 'check' ? { activity: checkActivity } : {}),
        ...(s.role === 'flipped' ? { activity: teachBackActivity } : {}),
        ...(model ? { visual: model.visual } : {}),
        // Sketchfab picks are swapped for library copies before the build, so a lesson never
        // embeds Sketchfab's own viewer.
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
    const decks = definition.sections.length;
    let decksDone = 0;
    const designed = async (section: LessonPlan['sections'][number]) => {
      decksDone++;
      const count = section.slides?.slides.length;
      await progress('slides', 'Making the slides', 'working', {
        item: count
          ? `${section.title}: ${count} ${count === 1 ? 'slide' : 'slides'}`
          : `${section.title}: kept as written`,
        detail: `${decksDone} of ${decks} sections`,
      });
      return section;
    };
    definition.sections = await Promise.all(
      definition.sections.map(async (section, i) => designed(await (async () => {
        const stage = outline.sections[i]!;
        // A guided sequence retains its order. Its first exploration demonstrates the chosen strategy.
        const useChoice = templateId && section.role === 'explore' &&
          (!stage.teachingStage || i === outline.sections.findIndex(s => s.role === 'explore'));
        const template = useChoice ? templateId : stage.teachingStage && section.role !== 'check'
          ? 'freeform'
          : chooseTemplate(section.role, topic, questions.length > 0, stage.title + ' ' + stage.summary);
        if (!template) return section;
        const question = questions.length ? questions[i % questions.length] : undefined;
        const src: DeckSource = {
          title: section.title,
          body: section.body,
          parts: partLabels(section.annotationStudio),
          ...(question ? { question } : {}),
          ...(teachBack ? { teachBack } : {}),
        };
        // Slides carry a short excerpt about their own section: this is repeated in every slide call.
        const sectionContext = lessonContext +
          material(`${section.title} ${stage.summary} ${section.body}`, 1800) +
          'Teach only this stage of the confirmed outline. Keep the purpose and sequence intact. ' +
          (flowBandFor(briefing.audience) === '6–8'
            ? 'Use a familiar situation, one short sentence and everyday labels. '
            : flowBandFor(briefing.audience) === 'higher'
              ? 'Use discipline terms, a real case or data, and ask where the model or theory breaks down. '
              : 'Use precise terms and ask which assumption changes in a contrasting case. ') +
          'Separate observation from inference. Ask for a reason before revealing an answer. ' +
          'When asking for transfer, give a specific new case for an independent response. ' +
          'Use only supplied visual features. Without a visual, use the source evidence or a paper sketch. ' +
          (section.visual ? '' : noPointing) +
          JSON.stringify({ stage: stage.summary, bloomLevel: section.bloomLevel, minutes: stage.minutes, body: src.body.slice(0, 1600),
            visual: section.visual?.kind ?? 'none', labels: src.parts.slice(0, 6) }) + '\n';
        const finish = (deck: PresentationDeck) => ({ ...section, slides: deck });
        if (stage.teachingStage && !useChoice) {
          const guided = { template, slides: guidedSlides(stage.teachingStage, src, stage.summary) };
          const wording = await rewordDeck(at('slides', section.title), system, sectionContext, section.title, guided);
          return finish(wording ?? { ...guided, slides: withNoteFacts(guided.slides) });
        }
        const base = scaffoldDeck(template, src);
        if (template === 'freeform') {
          const generated = await ask(at('slides', section.title), freeformAnswer, system,
            sectionContext + 'Write a plain classroom presentation in the lesson language. Use 2–6 slides according to the ideas, with no fixed sequence. ' +
            'Use specific topic labels, never generic phase names. Mix short statements, demonstrations, comparisons and genuine questions. ' +
            'Give students room to form their own question, sketch an alternative or challenge a claim with evidence. Do not prescribe a conclusion. ' +
            'One idea per slide. Keep the heading under 12 words and specific to this topic. ' +
            'Put the key idea on screen in text, up to 25 words: a student who only reads the slide must learn something. ' +
            'The teacher note in say is extra, never the only place a fact appears. ' +
            'Use stage for inspection and split for explanation. Refer only to available features. Never invent motion, labels or hidden structures. ' +
            'Keep facilitation in say. No games, trivia or decoration. Ground facts in this section: ' +
            JSON.stringify({ role: section.role, title: src.title, body: src.body, parts: src.parts, visual: section.visual?.kind }) +
            ' Return JSON {"slides":[{"step":"topic label up to 24 characters","question":"heading or prompt","text":"","say":"","scene":"stage"}]}');
          const slides = generated?.slides.map(slide => ({ ...slide, blocks: [] }));
          return finish(slides
            ? presentationDeckSchema.parse({ template, slides })
            : { ...base, slides: withNoteFacts(base.slides) });
        }
        const worded = (await rewordDeck(at('slides', section.title), system, sectionContext, section.title, base)) ??
          { ...base, slides: withNoteFacts(base.slides) };
        const deck = await enrichSlides(at('slides', `Extras: ${section.title}`), system, sectionContext, section, worded,
          base.slides.map((slide) => slide.step));
        return finish(deck);
      })())),
    );
    await progress('slides', 'Making the slides', 'complete', {
      // Out of time, the last decks keep their standard wording. Say so rather than hide it.
      ...(ai.deadline && ai.deadline - Date.now() < 10_000
        ? { detail: 'the AI was slow, so some slides are plainer than usual' }
        : {}),
    });
  }
  const pictures = (await drawing?.catch(() => null)) ?? new Map<string, never>();
  definition.sections = definition.sections.map((section) => {
    const picture = pictures.get(section.id);
    if (picture)
      return {
        ...section,
        visual: picture,
        ...(section.slides ? { slides: { ...section.slides, slides: besidePicture(section.slides.slides) } } : {}),
      };
    // Slides without a model or picture use the text layout, not an empty stage.
    return section.slides && !section.visual && !section.activity?.scene
      ? { ...section, slides: { ...section.slides, slides: withoutVisualStage(section.slides.slides) } }
      : section;
  });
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

const picturesAnswer = z.object({
  pictures: z.array(
    z.object({ n: z.number().int(), scene: z.string().trim().max(1500), alt: z.string().trim().max(400) }),
  ),
});
/** More would mostly decorate, and each one costs credits. */
const MAX_PICTURES = 2;
/** A section as the pictures see it; `open` when it has no 3D model and isn't the quiz. */
type PictureSection = { id: string; title: string; body: string; open: boolean };

/**
 * Pictures for the sections without a 3D model. Leo first says what each should show, and leaves
 * out any that would not help. A changed lesson keeps the pictures it already had.
 */
async function drawPictures(
  ai: AiConfig,
  briefing: LessonBriefing,
  sections: readonly PictureSection[],
  topic: string,
  at: (step: string, label: string) => AiConfig,
  progress: Progress,
) {
  const drawn = new Map<string, NonNullable<LessonPlan['sections'][number]['visual']>>();
  const open: { n: number; section: PictureSection }[] = [];
  let kept = 0;
  sections.forEach((section, i) => {
    if (!section.open) return;
    const before = briefing.previous?.sections.find((s) => s.title === section.title)?.visual;
    if (before?.kind === 'picture') {
      drawn.set(section.id, before);
      kept++;
    } else open.push({ n: i + 1, section });
  });
  // A teacher who took the pictures out of a finished lesson does not get new ones with each change,
  // unless they ask.
  const asked = /\b(pictures?|images?|illustrations?|photos?|draw)\b/i.test(briefing.feedback ?? '');
  if (!open.length || kept >= MAX_PICTURES || (briefing.previous && !kept && !asked)) return drawn;
  const answer = await askOnce(
    at('slides', 'Plan the pictures'),
    picturesAnswer,
    'You plan pictures for lessons in schools, colleges and universities. Answer with one JSON object only.',
    `Topic: ${topic}. Class: ${briefing.audience}.\nSections: ${JSON.stringify(
      open.map(({ n, section }) => ({ n, title: section.title, text: section.body.slice(0, 500) })),
    )}\n` +
      `Choose at most ${MAX_PICTURES - kept} sections where one picture helps students see the idea: a real object, place, process or everyday situation. ` +
      'Leave out a section when a picture would only decorate, or when it needs exact labels, formulas, maps or data to be right. ' +
      '"scene" describes, in English and in 30 to 60 words, exactly what is visible and where, with nothing written in the picture. ' +
      `"alt" says in one short ${lessonLanguageName(briefing.outline.language)} sentence what it shows. ` +
      'Answer {"pictures": [{"n": 1, "scene": "...", "alt": "..."}]}, or {"pictures": []}.',
    0.4,
  );
  const wanted = (answer?.pictures ?? [])
    .flatMap((picture) => {
      const target = open.find((o) => o.n === picture.n);
      return target && picture.scene.length > 20 && picture.alt ? [{ ...picture, section: target.section }] : [];
    })
    .filter((x, i, all) => all.findIndex((y) => y.n === x.n) === i)
    .slice(0, MAX_PICTURES - kept);
  if (!wanted.length) return drawn;
  await progress('pictures', 'Drawing pictures', 'working');
  await Promise.all(
    wanted.map(async ({ section, scene, alt }) => {
      const picture = await drawPicture(at('slides', `Picture: ${section.title}`), scene, alt);
      if (!picture) return;
      drawn.set(section.id, picture);
      await progress('pictures', 'Drawing pictures', 'working', { item: `${section.title}: ${alt}`.slice(0, 200) });
    }),
  );
  await progress('pictures', 'Drawing pictures', 'complete', {
    detail: drawn.size > kept ? `${drawn.size - kept} drawn` : 'skipped, the AI was busy',
  });
  return drawn;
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

/**
 * Ask the AI to reword a scaffolded deck for the topic. The deck's shape (slides, steps, blocks,
 * timers) never changes; only words do. Keep checked questions and their answers together.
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
      // Given as "question", a small model hands the template's heading straight back.
      ...(vote ? { question: slide.question } : { purpose: slide.question }),
      text: slide.text,
      say: slide.say,
      ...(vote ? { options: vote.options } : {}),
      ...(list ? { items: list.items } : {}),
      ...(find('steps') ? { items: find('steps')!.items } : {}),
      ...(reveal ? { reveal: reveal.answer } : {}),
      ...(board ? { board: [board.left, board.right] } : {}),
    };
  });
  const prompt =
    `${context}You are writing projected classroom slides for the section "${title}", using the ` +
      `"${t.name}" template: ${t.headline}. Students answer by raising hands or talking in pairs; ` +
      'they have no devices. Each slide must make sense on its own: a student who only reads the ' +
      'screen learns the key idea. The teacher note adds to the screen and never holds the only fact. ' +
      '"purpose" says what a slide is for; it is not a heading. In "question" write a new, concise ' +
      'heading for every slide that names this topic. Vary statements, invitations to inspect a detail and open questions. ' +
      'Leave all supplied vote options unchanged. Invite alternative explanations grounded in evidence. ' +
      '"text" is the key idea on screen, up to 25 words (a fact, an observation or a precise question), ' +
      'without giving away a hidden answer; "say" is the teacher\'s private note, up to two ' +
      'sentences: what to say, ask or do, including any explanation; "options" are short vote choices (keep exactly one correct one if the ' +
      'slide checks a fact); "items" are short prompts; "reveal" is the hidden answer, one or two ' +
      'sentences; "board" names the two columns the teacher fills in. Keep every slide, its order ' +
      'and its purpose (its "step"), and return "question", "label" and only the other fields each slide already has, without "purpose". ' +
      '"label" is a two to four word topic label in the lesson language, at most 24 characters, shown small above the heading: ' +
      'say what this slide is about, never a teaching phase or a design term, never the heading again, and never the answer to a question on the slide. Make it ' +
      `specific to this topic.\nSlides: ${JSON.stringify(shown)}\n` +
      `Answer {"slides": [...]} with exactly ${shown.length} items, without "step".`;
  const same = (a: string, b: string) =>
    a.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') === b.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
  // A slide that asks a quiz question keeps it; only skeleton headings count as echoes.
  const echoed = (question: string, i: number) =>
    same(question, base.slides[i]!.question) && !same(question, title) &&
    !base.slides[i]!.blocks.some((b) => b.kind === 'vote');
  let answer = await ask(ai, deckAnswer, system, prompt);
  if (!answer || answer.slides.length !== base.slides.length) return null;
  // A heading that still repeats the template is written from the slide's own facts. Asking for the
  // whole deck again took as long as writing it did.
  answer = {
    ...answer,
    slides: answer.slides.map((a, i) => {
      if (!echoed(a.question, i)) return a;
      const fact = factFromNote(a.say ?? base.slides[i]!.say, 12);
      return { ...a, question: fact && !same(fact, a.text ?? '') ? fact.slice(0, 120) : title.slice(0, 120) };
    }),
  };
  // Preserve the complete question, options and explanation of every keyed check.
  const keyed = new Set(base.slides.flatMap(s => s.blocks.flatMap(b =>
    b.kind === 'vote' && b.answer !== undefined ? [b.id] : [])));
  const deck: PresentationDeck = {
    template: base.template,
    slides: base.slides.map((slide, i) => {
      const a = answer.slides[i]!;
      if (slide.blocks.some(b => b.kind === 'vote' && keyed.has(b.id))) return slide;
      return {
        ...slide,
        step: a.label && !same(a.label, a.question) && !same(a.label, title) ? a.label : slide.step,
        question: a.question,
        text: a.text ?? slide.text,
        say: a.say ?? slide.say,
        blocks: slide.blocks.map((b) => {
          if (b.kind === 'steps' && a.items && a.items.length >= 2 && a.items.length <= 5
            && a.items.every(item => item.length <= 120)) return { ...b, items: a.items };
          if (b.kind === 'list' && a.items) return { ...b, items: a.items };
          if (b.kind === 'reveal' && a.reveal && slide.blocks.filter(x => x.kind === 'reveal').length === 1) return { ...b, answer: a.reveal };
          if (b.kind === 'board' && a.board) return { ...b, left: a.board[0], right: a.board[1] };
          return b;
        }),
      };
    }),
  };
  const checked = presentationDeckSchema.safeParse(deck);
  return checked.success ? checked.data : null;
}

/**
 * Leo's rich content for each slide. Small models answer in different shapes, so this accepts both
 * `{"fact": "..."}` keys and a `{"cards": [{"type": "fact", "text": "..."}]}` list; enrichDeck
 * then checks every card against the slide schema.
 */
const enrichAnswer = z.object({ slides: z.array(z.record(z.string(), z.unknown())) });
const CARD_KINDS = [
  'fact',
  'analogy',
  'example',
  'myth',
  'terms',
  'steps',
  'mystery',
  'truefalse',
  'bignumber',
] as const;

function enrichmentCards(slide: Record<string, unknown>): unknown[] {
  const found: [string, unknown][] = CARD_KINDS.filter((k) => slide[k] !== undefined).map((k) => [k, slide[k]]);
  if (Array.isArray(slide.cards))
    for (const c of slide.cards) {
      if (!c || typeof c !== 'object') continue;
      const card = c as Record<string, unknown>;
      const kind = String(card.type ?? card.kind ?? '').toLowerCase();
      if (!(CARD_KINDS as readonly string[]).includes(kind)) continue;
      found.push([kind, card.text ?? card.value ?? card.items ?? card.content ?? card]);
    }
  const cards: unknown[] = [];
  for (const [kind, v] of found) {
    if (kind === 'fact' || kind === 'analogy' || kind === 'example') {
      if (typeof v === 'string') cards.push({ kind, text: v.trim() });
    } else if (kind === 'myth') {
      const m = v as { myth?: unknown; truth?: unknown } | null;
      if (m && typeof m.myth === 'string' && typeof m.truth === 'string')
        cards.push({ kind, myth: m.myth.trim(), truth: m.truth.trim() });
    } else if (kind === 'terms' && Array.isArray(v)) {
      const items = v
        .map((x) => x as { term?: unknown; meaning?: unknown })
        .filter((x) => typeof x?.term === 'string' && typeof x?.meaning === 'string')
        .map((x) => ({ term: String(x.term).trim(), meaning: String(x.meaning).trim() }))
        .slice(0, 4);
      if (items.length) cards.push({ kind, items });
    } else if (kind === 'steps' && Array.isArray(v)) {
      const items = v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).slice(0, 5);
      if (items.length >= 2) cards.push({ kind, items });
    } else if (kind === 'mystery') {
      const m = (typeof v === 'string' ? { text: v } : v) as { text?: unknown; answer?: unknown } | null;
      if (m && typeof m.text === 'string')
        cards.push({ kind, text: m.text.trim(), ...(typeof m.answer === 'string' ? { answer: m.answer.trim() } : {}) });
    } else if (kind === 'truefalse' && Array.isArray(v)) {
      const items = v
        .map((x) => x as { text?: unknown; answer?: unknown; why?: unknown })
        .filter((x) => typeof x?.text === 'string' && (typeof x.answer === 'boolean' || /^(true|false)$/i.test(String(x.answer))))
        .map((x) => ({
          text: String(x.text).trim(),
          answer: x.answer === true || String(x.answer).toLowerCase() === 'true',
          ...(typeof x.why === 'string' ? { why: x.why.trim() } : {}),
        }))
        .slice(0, 4);
      if (items.length) cards.push({ kind, items });
    } else if (kind === 'bignumber') {
      const b = v as { value?: unknown; label?: unknown } | null;
      if (b && (typeof b.value === 'string' || typeof b.value === 'number') && typeof b.label === 'string')
        cards.push({ kind, value: String(b.value).trim(), label: b.label.trim() });
    }
  }
  return cards;
}

/** Slide steps that ask the class to guess before anything is shown: no spoilers there. */
const GUESS_STEPS = new Set(['Predict', 'Compare reasons', 'Whole', 'Estimate', 'Claim', 'Look', 'Observe', 'See', 'Wonder']);

/**
 * Ask Leo for rich, topic-specific content around each slide's activity: a surprising fact, an
 * everyday analogy, a real-life example, a myth to bust, key words, or a process in steps. The deck
 * keeps working without it; whatever comes back is checked card by card.
 */
async function enrichSlides(
  ai: AiConfig,
  system: string,
  context: string,
  section: { title: string; body: string },
  deck: PresentationDeck,
  /** Each slide's job in the template: its label may have been rewritten for the topic. */
  purposes: string[],
): Promise<PresentationDeck> {
  if (deck.slides.every(slide => slide.blocks.some(b =>
    ['vote', 'board', 'reveal', 'steps'].includes(b.kind)))) return deck;
  const t = presentationTemplate(deck.template);
  const shown = deck.slides.map((slide, i) => ({
    n: i + 1,
    step: purposes[i] ?? slide.step,
    question: slide.question,
    ...(GUESS_STEPS.has(purposes[i] ?? slide.step) || slide.blocks.some((b) => b.kind === 'vote' && b.answer === undefined)
      ? { noSpoilers: true }
      : {}),
    has: slide.blocks.map((b) => b.kind),
  }));
  const answer = await ask(
    ai,
    enrichAnswer,
    system,
    `${context}These are projected slides for the section "${section.title}" (template "${t.name}": ` +
      `${t.headline}). What the section teaches:\n${section.body.slice(0, 1500)}\n` +
      'Add a card only when it directly helps students interpret the slide or the 3D model. Zero or one card per slide is usually enough; use no card when the slide already communicates clearly. Choose from:\n' +
      '- "fact": one surprising, true and checkable fact, with a number or a vivid detail;\n' +
      '- "analogy": "Think of it like…" comparing the idea to something from a student\'s daily life in India;\n' +
      '- "example": where students meet this in real life, specific and local where possible;\n' +
      '- "myth": {"myth": a common wrong idea students hold, "truth": the correct idea, one sentence};\n' +
      '- "terms": up to four key words, each {"term", "meaning"} with a meaning of at most 15 words;\n' +
      '- "steps": a process in order, two to five short steps;\n' +
      '- "mystery" (FIRST slide only): {"text": a two-sentence story or puzzle about a real person, ' +
      'place or event that this section will explain, ending with a question; "answer": the ' +
      'solution in one sentence};\n' +
      '- "truefalse": two to four quick statements for thumbs up or down, each {"text", "answer": ' +
      'true or false, "why": one short sentence}; mix true and false;\n' +
      '- "bignumber": {"value": one striking number with its unit, at most 12 characters, ' +
      '"label": what it measures, at most 12 words}.\n' +
      'Rules: every statement must be supported by the supplied lesson content; if unsure, leave it out. ' +
      'Each card is short, plain and readable from the back row. Make visuals directly explain the ' +
      'concept or help students respond. Never add animation, trivia or game mechanics unless they ' +
      'are necessary to understand the subject or answer the slide question. On a slide marked ' +
      '"noSpoilers", never state or hint at the answer the class is about to guess. ' +
      'Do not repeat the slide question.\n' +
      `Slides: ${JSON.stringify(shown)}\n` +
      `Answer with exactly ${shown.length} items, in order, like this example for two slides: ` +
      '{"slides": [{"terms": [{"term": "Valve", "meaning": "A flap that lets blood flow one way"}], ' +
      '"analogy": "Think of it like…"}, {"fact": "…", "myth": {"myth": "…", "truth": "…"}}]}',
  );
  if (!answer || answer.slides.length !== deck.slides.length) return deck;
  // Guess slides keep only cards that cannot give the answer away.
  const cards = answer.slides.map((a, i) =>
    enrichmentCards(a)
      // A mystery opens the section; anywhere else it would interrupt.
      .filter((c) => i === 0 || (c as { kind: string }).kind !== 'mystery')
      .filter(
      (c) =>
        !shown[i]!.noSpoilers ||
        ['terms', 'example'].includes((c as { kind: string }).kind) ||
        // A mystery poses the puzzle; its answer stays hidden behind "Solve it".
        (i === 0 && (c as { kind: string }).kind === 'mystery'),
    ),
  );
  return enrichDeck(deck, await keepAccurate(
    { ...ai, trace: { step: 'slides', label: `Fact check: ${section.title}`.slice(0, 80) } },
    system,
    cards,
  ));
}

/** The checkable statements on a card, for the accuracy check. */
function claimsOf(card: unknown): string | null {
  const c = card as { kind: string; text?: string; myth?: string; truth?: string; items?: unknown[] };
  if (c.kind === 'fact' || c.kind === 'example') return c.text ?? null;
  if (c.kind === 'myth') return `It is false that "${c.myth}". The truth: ${c.truth}`;
  if (c.kind === 'steps') return `In order: ${(c.items as string[]).join('; ')}`;
  if (c.kind === 'terms')
    return (c.items as { term: string; meaning: string }[]).map((t) => `${t.term} means ${t.meaning}`).join('; ');
  if (c.kind === 'truefalse')
    return (c.items as { text: string; answer: boolean; why?: string }[])
      .map((t) => `"${t.text}" is ${t.answer ? 'true' : 'false'}${t.why ? ` (${t.why})` : ''}`)
      .join('; ');
  if (c.kind === 'bignumber') {
    const b = c as unknown as { value: string; label: string };
    return `${b.label}: ${b.value}`;
  }
  if (c.kind === 'mystery') {
    const m = c as unknown as { text: string; answer?: string };
    return m.answer ? `${m.text} Answer: ${m.answer}` : m.text;
  }
  return null; // Analogies are comparisons, not claims.
}

/**
 * A second, separate pass in which Leo checks each fact, myth, example, process and definition.
 * Only statements it confirms as accurate are kept; a failed check keeps nothing checkable.
 */
async function keepAccurate(ai: AiConfig, system: string, cards: unknown[][]): Promise<unknown[][]> {
  const claims: { id: number; text: string }[] = [];
  const idOf = new Map<unknown, number>();
  for (const card of cards.flat()) {
    const text = claimsOf(card);
    if (!text) continue;
    idOf.set(card, claims.length + 1);
    claims.push({ id: claims.length + 1, text: text.slice(0, 600) });
  }
  if (!claims.length) return cards;
  const verdicts = await ask(
    ai,
    z.object({
      verdicts: z.array(z.object({ id: z.coerce.number(), accurate: z.union([z.boolean(), z.string()]) })),
    }),
    system,
    'You are a strict fact-checker for school, college and university lessons. For each statement, answer "accurate": true ' +
      'only if a standard textbook at that level would confirm it exactly as written. Answer false if any ' +
      'part is wrong, exaggerated, oversimplified to the point of being untrue, or if you are not ' +
      `sure.\nStatements: ${JSON.stringify(claims)}\n` +
      'Answer {"verdicts": [{"id": 1, "accurate": true}, ...]} with one verdict per statement.',
    0,
  );
  const ok = new Set(
    (verdicts?.verdicts ?? [])
      .filter((v) => v.accurate === true || String(v.accurate).toLowerCase() === 'true')
      .map((v) => v.id),
  );
  return cards.map((list) => list.filter((card) => !idOf.has(card) || ok.has(idOf.get(card)!)));
}
