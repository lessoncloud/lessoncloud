'use client';
import { experienceGalleryPath } from '../lib/studio-paths';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Boxes,
  Check,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';
import { LibraryModelPreview } from './library-model-preview';

/** Trim a prompt to a readable heading at a word boundary. */
function shortTopic(text: string, max = 60): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

export const MAX_LESSON_MODELS = 6;

export interface SelectedLessonModel {
  reference: string;
  title: string;
  role?: string;
  thumbnailUrl?: string | null;
  modelUrl?: string;
}

interface PickerItem {
  reference: string;
  title: string;
  origin: 'private' | 'workspace';
  ownerLabel: string;
  license: string | null;
  thumbnailUrl?: string | null;
  modelUrl?: string;
}

const AUDIENCE_PRESETS = ['Ages 13–15', 'High school', 'University', 'General learners'] as const;

const DURATION_PRESETS = [15, 30, 45, 60] as const;

const ROLE_SUGGESTIONS = [
  'Exterior view',
  'Internal anatomy',
  'Cross-section',
  'Detail close-up',
] as const;

export function LessonVisualModal({
  open,
  topicHint,
  suggestedModelReference,
  selectedModels,
  allowIllustrationsOnly,
  illustrations,
  audience,
  duration,
  busy = false,
  confirmLabel = 'Build lesson',
  onClose,
  onConfirm,
}: {
  open: boolean;
  topicHint?: string;
  suggestedModelReference?: string;
  selectedModels: SelectedLessonModel[];
  allowIllustrationsOnly: boolean;
  illustrations: boolean;
  audience: string;
  duration: number;
  busy?: boolean;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (result: {
    models: SelectedLessonModel[];
    allowIllustrationsOnly: boolean;
    illustrations: boolean;
    audience: string;
    duration: number;
  }) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState<'private' | 'workspace'>('private');
  const [search, setSearch] = useState('');
  const [draftModels, setDraftModels] = useState<SelectedLessonModel[]>(selectedModels);
  const [draftIllusOnly, setDraftIllusOnly] = useState(allowIllustrationsOnly);
  const [draftIllus, setDraftIllus] = useState(illustrations);
  const [draftAudience, setDraftAudience] = useState(audience);
  const [draftDuration, setDraftDuration] = useState(duration);

  useEffect(() => {
    if (open) {
      setDraftModels(selectedModels);
      setDraftIllusOnly(allowIllustrationsOnly);
      setDraftIllus(illustrations);
      setDraftAudience(audience);
      setDraftDuration(duration);
      if (!dialogRef.current?.open) dialogRef.current?.showModal();
    } else if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [open, selectedModels, allowIllustrationsOnly, illustrations, audience, duration]);

  const query = useQuery({
    queryKey: ['visual-modal-models', source, search.trim()],
    enabled: open,
    queryFn: () =>
      apiFetch<{ items: PickerItem[] }>(
        `/learning/model-picker?source=${source}&q=${encodeURIComponent(search.trim())}`,
      ),
  });

  const selectedMap = useMemo(
    () => new Map(draftModels.map((m, idx) => [m.reference, { model: m, index: idx + 1 }])),
    [draftModels],
  );

  const toggleModel = (item: PickerItem) => {
    setDraftIllusOnly(false);
    setDraftModels((prev) => {
      if (prev.some((m) => m.reference === item.reference)) {
        return prev.filter((m) => m.reference !== item.reference);
      }
      if (prev.length >= MAX_LESSON_MODELS) return prev;
      return [
        ...prev,
        {
          reference: item.reference,
          title: item.title,
          thumbnailUrl: item.thumbnailUrl,
          modelUrl: item.modelUrl,
        },
      ];
    });
  };

  const updateRole = (reference: string, role: string) => {
    setDraftModels((prev) =>
      prev.map((m) => (m.reference === reference ? { ...m, role: role.slice(0, 120) } : m)),
    );
  };

  const canConfirm = draftModels.length > 0 || (draftIllusOnly && draftIllus);
  const directorSummary =
    draftModels.length > 0
      ? `Visual Director will place ${draftModels.length} 3D model${draftModels.length === 1 ? '' : 's'} on the best matching slide${draftModels.length === 1 ? '' : 's'}${draftIllus ? ' and generate up to 2 tailored slide illustrations.' : '.'}`
      : draftIllusOnly && draftIllus
        ? 'Visual Director will generate up to 3 tailored slide illustrations across your lesson.'
        : 'Select at least one 3D model, or switch on AI slide illustrations to continue.';

  return (
    <dialog
      ref={dialogRef}
      className="lc-visual-modal"
      aria-labelledby="lc-visual-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="lc-visual-modal-frame">
        <header className="lc-visual-modal-head">
          <div>
            <p className="lc-visual-modal-eyebrow">
              <Layers size={13} />
              <span>Lesson setup &amp; visuals</span>
            </p>
            <h2 id="lc-visual-modal-title">
              {topicHint
                ? `Choose visuals for “${shortTopic(topicHint)}”`
                : 'Choose models & shape your lesson'}
            </h2>
            <p className="lc-visual-modal-sub">
              Select up to <strong>{MAX_LESSON_MODELS}</strong> 3D models ({draftModels.length}/
              {MAX_LESSON_MODELS} selected), or build with AI slide illustrations.
            </p>
          </div>
          <button
            type="button"
            className="lc-visual-modal-close"
            aria-label="Close visual setup"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="lc-visual-modal-body">
          {/* Left: Multi-model browser */}
          <section className="lc-visual-modal-models" aria-label="3D model selector">
            <div className="lc-visual-toolbar">
              <div className="lc-visual-tabs" role="tablist" aria-label="Model sources">
                <button
                  type="button"
                  role="tab"
                  aria-selected={source === 'private'}
                  onClick={() => setSource('private')}
                >
                  My library
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={source === 'workspace'}
                  onClick={() => setSource('workspace')}
                >
                  Workspace
                </button>
              </div>
              <label className="lc-visual-search">
                <Search size={14} />
                <input
                  type="search"
                  placeholder="Search models…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search 3D models"
                />
              </label>
            </div>

            <div className="lc-visual-grid-wrap">
              {query.isPending ? (
                <p className="lc-visual-empty" role="status">
                  Loading available 3D models…
                </p>
              ) : query.error ? (
                <div className="lc-visual-empty" role="alert">
                  <p>Could not load models.</p>
                  <button type="button" className="agent-pill" onClick={() => void query.refetch()}>
                    Retry
                  </button>
                </div>
              ) : !query.data?.items.length ? (
                <div className="lc-visual-empty">
                  <Boxes size={28} strokeWidth={1.5} />
                  <strong>
                    {search.trim()
                      ? 'No matching models found'
                      : source === 'private'
                        ? 'Your private library has no models yet'
                        : 'No published workspace models yet'}
                  </strong>
                  <p>
                    Upload a GLB/GLTF model, find one on Sketchfab, or build this lesson with AI
                    slide illustrations right now.
                  </p>
                  <div className="lc-visual-empty-links">
                    <a href="/workspace/library" target="_blank" rel="noreferrer">
                      <Upload size={13} /> Upload model
                    </a>
                    <a href={experienceGalleryPath} target="_blank" rel="noreferrer">
                      <ExternalLink size={13} /> Find on Sketchfab
                    </a>
                  </div>
                </div>
              ) : (
                <div className="lc-visual-grid">
                  {query.data.items.map((item) => {
                    const chosen = selectedMap.get(item.reference);
                    const recommended = suggestedModelReference === item.reference;
                    const atLimit = !chosen && draftModels.length >= MAX_LESSON_MODELS;
                    return (
                      <button
                        type="button"
                        key={item.reference}
                        className={`lc-visual-card${chosen ? ' is-selected' : ''}${atLimit ? ' is-disabled' : ''}`}
                        aria-pressed={Boolean(chosen)}
                        disabled={atLimit}
                        onClick={() => toggleModel(item)}
                      >
                        {recommended && !chosen && (
                          <span className="lc-visual-recommended">Recommended</span>
                        )}
                        {chosen && (
                          <span className="lc-visual-order" aria-label={`Model ${chosen.index}`}>
                            {chosen.index}
                          </span>
                        )}
                        <div className="lc-visual-thumb">
                          <LibraryModelPreview
                            title={item.title}
                            src={item.thumbnailUrl?.replace('/api/v1', API_PUBLIC_BASE)}
                            modelUrl={item.modelUrl?.replace('/api/v1', API_PUBLIC_BASE)}
                          />
                        </div>
                        <div className="lc-visual-meta">
                          <strong>{item.title}</strong>
                          <span>{item.origin === 'private' ? 'Private' : item.ownerLabel}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {draftModels.length > 0 && (
              <div className="lc-visual-selected">
                <div className="lc-visual-selected-head">
                  <span>
                    Selected {draftModels.length} of {MAX_LESSON_MODELS} max · label optional layers
                    (e.g. outer vs inner)
                  </span>
                  <button type="button" onClick={() => setDraftModels([])}>
                    Clear all
                  </button>
                </div>
                <div className="lc-visual-selected-list">
                  {draftModels.map((m, idx) => (
                    <div key={m.reference} className="lc-visual-selected-row">
                      <span className="lc-visual-order-inline">{idx + 1}</span>
                      <strong>{m.title}</strong>
                      <input
                        type="text"
                        value={m.role ?? ''}
                        list={`lc-role-suggestions-${idx}`}
                        placeholder="Layer role (optional)"
                        onChange={(e) => updateRole(m.reference, e.target.value)}
                        aria-label={`Slide role for ${m.title}`}
                      />
                      <datalist id={`lc-role-suggestions-${idx}`}>
                        {ROLE_SUGGESTIONS.map((role) => (
                          <option key={role} value={role} />
                        ))}
                      </datalist>
                      <button
                        type="button"
                        aria-label={`Remove ${m.title}`}
                        onClick={() =>
                          setDraftModels((prev) => prev.filter((x) => x.reference !== m.reference))
                        }
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              className={`lc-visual-illus-only${draftIllusOnly ? ' is-active' : ''}`}
              aria-pressed={draftIllusOnly}
              onClick={() => {
                const next = !draftIllusOnly;
                setDraftIllusOnly(next);
                if (next) {
                  setDraftModels([]);
                  setDraftIllus(true);
                }
              }}
            >
              <span className="lc-visual-check">
                {draftIllusOnly ? <Check size={13} /> : <ImageIcon size={13} />}
              </span>
              <div>
                <strong>No 3D model ready? Use AI slide illustrations instead</strong>
                <span>
                  Generates clean, text-free illustrations for key slides. You can attach 3D models
                  later.
                </span>
              </div>
            </button>
          </section>

          {/* Right: Quick Lesson Setup Form */}
          <aside className="lc-visual-modal-form" aria-label="Lesson requirements">
            <h3>Lesson preferences</h3>

            <label className="lc-field">
              <span>Audience level</span>
              <input
                type="text"
                value={draftAudience}
                onChange={(e) => setDraftAudience(e.target.value)}
                placeholder="Learners aged 13+"
              />
              <div className="lc-chip-row">
                {AUDIENCE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={draftAudience === preset}
                    onClick={() => setDraftAudience(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </label>

            <div className="lc-field">
              <span>Lesson length</span>
              <div className="lc-chip-row">
                {DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={draftDuration === mins}
                    onClick={() => setDraftDuration(mins)}
                  >
                    {mins} min
                  </button>
                ))}
              </div>
            </div>

            <label className="lc-toggle-row">
              <input
                type="checkbox"
                checked={draftIllus}
                onChange={(e) => setDraftIllus(e.target.checked)}
              />
              <span>
                <strong>Supporting slide images</strong>
                <small>Auto-generate diagrams on slides that don’t have a 3D model.</small>
              </span>
            </label>

            <div className="lc-director-card">
              <div className="lc-director-head">
                <Sparkles size={14} />
                <span>Background Visual Director</span>
              </div>
              <p>{directorSummary}</p>
            </div>

            <div className="lc-visual-links-row">
              <a href="/workspace/library" target="_blank" rel="noreferrer">
                <Upload size={13} /> Upload GLB/GLTF
              </a>
              <a href={experienceGalleryPath} target="_blank" rel="noreferrer">
                <ExternalLink size={13} /> Browse Sketchfab
              </a>
            </div>
          </aside>
        </div>

        <footer className="lc-visual-modal-foot">
          <span className="lc-visual-foot-status">
            {draftModels.length > 0
              ? `${draftModels.length} / ${MAX_LESSON_MODELS} 3D model${draftModels.length === 1 ? '' : 's'} selected${draftModels.length >= MAX_LESSON_MODELS ? ' (maximum reached)' : ''}`
              : draftIllusOnly
                ? 'AI slide illustrations selected'
                : `Pick up to ${MAX_LESSON_MODELS} models or enable slide illustrations`}
          </span>
          <div className="lc-visual-foot-actions">
            <button type="button" className="agent-pill" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="lc-visual-confirm"
              disabled={!canConfirm || busy}
              onClick={() =>
                onConfirm({
                  models: draftModels,
                  allowIllustrationsOnly: draftIllusOnly,
                  illustrations: draftIllus,
                  audience: draftAudience.trim() || 'Learners aged 13+',
                  duration: draftDuration,
                })
              }
            >
              <span>{confirmLabel}</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
