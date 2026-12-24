/** Writes a lesson, or a proposed revision of one, and checks it against the app's own rules. */
import {
  confirmedOutlineSchema,
  lessonPlanRequestSchema,
  lessonPlanSchema,
  lessonRoleKind,
  modelAllowsAi,
  type ConfirmedOutline,
  type LessonPlan,
} from '@lessoncloud/types';
import { WorkError, type Ai } from './ai';
import {
  compactLessonPrompt,
  composeLessonDraft,
  composeLessonSectionDraft,
  lessonSectionTarget,
  requestedSectionCount,
  sectionCountGuidance,
  studioPromptReplacer,
  validateRequestedQuestions,
  validateRequestedSections,
  type CompositionContext,
} from './compose';
import type { Reporter } from './reporter';

export interface SourceExcerpt {
  id: string;
  title: string;
  passages: { id: string; page: number; text: string }[];
}
export interface LessonInput {
  request?: unknown;
  asset?: CompositionContext['asset'];
  model?: { id: string; title: string; metadata: unknown } | null;
  selectedModels?: { reference: string; title: string; role?: string }[];
  definition?: unknown;
  instruction?: string;
  sectionId?: string;
  outline?: unknown;
}

const OUTLINE_LANGUAGE = { en: 'English', hi: 'Hindi', or: 'Odia' } as const;
const OUTLINE_ROLE_BRIEF = {
  hook: 'short-video style opener: one big fact and one question everyone answers',
  explore: 'the teacher opens the 3D model hotspots in order; explain what each part is and does',
  flipped:
    'students teach back in pairs and ask questions; give a practice activity with reflection prompts',
  check: 'a quick exit-ticket quiz with explicit answer keys',
} as const;
/** The teacher confirmed this outline; the draft follows it section for section. */
export function confirmedOutlineGuidance(outline: ConfirmedOutline) {
  const lines = outline.sections.map(
    (section, i) =>
      `${i + 1}. kind="${lessonRoleKind[section.role]}" (${section.role}: ${OUTLINE_ROLE_BRIEF[section.role]}), title "${section.title}", ${section.minutes} min — ${section.summary}`,
  );
  return `\nCONFIRMED OUTLINE (the teacher approved it; follow it exactly): return exactly ${outline.sections.length} sections in this order, using these kinds and titles:\n${lines.join('\n')}\nThis outline overrides the default lesson shape, including the final recap: the last section is the check. Every "practice" section needs observation or reflection steps; every "quiz" section needs its quiz object. Put teacher delivery cues and timing tips in notes. Write every learner-facing field in ${OUTLINE_LANGUAGE[outline.language]}${outline.language === 'en' ? '' : ' (use natural, classroom-level language; keep technical terms in English in brackets the first time they appear)'}.`;
}

function checkCitations(plan: LessonPlan, sources: SourceExcerpt[]) {
  const known = new Set(sources.flatMap((s) => s.passages.map((p) => `${s.id}:${p.id}`)));
  for (const section of plan.sections)
    for (const node of [
      section,
      ...(section.activity
        ? [...section.activity.blocks, ...section.activity.targets, ...section.activity.steps]
        : []),
    ])
      if (node.sourceRefs.some((ref) => !known.has(`${ref.sourceId}:${ref.passageId}`)))
        throw new Error(
          'A citation is not one of the supplied source passages. Use sourceRefs: [].',
        );
}

export async function writeLesson(
  ai: Ai,
  report: Reporter,
  input: LessonInput,
  sources: SourceExcerpt[],
): Promise<LessonPlan> {
  const outline = input.outline ? confirmedOutlineSchema.parse(input.outline) : undefined;
  const original = input.definition ? lessonPlanSchema.parse(input.definition) : undefined;
  const request = input.request ? lessonPlanRequestSchema.parse(input.request) : undefined;
  if (!original && !request) throw new WorkError('The lesson request is incomplete. Start again.');
  const { model, asset, sectionId } = input;
  if (model && !modelAllowsAi(model.metadata))
    throw new WorkError(
      'This Sketchfab model does not permit AI processing. Use the lesson editor instead.',
    );
  const privateModelId = original?.privateModelId ?? request?.privateModelId;
  if (privateModelId && model?.id !== privateModelId)
    throw new WorkError('The selected model is no longer available. Choose it again.');

  const instruction = request?.instructions ?? input.instruction ?? '';
  const hasModel = Boolean(privateModelId || model || asset);
  // A new lesson follows a stated length; a revision keeps the author's sections.
  const requested =
    request && !outline ? requestedSectionCount(`${request.topic} ${instruction}`) : undefined;
  const sectionTarget = requested ? lessonSectionTarget(requested, hasModel) : undefined;
  const context: CompositionContext = {
    sourceIds: original?.sourceIds ?? request!.sourceIds,
    durationMinutes: request?.durationMinutes,
    privateModelId,
    sketchfabUrl: original?.sketchfabUrl ?? request?.sketchfabUrl,
    model,
    asset,
    original,
    ...(outline ? { outline } : {}),
  };

  // Excerpts already cited stay valid in a revision even when they are not in the prompt.
  const allowed: SourceExcerpt[] = original
    ? [
        ...sources,
        ...original.sections.flatMap((section) =>
          section.sourceRefs.map((ref) => ({
            id: ref.sourceId,
            title: '',
            passages: [{ id: ref.passageId, page: 1, text: '' }],
          })),
        ),
        ...original.sections.flatMap((section) =>
          section.activity
            ? [...section.activity.blocks, ...section.activity.targets, ...section.activity.steps]
                .flatMap((node) => node.sourceRefs)
                .map((ref) => ({
                  id: ref.sourceId,
                  title: '',
                  passages: [{ id: ref.passageId, page: 1, text: '' }],
                }))
            : [],
        ),
      ]
    : sources;

  const parse = (value: unknown): LessonPlan => {
    const plan =
      sectionId && original && value && typeof value === 'object' && 'section' in value
        ? composeLessonSectionDraft(value, context, sectionId)
        : composeLessonDraft(value, context);
    checkCitations(plan, allowed);
    if (!sectionId) {
      validateRequestedQuestions(plan, instruction);
      if (sectionTarget) validateRequestedSections(plan, sectionTarget);
    } else if (original)
      for (const section of original.sections)
        if (
          section.id !== sectionId &&
          JSON.stringify(section) !== JSON.stringify(plan.sections.find((s) => s.id === section.id))
        )
          throw new Error('Change only the selected section.');
    if (
      request &&
      hasModel &&
      !outline &&
      !plan.sections.some((s) => s.activity?.scene.kind === 'model')
    )
      throw new Error('Include an "exploration" section for the selected 3D model.');
    for (const section of plan.sections) if (section.activity) section.activity.reviewed = false;
    return lessonPlanSchema.parse(plan);
  };

  const several = input.selectedModels ?? [];
  const system =
    compactLessonPrompt +
    (several.length > 1
      ? `\nMULTI-MODEL LESSON: The author selected ${several.length} distinct 3D models (${several
          .map((m, i) => `${i + 1}. "${m.title}"${m.role ? ` [${m.role}]` : ''}`)
          .join(', ')}). Give each model its own exploration or explanation section.`
      : '') +
    (sectionTarget ? sectionCountGuidance(sectionTarget, hasModel) : '') +
    (outline ? confirmedOutlineGuidance(outline) : '') +
    (original?.language && original.language !== 'en'
      ? `\nWrite every learner-facing field in the lesson's language ("${original.language}").`
      : '') +
    (sectionId
      ? '\nFOCUSED EDIT: Return ONLY {section:{id,kind,title,minutes,body,notes,sourceRefs,quiz?}} for the selected section. Preserve its ID, kind and minutes. For a quiz keep explicit valid answers. For other kinds do not add a quiz.'
      : '');
  const user =
    sectionId && original
      ? {
          instruction,
          selectedSection: original.sections.find((s) => s.id === sectionId),
          lesson: {
            title: original.title,
            audience: original.audience,
            objectives: original.objectives,
          },
          sources,
        }
      : {
          ...(request ? { request } : {}),
          ...(original ? { lesson: original, instruction } : {}),
          ...(outline ? { outline } : {}),
          ...(model ? { model: { title: model.title } } : {}),
          ...(asset ? { model: { title: asset.name } } : {}),
          sources,
        };

  report.step(
    'write',
    'Writing your lesson',
    'working',
    'Building the sequence, explanations and knowledge checks',
  );
  let repaired = false;
  const plan = await ai.json(
    'lesson',
    [
      { role: 'system', content: system },
      { role: 'user', content: JSON.stringify(user, studioPromptReplacer) },
    ],
    // Hindi and Odia need several times more tokens per word than English.
    sectionId ? 3000 : (outline?.language ?? original?.language ?? 'en') === 'en' ? 7000 : 16_000,
    parse,
    () => {
      repaired = true;
      report.step('repair', 'Refining the draft', 'working', 'Correcting parts that did not pass');
    },
  );
  if (repaired) report.step('repair', 'Refining the draft', 'complete');
  report.step('write', 'Writing your lesson', 'complete');
  report.step(
    'check',
    'Checking answers and references',
    'complete',
    'Draft ready for your review',
  );
  return plan;
}
