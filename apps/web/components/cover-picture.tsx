'use client';
import { useState } from 'react';
import { ImageIcon, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { THUMBNAIL_CREDITS } from '../lib/credit-rates';

/**
 * The owner's view of a lesson's or simulation's AI cover, with a button to draw a new one
 * (charged the small cover price). `compact` is a small overlay button for cards.
 */
export function CoverPicture({
  type,
  id,
  compact = false,
  onChange,
}: {
  type: 'lesson' | 'scene';
  id: string;
  compact?: boolean;
  onChange?: (url: string) => void;
}) {
  const [url, setUrl] = useState(`/api/v1/thumbnails/${type}/${id}`);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const redraw = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await apiFetch<{ url: string }>(`/thumbnails/${type}/${id}/regenerate`, { method: 'POST' });
      setUrl(r.url);
      setMissing(false);
      onChange?.(r.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const label = busy ? 'Drawing…' : missing ? 'Create cover' : 'New cover';
  const button = (
    <button
      type="button"
      className="cover-picture-button"
      disabled={busy}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void redraw();
      }}
      title={`Draw a new cover picture with AI · ${THUMBNAIL_CREDITS} credits`}
    >
      <RefreshCw size={14} aria-hidden className={busy ? 'cover-picture-spin' : undefined} />
      {label}
    </button>
  );
  if (compact)
    return (
      <span className="cover-picture-compact">
        {button}
        {error && <small role="alert">{error}</small>}
      </span>
    );
  return (
    <section className="cover-picture" aria-label="Cover picture">
      <div className="cover-picture-frame">
        {missing ? (
          <span className="cover-picture-empty">
            <ImageIcon size={22} aria-hidden /> No cover yet
          </span>
        ) : (
          // Served by our API with its own caching.
          <img src={url} alt="Cover picture" onError={() => setMissing(true)} />
        )}
        {busy && <span className="cover-picture-busy">Drawing a new cover, about 20 seconds…</span>}
      </div>
      <div className="cover-picture-side">
        <strong>Cover picture</strong>
        <p>Shown on Discover and in lesson lists. Drawn by AI from the lesson, without any text.</p>
        {button}
        <small>{THUMBNAIL_CREDITS} credits each time</small>
        {error && (
          <small role="alert" className="cover-picture-error">
            {error}
          </small>
        )}
      </div>
    </section>
  );
}
