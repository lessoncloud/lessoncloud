'use client';
import { importModelPath, modelLabPath, savedModelPath } from '../lib/studio-paths';
import Link from 'next/link';
import { useToast } from './toast';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Boxes, Download, GraduationCap, History, Save, Share2, Upload } from 'lucide-react';
import type { AnnotationStudioDocument } from '@lessoncloud/types';
import { AnnotationStudioFrame } from './annotation-studio-frame';
import { apiFetch, ApiRequestError, API_PUBLIC_BASE } from '../lib/api';
import { uploadStudioModel } from '../lib/annotation-studio';
import { LoadFailure, } from './learning-ui';
import { ModelLabIcon } from './studio-tools';
import { BrandLogo } from './brand-logo';
import { ArQrDialog, ModelShareDialog, arPlatform, launchAr, sharedModelUrl } from './model-ar';
import { LibraryModelPreview } from './library-model-preview';
import { LoadingState } from './orbit-loader';
import { CardsSkeleton } from './skeletons';
import { BiggerScreen } from './bigger-screen';
import { useEditorRoom } from '../lib/small-screen';
import { ActionProblem, InlineProblem, LoadProblem } from './ui/problem';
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
  const creating = createExperience;
  const room = useEditorRoom();
  // A phone only views a saved model; labels are added on a bigger screen.
  const viewing = room === 'phone';
  const [shared, setShared] = useState(false);
  const toast = useToast();
  const router = useRouter(),
    [status, setStatus] = useState('Your studio is private'),
    [error, setError] = useState(''),
    /** The saved copy is newer than the one open here. */
    [conflict, setConflict] = useState(false),
    [openingLatest, setOpeningLatest] = useState(false),
    [latestProblem, setLatestProblem] = useState(''),
    [opened, setOpened] = useState(0),
    [savedId, setSavedId] = useState(modelId ?? ''),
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
          hasPicture?: boolean;
          metadata: { studioRevision?: number; kind?: string };
        }[];
      }>('/learning/library'),
    // Simulations share this library, but only the Scene Builder can open them.
    select: (d) => d.models.filter((m) => m.metadata.kind !== 'scene'),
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
        const newer = e instanceof ApiRequestError && e.status === 409;
        setConflict(newer);
        setError(
          newer
            ? 'A newer version of this model was saved somewhere else.'
            : (e as Error).message +
                ' Download the lesson inside the studio to keep a backup, then reopen before editing further.',
        );
      }
    });
    await queue.current;
  }
  function forgetSave() {
    blocked.current = false;
    lastSave.current = '';
    outstanding.current = 0;
    unsaved.current = false;
    pendingSave.current = null;
    revisions.current.clear();
    setConflict(false);
    setError('');
  }
  /** After a conflict: replaces what is open here with the newer saved version. */
  async function openLatest() {
    setOpeningLatest(true);
    setLatestProblem('');
    try {
      if (modelId) {
        const latest = await studio.refetch();
        if (latest.error) {
          setLatestProblem(`The newer version didn’t open. ${latest.error.message}`);
          return;
        }
        forgetSave();
        setOpened((n) => n + 1);
        setStatus('Newest version opened');
        toast.success('Newest version opened');
      } else {
        forgetSave();
        router.push(savedModelPath(savedId));
      }
    } finally {
      setOpeningLatest(false);
    }
  }
  /** Saves now: waits for the automatic save, or retries one that failed. */
  async function saveNow() {
    setSaving(true);
    try {
      // The editor hands over an edit 0.3 s after it is made; wait so the last one is included.
      await new Promise((done) => setTimeout(done, 400));
      const pending = pendingSave.current;
      if (blocked.current && pending && !conflict) {
        blocked.current = false;
        lastSave.current = '';
        outstanding.current = 0;
        await save(pending.document, pending.model, pending.newModel);
      } else await queue.current;
      if (blocked.current && conflict) return;
      if (blocked.current) toast.failure('Not saved', 'The message at the top says why.');
      else {
        setStatus(shared ? 'Shared hotspots saved' : 'Saved to your private workspace');
        toast.success(shared ? 'Shared hotspots saved' : 'Saved to your workspace');
      }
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
    <>
      <Link href={modelLabPath} className="studio-top-back" aria-label="Back to 3D Model Lab" title="3D Model Lab">
        <ArrowLeft size={16} />
      </Link>
      <Link href="/workspace" className="studio-brand-mark" aria-label="LessonCloud home" title="LessonCloud">
        <BrandLogo size={28} />
      </Link>
    </>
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
          <Link href="/workspace/library">
            <ArrowLeft size={16} />
            Model library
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
      {conflict && (
        <ConflictDialog
          busy={openingLatest}
          problem={latestProblem}
          onOpen={() => void openLatest()}
        />
      )}
      {error && !conflict && (
        <ActionProblem
          message={error}
          action={
            pendingSave.current
              ? {
                  label: 'Save again',
                  run: () => {
                    const pending = pendingSave.current;
                    if (!pending) return;
                    blocked.current = false;
                    lastSave.current = '';
                    outstanding.current = 0;
                    void save(pending.document, pending.model, pending.newModel);
                  },
                }
              : undefined
          }
        />
      )}
      {!modelId && !creating ? (
        <section className="studio-home">
          <header>
            <span className="studio-home-mark" aria-hidden>
              <ModelLabIcon size={34} strokeWidth={1.5} />
            </span>
            <div>
              <h1>Make a 3D model teachable</h1>
              <p>
                Add clear labels, explanations, visual effects and quick practice. Then attach the
                annotated model to a lesson so learners can explore it in Study and Present.
              </p>
            </div>
            <Link className="studio-import" href={importModelPath}>
              <span aria-hidden>
                <Upload size={18} strokeWidth={2.2} />
              </span>
              Import a 3D model
            </Link>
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
            <CardsSkeleton label="Loading your models…" />
          ) : models.error ? (
            <LoadProblem title="Your models didn’t load" error={models.error} retry={() => void models.refetch()} pending={models.isFetching} />
          ) : !models.data?.length ? (
            <div className="studio-empty">
              <Boxes size={22} aria-hidden="true" />
              <strong>No 3D models yet</strong>
              <p>Import a model to add interactive labels and explanations for a lesson.</p>
              <Link className="studio-import" href={importModelPath}>
                <span aria-hidden>
                  <Upload size={18} strokeWidth={2.2} />
                </span>
                Import your first model
              </Link>
            </div>
          ) : (
            <div className="studio-model-grid">
              {models.data.map((m) => (
                <Link key={m.id} href={savedModelPath(m.id)}>
                  <span className="studio-model-preview">
                    <LibraryModelPreview
                      title={m.title}
                      src={
                        m.hasPicture ? `${API_PUBLIC_BASE}/learning/library/${m.id}/thumbnail` : null
                      }
                      modelUrl={`${API_PUBLIC_BASE}/learning/library/${m.id}/file`}
                    />
                  </span>
                  <strong>{m.title}</strong>
                  <span>
                    {viewing
                      ? 'View in 3D'
                      : m.metadata.studioRevision
                      ? 'Continue editing annotations'
                      : 'Add labels and a quiz'}{' '}
                    →
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : creating && viewing ? (
        <BiggerScreen tool="3D Model Lab" href={modelLabPath} back="See my 3D models" />
      ) : studio.error ? (
        <LoadFailure
          resource="this studio"
          pending={studio.isFetching}
          retry={() => void studio.refetch()}
          href={modelLabPath}
          back="3D Model Lab"
        />
      ) : room === 'unknown' || (modelId && studio.isPending) ? (
        <>
          <h1 className="sr-only">3D Model Lab</h1>
          <LoadingState label="Opening your saved studio…" />
        </>
      ) : (
        <AnnotationStudioFrame
          key={`${shared}:${opened}`}
          title={studio.data?.document?.scene.title ?? modelInfo.data?.item.title ?? '3D Model'}
          document={studio.data?.document}
          modelUrl={modelId ? `${API_PUBLIC_BASE}/learning/library/${modelId}/file` : undefined}
          mode={viewing ? 'play' : 'edit'}
          onChange={viewing ? undefined : (...args) => void save(...args)}
          toolbarStart={toolbarStart}
          toolbarEnd={viewing ? undefined : toolbarEnd}
          saveFailed={status === 'Not saved'}
          onAr={savedId ? () => void openAr() : undefined}
          onClose={() => {
            if (!unsaved.current) router.push(modelLabPath);
            else setError('Wait for the workspace save, or download a backup before leaving.');
          }}
        />
      )}
      {room === 'covered' && (modelId || creating) && (
        <BiggerScreen cover tool="3D Model Lab">
          Make this window wider, or open it on a laptop, PC or tablet. Your work is still here.
        </BiggerScreen>
      )}
    </div>
  );
}

/** Blocks the editor when a newer version was saved elsewhere: nothing more made here could be saved. */
function ConflictDialog({
  busy,
  problem,
  onOpen,
}: {
  busy: boolean;
  problem: string;
  onOpen: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <dialog
      className="studio-conflict"
      aria-labelledby="studio-conflict-title"
      aria-describedby="studio-conflict-text"
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      // The editor behind it can't save, so Escape doesn't close this.
      onKeyDown={(e) => e.key === 'Escape' && e.preventDefault()}
      onCancel={(e) => e.preventDefault()}
      onClose={(e) => e.currentTarget.showModal()}
    >
      <span className="studio-conflict-mark" aria-hidden>
        <History size={24} />
      </span>
      <h2 id="studio-conflict-title">A newer version was saved</h2>
      <p id="studio-conflict-text">
        This model was changed somewhere else, such as another tab. Your latest changes here
        aren’t saved, and opening the newer version replaces them.
      </p>
      {problem && <InlineProblem>{problem}</InlineProblem>}
      <button type="button" className="studio-open-latest" disabled={busy} onClick={onOpen}>
        {busy ? 'Opening…' : 'Open the newer version'}
        <ArrowRight size={16} aria-hidden />
      </button>
      <button
        type="button"
        className="studio-conflict-copy"
        disabled={busy}
        onClick={() => {
          // The editor's own Download lesson button makes the file.
          document
            .querySelector<HTMLButtonElement>('.studio-workspace [data-guide-target="download"]')
            ?.click();
          setCopied(true);
        }}
      >
        <Download size={15} aria-hidden />
        {copied ? 'Download my copy again' : 'Download my copy first'}
      </button>
    </dialog>
  );
}

/** Whether two studio documents hold the same labels and quiz questions (none counts as empty). */
function sameMarkers(a: AnnotationStudioDocument | null, b: AnnotationStudioDocument | null) {
  const key = (d: AnnotationStudioDocument | null) =>
    JSON.stringify([d?.annotations ?? [], d?.quizQuestions ?? []]);
  return key(a) === key(b);
}
