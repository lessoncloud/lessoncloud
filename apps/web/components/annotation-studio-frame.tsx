'use client';
import { useMemo, type ReactNode } from 'react';
import type { LessonModelCache } from '../lib/lesson-model-cache';

import type { AnnotationStudioDocument } from '@lessoncloud/types';
import { AnnotationStudioNative } from './annotation-studio-native';

/** Platform-owned 3D annotation editor used in authoring and learner views. */
export function AnnotationStudioFrame({
  document,
  modelUrl,
  modelCache,
  title = '3D Model',
  mode = 'edit',
  modelFormat = 'glb',
  onChange,
  onClose,
  attribution,
  minimal,
  onAddMarkers,
  markerContext,
  toolbarStart,
  toolbarEnd,
  onAr,
  saveFailed,
}: {
  document?: AnnotationStudioDocument | null;
  modelUrl?: string;
  modelCache?: LessonModelCache;
  modelFormat?: string;
  title?: string;
  mode?: 'edit' | 'play';
  attribution?: AnnotationStudioDocument['scene']['model_attribution'];
  onChange?: (document: AnnotationStudioDocument, model: Blob, newModel: boolean) => void;
  onClose?: () => void;
  /** Model first, with tools on hover (see AnnotationStudioNative). */
  minimal?: boolean;
  onAddMarkers?: (document: AnnotationStudioDocument) => Promise<void>;
  markerContext?: { topic?: string; audience?: string };
  toolbarStart?: ReactNode;
  toolbarEnd?: ReactNode;
  onAr?: () => void;
  /** The page around the editor could not store the last change. */
  saveFailed?: boolean;
}) {
  const sceneDocument = useMemo(
    () =>
      document && attribution
        ? { ...document, scene: { ...document.scene, model_attribution: attribution } }
        : document,
    [document, attribution],
  );
  return (
    <div className="annotation-studio-frame">
      <AnnotationStudioNative
        document={sceneDocument}
        modelUrl={modelUrl}
        modelCache={modelCache}
        title={title}
        mode={mode}
        modelFormat={modelFormat}
        onChange={onChange}
        onClose={onClose}
        onAddMarkers={onAddMarkers}
        markerContext={markerContext}
        minimal={minimal}
        toolbarStart={toolbarStart}
        toolbarEnd={toolbarEnd}
        onAr={onAr}
        saveFailed={saveFailed}
      />
    </div>
  );
}
