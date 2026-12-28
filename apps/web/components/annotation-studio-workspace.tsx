'use client';
import { savedModelsPath, savedModelPath } from '../lib/studio-paths';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Box, Boxes, GraduationCap, Save, Share2 } from 'lucide-react';
import type { AnnotationStudioDocument } from '@lessoncloud/types';
import { AnnotationStudioFrame } from './annotation-studio-frame';
import { apiFetch, ApiRequestError, API_PUBLIC_BASE } from '../lib/api';
import { uploadStudioModel } from '../lib/annotation-studio';
import { LoadFailure, Notice, action } from './learning-ui';
import { ArQrDialog, ModelShareDialog, arPlatform, launchAr, sharedModelUrl } from './model-ar';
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
    [creating, setCreating] = useState(createExperience),
    [saving, setSaving] = useState(false),
    [shareCode, setShareCode] = useState<string | null>(null),
    [shareOpen, setShareOpen] = useState(false),
    [arOpen, setArOpen] = useState(false),
    [shareBusy, setShareBusy] = useState(false);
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
    // Always open the latest revision; a cached one makes the first save conflict.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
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
        const path = `/learning/library/${id}/studio`;
        const put = (rev: number) =>
          apiFetch<Saved>(path, {
            method: 'PUT',
            body: { revision: rev, document, shared: shared && id === modelId },
          });
        let result: Saved;
        try {
          result = await put(revision);
        } catch (e) {
          // The revision moved but the markers didn't (an import finishing, or a lesson
          // copying the same markers back): save on top of it. Real edits elsewhere still stop.
          if (!(e instanceof ApiRequestError) || e.status !== 409 || shared) throw e;
          const latest = await apiFetch<Saved>(path);
          const opened = id === modelId ? (studio.data?.document ?? null) : null;
          if (!sameMarkers(latest.document, opened)) throw e;
          result = await put(latest.revision);
        }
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
  /** Saves now: waits for the automatic save, or retries one that failed. */
  async function saveNow() {
    setSaving(true);
    try {
      const pending = pendingSave.current;
      if (blocked.current && pending) {
        blocked.current = false;
        lastSave.current = '';
        outstanding.current = 0;
        await save(pending.document, pending.model, pending.newModel);
      } else await queue.current;
      if (!blocked.current) setStatus('Saved to your private workspace');
    } finally {
      setSaving(false);
    }
  }
  const editing = !!modelId || creating;
  function toggleShared() {
    if (unsaved.current) {
      setError('Finish saving before switching modes.');
      return;
    }
    if (
      !shared &&
      !window.confirm(
        'Edit shared hotspots? Changes to labels and translations are visible in every simulation and lesson using this model. Private notes, quizzes and view settings are not saved in shared mode.',
      )
    )
      return;
    setError('');
    lastSave.current = '';
    revisions.current.clear();
    setShared(!shared);
    setStatus(shared ? 'Your studio is private' : 'Shared hotspots only · edits affect every copy');
  }
  const modelTitle =
    studio.data?.document?.scene.title ?? modelInfo.data?.item.title ?? '3D model';
  /** Turns on the model's share link (or reuses it) and returns its code. */
  async function ensureShare() {
    if (!savedId) throw new Error('Wait until the model is saved, then share it.');
    if (shareCode) return shareCode;
    const r = await apiFetch<{ code: string }>(`/learning/library/${savedId}/share`, {
      method: 'POST',
    });
    setShareCode(r.code);
    return r.code;
  }
  async function openShare() {
    setShareBusy(true);
    try {
      await ensureShare();
      setShareOpen(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setShareBusy(false);
    }
  }
  async function stopSharing() {
    if (!savedId) return;
    setShareBusy(true);
    try {
      await apiFetch(`/learning/library/${savedId}/share`, { method: 'DELETE' });
      setShareCode(null);
      setShareOpen(false);
      setArOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setShareBusy(false);
    }
  }
  /** On a phone, opens AR straight away; on a computer, shows a QR code for a phone. */
  async function openAr() {
    try {
      const code = await ensureShare();
      if (arPlatform())
        await launchAr(
          `${API_PUBLIC_BASE}/learning/shared-models/${encodeURIComponent(code)}/file`,
          modelTitle,
        );
      else setArOpen(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const toolbarStart = (
    <Link href={savedModelsPath} className="studio-top-back" aria-label="Back to saved models" title="Saved models">
      <ArrowLeft size={16} />
    </Link>
  );
  const toolbarEnd = (
    <>
      {modelId && (studio.data?.canShare || shared) && (
        <button type="button" className="studio-top-secondary" onClick={toggleShared}>
          <span>{shared ? 'Private studio' : 'Shared hotspots'}</span>
        </button>
      )}
      {savedId && (!modelId || studio.isSuccess) && (
        <Link
          className="studio-top-secondary"
          href={`/workspace/lesson-builder?model=${savedId}`}
          title="Start a lesson with this model"
          aria-label="Start a lesson with this model"
        >
          <GraduationCap size={13} />
          <span>Start lesson</span>
        </Link>
      )}
      <button
        type="button"
        className="studio-top-secondary"
        disabled={!savedId || shareBusy}
        title={savedId ? 'Share a view-only link' : 'Save the model first'}
        aria-label="Share"
        onClick={() => void openShare()}
      >
        <Share2 size={13} />
        <span>Share</span>
      </button>
      <button
        type="button"
        className="annotation-primary-button studio-workspace-save"
        disabled={saving || (!pendingSave.current && !savedId)}
        title="Changes also save automatically"
        onClick={() => void saveNow()}
      >
        <Save size={14} aria-hidden />
        {saving ? 'Saving…' : 'Save'}
      </button>
    </>
  );
  return (
    <div className={`studio-workspace${modelId || creating ? ' is-editing' : ''}`}>
      {/* Save progress stays available to screen readers only. */}
      <span role="status" className="sr-only">
        {status}
      </span>
      {!editing && (
        <header className="studio-workspace-header">
          <Link href={createExperience ? savedModelsPath : '/workspace/library'}>
            <ArrowLeft size={16} />
            {createExperience ? 'Saved models' : 'Model library'}
          </Link>
        </header>
      )}
      {shareCode && shareOpen && (
        <ModelShareDialog
          code={shareCode}
          title={modelTitle}
          busy={shareBusy}
          onStop={() => void stopSharing()}
          onClose={() => setShareOpen(false)}
        />
      )}
      {shareCode && arOpen && (
        <ArQrDialog
          url={sharedModelUrl(shareCode, true)}
          title={modelTitle}
          onClose={() => setArOpen(false)}
        />
      )}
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
                <Link key={m.id} href={savedModelPath(m.id)}>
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
          href={savedModelsPath}
          back="Saved models"
        />
      ) : modelId && studio.isPending ? (
        <>
          <h1 className="sr-only">Model Lab</h1>
          <LoadingState label="Opening your saved studio…" />
        </>
      ) : (
        <AnnotationStudioFrame
          key={String(shared)}
          title={studio.data?.document?.scene.title ?? modelInfo.data?.item.title ?? '3D Model'}
          document={studio.data?.document}
          modelUrl={modelId ? `${API_PUBLIC_BASE}/learning/library/${modelId}/file` : undefined}
          onChange={(...args) => void save(...args)}
          toolbarStart={toolbarStart}
          toolbarEnd={toolbarEnd}
          onAr={savedId ? () => void openAr() : undefined}
          onClose={() => {
            if (!unsaved.current && creating && !createExperience) setCreating(false);
            else if (!unsaved.current) router.push(savedModelsPath);
            else setError('Wait for the workspace save, or download a backup before leaving.');
          }}
        />
      )}
    </div>
  );
}

/** Whether two studio documents hold the same labels and quiz questions (none counts as empty). */
function sameMarkers(a: AnnotationStudioDocument | null, b: AnnotationStudioDocument | null) {
  const key = (d: AnnotationStudioDocument | null) =>
    JSON.stringify([d?.annotations ?? [], d?.quizQuestions ?? []]);
  return key(a) === key(b);
}
