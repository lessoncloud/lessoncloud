'use client';
/**
 * The one way a lesson section's 3D model is shown outside its editor window: the lesson wizard's
 * result, the draft page's slide preview and the draft preview all use the same marker viewer as the
 * "Edit 3D model" window and Present, so markers, the opening view, background and lighting match.
 * A model without markers yet opens the same viewer with an empty marker list.
 */
import { useMemo } from 'react';
import type { AnnotationStudioDocument, LessonPlan } from '@lessoncloud/types';
import { API_PUBLIC_BASE } from '../lib/api';
import type { LessonModelCache } from '../lib/lesson-model-cache';
import { LazyAnnotationFrame } from './lazy-annotation-frame';
import { LibraryCopy } from './lesson-section-visual';
import { LessonPicture } from './lesson-picture';

type Section = LessonPlan['sections'][number];

/** Where a section's model file is served from: its visual, or else its activity's model. */
export function lessonModelUrl(section: Section): string | undefined {
  const v = section.visual;
  if (v?.kind === 'private') return `${API_PUBLIC_BASE}/learning/library/${v.sourceId}/file`;
  if (v?.kind === 'asset') return `${API_PUBLIC_BASE}/content/${v.media.cid}`;
  const scene = section.activity?.scene;
  if (scene?.kind === 'model' && scene.privateModelId)
    return `${API_PUBLIC_BASE}/learning/library/${scene.privateModelId}/file`;
  if (scene?.kind === 'model' && scene.media) return `${API_PUBLIC_BASE}/content/${scene.media.cid}`;
  return undefined;
}

export function lessonModelFormat(section: Section): string {
  if (section.visual?.kind === 'asset') return section.visual.media.format;
  const scene = section.activity?.scene;
  if (!section.visual && scene?.kind === 'model' && scene.media) return scene.media.format;
  return 'glb';
}

/** True when the section has a 3D model this view can show. */
export function hasLessonModel(section: Section): boolean {
  return section.visual?.kind === 'sketchfab' || !!lessonModelUrl(section);
}

export function LessonModelView({
  section,
  modelCache,
  onAddMarkers,
  markerContext,
  minimal,
}: {
  section: Section;
  modelCache?: LessonModelCache;
  onAddMarkers?: (document: AnnotationStudioDocument) => Promise<void>;
  markerContext?: { topic?: string; audience?: string };
  /** Model first, with the viewer's tools on hover: for small previews. */
  minimal?: boolean;
}) {
  const url = lessonModelUrl(section);
  // The viewer reads its markers once when it opens; reopen it when they change (for example
  // after "Done" in the editor window), not on every render.
  const markers = useMemo(() => contentKey(section.annotationStudio), [section.annotationStudio]);
  // A library model not yet copied into the workspace has no file to open; offer the copy.
  if (section.visual?.kind === 'picture') return <LessonPicture picture={section.visual} />;
  if (section.visual?.kind === 'sketchfab')
    return <LibraryCopy uid={section.visual.uid} title={section.visual.title} />;
  if (!url) return null;
  return (
    <LazyAnnotationFrame
      key={`${url}:${markers}`}
      title={section.title}
      document={section.annotationStudio ?? null}
      modelUrl={url}
      modelCache={modelCache}
      modelFormat={lessonModelFormat(section)}
      mode="play"
      minimal={minimal}
      onAddMarkers={onAddMarkers}
      markerContext={markerContext}
    />
  );
}

/** A short fingerprint of the marker document (FNV-1a over its JSON). */
function contentKey(document: AnnotationStudioDocument | null | undefined): string {
  if (!document) return 'none';
  const text = JSON.stringify(document);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36);
}
