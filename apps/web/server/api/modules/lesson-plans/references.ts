/** The sources a lesson shows: textbook and web pages kept from writing, and its 3D models with their credits. */
import { withTenant } from '@lessoncloud/db';
import type { AuthPrincipal, LessonPlan, LessonReference } from '@lessoncloud/types';

type Credit = { url?: unknown; author?: unknown; license?: unknown };
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : undefined);
const link = (value: unknown) =>
  typeof value === 'string' && value.length <= 1000 && /^https:\/\//.test(value) && URL.canParse(value) ? value : undefined;

const modelReference = (title: string, credit: Credit): LessonReference => {
  const author = text(credit.author), license = text(credit.license), url = link(credit.url);
  return {
    kind: 'model', title: title.trim().slice(0, 200) || '3D model',
    ...(author ? { author } : {}), ...(license ? { license } : {}), ...(url ? { url } : {}),
  };
};

/** The library models and workspace assets a lesson shows. */
export function lessonModelIds(plan: Pick<LessonPlan, 'sections' | 'privateModelId' | 'assetId'>) {
  const own = new Set<string>(), assets = new Set<string>();
  if (plan.privateModelId) own.add(plan.privateModelId);
  if (plan.assetId) assets.add(plan.assetId);
  for (const { visual, activity } of plan.sections) {
    if (visual?.kind === 'private') own.add(visual.sourceId);
    if (visual?.kind === 'asset') assets.add(visual.assetId);
    if (activity?.scene.kind === 'model') {
      if (activity.scene.privateModelId) own.add(activity.scene.privateModelId);
      else if (activity.scene.assetId) assets.add(activity.scene.assetId);
    }
  }
  return { own: [...own], assets: [...assets] };
}

/** Models are looked up on every save, so a changed model never leaves an old credit behind. */
export async function lessonReferences(p: AuthPrincipal, plan: LessonPlan): Promise<LessonReference[]> {
  const { own, assets } = lessonModelIds(plan);
  const [sources, shared] = await Promise.all([
    own.length
      ? withTenant(p.tenantId, (db) =>
          db.learningSource.findMany({
            where: { id: { in: own }, ownerId: p.userId, mime: 'model/gltf-binary' },
            select: { title: true, metadata: true },
          }),
        )
      : [],
    assets.length
      ? withTenant(p.tenantId, (db) =>
          db.asset.findMany({
            where: { id: { in: assets } },
            select: { name: true, currentVersion: { select: { sourceLicense: true, sourceAttribution: true } } },
          }),
        )
      : [],
  ]);
  const models = [
    ...sources.map((s) => modelReference(s.title, (s.metadata as { provenance?: Credit } | null)?.provenance ?? {})),
    ...shared.map((a) =>
      modelReference(a.name, { author: a.currentVersion?.sourceAttribution, license: a.currentVersion?.sourceLicense })),
  ];
  return [...(plan.references ?? []).filter((r) => r.kind !== 'model'), ...models].slice(0, 40);
}
