import type { AnnotationStudioDocument } from '@lessoncloud/types';
import { apiUploadLearningFile } from './api';
export async function uploadStudioModel(model: Blob, document: AnnotationStudioDocument) {
  const value = await apiUploadLearningFile<{ model: { id: string; title: string } }>({
    intentPath: '/learning/library/upload-intent',
    completePath: '/learning/library/complete-upload',
    multipartPath: '/learning/library/upload',
    file: model,
    fileName: document.scene.title.slice(0, 100) + '.glb',
  });
  return value.model;
}

/** Ignore session bookkeeping when deciding whether teaching content actually changed. */
export function studioContentSignature(document?: AnnotationStudioDocument | null) {
  if (!document) return '';
  return JSON.stringify(document, (key, value) =>
    ['updatedAt', 'updated_at', 'guideDone', 'thumbnail'].includes(key) ? undefined : value,
  );
}
