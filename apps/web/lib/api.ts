/** Web API client using same-origin `/api/v1` calls with httpOnly session cookies. */
import { campaignHeaders, rememberReceipt } from './campaign';
import { connectionMessage, statusMessage, wasCancelled } from './connection';
import { connection } from './site-connection';
import type { ApiError } from '@lessoncloud/types';

export const API_PUBLIC_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? '/api/v1';

/** An API failure carrying the stable `code` the UI branches on. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId: string | undefined;

  constructor(status: number, body: Partial<ApiError>, fallback: string) {
    super(body.message ?? fallback);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = body.code ?? 'UNKNOWN';
    this.details = body.details;
    this.requestId = body.requestId;
  }
}

interface RequestOptions {
  readonly signal?: AbortSignal;
  readonly method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  readonly body?: unknown;
  readonly accept?: string;
  /** Absolute URL used by server components; defaults to the proxied browser path. */
  readonly baseUrl?: string;
  readonly cookieHeader?: string;
  readonly suppressErrorLog?: boolean;
  /** Internal: prevents an infinite refresh→retry→refresh loop. */
  readonly skipRefresh?: boolean;
}

/** Fired when a request was refused because maintenance mode is on, so the page can say so. */
export const MAINTENANCE_STARTED = 'lessoncloud:maintenance';
function noteMaintenance(body: Partial<ApiError>) {
  if (typeof window === 'undefined' || body.code !== 'MAINTENANCE') return;
  const expectedEnd = (body.details as { expectedEnd?: string | null } | undefined)?.expectedEnd ?? null;
  window.dispatchEvent(new CustomEvent(MAINTENANCE_STARTED, { detail: { message: body.message ?? '', expectedEnd } }));
}

/** Waits for the network. No answer becomes words a person can use; a cancelled request stays as it is. */
export async function answered<T>(waiting: Promise<T>): Promise<T> {
  try {
    return await waiting;
  } catch (error) {
    if (typeof window === 'undefined' || wasCancelled(error)) throw error;
    void connection.check();
    throw new ApiRequestError(0, { code: 'UNREACHABLE' }, connectionMessage());
  }
}

async function parse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;

  const text = await answered(response.text());
  let payload: unknown;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      // A page from the host instead of an answer: the app behind it is restarting.
      if (typeof window !== 'undefined' && response.status >= 502) void connection.check();
      throw new ApiRequestError(response.status, {}, statusMessage(response.ok ? 500 : response.status));
    }
  }

  if (!response.ok) {
    const body = (payload ?? {}) as Partial<ApiError>;
    noteMaintenance(body);
    throw new ApiRequestError(response.status, body, statusMessage(response.status));
  }

  return payload as T;
}

/**
 * Exchange the rotating refresh cookie for a fresh access cookie (FR-2.3).
 *
 * The access token lives ≤15 minutes by mandate, so *something* has to perform this exchange or
 * every session would end fifteen minutes after sign-in. It is client-only by design: only a
 * browser can persist the rotated httpOnly cookie that comes back.
 *
 * Single-flight: several queries can 401 together on a cold load, and they must share one
 * exchange. Multiple concurrent rotations of the same token would trip the server's reuse
 * detection (§3.7) and revoke the whole session family.
 */
let refreshInFlight: Promise<boolean> | null = null;
let lastRemoteRefreshAt = 0;
let refreshChannel: BroadcastChannel | null = null;

function getRefreshChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!refreshChannel) {
    refreshChannel = new BroadcastChannel('lessoncloud-auth-refresh');
    refreshChannel.onmessage = (event: MessageEvent<{ type?: string; at?: number }>) => {
      if (event.data?.type === 'refreshed' && typeof event.data.at === 'number') {
        lastRemoteRefreshAt = Math.max(lastRemoteRefreshAt, event.data.at);
      }
    };
  }
  return refreshChannel;
}

async function performSingleRefresh(): Promise<boolean> {
  // If another tab just rotated the refresh cookie, check whether the new access
  // cookie already works instead of replaying the old refresh token and tripping
  // server-side reuse detection (§3.7).
  if (Date.now() - lastRemoteRefreshAt < 10_000) {
    try {
      const probe = await fetch(`${API_PUBLIC_BASE}/auth/me`, {
        method: 'GET',
        credentials: 'include',
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
      if (probe.ok) return true;
    } catch {
      // Fall through to normal refresh.
    }
  }

  try {
    const response = await fetch(`${API_PUBLIC_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (response.ok) {
      getRefreshChannel()?.postMessage({ type: 'refreshed', at: Date.now() });
      return true;
    }
    if (response.status < 500) return false;
    noteMaintenance((await response.json()) as Partial<ApiError>);
  } catch {
    // No answer at all: the same as a server that can't answer.
  }
  // Not being able to ask is not the same as being signed out: say so, and keep the person here.
  throw new ApiRequestError(
    503,
    { code: 'SESSION_CHECK_UNAVAILABLE' },
    'LessonCloud can’t be reached right now. Your saved work is safe. Try again in a few minutes.',
  );
}

/** True when renewed, false when the session is over. Rejects with a 503 when that can't be checked. */
export function refreshSession(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  getRefreshChannel();
  if (refreshInFlight) return refreshInFlight;

  const run = async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return (await navigator.locks.request(
        'lessoncloud-auth-refresh',
        performSingleRefresh,
      )) as boolean;
    }
    return performSingleRefresh();
  };

  const pending = run().finally(() => {
    // Cleared in a microtask so concurrent callers awaiting this promise all observe the result.
    void Promise.resolve().then(() => {
      refreshInFlight = null;
    });
  });
  refreshInFlight = pending;

  return pending;
}

/** Paths where a 401 is the answer rather than a cue to refresh. */
const NO_REFRESH_PATHS = [
  '/auth/refresh',
  '/auth/login',
  '/auth/register',
  '/auth/invite',
  '/auth/email-code',
  '/auth/password/reset',
];

/**
 * Calls the API. `credentials: 'include'` is what makes cookie auth work from the browser;
 * from a server component the cookie header is forwarded explicitly instead.
 *
 * On 401 the call is retried once behind a silent refresh, so an expired access token is a
 * non-event: the user keeps working and only a genuinely dead session reaches the sign-in screen.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options);

  const canRefresh =
    response.status === 401 &&
    !options.skipRefresh &&
    !options.cookieHeader &&
    typeof window !== 'undefined' &&
    !NO_REFRESH_PATHS.some((prefix) => path.startsWith(prefix));

  const result =
    canRefresh && (await refreshSession())
      ? await parse<T>(await send(path, options))
      : await parse<T>(response);
  if (response.ok && path.startsWith('/auth/')) rememberReceipt(response);
  noteCreditChange(path, options.method ?? 'GET', result);
  return result;
}

/** Fired when a request may have changed the credit balance, so every balance on screen refreshes. */
export const CREDITS_CHANGED = 'lessoncloud:credits-changed';
const settledTasks = new Set<string>();
function noteCreditChange(path: string, method: string, result: unknown) {
  if (typeof window === 'undefined') return;
  let changed = false;
  if (method !== 'GET') changed = /^\/(learning|auth\/credits)\//.test(path);
  else if (path.startsWith('/learning/tasks/')) {
    // Background AI work is charged as it runs and refunded if it fails: refresh once it settles.
    const task = (result as { task?: { id?: string; status?: string } } | null)?.task;
    if (task?.id && ['completed', 'failed', 'expired'].includes(task.status ?? '') && !settledTasks.has(task.id)) {
      settledTasks.add(task.id);
      changed = true;
    }
  }
  if (changed) window.dispatchEvent(new Event(CREDITS_CHANGED));
}

/**
 * A request whose answer arrives as one JSON object per line: progress first, then a last line
 * `{ status, result }`. Returns that result, or throws it as an error like `apiFetch` does.
 */
export async function apiStream<T, Event>(path: string, body: unknown, onEvent: (event: Event) => void): Promise<T> {
  const options: RequestOptions = { method: 'POST', body, accept: 'application/x-ndjson' };
  let response = await send(path, options);
  if (response.status === 401 && (await refreshSession())) response = await send(path, options);
  if (!response.ok || !response.body) return parse<T>(response);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  for (;;) {
    const { done, value } = await answered(reader.read());
    if (done) break;
    buffered += value;
    let end: number;
    while ((end = buffered.indexOf('\n')) >= 0) {
      const line = JSON.parse(buffered.slice(0, end)) as { status?: number; result?: unknown };
      buffered = buffered.slice(end + 1);
      if (line.status === undefined) onEvent(line as Event);
      else if (line.status < 400) {
        noteCreditChange(path, 'POST', line.result);
        return line.result as T;
      } else throw new ApiRequestError(line.status, line.result as Partial<ApiError>, statusMessage(line.status));
    }
  }
  throw new ApiRequestError(502, {}, 'The connection closed before the work was finished. Try again.');
}

/** Issues one request; kept separate so `apiFetch` can retry it verbatim after a refresh. */
async function send(path: string, options: RequestOptions): Promise<Response> {
  const base = options.baseUrl ?? API_PUBLIC_BASE;
  const url = path.startsWith('http') ? path : `${base}${path}`;

  return answered(fetch(url, {
    method: options.method ?? 'GET',
    signal: options.signal,
    headers: {
      ...(options.baseUrl ? {} : campaignHeaders(path, options.method)),
      accept: options.accept ?? 'application/json',
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(options.cookieHeader ? { cookie: options.cookieHeader } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    cache: 'no-store',
    ...(options.cookieHeader ? {} : { credentials: 'include' as RequestCredentials }),
  }));
}

/** Download a binary through the same cookie refresh and error handling as JSON requests. */
export async function apiDownload(
  path: string,
  onProgress?: (fraction: number) => void,
  onHeaders?: (headers: Headers) => void,
): Promise<Blob> {
  let response = await send(path, {});
  if (response.status === 401 && typeof window !== 'undefined' && (await refreshSession())) {
    response = await send(path, {});
  }
  if (!response.ok) return parse<never>(response);
  onHeaders?.(response.headers);
  const total = Number(response.headers.get('content-length'));
  if (!onProgress || !response.body || !total) return answered(response.blob());
  // Read the body piece by piece so the caller can show how much has arrived.
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  const reader = response.body.getReader();
  for (;;) {
    const next = await answered(reader.read());
    if (next.done) break;
    chunks.push(next.value);
    loaded += next.value.byteLength;
    onProgress(Math.min(1, loaded / total));
  }
  return new Blob(chunks as BlobPart[], {
    type: response.headers.get('content-type') ?? undefined,
  });
}

async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function putPresignedFile(
  url: string,
  headers: Record<string, string>,
  file: Blob,
  onProgress?: (percent: number) => void,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress)
        onProgress(Math.round((event.loaded / event.total) * 90));
    };
    request.onerror = () =>
      reject(new ApiRequestError(0, {}, 'The upload was interrupted. Check your connection and try again.'));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else
        reject(
          new ApiRequestError(request.status, {}, 'The file couldn’t be uploaded. Try again in a moment.'),
        );
    };
    request.send(file);
  });
}

/**
 * Upload a private learning model or source document directly to S3 when configured,
 * falling back to multipart upload when running against local disk storage.
 */
type ModelPart = { partNumber: number; url: string; headers: Record<string, string> };
async function uploadModelParts<T>(
  sourceId: string,
  parts: ModelPart[],
  partSize: number,
  file: Blob,
  onProgress?: (fraction: number) => void,
) {
  const endpoint = '/learning/library/' + encodeURIComponent(sourceId);
  for (const descriptor of parts) {
    const { partNumber } = descriptor;
    const start = (partNumber - 1) * partSize;
    const slice = file.slice(start, start + partSize);
    for (let attempt = 0; attempt < 2; attempt++) {
      const part = attempt
        ? await apiFetch<ModelPart>(endpoint + '/part', { method: 'POST', body: { partNumber } })
        : descriptor;
      const headers = new Headers(part.headers);
      headers.delete('content-length');
      const response = await fetch(part.url, {
        method: 'PUT',
        headers,
        body: slice,
        // A stalled part is retried once rather than left hanging.
        signal: AbortSignal.timeout(120_000),
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      }).catch(() => null);
      if (response?.ok) break;
      if (attempt) throw new Error('Model upload failed. Please retry.');
    }
    onProgress?.(Math.min(1, (start + slice.size) / file.size));
  }
  for (let i = 0; ; i++) {
    try {
      return await apiFetch<T>(endpoint + '/finish', { method: 'POST' });
    } catch (e) {
      // Each finish call checks for up to a minute; keep asking for about four minutes in all.
      if (!(e instanceof ApiRequestError) || e.code !== 'MSS_VERIFYING' || i >= 3) throw e;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

export async function apiUploadLearningFile<T>(options: {
  intentPath: string;
  completePath: string;
  multipartPath: string;
  file: Blob;
  fileName: string;
  mime?: string;
  /** Share of the file sent so far, 0 to 1. */
  onProgress?: (fraction: number) => void;
  /** Extra fields for the upload request, e.g. a Sketchfab download proof. */
  extra?: Record<string, string>;
}): Promise<T> {
  const sha256 = await sha256Hex(options.file);
  const intent = await apiFetch<{
    backend?: 'mss';
    result?: T;
    parts?: ModelPart[];
    partSize?: number;
    directUpload: boolean;
    sourceId?: string;
    uploadUrl?: string;
    headers?: Record<string, string>;
  }>(options.intentPath, {
    method: 'POST',
    body: {
      fileName: options.fileName,
      sizeBytes: options.file.size,
      sha256,
      ...(options.mime ? { mime: options.mime } : {}),
      ...options.extra,
    },
  });

  if (intent.backend === 'mss') {
    if (intent.result) return intent.result;
    if (!intent.sourceId || !intent.parts?.length || !intent.partSize)
      throw new Error('Missing model upload details');
    return uploadModelParts<T>(
      intent.sourceId,
      intent.parts,
      intent.partSize,
      options.file,
      options.onProgress,
    );
  }
  if (!intent.directUpload) {
    const form = new FormData();
    form.append('file', options.file, options.fileName);
    const upload = () =>
      answered(fetch(`${API_PUBLIC_BASE}${options.multipartPath}`, { method: 'POST', credentials: 'include', body: form }));
    let response = await upload();
    if (response.status === 401 && typeof window !== 'undefined' && (await refreshSession())) response = await upload();
    return parse<T>(response);
  }

  if (!intent.sourceId || !intent.uploadUrl || !intent.headers) {
    throw new ApiRequestError(500, {}, 'Upload could not be started');
  }
  await putPresignedFile(intent.uploadUrl, intent.headers, options.file, (percent) =>
    options.onProgress?.(percent / 90),
  );
  return apiFetch<T>(options.completePath, {
    method: 'POST',
    body: {
      sourceId: intent.sourceId,
      fileName: options.fileName,
      sizeBytes: options.file.size,
      sha256,
      ...(options.mime ? { mime: options.mime } : {}),
    },
  });
}
