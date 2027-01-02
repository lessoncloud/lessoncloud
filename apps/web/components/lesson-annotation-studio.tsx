'use client';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { LessonPlan, AnnotationStudioDocument } from '@lessoncloud/types';
import { AnnotationStudioFrame } from './annotation-studio-frame';
import { ModelPicker } from './model-picker';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';
import { uploadStudioModel } from '../lib/annotation-studio';
import { LoadingState } from './orbit-loader';
import { BiggerScreen } from './bigger-screen';
import { useEditorRoom } from '../lib/small-screen';
import { ArQrDialog, arPlatform, launchAr, sharedModelUrl } from './model-ar';
import { ActionProblem, LoadProblem } from './ui/problem';
type Section = LessonPlan['sections'][number];
export function LessonAnnotationStudio({
  section,
  plan,
  onChange,
}: {
  section: Section;
  plan: LessonPlan;
  onChange: (section: Section) => void;
}) {
  const room = useEditorRoom();
  const visual = section.visual,
    scene = section.activity?.scene;
  const privateId = visual
    ? visual.kind === 'private'
      ? visual.sourceId
      : undefined
    : scene?.kind === 'model'
      ? scene.privateModelId
      : plan.privateModelId;
  const asset = visual
    ? visual.kind === 'asset'
      ? visual
      : undefined
    : scene?.kind === 'model' && scene.assetId && scene.media
      ? { kind: 'asset' as const, assetId: scene.assetId, media: scene.media }
      : undefined;
  const snapshot = useQuery({
    queryKey: ['annotation-studio', privateId],
    enabled: !!privateId && !section.annotationStudio,
    queryFn: () =>
      apiFetch<{ document: AnnotationStudioDocument | null }>(
        `/learning/library/${privateId}/studio`,
      ),
  });
  const [arCode, setArCode] = useState(''),
    [error, setError] = useState(''),
    pending = useRef(Promise.resolve()),
    modelIds = useRef(new Map<string, string>()),
    latest = useRef(section),
    callback = useRef(onChange);
  latest.current = section;
  callback.current = onChange;
  const url = privateId
    ? `${API_PUBLIC_BASE}/learning/library/${privateId}/file`
    : asset
      ? `${API_PUBLIC_BASE}/content/${asset.media.cid}`
      : undefined;
  if (room === 'phone')
    return (
      <BiggerScreen tool="Labelling a 3D model">
        Please open this lesson on a laptop, PC or tablet to add or change labels. You can edit the rest of the
        lesson here.
      </BiggerScreen>
    );
  const locked = section.activity?.steps.some((s) => s.kind === 'identify' || s.kind === 'operate');
  return (
    <section className="lesson-annotation-studio" aria-label="Lesson annotation studio">
      <header>
        <div>
          <h2>{section.title}</h2>
          <p>
            Add guided labels and practice here. Learners can explore the same 3D annotations in
            Study and Present; everything stays attached to this lesson section.
          </p>
        </div>
      </header>
      {error && <ActionProblem message={error} />}
      {!url ? (
        <>
          <p>
            Choose an editable model from your library. Sketchfab embeds cannot be edited; download
            and import a model you have permission to use.
          </p>
          <ModelPicker
            label="Model to annotate"
            value=""
            onChange={async (ref) => {
              if (!ref) return;
              try {
                const [kind, id] = ref.split(':');
                if (kind === 'private') {
                  const { item } = await apiFetch<{ item: { title: string } }>(
                    `/learning/model-picker/selected?reference=${encodeURIComponent(ref)}`,
                  );
                  onChange({
                    ...section,
                    annotationStudio: undefined,
                    visual: {
                      kind: 'private',
                      sourceId: id!,
                      title: item.title,
                    },
                  });
                } else {
                  const { asset } = await apiFetch<{
                    asset: {
                      id: string;
                      versionId: string;
                      cid: string;
                      format: string;
                      name: string;
                      polycount: number | null;
                    };
                  }>(`/learning/lesson-plans/assets/${id}`);
                  onChange({
                    ...section,
                    annotationStudio: undefined,
                    visual: {
                      kind: 'asset',
                      assetId: asset.id,
                      media: {
                        versionId: asset.versionId,
                        cid: asset.cid,
                        format: asset.format,
                        name: asset.name,
                        polycount: asset.polycount,
                      },
                    },
                  });
                }
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          />
        </>
      ) : privateId && snapshot.isPending && !section.annotationStudio ? (
        <LoadingState label="Loading your model annotations…" />
      ) : snapshot.error ? (
        <LoadProblem title="The model didn’t load" error={snapshot.error} retry={() => void snapshot.refetch()} pending={snapshot.isFetching} />
      ) : (
        <AnnotationStudioFrame
          key={`${section.id}:${privateId ?? asset?.assetId}`}
          title={section.title}
          document={section.annotationStudio ?? snapshot.data?.document}
          modelUrl={url}
          modelFormat={privateId ? 'glb' : asset?.media.format}
          onAr={
            privateId
              ? () =>
                  void (async () => {
                    try {
                      // AR needs a link that opens without signing in: the model's share link.
                      const { code } = await apiFetch<{ code: string }>(
                        `/learning/library/${privateId}/share`,
                        { method: 'POST' },
                      );
                      if (arPlatform())
                        await launchAr(
                          `${API_PUBLIC_BASE}/learning/shared-models/${encodeURIComponent(code)}/file`,
                          section.title,
                        );
                      else setArCode(code);
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  })()
              : undefined
          }
          onChange={(document, model, newModel) => {
            pending.current = pending.current.then(async () => {
              try {
                let nextVisual = latest.current.visual;
                if (newModel) {
                  if (locked)
                    throw Error(
                      'This section checks specific model parts. Keep its original model while editing annotations.',
                    );
                  let id = modelIds.current.get(document.id);
                  if (!id) {
                    id = (await uploadStudioModel(model, document)).id;
                    modelIds.current.set(document.id, id);
                  }
                  nextVisual = {
                    kind: 'private',
                    sourceId: id,
                    title: document.scene.title,
                  };
                } else if (!nextVisual)
                  nextVisual = privateId
                    ? {
                        kind: 'private',
                        sourceId: privateId,
                        title: section.title,
                      }
                    : asset;
                // Inline graded model activities already carry their own model. The studio stays with that binding.
                callback.current({
                  ...latest.current,
                  annotationStudio: document,
                  ...(!locked ? { visual: nextVisual } : {}),
                });
                setError('');
              } catch (e) {
                setError((e as Error).message);
              }
            });
          }}
        />
      )}
      {room === 'covered' && (
        <BiggerScreen cover tool="Labelling a 3D model">
          Make this window wider, or open the lesson on a laptop, PC or tablet. Your work is still here.
        </BiggerScreen>
      )}
      {arCode && (
        <ArQrDialog
          url={sharedModelUrl(arCode, true)}
          title={section.title}
          onClose={() => setArCode('')}
        />
      )}
    </section>
  );
}
