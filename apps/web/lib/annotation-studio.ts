import { connection } from './site-connection';
import { sketchfabStudioDocument } from './sketchfab-studio-document';
import type { AnnotationStudioDocument } from '@lessoncloud/types';
import type { ApiError } from '@lessoncloud/types';
import {
  API_PUBLIC_BASE,
  ApiRequestError,
  answered,
  apiDownload,
  apiFetch,
  apiUploadLearningFile,
  refreshSession,
} from './api';
/*
 * Files downloaded from Sketchfab carry the server's signed proof, so their upload keeps the
 * Sketchfab ID and the model is listed among the platform's 3D Experiences.
 */
const sketchfabProofs = new WeakMap<Blob, string>();

export async function uploadStudioModel(
  model: Blob,
  document: { scene: { title: string } },
  onProgress?: (fraction: number) => void,
) {
  const proof = sketchfabProofs.get(model);
  const value = await apiUploadLearningFile<{ model: { id: string; title: string } }>({
    onProgress,
    ...(proof ? { extra: { sketchfabProof: proof } } : {}),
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

export type Credit = NonNullable<AnnotationStudioDocument['scene']['model_attribution']>;

/** Creative Commons pages for the licence labels Sketchfab uses. */
const LICENCE_URLS: Record<string, string> = {
  'cc attribution': 'https://creativecommons.org/licenses/by/4.0/',
  'cc attribution-sharealike': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'cc attribution-noderivs': 'https://creativecommons.org/licenses/by-nd/4.0/',
  'cc attribution-noncommercial': 'https://creativecommons.org/licenses/by-nc/4.0/',
  'cc attribution-noncommercial-sharealike': 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  'cc attribution-noncommercial-noderivs': 'https://creativecommons.org/licenses/by-nc-nd/4.0/',
  'cc0 public domain': 'https://creativecommons.org/publicdomain/zero/1.0/',
};

/*
 * Progress of each Sketchfab model on its way into the library, by model id, as the server
 * reports it: looking the model up, downloading it from Sketchfab, storing it in MSS, finishing.
 */
export type ModelStage = 'fetching' | 'receiving' | 'uploading' | 'finishing';
type Tracked = { stage: ModelStage; fraction: number; startedAt: number };
const progress = new Map<string, Tracked>();
const listeners = new Set<() => void>();
function track(uid: string, stage: ModelStage, fraction = 0) {
  const startedAt = progress.get(uid)?.startedAt ?? Date.now();
  progress.set(uid, { stage, fraction, startedAt });
  for (const listener of listeners) listener();
}
export function subscribeModelProgress(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function modelStage(uid: string): ModelStage | undefined {
  return progress.get(uid)?.stage;
}
/** 0–5 looking it up, 5–60 downloading from Sketchfab, 60–95 storing in MSS, 95–99 finishing. */
export function modelPercent(uid: string): number {
  const p = progress.get(uid);
  if (!p) return 0;
  if (p.stage === 'fetching') {
    const seconds = (Date.now() - p.startedAt) / 1000;
    return Math.round(5 * (1 - Math.exp(-seconds / 3)));
  }
  if (p.stage === 'receiving') return Math.round(5 + 55 * p.fraction);
  if (p.stage === 'uploading') return Math.round(60 + 35 * p.fraction);
  return Math.round(95 + 4 * p.fraction);
}

/**
 * Download a Sketchfab model as a GLB with its credit (name, author, licence, source). The
 * server fetches it with the teacher's own Sketchfab login; `onProgress` reports the share of
 * the file received by the browser.
 */
export async function downloadSketchfabModel(
  uid: string,
  fallbackTitle: string,
  onProgress?: (fraction: number) => void,
): Promise<{ glb: File; title: string; credit: Credit }> {
  const path = `/tools/sketchfab/models/${encodeURIComponent(uid)}`;
  // Credit and file together: neither waits for the other.
  let proof = '';
  const [{ model: info }, download] = await Promise.all([
    apiFetch<{ model: { name: string; author: string; license: string; url: string } }>(path),
    apiDownload(`${path}/download`, onProgress, (headers) => {
      proof = headers.get('x-sketchfab-proof') ?? '';
    }),
  ]);
  const glb = new File([download], `${(info.name || fallbackTitle).slice(0, 100)}.glb`, {
    type: 'model/gltf-binary',
  });
  if (proof) sketchfabProofs.set(glb, proof);
  const title = (info.name || fallbackTitle).slice(0, 100);
  const credit: Credit = {
    modelName: info.name || fallbackTitle,
    authorName: info.author,
    authorUrl: info.url,
    licenseLabel: info.license,
    licenseUrl: LICENCE_URLS[info.license.trim().toLowerCase()] ?? null,
    sourceUrl: info.url,
  };
  return { glb, title, credit };
}

/**
 * Save a Sketchfab model to the private library on the server, as the 3D Playground does: the
 * server reuses MSS's copy if it has one, otherwise downloads the model from Sketchfab and stores
 * it in MSS itself. The browser never carries the file; it only follows the streamed progress.
 * Then stores the studio document with the model's credit. Returns the library model's id.
 */
export async function saveSketchfabModel(uid: string, fallbackTitle: string) {
  try {
    return await importSketchfabModel(uid, fallbackTitle);
  } catch (error) {
    // Interrupted on the way: once LessonCloud answers again, try once more. A copy that was stored
    // after all is reused, so nothing is saved twice.
    if (!(error instanceof ApiRequestError) || error.code !== 'UNREACHABLE') throw error;
    track(uid, 'fetching');
    void connection.check();
    if (!(await connection.restored(RETRY_WITHIN_MS))) {
      progress.delete(uid);
      throw error;
    }
    return importSketchfabModel(uid, fallbackTitle);
  }
}
const RETRY_WITHIN_MS = 90_000;

async function importSketchfabModel(uid: string, fallbackTitle: string) {
  track(uid, 'fetching');
  try {
    const path = `${API_PUBLIC_BASE}/tools/sketchfab/models/${encodeURIComponent(uid)}/import`;
    const request = () =>
      answered(fetch(path, {
        method: 'POST',
        headers: { accept: 'application/x-ndjson' },
        credentials: 'include',
        cache: 'no-store',
      }));
    let response = await request();
    if (response.status === 401 && (await refreshSession())) response = await request();
    if (!response.ok || !response.body) {
      // No JSON with a 502 to 504 is the host's own page: the app behind it is restarting.
      const body = (await response
        .json()
        .catch(() => (response.status >= 502 ? { code: 'UNREACHABLE' } : {}))) as Partial<ApiError>;
      throw new ApiRequestError(response.status, body, 'The model couldn’t be saved. Try again in a moment.');
    }
    type Line =
      | { stage: ModelStage; fraction: number }
      | { status: number; result: { model?: ImportedModel; error?: string; code?: string } };
    let outcome: Extract<Line, { status: number }> | undefined;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffered = '';
    while (!outcome) {
      const { done, value } = await answered(reader.read());
      if (done) break;
      buffered += value;
      let end: number;
      while ((end = buffered.indexOf('\n')) >= 0) {
        const line = JSON.parse(buffered.slice(0, end)) as Line;
        buffered = buffered.slice(end + 1);
        if ('status' in line) outcome = line;
        else track(uid, line.stage, line.fraction);
      }
    }
    if (!outcome) throw new ApiRequestError(0, { code: 'UNREACHABLE' }, 'The connection closed before the model was saved.');
    const model = outcome.result.model;
    if (outcome.status >= 400 || !model)
      throw new ApiRequestError(
        outcome.status,
        { message: outcome.result.error, code: outcome.result.code } as Partial<ApiError>,
        'The model couldn’t be saved. Try again in a moment.',
      );
    track(uid, 'finishing', 1);
    const source = model.metadata?.provenance;
    const title = (model.title || fallbackTitle).slice(0, 100);
    const license = source?.license ?? '';
    // Imports can resolve to an existing library copy. Only seed an empty studio.
    const studioPath = `/learning/library/${model.id}/studio`;
    await apiFetch(studioPath, {
      method: 'PUT',
      body: {
        initializeOnly: true,
        revision: 0,
        shared: false,
        document: sketchfabStudioDocument(title, {
          modelName: title,
          authorName: source?.author ?? '',
          authorUrl: source?.url ?? `https://sketchfab.com/3d-models/${uid}`,
          licenseLabel: license,
          licenseUrl: LICENCE_URLS[license.trim().toLowerCase()] ?? null,
          sourceUrl: source?.url ?? `https://sketchfab.com/3d-models/${uid}`,
        }),
      },
    });
    return model.id;
  } finally {
    progress.delete(uid);
  }
}
type ImportedModel = {
  id: string;
  title: string;
  metadata?: { provenance?: { author?: string; license?: string; url?: string } };
};
