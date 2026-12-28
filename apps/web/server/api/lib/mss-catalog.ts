import { MssClient, mssConfig } from './mss';

type CatalogItem = { uid: string; title: string; count: number };

/**
 * The catalogue is the whole annotated-model list, read page by page from model storage: several
 * seconds per read. It changes rarely, so each server instance keeps it for FRESH_MS, refreshes it in
 * the background after that, and falls back to the last good copy (up to STALE_MS old) if storage is
 * down. A new or renamed model therefore shows within about FRESH_MS.
 */
const FRESH_MS = 5 * 60_000;
const STALE_MS = 60 * 60_000;
let cached: { items: CatalogItem[]; at: number } | undefined;
let loading: Promise<CatalogItem[]> | undefined;

export async function mssCatalog(env: Record<string, unknown>): Promise<CatalogItem[]> {
  const age = cached ? Date.now() - cached.at : Infinity;
  if (cached && age < FRESH_MS) return cached.items;
  const refresh = (loading ??= readCatalog(env)
    .then((items) => {
      cached = { items, at: Date.now() };
      return items;
    })
    .finally(() => {
      loading = undefined;
    }));
  // A copy that is old but usable answers at once; the refresh finishes in the background.
  if (cached && age < STALE_MS) {
    refresh.catch(() => undefined);
    return cached.items;
  }
  return refresh;
}

async function readCatalog(env: Record<string, unknown>): Promise<CatalogItem[]> {
  const items: CatalogItem[] = [];
  const config = mssConfig(env);
  if (!config) throw Error();
  const client = new MssClient(config);
  let cursor: string | undefined;
  const seen = new Set<string>();
  do {
    const page = await client.listModels({ limit: 100, cursor });
    for (const model of page.items) {
      const uid = model.sketchfabUids.find((id) => /^[a-zA-Z0-9_-]+$/.test(id));
      if (!uid || seen.has(uid)) continue;
      seen.add(uid);
      items.push({
        uid,
        title: model.displayName?.trim() || 'Untitled model',
        count: model.annotationCount,
      });
    }
    if (page.nextCursor && page.nextCursor === cursor) throw Error();
    cursor = page.nextCursor || undefined;
  } while (cursor);
  return items;
}
