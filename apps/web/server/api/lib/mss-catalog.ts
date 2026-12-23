import { MssClient, mssConfig } from './mss';

export async function mssCatalog(env: Record<string, unknown>) {
  const items: { uid: string; title: string; count: number }[] = [];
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
