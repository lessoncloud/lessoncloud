import { z } from 'zod';
const uuid = z.string().uuid();
const text = z.string().max(20000).nullable();
const point = z.object({
  x: z.number().finite().min(-10000).max(10000),
  y: z.number().finite().min(-10000).max(10000),
  z: z.number().finite().min(-10000).max(10000),
});
const date = z.string().datetime({ offset: true });
const language = z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/);
const webUrl = z
  .string()
  .url()
  .max(2000)
  .regex(/^https?:\/\//i);
const attribution = z.object({
  modelName: z.string().max(500),
  authorName: z.string().max(500),
  authorUrl: webUrl,
  licenseLabel: z.string().max(500),
  licenseUrl: webUrl.nullable(),
  sourceUrl: webUrl,
});
/** Portable studio state. Model bytes stay in authorized model storage, never in the lesson JSON. */
export const annotationStudioDocumentSchema = z
  .object({
    id: uuid,
    author_name: z.string().max(500).nullable().optional(),
    scene: z.object({
      id: uuid,
      title: z.string().min(1).max(500),
      description: text,
      model_url: z.string().max(500),
      model_format: z.literal('glb'),
      model_original_name: text,
      model_source: z.enum(['upload', 'library', 'sketchfab']).nullable().optional(),
      model_attribution: attribution.nullable().optional(),
      owner_id: z.null().default(null),
      org_id: z.null().default(null),
      ar_usdz_url: z.null().default(null),
      thumbnail_url: z.null().default(null),
      is_published: z.literal(false).default(false),
      publish_slug: z.null().default(null),
      category: text,
      subcategory: text,
      default_language: language,
      supported_languages: z.array(language).min(1).max(64),
      created_at: date,
      updated_at: date,
      approval_status: z.literal('draft').default('draft'),
      approval_requested_at: z.null().default(null),
      approval_decided_at: z.null().default(null),
      approval_decided_by: z.null().default(null),
      approval_note: z.null().default(null),
      animations: z
        .array(
          z.object({
            name: z.string().max(500),
            duration: z.number().finite().min(0),
            index: z.number().int().min(0),
          }),
        )
        .max(100)
        .optional(),
      viewer_mode: z.enum(['cinematic', 'guided', 'free', 'present']).optional(),
      default_animation_index: z.number().int().min(-1).max(99).optional(),
      animation_names: z.record(z.string().max(500)).optional(),
      autoplay_animation: z.boolean().optional(),
      idle_rotate_seconds: z.number().finite().min(0).max(3600).optional(),
      default_view_azimuth_deg: z.number().finite().nullable().optional(),
      default_view_polar_deg: z.number().finite().nullable().optional(),
      light_position: point.nullable().optional(),
      light_intensity: z.number().min(0).max(100).nullable().optional(),
      ambient_intensity: z.number().min(0).max(100).nullable().optional(),
    }),
    annotations: z
      .array(
        z.object({
          id: uuid,
          scene_id: uuid,
          label: z.string().max(1000),
          color: z
            .string()
            .regex(/^#[0-9a-fA-F]{6}$/)
            .optional(),
          position: point,
          mesh_local_position: point.nullable().optional(),
          normal: point,
          order_index: z.number().int().min(0),
          created_at: date,
          mesh_uuid: z.string().max(500).nullable().optional(),
          mesh_path: z.array(z.string().max(500)).max(100).nullable().optional(),
          pin_mode: z.enum(['world', 'mesh']).optional(),
          trigger_animation_index: z.number().int().min(-1).max(99).optional(),
          loop_animation: z.boolean().optional(),
          visual_effect: z.enum(['pulse', 'isolate', 'xray', 'explode', 'none']).optional(),
        }),
      )
      .max(100),
    translations: z
      .array(
        z.object({
          id: uuid,
          annotation_id: uuid,
          language_code: language,
          title: z.string().max(20000),
          body: z.string().max(100000),
          /** "Ask the class": a question the teacher poses at this hotspot to get students talking. */
          ask: z.string().max(1000).optional(),
          created_at: date,
          updated_at: date,
        }),
      )
      .max(400),
    quiz: z
      .object({
        id: uuid,
        scene_id: uuid,
        title: z.string().max(500),
        created_at: date,
        updated_at: date,
      })
      .nullable(),
    quizQuestions: z
      .array(
        z.object({
          id: uuid,
          quiz_id: uuid,
          annotation_id: uuid,
          question_type: z.enum(['identify', 'locate']),
          distractor_ids: z.array(uuid).max(10),
          order_index: z.number().int().min(0),
          source: z.enum(['manual', 'ai']),
          created_at: date,
        }),
      )
      .max(100),
    thumbnail: z
      .string()
      .max(800000)
      .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/)
      .nullable(),
    updatedAt: date,
    guideDone: z.array(z.string().max(100)).max(30).optional(),
  })
  .superRefine((doc, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (doc.id !== doc.scene.id || (doc.quiz && doc.quiz.scene_id !== doc.id))
      fail('Studio scene identifiers do not match.');
    const ids = new Set(doc.annotations.map((a) => a.id));
    if (ids.size !== doc.annotations.length) fail('Annotation identifiers must be unique.');
    if (doc.annotations.some((a) => a.scene_id !== doc.id))
      fail('Annotations must belong to this scene.');
    if (doc.translations.some((t) => !ids.has(t.annotation_id)))
      fail('Translation references an unknown annotation.');
    if (
      doc.quizQuestions.some(
        (q) =>
          !doc.quiz ||
          q.quiz_id !== doc.quiz.id ||
          !ids.has(q.annotation_id) ||
          q.distractor_ids.some((id) => !ids.has(id) || id === q.annotation_id),
      )
    )
      fail('Quiz references an unknown annotation or quiz.');
    if (JSON.stringify(doc).length > 2 * 1024 * 1024) fail('Studio document exceeds 2 MB.');
  });
export type AnnotationStudioDocument = z.infer<typeof annotationStudioDocumentSchema>;
