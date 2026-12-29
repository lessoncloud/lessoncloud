'use client';

import { importModelPath } from '../lib/studio-paths';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { LoadingState } from './orbit-loader';
import { useEffect, useState } from 'react';
import { Box, LoaderCircle, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { downloadSketchfabModel, type Credit } from '../lib/annotation-studio';
import { CardsSkeleton } from './skeletons';

/** A model chosen from a catalog, ready to open in the studio like an uploaded file. */
export type PickedModel = { file: File; title: string; credit: Credit | null };

/** How far a chosen model has downloaded. `total` is 0 when the size isn't known. */
export type PickProgress = { key: string; title: string; loaded: number; total: number };

/**
 * Lets the page show the download itself (the scene builder closes the picker and shows its own
 * progress card). Called with progress while downloading, `{ error }` if it fails, and `null` at the end.
 */
export type PickProgressHandler = (state: PickProgress | { error: string } | null) => void;


/** Downloads a file and reports bytes as they arrive (the size comes from Content-Length). */
async function downloadWithProgress(url: string, onBytes: (loaded: number, total: number) => void) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('This model could not be downloaded.');
  const total = Number(response.headers.get('content-length')) || 0;
  if (!response.body) return response.blob();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  onBytes(0, total);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onBytes(loaded, total);
  }
  return new Blob(chunks as BlobPart[]);
}

type SketchfabItem = {
  uid: string;
  name: string;
  author: string;
  license: string;
  thumbnail: string | null;
};

type Card = { key: string; title: string; note: string; thumbnail: string | null };

function ModelGrid({
  cards,
  busy,
  progress,
  onPick,
}: {
  cards: Card[];
  busy: string;
  progress?: PickProgress | null;
  onPick: (card: Card) => void;
}) {
  return (
    <div className={busy ? 'studio-picker-grid is-busy' : 'studio-picker-grid'}>
      {cards.map((card) => (
        <button
          key={card.key}
          type="button"
          disabled={!!busy}
          aria-busy={busy === card.key}
          onClick={() => onPick(card)}
        >
          <span className="studio-picker-thumb">
            {card.thumbnail ? (
              <img
                src={card.thumbnail}
                alt=""
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.hidden = true;
                }}
              />
            ) : null}
            <Box size={24} strokeWidth={1.25} aria-hidden />
            {busy === card.key && (
              <PickOverlay progress={progress?.key === card.key ? progress : null} />
            )}
          </span>
          <strong>{card.title}</strong>
          <span>{card.note}</span>
        </button>
      ))}
    </div>
  );
}

/** The card's own progress: a ring with the percentage, or a spinner while the size is unknown. */
function PickOverlay({ progress }: { progress: PickProgress | null }) {
  const fraction = progress?.total ? Math.min(1, progress.loaded / progress.total) : null;
  return (
    <span className="studio-picker-busy" role="status">
      {fraction === null ? (
        <LoaderCircle size={22} className="animate-spin" aria-hidden />
      ) : (
        <svg viewBox="0 0 36 36" width="46" height="46" aria-hidden>
          <circle cx="18" cy="18" r="15" fill="none" stroke="#ffffff40" strokeWidth="3" />
          <circle
            cx="18" cy="18" r="15" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"
            strokeDasharray={`${fraction * 94.25} 94.25`} transform="rotate(-90 18 18)"
          />
          <text x="18" y="21" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff">
            {Math.round(fraction * 100)}%
          </text>
        </svg>
      )}
      <small>{fraction === null ? 'Downloading…' : 'Downloading'}</small>
      {fraction !== null && (
        <i className="studio-picker-bar">
          <b style={{ width: `${fraction * 100}%` }} />
        </i>
      )}
    </span>
  );
}

/** LessonCloud's model library: the annotated models stored in MSS. */
export function LibraryModelPicker({
  onPick,
  onProgress,
}: {
  onPick: (model: PickedModel) => void;
  onProgress?: PickProgressHandler;
}) {
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<PickProgress | null>(null);
  const [error, setError] = useState('');
  // Ask the library only once typing pauses, so each keystroke isn't a request.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(term.trim().slice(0, 100)), 300);
    return () => clearTimeout(timer);
  }, [term]);
  const catalog = useInfiniteQuery({
    queryKey: ['studio-model-library', search],
    staleTime: 60_000,
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) =>
      apiFetch<{ items: { uid: string; title: string; count: number }[]; nextCursor: string | null }>(
        '/learning/model-picker/mss?limit=24' +
          (search ? '&q=' + encodeURIComponent(search) : '') +
          (pageParam ? '&cursor=' + encodeURIComponent(pageParam) : ''),
        { signal },
      ),
    getNextPageParam: (last) => last.nextCursor || undefined,
  });
  const seen = new Set<string>();
  const cards: Card[] = (catalog.data?.pages ?? [])
    .flatMap((page) => page.items)
    .filter((m) => !seen.has(m.uid) && !!seen.add(m.uid))
    .map((m) => ({
      key: m.uid,
      title: m.title,
      note: m.count ? `${m.count} labelled parts` : 'Ready to label',
      thumbnail: `/learn/discover/${m.uid}/preview`,
    }));
  const searching = term.trim().slice(0, 100) !== search;

  async function pick(card: Card) {
    setBusy(card.key);
    setError('');
    const report = (loaded: number, total: number) => {
      const state = { key: card.key, title: card.title, loaded, total };
      setProgress(state);
      onProgress?.(state);
    };
    report(0, 0);
    try {
      const info = await fetch(`/learn/discover/${card.key}`);
      if (!info.ok) throw new Error('This model is not available right now.');
      const { url } = (await info.json()) as { url: string };
      const blob = await downloadWithProgress(url, report);
      onProgress?.(null);
      onPick({
        file: new File([blob], `${card.title}.glb`, { type: 'model/gltf-binary' }),
        title: card.title,
        credit: null,
      });
    } catch (cause) {
      const message = (cause as Error).message || 'This model could not be opened.';
      setError(message);
      onProgress?.({ error: message });
    } finally {
      setBusy('');
      setProgress(null);
    }
  }

  return (
    <div className="studio-picker">
      <label className="studio-picker-search">
        <Search size={15} aria-hidden />
        <input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search the model library"
          aria-label="Search the model library"
        />
        {(searching || catalog.isFetching) && <LoaderCircle size={14} className="studio-ai-spin" aria-hidden />}
      </label>
      {error && <p className="studio-picker-error">{error}</p>}
      {catalog.isPending ? (
        <CardsSkeleton label={search ? `Searching for “${search}”…` : 'Loading the model library…'} count={3} />
      ) : catalog.error ? (
        <p className="studio-picker-error">{catalog.error.message}</p>
      ) : cards.length ? (
        <>
          <ModelGrid cards={cards} busy={busy} progress={progress} onPick={(card) => void pick(card)} />
          {catalog.hasNextPage && (
            <button
              type="button"
              className="studio-btn-secondary studio-picker-more"
              disabled={catalog.isFetchingNextPage}
              onClick={() => void catalog.fetchNextPage()}
            >
              {catalog.isFetchingNextPage ? 'Loading…' : 'Show more models'}
            </button>
          )}
        </>
      ) : (
        <p className="studio-picker-note">
          No library models match “{search}”. Try another word, or search Sketchfab.
        </p>
      )}
    </div>
  );
}

/** Search Sketchfab and download a model with the teacher's own Sketchfab login. */
export function SketchfabModelPicker({
  onPick,
  onProgress,
  beforeConnect,
  returnTo = importModelPath,
}: {
  onPick: (model: PickedModel) => void;
  onProgress?: PickProgressHandler;
  beforeConnect?: () => Promise<boolean>;
  returnTo?: string;
}) {
  const [draft, setDraft] = useState('');
  const [term, setTerm] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const status = useQuery({
    queryKey: ['sketchfab-status'],
    queryFn: () =>
      apiFetch<{ configured: boolean; connected: boolean }>('/tools/sketchfab/status'),
  });
  const results = useQuery({
    queryKey: ['studio-sketchfab', term],
    enabled: !!term,
    staleTime: 60_000,
    queryFn: () =>
      apiFetch<{ models: SketchfabItem[] }>(
        '/tools/sketchfab/find?q=' + encodeURIComponent(term),
      ),
  });
  const items = results.data?.models ?? [];
  const cards: Card[] = items.map((m) => ({
    key: m.uid,
    title: m.name,
    note: `${m.author} · ${m.license}`,
    thumbnail: m.thumbnail,
  }));

  async function connect() {
    try {
      if (beforeConnect && !(await beforeConnect())) {
        setError('Save your draft before connecting Sketchfab.');
        return;
      }
      const { url } = await apiFetch<{ url: string }>('/tools/sketchfab/connect', {
        method: 'POST',
        body: { returnTo },
      });
      window.location.assign(url);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  async function pick(card: Card) {
    setBusy(card.key);
    setError('');
    onProgress?.({ key: card.key, title: card.title, loaded: 0, total: 0 });
    try {
      const { glb, title, credit } = await downloadSketchfabModel(card.key, card.title);
      onProgress?.(null);
      onPick({
        // Keep the downloaded file itself: it carries the Sketchfab proof for the upload.
        file: glb,
        title,
        credit,
      });
    } catch (cause) {
      const message = (cause as Error).message || 'This model could not be downloaded.';
      setError(message);
      onProgress?.({ error: message });
    } finally {
      setBusy('');
    }
  }

  if (status.isPending) return <LoadingState variant="block" label="Checking Sketchfab…" />;
  if (status.error) return <p className="studio-picker-error">{status.error.message}</p>;
  if (status.data && !status.data.configured)
    return <p className="studio-picker-note">Sketchfab is not set up on this site yet.</p>;
  if (status.data && !status.data.connected)
    return (
      <div className="studio-picker-connect">
        <p>Connect your Sketchfab account to search and download models.</p>
        <button type="button" onClick={() => void connect()}>
          Connect Sketchfab
        </button>
        {error && <p className="studio-picker-error">{error}</p>}
      </div>
    );

  return (
    <div className="studio-picker">
      <form
        className="studio-picker-search"
        onSubmit={(e) => {
          e.preventDefault();
          setTerm(draft.trim().slice(0, 120));
        }}
      >
        <Search size={15} aria-hidden />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Search Sketchfab, e.g. human heart"
          aria-label="Search Sketchfab"
        />
        <button type="submit" disabled={!draft.trim()}>
          Search
        </button>
      </form>
      {error && <p className="studio-picker-error">{error}</p>}
      {!term ? (
        <p className="studio-picker-note">
          Search Sketchfab for downloadable models. Creator and licence details are included; please
          follow each model’s licence. 3D models provided by{' '}
          <a href="https://sketchfab.com" target="_blank" rel="noreferrer">
            Sketchfab
          </a>
          .
        </p>
      ) : results.isPending ? (
        <CardsSkeleton label="Searching…" count={3} />
      ) : results.error ? (
        <p className="studio-picker-error">{results.error.message}</p>
      ) : cards.length ? (
        <ModelGrid cards={cards} busy={busy} onPick={(card) => void pick(card)} />
      ) : (
        <p className="studio-picker-note">No downloadable models found for “{term}”.</p>
      )}
    </div>
  );
}
