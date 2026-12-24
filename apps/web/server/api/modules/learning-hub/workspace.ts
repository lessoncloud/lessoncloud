/** What Leo may see of a workspace for one job: excerpts of the chosen sources, models, folders. */
import { withTenant } from '@lessoncloud/db';
import { modelAllowsAi, type AuthPrincipal } from '@lessoncloud/types';

interface Passage {
  id: string;
  page: number;
  text: string;
}
const EXCERPT_BUDGET = 36_000;

/** Unicode-aware, so Hindi and Odia questions match Hindi and Odia sources. */
const terms = (text: string) =>
  new Set(
    text
      .normalize('NFKC')
      .toLocaleLowerCase()
      .match(/[\p{L}\p{M}\p{N}]{3,}/gu) ?? [],
  );

export function sourceExcerpts(
  sources: { id: string; title: string; passages: unknown }[],
  query: string,
) {
  const wanted = [...terms(query)];
  const share = Math.min(10_000, Math.floor(EXCERPT_BUDGET / Math.max(1, sources.length)));
  return sources.map((source) => {
    let left = share;
    const passages = (Array.isArray(source.passages) ? (source.passages as Passage[]) : [])
      .map((passage, index) => {
        const words = terms(passage.text);
        return {
          passage,
          index,
          score: wanted.filter((word) => words.has(word)).length,
        };
      })
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, 4)
      .flatMap(({ passage }) => {
        if (left < 100) return [];
        const text = passage.text.slice(0, left);
        left -= text.length;
        return [{ id: passage.id, page: passage.page, text }];
      });
    return { id: source.id, title: source.title, passages };
  });
}

export async function leoWorkspace(
  p: AuthPrincipal,
  options: {
    sourceIds: string[];
    query: string;
    modelId?: string;
    library?: boolean;
  },
) {
  return withTenant(p.tenantId, async (db) => {
    const [sources, model, models, folders] = await Promise.all([
      options.sourceIds.length
        ? db.learningSource.findMany({
            where: {
              id: { in: options.sourceIds },
              ownerId: p.userId,
              status: 'ready',
            },
            select: { id: true, title: true, passages: true },
          })
        : [],
      options.modelId
        ? db.learningSource.findFirst({
            where: {
              id: options.modelId,
              ownerId: p.userId,
              mime: 'model/gltf-binary',
              status: 'ready',
            },
            select: { id: true, title: true, metadata: true },
          })
        : null,
      options.library
        ? db.learningSource.findMany({
            where: {
              ownerId: p.userId,
              mime: 'model/gltf-binary',
              status: 'ready',
            },
            select: { id: true, title: true, metadata: true },
            orderBy: { createdAt: 'desc' },
            take: 50,
          })
        : [],
      options.library
        ? db.learningFolder.findMany({
            where: { ownerId: p.userId },
            select: { id: true, title: true, parentId: true, scope: true },
            take: 100,
          })
        : [],
    ]);
    return {
      sources: sourceExcerpts(sources, options.query),
      model,
      models: models
        .filter((item) => modelAllowsAi(item.metadata))
        .slice(0, 24)
        .map((item) => ({
          reference: `private:${item.id}`,
          title: item.title,
        })),
      folders,
    };
  });
}
