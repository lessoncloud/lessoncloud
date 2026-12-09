'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ExternalLink } from 'lucide-react';
import type { AnnotationStudioDocument } from '@void-space/types';
import { AnnotationStudioFrame } from './annotation-studio-frame';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';
import { uploadStudioModel } from '../lib/annotation-studio';
import { Notice, action } from './learning-ui';
type Saved = { revision: number; document: AnnotationStudioDocument | null };
export function AnnotationStudioWorkspace({ modelId }: { modelId?: string }) {
  const router = useRouter(),
    [status, setStatus] = useState('Your studio is private'),
    [error, setError] = useState(''),
    [savedId, setSavedId] = useState(modelId ?? ''),
    [creating, setCreating] = useState(false);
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
    queryKey: ['annotation-studio', modelId],
    enabled: !!modelId,
    queryFn: () => apiFetch<Saved>(`/learning/library/${modelId}/studio`),
  });
  const models = useQuery({
    queryKey: ['learning-library'],
    enabled: !modelId && !creating,
    queryFn: () =>
      apiFetch<{ models: { id: string; title: string; metadata: { studioRevision?: number } }[] }>(
        '/learning/library',
      ),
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
        const revision =
          revisions.current.get(id) ?? (id === modelId ? (studio.data?.revision ?? 0) : 0);
        const result = await apiFetch<Saved>(`/learning/library/${id}/studio`, {
          method: 'PUT',
          body: { revision, document },
        });
        revisions.current.set(id, result.revision);
        setSavedId(id);
        outstanding.current--;
        unsaved.current = outstanding.current > 0;
        setStatus(
          unsaved.current ? 'Saving to your workspace…' : 'Saved to your private workspace',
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
    <main className="studio-workspace">
      <header className="studio-workspace-header">
        <Link href="/console/learn/library">
          <ArrowLeft size={16} />
          Library
        </Link>
        <div>
          <strong>Annotation Studio</strong>
          <span role="status">
            <Check size={13} />
            {status}
          </span>
        </div>
        {savedId && (
          <Link href={`/console/learn/agent?model=${savedId}`}>
            Use model in a lesson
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
              <h1>Teach through the model</h1>
              <p>
                Choose a library model or start with a model file. Add labels, explanations and a
                practice quiz, then use them in your lessons.
              </p>
            </div>
            <button className={action} onClick={() => setCreating(true)}>
              New studio · import a model
            </button>
          </header>
          <h2>Your models</h2>
          {models.isPending ? (
            <p role="status">Loading your models…</p>
          ) : models.error ? (
            <Notice error>{models.error.message}</Notice>
          ) : !models.data?.models.length ? (
            <p>No models yet. Import your own or try a practice model in a new studio.</p>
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
                    <span>3D</span>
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
        <Notice error>{studio.error.message}</Notice>
      ) : modelId && studio.isPending ? (
        <p role="status">Opening your saved studio…</p>
      ) : (
        <AnnotationStudioFrame
          document={studio.data?.document}
          modelUrl={modelId ? `${API_PUBLIC_BASE}/learning/library/${modelId}/file` : undefined}
          onChange={(...args) => void save(...args)}
          onClose={() => {
            if (!unsaved.current) router.push('/console/learn/library');
            else setError('Wait for the workspace save, or download a backup before leaving.');
          }}
        />
      )}
    </main>
  );
}
