'use client';
import { LoadingState } from './orbit-loader';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, ArrowUpRight, ChevronRight, X, Box, Layers, Sparkles } from 'lucide-react';
import { AgentResponse } from './agent-response';
import { LibraryModelPreview } from './library-model-preview';
import { useQuery } from '@tanstack/react-query';
import type { LessonPlan } from '@lessoncloud/types';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';

/** Show the saved lesson itself, rather than treating generation as a chat reply. */
export function AgentLessonResult({
  id,
  proposalTaskId,
  proposalDefinition,
  illustrations = [],
  visualAssignments = [],
  visualSummary,
  onPreview,
  onClose,
}: {
  id: string;
  proposalTaskId?: string;
  proposalDefinition?: LessonPlan;
  onPreview?: () => void;
  onClose?: () => void;
  illustrations?: { sourceId: string; sectionId: string; title: string }[];
  visualAssignments?: {
    sectionId: string;
    sectionTitle: string;
    visualKind: 'model' | 'image' | 'none';
    modelTitle?: string;
    layerRole?: string;
    rationale: string;
  }[];
  visualSummary?: string;
}) {
  const query = useQuery({
    queryKey: ['agent-lesson-preview', id],
    enabled: !proposalDefinition,
    queryFn: () => apiFetch<{ plan: { definition: LessonPlan } }>(`/learning/lesson-plans/${id}`),
  });
  const lesson = proposalDefinition ?? query.data?.plan.definition;
  const images = illustrations.length
    ? illustrations
    : (lesson?.sections.flatMap((section) =>
        section.activity?.scene.kind === 'diagram' && section.activity.scene.imageSourceId
          ? [
              {
                sourceId: section.activity.scene.imageSourceId,
                sectionId: section.id,
                title: section.title,
              },
            ]
          : [],
      ) ?? []);
  // The director's own summary is written for the pipeline, not for teachers; describe the result.
  const modelSlides =
    lesson?.sections.filter(
      (s) =>
        s.visual?.kind === 'private' ||
        s.visual?.kind === 'asset' ||
        s.activity?.scene.kind === 'model',
    ).length ?? 0;
  const imageSlides = new Set(images.map((image) => image.sectionId)).size;
  const visualOverview = [
    modelSlides ? `3D model on ${modelSlides} ${modelSlides === 1 ? 'slide' : 'slides'}` : '',
    imageSlides
      ? `${imageSlides} slide ${imageSlides === 1 ? 'illustration' : 'illustrations'}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const [sectionIndex, setSectionIndex] = useState(0);
  const [expandedImage, setExpandedImage] = useState<{ sourceId: string; title: string } | null>(
    null,
  );
  const imageDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (expandedImage && !imageDialog.current?.open) imageDialog.current?.showModal();
    if (!expandedImage && imageDialog.current?.open) imageDialog.current.close();
  }, [expandedImage]);
  const section = lesson?.sections[sectionIndex] ?? lesson?.sections[0];
  // Prefer the slide's OWN assigned 3D model (multi-model lessons like outer + inner heart),
  // falling back to the lesson-level primary model if no slide-specific visual is set.
  const sectionVisual = section?.visual;
  const sectionReference =
    sectionVisual?.kind === 'private'
      ? `private:${sectionVisual.sourceId}`
      : sectionVisual?.kind === 'asset'
        ? `asset:${sectionVisual.assetId}`
        : '';
  const reference =
    sectionReference ||
    (lesson?.privateModelId
      ? `private:${lesson.privateModelId}`
      : lesson?.assetId
        ? `asset:${lesson.assetId}`
        : '');
  const activeAssignment = visualAssignments.find((a) => a.sectionId === section?.id);
  const selectedModel = useQuery({
    queryKey: ['model-picker-selected', reference],
    enabled: !!reference && !onPreview,
    queryFn: () =>
      apiFetch<{ item: { title: string; thumbnailUrl?: string; modelUrl?: string } }>(
        `/learning/model-picker/selected?reference=${encodeURIComponent(reference)}`,
      ),
  });
  const distinctModelCount = lesson
    ? new Set(
        lesson.sections
          .map((s) =>
            s.visual?.kind === 'private'
              ? `private:${s.visual.sourceId}`
              : s.visual?.kind === 'asset'
                ? `asset:${s.visual.assetId}`
                : s.visual?.kind === 'sketchfab'
                  ? `sketchfab:${s.visual.uid}`
                  : '',
          )
          .filter(Boolean),
      ).size
    : 0;
  const href = `/workspace/drafts/${id}${proposalTaskId ? `?proposal=${proposalTaskId}` : ''}`;
  if (onPreview)
    return (
      <button type="button" className="ai-artifact-card" onClick={onPreview}>
        <span className="ai-artifact-cover">
          {images[0] ? (
            <img
              src={`${API_PUBLIC_BASE}/learning/sources/${images[0].sourceId}/file`}
              alt="Lesson illustration preview"
            />
          ) : (
            <BookOpen size={28} />
          )}
        </span>
        <span>
          <small>{proposalTaskId ? 'Proposed revision' : 'Lesson draft'}</small>
          <strong>
            {lesson?.title ?? (query.error ? 'Open lesson preview' : 'Loading your lesson…')}
          </strong>
          <span>
            {lesson
              ? `${lesson.durationMinutes} min · ${lesson.sections.length} slides${distinctModelCount > 1 ? ` · ${distinctModelCount} 3D models` : ''}${images.length > 0 ? ` · ${images.length} image${images.length === 1 ? '' : 's'}` : ''}`
              : 'Saved privately'}
          </span>
        </span>
        <ChevronRight size={19} />
      </button>
    );
  return (
    <section
      className="ai-lesson-preview"
      aria-label={proposalTaskId ? 'Lesson revision preview' : 'Lesson preview'}
    >
      <header>
        <div>
          <BookOpen size={18} />
          <strong>{proposalTaskId ? 'Proposed revision' : 'Lesson preview'}</strong>
        </div>
        <button type="button" aria-label="Close lesson preview" onClick={onClose}>
          <X size={19} />
        </button>
      </header>
      {!lesson && query.isPending && (
        <div className="ai-preview-loading">
          <LoadingState variant="block" label="Opening your lesson…" />
        </div>
      )}
      {!lesson && query.error && (
        <p role="alert">
          Preview could not load.{' '}
          <button type="button" onClick={() => void query.refetch()}>
            Try again
          </button>
        </p>
      )}
      {lesson && (
        <div className="ai-preview-scroll">
          <div className="ai-preview-title">
            <span className="ai-private-label">
              {proposalTaskId ? 'Not applied' : 'Private draft'} · {lesson.durationMinutes} minutes
            </span>
            <h2>{lesson.title}</h2>
            <details className="ai-preview-about">
              <summary>About this lesson</summary>
              <p>{lesson.summary}</p>
            </details>
          </div>
          <nav className="ai-preview-navigation" aria-label="Preview lesson sections">
            <button
              type="button"
              aria-label="Previous preview section"
              disabled={sectionIndex === 0}
              onClick={() => setSectionIndex((i) => Math.max(0, i - 1))}
            >
              ‹
            </button>
            <label>
              <span>
                Section {sectionIndex + 1} of {lesson.sections.length}
              </span>
              <select
                aria-label="Lesson preview section"
                value={sectionIndex}
                onChange={(e) => setSectionIndex(Number(e.target.value))}
              >
                {lesson.sections.map((s, i) => (
                  <option key={s.id} value={i}>
                    {i + 1}. {s.title}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              aria-label="Next preview section"
              disabled={sectionIndex >= lesson.sections.length - 1}
              onClick={() => setSectionIndex((i) => Math.min(lesson.sections.length - 1, i + 1))}
            >
              ›
            </button>
          </nav>
          <div className="lc-visual-map" aria-label="Slide visuals overview">
            {lesson.sections.map((s, idx) => {
              const hasModel =
                s.visual?.kind === 'private' ||
                s.visual?.kind === 'asset' ||
                s.activity?.scene.kind === 'model';
              const hasImage = images.some((img) => img.sectionId === s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`lc-visual-map-chip${sectionIndex === idx ? ' is-current' : ''}${hasModel ? ' has-model' : hasImage ? ' has-image' : ''}`}
                  onClick={() => setSectionIndex(idx)}
                  title={`${idx + 1}. ${s.title}${hasModel ? ' · 3D model' : hasImage ? ' · Slide image' : ''}`}
                >
                  <span>{idx + 1}</span>
                  <em>
                    {hasModel ? '3D' : hasImage ? 'Img' : s.kind === 'quiz' ? 'Quiz' : 'Text'}
                  </em>
                </button>
              );
            })}
          </div>
          {section && (
            <article className="ai-preview-section">
              <div className="ai-preview-section-heading">
                <span>{section.kind === 'quiz' ? 'Knowledge check' : section.kind}</span>
                <span>{section.minutes} min</span>
              </div>
              <h3>{section.title}</h3>
              {visualSummary && visualOverview && (
                <div className="lc-director-inline">
                  <Sparkles size={13} />
                  <span>Visuals: {visualOverview}</span>
                </div>
              )}
              {images
                .filter((image) => image.sectionId === section.id)
                .map((image) => (
                  <figure key={image.sourceId}>
                    <div className="ai-preview-imagebar">
                      <span>Lesson illustration</span>
                      <button type="button" onClick={() => setExpandedImage(image)}>
                        View full image
                      </button>
                    </div>
                    <img
                      src={`${API_PUBLIC_BASE}/learning/sources/${image.sourceId}/file`}
                      alt={`AI illustration for ${image.title}`}
                    />
                    <figcaption>AI-generated illustration · review for accuracy</figcaption>
                  </figure>
                ))}
              {(sectionVisual?.kind === 'private' ||
                sectionVisual?.kind === 'asset' ||
                section.activity?.scene.kind === 'model') && (
                <div className="ai-preview-model">
                  <LibraryModelPreview
                    key={reference}
                    title={
                      sectionVisual?.kind === 'private'
                        ? sectionVisual.title
                        : sectionVisual?.kind === 'asset'
                          ? sectionVisual.media.name
                          : (selectedModel.data?.item.title ?? 'Selected 3D model')
                    }
                    src={selectedModel.data?.item.thumbnailUrl?.replace('/api/v1', API_PUBLIC_BASE)}
                    modelUrl={selectedModel.data?.item.modelUrl?.replace(
                      '/api/v1',
                      API_PUBLIC_BASE,
                    )}
                  />
                  <span>
                    {activeAssignment?.layerRole ? <Layers size={14} /> : <Box size={15} />}
                    {activeAssignment?.layerRole ? `${activeAssignment.layerRole} · ` : ''}
                    {sectionVisual?.kind === 'private'
                      ? sectionVisual.title
                      : sectionVisual?.kind === 'asset'
                        ? sectionVisual.media.name
                        : 'Interactive 3D · open the lesson to explore'}
                  </span>
                </div>
              )}
              <AgentResponse content={section.body} />
              {section.activity?.steps
                .filter((step) => step.kind === 'choice')
                .map((step) => (
                  <div className="ai-preview-quiz" key={step.id}>
                    <h4>{step.instruction}</h4>
                    {step.kind === 'choice' &&
                      step.choices.map((choice, i) => (
                        <div key={choice.id}>
                          <span>{String.fromCharCode(65 + i)}</span>
                          {choice.label}
                        </div>
                      ))}
                    <details>
                      <summary>Review answer & explanation</summary>
                      <p>{step.explanation}</p>
                    </details>
                  </div>
                ))}
            </article>
          )}
        </div>
      )}
      <footer>
        <p>
          {proposalTaskId
            ? 'Your saved lesson stays unchanged until you apply this revision.'
            : 'Review the facts, visuals and answers before teaching.'}
        </p>
        <Link className="ai-primary" href={href}>
          {proposalTaskId ? 'Review changes in workspace' : 'Open lesson workspace'}
          <ArrowUpRight size={16} />
        </Link>
      </footer>
      <dialog
        ref={imageDialog}
        className="ai-image-dialog"
        aria-label="Lesson illustration preview"
        onCancel={() => setExpandedImage(null)}
        onClose={() => setExpandedImage(null)}
      >
        <header>
          <h2>{expandedImage?.title}</h2>
          <button
            type="button"
            aria-label="Close illustration"
            onClick={() => setExpandedImage(null)}
          >
            <X size={20} />
          </button>
        </header>
        {expandedImage && (
          <img
            src={`${API_PUBLIC_BASE}/learning/sources/${expandedImage.sourceId}/file`}
            alt={`Full illustration for ${expandedImage.title}`}
          />
        )}
        <p>AI-generated illustration · review for accuracy</p>
      </dialog>
    </section>
  );
}
