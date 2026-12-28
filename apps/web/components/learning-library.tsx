'use client';
import { experienceGalleryPath, savedModelPath, sceneBuilderPath } from '../lib/studio-paths';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Download, BookOpen } from 'lucide-react';
import type { LearningActivity } from '@lessoncloud/types';
import { apiFetch, apiUploadLearningFile, API_PUBLIC_BASE } from '../lib/api';
import { MaterialFileBrowser } from './material-file-browser';
import { useMaterialFolders, fileInFolders } from './material-folders';
import { LoadFailure, LearningLayout, Notice, action } from './learning-ui';
import { LoadingState, MODEL_HINTS } from './orbit-loader';
const Visual = dynamic(() => import('./learning-visual'), {
  ssr: false,
  loading: () => <LoadingState variant="block" label="Loading model…" hints={MODEL_HINTS} />,
});
interface Model {
  id: string;
  title: string;
  status: string;
  metadata: {
    /** A Scene Builder scene: a description that uses other library models. */
    kind?: 'scene';
    mss?: { kind: string };
    size?: number;
    parts?: { key: string; name: string }[];
    stats?: { polycount: number };
    provenance?: { author: string; license: string; uid: string };
  };
}
/** Asset browsing and viewing; annotation authoring opens the dedicated studio. */
export function LearningLibrary({ studyModelId }: { studyModelId?: string }) {
  const router = useRouter(),
    folders = useMaterialFolders('model');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [exploded, setExploded] = useState(false);
  const models = useQuery({
    queryKey: ['learning-library'],
    queryFn: () => apiFetch<{ models: Model[] }>('/learning/library'),
  });
  const usage = useQuery({
    queryKey: ['model-storage-usage'],
    enabled: !!models.data?.models.some((m) => m.metadata?.mss),
    queryFn: () =>
      apiFetch<{ count: number; logicalBytes: number }>('/learning/library/storage/usage'),
  });
  const model = models.data?.models.find((m) => m.id === studyModelId);
  const activity: LearningActivity | undefined = model
    ? {
        schemaVersion: 2,
        title: model.title,
        summary: 'Explore your private 3D model.',
        level: 'beginner',
        estimatedMinutes: 5,
        objectives: [{ id: 'explore', label: 'Observe the model from different angles' }],
        blocks: [
          {
            id: 'explore',
            kind: 'visual',
            title: 'Explore the model',
            text: 'Rotate and zoom to examine the geometry.',
            sourceRefs: [],
          },
        ],
        scene: { kind: 'model', privateModelId: model.id },
        targets: [],
        steps: [
          {
            id: 'observe',
            kind: 'reflection',
            title: 'What do you notice?',
            instruction:
              'Compare the model from different angles and check your observations against your sources.',
            explanation: 'Model geometry alone does not verify a scientific claim.',
            objectiveId: 'explore',
            weight: 0,
            sourceRefs: [],
          },
        ],
        passingScore: 80,
        reviewed: false,
      }
    : undefined;
  return (
    <LearningLayout
      title="Model library"
      hideHeading={!!studyModelId}
      description="Your 3D assets. Explore and organize the models used in your lessons."
    >
      {(error || (models.error && !studyModelId)) && (
        <Notice error>
          {error || models.error?.message}
          <button className="underline" onClick={() => void models.refetch()}>
            Retry
          </button>
        </Notice>
      )}
      {studyModelId && models.error ? (
        <LoadFailure
          resource="this model"
          pending={models.isFetching}
          retry={() => void models.refetch()}
          href="/workspace/library"
          back="Back to library"
        />
      ) : !studyModelId ? (
        <>
          <MaterialFileBrowser
            initialKind="model"
            onOpenModel={(id) => router.push(`/workspace/library/${id}`)}
            actions={
              <label className="file-upload">
                {busy ? 'Uploading…' : 'Add model'}
                <input
                  className="sr-only"
                  type="file"
                  accept=".glb,model/gltf-binary"
                  disabled={busy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.currentTarget.value = '';
                    if (!file) return;
                    setBusy(true);
                    setError('');
                    try {
                      const value = await apiUploadLearningFile<{
                        model: { id: string };
                      }>({
                        intentPath: '/learning/library/upload-intent',
                        completePath: '/learning/library/complete-upload',
                        multipartPath: '/learning/library/upload',
                        file,
                        fileName: file.name,
                      });
                      if (folders.selected.length)
                        await fileInFolders('source', value.model.id, folders.selected);
                      await folders.refetch();
                      await models.refetch();
                      router.push(`/workspace/library/${value.model.id}`);
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </label>
            }
          />
          <p className="library-upload-hint">
            {usage.data && (
              <span>
                {usage.data.count} {usage.data.count === 1 ? 'model' : 'models'} · {(usage.data.logicalBytes / 1048576).toFixed(1)} of 200
                MiB used.{' '}
              </span>
            )}
            Models: GLB up to 200 MB. <Link href={experienceGalleryPath}>Find a model on Sketchfab</Link>
          </p>
        </>
      ) : (
        <section className="library-detail" aria-label={model?.title ?? 'Model viewer'}>
          {!model && <h1 className="sr-only">Model viewer</h1>}
          <Link className="learning-text-link" href="/workspace/library">
            ← Back to library
          </Link>
          {models.isPending ? (
            <LoadingState label="Opening your model…" />
          ) : !model ? (
            <Notice>
              This model is unavailable in your private library. Choose a model you can access.
            </Notice>
          ) : (
            <>
              <header className="library-detail-heading">
                <div>
                  <p className="text-xs text-ink-dim">Your private model</p>
                  <h1 className="text-2xl font-semibold">{model.title}</h1>
                  {model.metadata.provenance && (
                    <p className="text-sm text-ink-dim">
                      By {model.metadata.provenance.author} · {model.metadata.provenance.license} ·{' '}
                      <a
                        className="underline"
                        href={`https://sketchfab.com/3d-models/${model.metadata.provenance.uid}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Original on Sketchfab
                      </a>
                    </p>
                  )}
                </div>
                <div className="library-heading-actions flex flex-wrap gap-2">
                  {(model.metadata.mss || model.metadata.kind === 'scene') && (
                    <>
                      {model.metadata.mss && (
                      <button
                        className={action}
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const result = await apiFetch<{ model: { id: string } }>(
                              '/learning/library/' + model.id + '/duplicate',
                              { method: 'POST' },
                            );
                            await models.refetch();
                            await usage.refetch();
                            router.push('/workspace/library/' + result.model.id);
                          } catch (e) {
                            setError((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Duplicate
                      </button>
                      )}
                      <button
                        className={action}
                        disabled={busy}
                        onClick={async () => {
                          if (
                            !window.confirm(
                              model.metadata.kind === 'scene'
                                ? 'Remove this simulation from your library? Lessons using it will lose it. The models it uses stay in your library.'
                                : 'Remove this model from your library? Lessons using this copy may lose access. The stored file will remain on MSS.',
                            )
                          )
                            return;
                          setBusy(true);
                          try {
                            await apiFetch('/learning/library/' + model.id, { method: 'DELETE' });
                            await models.refetch();
                            await usage.refetch();
                            router.push('/workspace/library');
                          } catch (e) {
                            setError((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Remove
                      </button>
                    </>
                  )}
                  {model.metadata.kind === 'scene' && (
                    <Link className={action} href={`${sceneBuilderPath}?scene=${model.id}`}>
                      Open in Build Simulation
                    </Link>
                  )}
                  <Link className={action} href={savedModelPath(model.id)}>
                    Open Annotation Studio
                  </Link>
                  <Link className={action} href={`/workspace/lesson-builder?model=${model.id}`}>
                    <BookOpen size={16} />
                    Create a 3D lesson
                  </Link>
                  {model.metadata.kind !== 'scene' && (
                    <a
                      className={action}
                      href={`${API_PUBLIC_BASE}/learning/library/${model.id}/file`}
                      download
                    >
                      <Download size={16} />
                      Download model
                    </a>
                  )}
                </div>
              </header>
              {activity && (
                <div className="library-viewport">
                  <Visual
                    activity={activity}
                    selected={null}
                    onSelect={() => {}}
                    exploded={exploded}
                    isolated={null}
                  />
                </div>
              )}
              <p className="library-interaction-hint">Drag to rotate · scroll or pinch to zoom.</p>
              {(model.metadata.parts?.length ?? 0) > 1 && (
                <button
                  className={action}
                  aria-pressed={exploded}
                  onClick={() => setExploded(!exploded)}
                >
                  {exploded ? 'Assemble' : 'Separate parts'}
                </button>
              )}
            </>
          )}
        </section>
      )}
    </LearningLayout>
  );
}
