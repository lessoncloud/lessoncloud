import { isKeepable, keepModel, keptModel } from './model-browser-cache';

const MiB = 1024 * 1024;

type Entry = {
  controller: AbortController;
  request: Promise<Blob>;
  size?: number;
  speculative: boolean;
  received: number;
  listeners: Set<(bytes: number) => void>;
};

/**
 * One open lesson owns the bytes. What stays in the browser after that, and for whom, is decided in
 * model-browser-cache.ts. Never persist signed URLs.
 */
export class LessonModelCache {
  private generation = 0;
  private entries = new Map<string, Entry>();
  constructor(
    private readonly budget = 64 * MiB,
    private readonly idleMs = 45_000,
  ) {}

  read(url: string, speculative = false) {
    const found = this.entries.get(url);
    if (found) {
      if (!speculative) found.speculative = false;
      this.entries.delete(url);
      this.entries.set(url, found);
      return found.request;
    }
    const controller = new AbortController();
    const entry: Entry = {
      controller,
      speculative,
      received: 0,
      listeners: new Set(),
      request: this.download(url, controller, (bytes) => {
        entry.received = bytes;
        for (const notify of entry.listeners) notify(bytes);
      })
        .then((blob) => {
          if (this.entries.get(url) === entry) {
            entry.size = blob.size;
            let total = 0,
              count = 0;
            for (const [key, value] of [...this.entries].reverse()) {
              if (value.size === undefined) continue;
              total += value.size;
              if (++count > 3 || total > this.budget) this.entries.delete(key);
            }
          }
          return blob;
        })
        .catch((error) => {
          if (this.entries.get(url) === entry) this.entries.delete(url);
          throw error;
        }),
    };
    this.entries.set(url, entry);
    return entry.request;
  }

  async watch(url: string, signal: AbortSignal, notify: (bytes: number) => void) {
    const request = this.read(url);
    const entry = this.entries.get(url)!;
    notify(entry.received);
    entry.listeners.add(notify);
    const stop = () => entry.listeners.delete(notify);
    signal.addEventListener('abort', stop, { once: true });
    try {
      return await request;
    } finally {
      stop();
      signal.removeEventListener('abort', stop);
    }
  }

  warm(current?: string, next?: string) {
    const generation = ++this.generation;
    for (const [url, entry] of this.entries) {
      if (entry.speculative && entry.size === undefined && url !== current && url !== next)
        this.discard(url);
    }
    const ready = current ? this.read(current) : Promise.resolve();
    // Never compete with the visible model for bandwidth.
    if (next && next !== current) {
      const start = () => {
        if (this.generation === generation) this.read(next, true).catch(() => {});
      };
      if (current) void ready.then(start, () => {});
      else start();
    } else void ready.catch(() => {});
  }

  discard(url: string) {
    this.entries.get(url)?.controller.abort();
    this.entries.delete(url);
  }
  clear() {
    this.generation++;
    for (const key of this.entries.keys()) this.discard(key);
  }

  private async download(
    url: string,
    controller: AbortController,
    report: (bytes: number) => void,
  ) {
    const expire = () => controller.abort(new Error('Model download stalled. Try again.'));
    let timeout = setTimeout(expire, this.idleMs);
    try {
      const kept = isKeepable(url) ? await keptModel(url, controller.signal) : null;
      if (kept) return kept;
      const response = await fetch(url, { credentials: 'same-origin', signal: controller.signal });
      if (!response.ok)
        throw new Error('The model could not be opened. Check access and try again.');
      if (!response.body) return response.blob();
      const reader = response.body.getReader();
      const chunks: BlobPart[] = [];
      let bytes = 0,
        lastReport = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 200 * MiB) {
          void reader.cancel();
          throw new Error('Models must be 200 MB or smaller.');
        }
        chunks.push(value as BlobPart);
        if (Date.now() - lastReport >= 200) {
          report(bytes);
          lastReport = Date.now();
        }
        clearTimeout(timeout);
        timeout = setTimeout(expire, this.idleMs);
      }
      const model = new Blob(chunks, {
        type: response.headers.get('Content-Type') ?? 'model/gltf-binary',
      });
      void keepModel(url, model);
      return model;
    } catch (error) {
      throw controller.signal.aborted ? controller.signal.reason : error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
