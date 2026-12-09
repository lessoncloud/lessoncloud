import type { AnnotationStudioDocument } from '@void-space/types';
import { API_PUBLIC_BASE } from './api';
export async function uploadStudioModel(model: Blob, document: AnnotationStudioDocument) {
  const form = new FormData();
  form.append('file', model, document.scene.title.slice(0, 100) + '.glb');
  const res = await fetch(`${API_PUBLIC_BASE}/learning/library/upload`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  const value = await res.json();
  if (!res.ok) throw Error(value.message ?? 'The model could not be saved.');
  return value.model as { id: string; title: string };
}

/** Ignore session bookkeeping when deciding whether teaching content actually changed. */
export function studioContentSignature(document?: AnnotationStudioDocument | null) {
  if (!document) return '';
  return JSON.stringify(document, (key, value) =>
    ['updatedAt', 'updated_at', 'guideDone', 'thumbnail'].includes(key) ? undefined : value,
  );
}
