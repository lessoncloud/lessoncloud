/**
 * 3D models kept in this browser, so opening one again doesn't download it again.
 *
 * Only for a signed-in person, under their own id, and removed when they sign out. Every time a kept
 * model is opened the server is still asked whether this person may see it. A model's file never
 * changes under its address, so a copy can't go out of date. Signed storage addresses are never saved.
 */
const PREFIX = 'lc-models:';
const SIZE = 'x-lc-size';
const CHANGED = 'lc-models-changed';
const MB = 1024 * 1024;
const MAX_MODEL = 200 * MB;
/** Remind above this, unless the person chose something else. */
export const DEFAULT_LIMIT_MB = 300;
export const LIMITS_MB = [100, 300, 500, 1024, 2048];
/** The same full cache is mentioned again only after this. */
const REMIND_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;

let owner: string | null = null;
export function setModelCacheOwner(userId: string | null) {
  owner = userId;
}

const supported = () => typeof window !== 'undefined' && typeof caches !== 'undefined';
const changed = () => window.dispatchEvent(new Event(CHANGED));

/** Our own model addresses only. The same library model inside several simulations is kept once. */
export function modelKey(url: string, origin: string): string | null {
  const address = new URL(url, origin);
  if (address.origin !== origin || !address.pathname.startsWith('/api/')) return null;
  const id = address.searchParams.get('part') ?? address.pathname.match(/\/learning\/library\/([0-9a-f-]{36})\/file$/i)?.[1];
  return id ? `${origin}/kept-models/${id}` : `${origin}${address.pathname}${address.search}`;
}
const keyOf = (url: string) => (owner && supported() ? modelKey(url, window.location.origin) : null);
/** Whether this address goes through the cache at all. */
export const isKeepable = (url: string) => keyOf(url) !== null;

/** The kept copy, once the server confirms this person may still open the model. */
export async function keptModel(url: string, signal?: AbortSignal): Promise<Blob | null> {
  const key = keyOf(url);
  if (!key) return null;
  try {
    const cache = await caches.open(PREFIX + owner);
    const found = await cache.match(key);
    if (!found) return null;
    const answer = await fetch(url, {
      method: 'HEAD', credentials: 'same-origin', redirect: 'manual', cache: 'no-store', ...(signal ? { signal } : {}),
    }).catch((error: unknown) => {
      if (signal?.aborted) throw error;
      return null;
    });
    // No answer, or trouble on the server: the person is still signed in, so their own copy opens.
    if (!answer || answer.status >= 500 || answer.ok || answer.type === 'opaqueredirect') return await found.blob();
    if ([403, 404, 410].includes(answer.status)) {
      await cache.delete(key);
      changed();
    }
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  return null;
}

/** Keeps a downloaded model. Full or blocked storage only costs the next download. */
export async function keepModel(url: string, model: Blob): Promise<void> {
  const key = keyOf(url);
  const person = owner;
  if (!key || !model.size || model.size > MAX_MODEL) return;
  try {
    // A simulation's description is served from a model address too, and that one does change.
    if ((await model.slice(0, 4).text()) !== 'glTF') return;
    const cache = await caches.open(PREFIX + person);
    await cache.put(key, new Response(model, { headers: { 'content-type': 'model/gltf-binary', [SIZE]: String(model.size) } }));
    // Signed out while it was being written.
    if (owner !== person) await caches.delete(PREFIX + person);
    changed();
  } catch {
    /* Not kept. */
  }
}

/** A model's file: the kept copy, or a download that is then kept. */
export async function openModel(
  url: string,
  options: { signal?: AbortSignal; onProgress?: (loaded: number, total: number) => void } = {},
): Promise<Blob> {
  const { signal, onProgress } = options;
  const kept = await keptModel(url, signal);
  if (kept) {
    onProgress?.(kept.size, kept.size);
    return kept;
  }
  const response = await fetch(url, { credentials: 'same-origin', ...(signal ? { signal } : {}) });
  if (!response.ok) throw new Error('The model could not be opened. Check access and try again.');
  const type = response.headers.get('content-type') ?? 'model/gltf-binary';
  const total = Number(response.headers.get('content-length')) || 0;
  let model: Blob;
  if (response.body && onProgress) {
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let loaded = 0;
    onProgress(0, total);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value as BlobPart);
      onProgress((loaded += value.byteLength), total);
    }
    model = new Blob(chunks, { type });
  } else model = await response.blob();
  void keepModel(url, model);
  return model;
}

export interface KeptModels {
  readonly bytes: number;
  readonly count: number;
}
/** Null where this browser can't keep files. */
export async function keptModels(userId: string): Promise<KeptModels | null> {
  if (!supported()) return null;
  try {
    if (!(await caches.has(PREFIX + userId))) return { bytes: 0, count: 0 };
    const cache = await caches.open(PREFIX + userId);
    const entries = await Promise.all((await cache.keys()).map((key) => cache.match(key)));
    return { bytes: entries.reduce((sum, entry) => sum + Number(entry?.headers.get(SIZE) ?? 0), 0), count: entries.length };
  } catch {
    return null;
  }
}
export async function clearKeptModels(userId: string): Promise<void> {
  await caches.delete(PREFIX + userId);
  changed();
}
/** At sign-out and sign-in: nothing stays behind for the next person on this computer. */
export async function forgetKeptModels(): Promise<void> {
  owner = null;
  if (!supported()) return;
  try {
    for (const name of await caches.keys()) if (name.startsWith(PREFIX)) await caches.delete(name);
  } catch {
    /* Storage is blocked, so nothing was kept. */
  }
}
export function onKeptModelsChange(listener: () => void) {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

const limitKey = (userId: string) => `lc-models-limit:${userId}`;
const toldKey = (userId: string) => `lc-models-told:${userId}`;
const read = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* The standard reminder stays. */ }
};
/** In MB; null is never. */
export function readLimit(userId: string): number | null {
  const saved = read(limitKey(userId));
  if (saved === 'never') return null;
  return LIMITS_MB.includes(Number(saved)) ? Number(saved) : DEFAULT_LIMIT_MB;
}
export function saveLimit(userId: string, limit: number | null) {
  write(limitKey(userId), limit === null ? 'never' : String(limit));
  write(toldKey(userId), null);
  changed();
}

/** Pure: whether to remind now, and what to remember about having done so. */
export function reminder(bytes: number, limitMb: number | null, toldAt: number | null, now: number): { remind: boolean; toldAt: number | null } {
  if (limitMb === null || bytes <= limitMb * MB) return { remind: false, toldAt: null };
  if (toldAt !== null && now - toldAt < REMIND_AGAIN_MS) return { remind: false, toldAt };
  return { remind: true, toldAt: now };
}
/** The size to mention, or null when there is nothing to say. */
export async function reminderDue(userId: string): Promise<number | null> {
  const kept = await keptModels(userId);
  if (!kept) return null;
  const result = reminder(kept.bytes, readLimit(userId), Number(read(toldKey(userId))) || null, Date.now());
  write(toldKey(userId), result.toldAt === null ? null : String(result.toldAt));
  return result.remind ? kept.bytes : null;
}
