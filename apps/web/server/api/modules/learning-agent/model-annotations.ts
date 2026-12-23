import { randomUUID } from 'node:crypto';
import { annotationStudioDocumentSchema, type AnnotationStudioDocument } from '@lessoncloud/types';
import { MssClient, MssError, type Pin } from '../../lib/mss';
import { ValidationError, ConflictError } from '../../lib/errors';

// Only hotspot content is shared. Quizzes, teacher questions and attribution stay local.
export async function sharedDocument(
  client: MssClient,
  modelId: string,
  sceneId: string,
  title: string,
) {
  const remote = await client.annotations(modelId);
  const now = remote.createdAt ?? new Date().toISOString();
  const language = remote.sourceLanguage ?? 'en';
  const translations = remote.annotations.flatMap((a) =>
    Object.entries(a.translations).map(([code, t]) => ({
      id: randomUUID(),
      annotation_id: a.id,
      language_code: code,
      title: t.title,
      body: t.body,
      created_at: a.createdAt ?? now,
      updated_at: t.updatedAt ?? now,
    })),
  );
  const doc = annotationStudioDocumentSchema.safeParse({
    id: sceneId,
    scene: {
      id: sceneId,
      title,
      description: null,
      model_url: '',
      model_format: 'glb',
      model_original_name: null,
      category: null,
      subcategory: null,
      default_language: language,
      supported_languages: [...new Set([language, ...translations.map((t) => t.language_code)])],
      created_at: now,
      updated_at: now,
    },
    annotations: remote.annotations.map((a) => ({
      ...a.extra,
      id: a.id,
      scene_id: sceneId,
      label: a.label,
      position: a.position,
      normal: a.normal,
      order_index: a.orderIndex,
      created_at: a.createdAt ?? now,
    })),
    translations,
    quiz: null,
    quizQuestions: [],
    thumbnail: null,
    updatedAt: now,
  });
  if (!doc.success)
    throw new ValidationError(
      'This shared annotation set exceeds the studio limits. Your private version is unchanged.',
    );
  return { revision: remote.version, document: doc.data, shared: true };
}

export async function saveShared(
  client: MssClient,
  modelId: string,
  baseVersion: number,
  doc: AnnotationStudioDocument,
) {
  const annotations: Pin[] = doc.annotations.map(
    ({ id, label, order_index, position, normal, scene_id: _scene, created_at, ...extra }) => ({
      id,
      label,
      orderIndex: order_index,
      position,
      normal,
      createdAt: created_at,
      extra,
      translations: Object.fromEntries(
        doc.translations
          .filter((t) => t.annotation_id === id)
          .map((t) => [t.language_code, { title: t.title, body: t.body }]),
      ),
    }),
  );
  const body = {
    baseVersion,
    sourceLanguage: doc.scene.default_language,
    reason: 'edit' as const,
    annotations,
  };
  if (
    !/^[a-z]{2,3}$/.test(body.sourceLanguage) ||
    annotations.some(
      (a) =>
        [...a.label].length > 200 ||
        Object.entries(a.translations).some(
          ([code, t]) =>
            !/^[a-z]{2,3}$/.test(code) || [...t.title].length > 500 || [...t.body].length > 5000,
        ),
    ) ||
    Buffer.byteLength(JSON.stringify(body)) > 4 * 1024 * 1024
  )
    throw new ValidationError(
      'Use two or three lowercase letters for languages and at most 200 characters per label, 500 per title and 5,000 per note.',
    );
  try {
    return (await client.saveAnnotations(modelId, body)).version;
  } catch (e) {
    if (e instanceof MssError && e.status === 409 && e.code === 'VERSION_CONFLICT')
      throw new ConflictError(
        'Shared annotations changed. Reload and reapply your edits.',
        e.code,
        { currentVersion: e.details.currentVersion },
      );
    throw e;
  }
}
