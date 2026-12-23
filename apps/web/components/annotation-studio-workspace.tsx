'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Box, Boxes, Check, ExternalLink } from 'lucide-react';
import type { AnnotationStudioDocument } from '@lessoncloud/types';
import { AnnotationStudioFrame } from './annotation-studio-frame';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';
import { uploadStudioModel } from '../lib/annotation-studio';
import { LoadFailure, Notice, action } from './learning-ui';
import { LoadingState } from './orbit-loader';
type Saved = {
  canShare?: boolean;
  shared?: boolean;
  revision: number;
  document: AnnotationStudioDocument | null;
};
export function AnnotationStudioWorkspace({
  modelId,
  createExperience = false,
}: {
  modelId?: string;
  createExperience?: boolean;
}) {
  const [shared, setShared] = useState(false);
  const router = useRouter(),
    [status, setStatus] = useState('Your studio is private'),
    [error, setError] = useState(''),
    [savedId, setSavedId] = useState(modelId ?? ''),
    [creating, setCreating] = useState(createExperience);
  const queue = useRef(Promise.resolve()),
    revisions = useRef(new Map<string, number>()),
    modelIds = useRef(new Map<string, string>()),
    unsaved = useRef(false),
    blocked = useRef(false);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (unsaved.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const outstanding = useRef(0),
    lastSave = useRef(''),
    pendingSave = useRef<{
      document: AnnotationStudioDocument;
      model: Blob;
      newModel: boolean;
    } | null>(null);
  const studio = useQuery({
    queryKey: ['annotation-studio', modelId, shared],
    enabled: !!modelId,
    queryFn: () =>
      apiFetch<Saved>(`/learning/library/${modelId}/studio${shared ? '?shared=1' : ''}`),
  });
  const modelInfo = useQuery({
    queryKey: ['annotation-studio-model', modelId],
    enabled: !!modelId,
    queryFn: () =>
      apiFetch<{ item: { title: string } }>(
        `/learning/model-picker/selected?reference=${encodeURIComponent(`private:${modelId}`)}`,
      ),
  });
  const models = useQuery({
    queryKey: ['learning-library'],
    enabled: !modelId && !creating,
    queryFn: () =>
      apiFetch<{
        models: {
          id: string;
          title: string;
          metadata: { studioRevision?: number };
        }[];
      }>('/learning/library'),
  });
  async function save(document: AnnotationStudioDocument, model: Blob, newModel: boolean) {
    pendingSave.current = { document, model, newModel };
    const signature = JSON.stringify(document, (key, value) =>
      ['updatedAt', 'updated_at'].includes(key) ? undefined : value,
    );
    if (signature === lastSave.current) return;
    lastSave.current = signature;
    outstanding.current++;
    unsaved.current = true;
    setStatus('Saving to your workspace…');
    setError('');
    queue.current = queue.current.then(async () => {
      if (blocked.current) return;
      try {
        let id = modelIds.current.get(document.id) ?? (!newModel ? modelId : undefined);
        if (!id) {
          id = (await uploadStudioModel(model, document)).id;
          modelIds.current.set(document.id, id);
        }
        const key = shared && id === modelId ? id + ':shared' : id;
        const revision =
          revisions.current.get(key) ?? (id === modelId ? (studio.data?.revision ?? 0) : 0);
        const result = await apiFetch<Saved>(`/learning/library/${id}/studio`, {
          method: 'PUT',
          body: { revision, document, shared: shared && id === modelId },
        });
        revisions.current.set(key, result.revision);
        setSavedId(id);
        outstanding.current--;
        unsaved.current = outstanding.current > 0;
        setStatus(
          unsaved.current
            ? 'Saving to your workspace…'
            : result.shared
              ? 'Shared hotspots saved'
              : 'Saved to your private workspace',
        );
      } catch (e) {
        blocked.current = true;
        setStatus('Not saved');
        setError(
          (e as Error).message +
            ' Download the lesson inside the studio to keep a backup, then reopen before editing further.',
        );
      }
    });
    await queue.current;
  }
  return (
    <div className={`studio-workspace${modelId || creating ? ' is-editing' : ''}`}>
      <header className="studio-workspace-header">
        <Link href={modelId || createExperience ? '/console/learn/studio' : '/console/learn/library'}>
          <ArrowLeft size={16} />
          {modelId || createExperience ? 'Saved models' : 'Model library'}
        </Link>
        <div>
          <strong>Create Experience</strong>
          <span role="status">
            <Check size={13} />
            {status}
          </span>
        </div>
        {modelId && (studio.data?.canShare || shared) && (
          <button
            type="button"
            onClick={() => {
              if (unsaved.current) {
                setError('Finish saving before switching modes.');
                return;
              }
              if (
                !shared &&
                !window.confirm(
                  'Edit shared hotspots? Changes to labels and translations are visible in every scene using this model. Private notes, quizzes and scene settings are not saved in shared mode.',
                )
              )
                return;
              setError('');
              lastSave.current = '';
              revisions.current.clear();
              setShared(!shared);
              setStatus(
                shared
                  ? 'Your studio is private'
                  : 'Shared hotspots only · edits affect every copy',
              );
            }}
          >
            {shared ? 'Return to private studio' : 'Edit shared hotspots'}
          </button>
        )}
        {savedId && (!modelId || studio.isSuccess) && (
          <Link href={`/console/learn/create?model=${savedId}`}>
            Start a lesson with this model
            <ExternalLink size={14} />
          </Link>
        )}
      </header>
      {error && (
        <Notice error>
          {error}
          {pendingSave.current && (
            <button
              className="underline ml-3"
              onClick={() => {
                const pending = pendingSave.current!;
                blocked.current = false;
                lastSave.current = '';
                outstanding.current = 0;
                void save(pending.document, pending.model, pending.newModel);
              }}
            >
              Retry save
            </button>
          )}
        </Notice>
      )}
      {!modelId && !creating ? (
        <section className="studio-home">
          <header>
            <div>
              <h1>Make a 3D model teachable</h1>
              <p>
                Add clear labels, explanations, visual effects and quick practice. Then attach the
                annotated model to a lesson so learners can explore it in Study and Present.
              </p>
            </div>
            <button className={action} onClick={() => setCreating(true)}>
              Import a 3D model
            </button>
          </header>
          <ol className="studio-workflow" aria-label="How annotation works">
            <li>
              <span>1</span>
              <div>
                <strong>Choose a model</strong>
                <small>Use a saved model or import one</small>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>Add teaching points</strong>
                <small>Label parts and guide exploration</small>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>Use it in a lesson</strong>
                <small>Practice in Study and Present</small>
              </div>
            </li>
          </ol>
          <div className="studio-model-heading">
            <h2>Your 3D models</h2>
            <p>Choose a model to add or update its annotations.</p>
          </div>
          {models.isPending ? (
            <LoadingState label="Loading your models…" />
          ) : models.error ? (
            <Notice error>{models.error.message}</Notice>
          ) : !models.data?.models.length ? (
            <div className="studio-empty">
              <Boxes size={22} aria-hidden="true" />
              <strong>No 3D models yet</strong>
              <p>Import a model to add interactive labels and explanations for a lesson.</p>
              <button className={action} onClick={() => setCreating(true)}>
                Import your first model
              </button>
            </div>
          ) : (
            <div className="studio-model-grid">
              {models.data.models.map((m) => (
                <Link key={m.id} href={`/console/learn/library/${m.id}/annotate`}>
                  <span className="studio-model-preview">
                    <img
                      src={`${API_PUBLIC_BASE}/learning/library/${m.id}/thumbnail`}
                      alt=""
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.hidden = true;
                      }}
                    />
                    <Box size={30} strokeWidth={1.25} aria-hidden="true" />
                  </span>
                  <strong>{m.title}</strong>
                  <span>
                    {m.metadata.studioRevision
                      ? 'Continue editing annotations'
                      : 'Add labels and a quiz'}{' '}
                    →
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : studio.error ? (
        <LoadFailure
          resource="this studio"
          pending={studio.isFetching}
          retry={() => void studio.refetch()}
          href="/console/learn/studio"
          back="Saved models"
        />
      ) : modelId && studio.isPending ? (
        <>
          <h1 className="sr-only">Create Experience</h1>
          <LoadingState label="Opening your saved studio…" />
        </>
      ) : (
        <AnnotationStudioFrame
          key={String(shared)}
          title={studio.data?.document?.scene.title ?? modelInfo.data?.item.title ?? '3D lesson'}
          document={studio.data?.document}
          modelUrl={modelId ? `${API_PUBLIC_BASE}/learning/library/${modelId}/file` : undefined}
          onChange={(...args) => void save(...args)}
          onClose={() => {
            if (!unsaved.current && creating && !createExperience) setCreating(false);
            else if (!unsaved.current) router.push('/console/learn/studio');
            else setError('Wait for the workspace save, or download a backup before leaving.');
          }}
        />
      )}
    </div>
  );
}
