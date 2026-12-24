import { z } from 'zod';
import type { Ai } from './ai';
import {
  annotationStudioDocumentSchema,
  lessonPlanSchema,
  type ConfirmedOutline,
  type LessonPlan,
} from '@lessoncloud/types';

export type LessonSectionVisual = NonNullable<LessonPlan['sections'][number]['visual']>;

export interface AvailableLessonModel {
  readonly reference: string;
  readonly title: string;
  readonly role?: string;
  readonly visual: LessonSectionVisual;
  readonly annotationStudio?: unknown;
}

export interface VisualSlideAssignment {
  readonly sectionId: string;
  readonly sectionTitle: string;
  readonly visualKind: 'model' | 'image' | 'none';
  readonly modelReference?: string;
  readonly modelTitle?: string;
  readonly layerRole?: string;
  readonly imagePrompt?: string;
  readonly rationale: string;
}

export interface VisualDirectorPlan {
  readonly method: 'agent' | 'deterministic';
  readonly summary: string;
  readonly assignments: VisualSlideAssignment[];
}

/** Small models send null for "not used" and skip or overrun descriptions. Neither is an error. */
const optionalText = (max: number) =>
  z.preprocess((value) => value ?? undefined, z.string().max(max).optional());
const description = (fallback: string) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 300) : fallback),
    z.string(),
  );

const agentOutputSchema = z.object({
  summary: description('Visuals chosen for each section.'),
  assignments: z
    .array(
      z.object({
        sectionId: z.string().min(1).max(80),
        visualKind: z.enum(['model', 'image', 'none']),
        modelReference: optionalText(80),
        layerRole: optionalText(120),
        imagePrompt: optionalText(1200),
        rationale: description('Chosen to support this section.'),
      }),
    )
    .max(24),
});

function cleanImagePrompt(prompt: string, fallbackTitle: string): string {
  const core =
    prompt.trim() || `Clear scientific educational illustration showing ${fallbackTitle}`;
  return `Illustration only. No text, letters, labels, numbers, captions, titles, borders, watermarks, tables, or UI chrome. Clean editorial scientific style on a soft warm off-white background. ${core}`.slice(
    0,
    1800,
  );
}

/**
 * Deterministic fallback used when the background LLM call times out, is unconfigured,
 * or produces invalid output. Assigns every selected 3D model to the best matching
 * exploration/explanation slides and picks up to `maxImages` remaining slides for
 * tailored illustrations.
 */
export function buildDeterministicVisualPlan(
  plan: LessonPlan,
  models: readonly AvailableLessonModel[],
  options: { maxImages: number },
): VisualDirectorPlan {
  const assignments: VisualSlideAssignment[] = [];
  const usedSections = new Set<string>();
  const modelTargets = plan.sections.filter((s) =>
    ['exploration', 'explanation', 'introduction'].includes(s.kind),
  );
  // Prioritize exploration slides first, then explanation, then introduction.
  const orderedModelTargets = [
    ...modelTargets.filter((s) => s.kind === 'exploration'),
    ...modelTargets.filter((s) => s.kind === 'explanation'),
    ...modelTargets.filter((s) => s.kind === 'introduction'),
  ];

  // Assign each selected model to a slide (one model per slide, cycling if more models exist).
  for (let i = 0; i < models.length; i++) {
    const model = models[i]!;
    const target = orderedModelTargets[i];
    if (!target) break;
    usedSections.add(target.id);
    assignments.push({
      sectionId: target.id,
      sectionTitle: target.title,
      visualKind: 'model',
      modelReference: model.reference,
      modelTitle: model.title,
      ...(model.role ? { layerRole: model.role } : {}),
      rationale: model.role
        ? `Places "${model.title}" (${model.role}) on this slide.`
        : `Places "${model.title}" on this ${target.kind} slide for interactive inspection.`,
    });
  }

  // Assign illustrations to up to `maxImages` remaining non-quiz, non-model slides.
  let imageCount = 0;
  for (const section of plan.sections) {
    if (imageCount >= options.maxImages) break;
    if (usedSections.has(section.id)) continue;
    if (!['introduction', 'explanation', 'exploration'].includes(section.kind)) continue;
    usedSections.add(section.id);
    imageCount++;
    assignments.push({
      sectionId: section.id,
      sectionTitle: section.title,
      visualKind: 'image',
      imagePrompt: cleanImagePrompt(
        `Create a clean visual teaching illustration for "${section.title}": ${section.body.slice(0, 600)}`,
        section.title,
      ),
      rationale: `Adds a supporting slide illustration for "${section.title}".`,
    });
  }

  return {
    method: 'deterministic',
    summary:
      models.length > 0
        ? `Assigned ${models.length} 3D model${models.length === 1 ? '' : 's'} and ${imageCount} slide illustration${imageCount === 1 ? '' : 's'}.`
        : `Planned ${imageCount} custom slide illustration${imageCount === 1 ? '' : 's'}.`,
    assignments,
  };
}

/**
 * Background Visual Director agent.
 *
 * Inspects all drafted lesson sections/slides and every verified 3D model the author
 * attached (e.g., an exterior heart model + an internal cutaway heart model), then
 * decides which exact model or custom slide illustration belongs on each slide.
 */
export async function runVisualDirector(params: {
  plan: LessonPlan;
  models: readonly AvailableLessonModel[];
  illustrationsEnabled: boolean;
  maxImages?: number;
  ai: Ai;
  signal: AbortSignal;
  topic?: string;
  audience?: string;
}): Promise<VisualDirectorPlan> {
  const maxImages = params.illustrationsEnabled ? Math.min(3, params.maxImages ?? 2) : 0;
  const fallback = () => buildDeterministicVisualPlan(params.plan, params.models, { maxImages });

  if (!params.models.length && maxImages === 0) {
    return {
      method: 'deterministic',
      summary: 'No extra visuals requested.',
      assignments: [],
    };
  }

  const allowedRefs = new Set(params.models.map((m) => m.reference));
  const modelByRef = new Map(params.models.map((m) => [m.reference, m]));
  const sectionById = new Map(params.plan.sections.map((s) => [s.id, s]));

  try {
    const parsed = await params.ai.json(
      'visuals',
      [
        {
          role: 'system',
          content:
            'You are the Visual Director for an interactive 3D lesson builder. Given lesson slides/sections and available 3D models (which may represent outer/inner layers or distinct parts of one subject, like an exterior human heart and an internal cutaway heart), decide which visual belongs on each slide. Rules: (1) Never put visuals on quiz/practice/recap slides unless essential — prefer introduction, explanation, and exploration slides. (2) Use ONLY exact modelReference strings from availableModels; never invent IDs. (3) If multiple models are provided, try to place EVERY model on the slide that best matches its title/role (for example outer/exterior layer on overview slides, inner/cross-section layer on deep-dive slides). (4) Assign visualKind:"image" to up to maxImages non-model slides where a clean diagram/illustration clarifies the concept, writing a vivid imagePrompt describing ONLY the visual subject (no text/labels inside the image). (5) Return ONLY valid JSON: {summary, assignments:[{sectionId, visualKind:"model"|"image"|"none", modelReference?, layerRole?, imagePrompt?, rationale}]}.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            topic: params.topic ?? params.plan.title,
            audience: params.audience ?? params.plan.audience,
            maxImages,
            availableModels: params.models.map((m) => ({
              reference: m.reference,
              title: m.title,
              role: m.role ?? '',
            })),
            slides: params.plan.sections.map((s) => ({
              id: s.id,
              kind: s.kind,
              title: s.title,
              excerpt: s.body.slice(0, 320),
            })),
          }),
        },
      ],
      1200,
      (value) => {
        const parsed = agentOutputSchema.parse(value);
        for (const a of parsed.assignments) {
          if (!sectionById.has(a.sectionId)) throw new Error('Unknown sectionId');
          if (
            a.visualKind === 'model' &&
            (!a.modelReference || !allowedRefs.has(a.modelReference))
          ) {
            throw new Error('Unknown modelReference');
          }
        }
        return parsed;
      },
    );

    const seen = new Set<string>();
    const assignments: VisualSlideAssignment[] = [];
    let imagesUsed = 0;

    for (const raw of parsed.assignments) {
      if (seen.has(raw.sectionId)) continue;
      const section = sectionById.get(raw.sectionId);
      if (!section) continue;
      if (!['introduction', 'explanation', 'exploration'].includes(section.kind)) continue;

      if (raw.visualKind === 'model' && raw.modelReference && modelByRef.has(raw.modelReference)) {
        const model = modelByRef.get(raw.modelReference)!;
        seen.add(section.id);
        assignments.push({
          sectionId: section.id,
          sectionTitle: section.title,
          visualKind: 'model',
          modelReference: model.reference,
          modelTitle: model.title,
          ...(raw.layerRole || model.role ? { layerRole: raw.layerRole || model.role } : {}),
          rationale: raw.rationale,
        });
      } else if (raw.visualKind === 'image' && imagesUsed < maxImages) {
        seen.add(section.id);
        imagesUsed++;
        assignments.push({
          sectionId: section.id,
          sectionTitle: section.title,
          visualKind: 'image',
          imagePrompt: cleanImagePrompt(
            raw.imagePrompt ?? section.body.slice(0, 600),
            section.title,
          ),
          rationale: raw.rationale,
        });
      }
    }

    // Ensure every selected model is actually placed on at least one slide.
    const assignedRefs = new Set(assignments.map((a) => a.modelReference).filter(Boolean));
    for (const model of params.models) {
      if (assignedRefs.has(model.reference)) continue;
      const slot = params.plan.sections.find(
        (s) => ['exploration', 'explanation', 'introduction'].includes(s.kind) && !seen.has(s.id),
      );
      if (!slot) break;
      seen.add(slot.id);
      assignments.push({
        sectionId: slot.id,
        sectionTitle: slot.title,
        visualKind: 'model',
        modelReference: model.reference,
        modelTitle: model.title,
        ...(model.role ? { layerRole: model.role } : {}),
        rationale: `Ensures "${model.title}" is available for interactive exploration.`,
      });
    }

    if (!assignments.length && (params.models.length || maxImages > 0)) return fallback();

    return {
      method: 'agent',
      summary: parsed.summary,
      assignments,
    };
  } catch (error) {
    // Placement is a nicety: only a cancelled job stops here.
    params.signal.throwIfAborted();
    console.warn('visuals: using the standard placement.', (error as Error).message.slice(0, 200));
    return fallback();
  }
}

/**
 * Applies the validated Visual Director assignments onto a lesson plan.
 * Writes per-slide `section.visual` for every 3D model assignment without discarding
 * any existing annotationStudio or scored quiz activity.
 */
export function applyVisualPlanToLesson(
  plan: LessonPlan,
  visualPlan: VisualDirectorPlan,
  models: readonly AvailableLessonModel[],
): LessonPlan {
  const modelByRef = new Map(models.map((m) => [m.reference, m]));
  const isPrimary = (visual: LessonSectionVisual) =>
    (visual.kind === 'private' && visual.sourceId === plan.privateModelId) ||
    (visual.kind === 'asset' && visual.assetId === plan.assetId);
  const bySection = new Map(visualPlan.assignments.map((a) => [a.sectionId, a]));

  const nextSections = plan.sections.map((section) => {
    const assignment = bySection.get(section.id);
    if (!assignment || assignment.visualKind !== 'model' || !assignment.modelReference) {
      return section;
    }
    const model = modelByRef.get(assignment.modelReference);
    if (!model) return section;

    // Never replace a scored quiz or practice activity.
    if (['quiz', 'practice', 'recap'].includes(section.kind)) return section;

    const studioParsed = model.annotationStudio
      ? annotationStudioDocumentSchema.safeParse(model.annotationStudio)
      : null;

    const nextActivity =
      section.activity && section.activity.scene.kind === 'model'
        ? !isPrimary(model.visual)
          ? // The app allows an activity to use only the lesson's main model. Another model is still
            // shown, through `section.visual`.
            {
              ...section.activity,
              scene: { kind: 'none' } as const,
              targets: [],
            }
          : {
              ...section.activity,
              scene:
                model.visual.kind === 'private'
                  ? ({
                      kind: 'model',
                      privateModelId: model.visual.sourceId,
                    } as const)
                  : model.visual.kind === 'asset'
                    ? ({
                        kind: 'model',
                        assetId: model.visual.assetId,
                        media: model.visual.media,
                      } as const)
                    : section.activity.scene,
            }
        : section.activity;

    // Set `section.visual` (and per-slide studio when present) so each slide displays its own 3D model!
    return {
      ...section,
      visual: structuredClone(model.visual),
      ...(nextActivity ? { activity: nextActivity } : {}),
      ...(!section.annotationStudio && studioParsed?.success
        ? { annotationStudio: structuredClone(studioParsed.data) }
        : {}),
    };
  });

  return lessonPlanSchema.parse({
    ...plan,
    sections: nextSections,
  });
}

/** Puts each confirmed outline model on its section, including Sketchfab embeds. */
export function applyOutlineModels(
  plan: LessonPlan,
  outline: ConfirmedOutline,
  models: readonly AvailableLessonModel[],
): LessonPlan {
  const assignments: VisualSlideAssignment[] = [];
  const sections = plan.sections.map((section, index) => {
    const reference = outline.sections[index]?.modelReference;
    if (!reference) return section;
    const [kind, id] = reference.split(':');
    if (kind === 'sketchfab' && id && !['quiz', 'practice', 'recap'].includes(section.kind)) {
      const title =
        outline.models.find((m) => m.reference.toLowerCase() === reference.toLowerCase())?.title ??
        'Sketchfab model';
      return {
        ...section,
        visual: {
          kind: 'sketchfab' as const,
          uid: id,
          title: title.slice(0, 200),
        },
      };
    }
    const match = models.find((m) => m.reference.toLowerCase() === reference.toLowerCase());
    if (match)
      assignments.push({
        sectionId: section.id,
        sectionTitle: section.title,
        visualKind: 'model',
        modelReference: match.reference,
        rationale: 'Chosen by the teacher in the timed outline',
      });
    return section;
  });
  return applyVisualPlanToLesson(
    { ...plan, sections },
    {
      method: 'deterministic',
      summary: 'Models placed as confirmed in the outline',
      assignments,
    },
    models,
  );
}
