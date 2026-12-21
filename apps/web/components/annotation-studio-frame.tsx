'use client';

import type { AnnotationStudioDocument } from '@lessoncloud/types';
import { AnnotationStudioNative } from './annotation-studio-native';

/** Platform-owned 3D annotation editor used in authoring and learner views. */
export function AnnotationStudioFrame({
  document,
  modelUrl,
  title = '3D lesson',
  mode = 'edit',
  modelFormat = 'glb',
  onChange,
  onClose,
  attribution,
}: {
  document?: AnnotationStudioDocument | null;
  modelUrl?: string;
  modelFormat?: string;
  title?: string;
  mode?: 'edit' | 'play';
  attribution?: AnnotationStudioDocument['scene']['model_attribution'];
  onChange?: (document: AnnotationStudioDocument, model: Blob, newModel: boolean) => void;
  onClose?: () => void;
}) {
  const sceneDocument =
    document && attribution
      ? { ...document, scene: { ...document.scene, model_attribution: attribution } }
      : document;
  return (
    <div className="annotation-studio-frame">
      <AnnotationStudioNative
        document={sceneDocument}
        modelUrl={modelUrl}
        title={title}
        mode={mode}
        modelFormat={modelFormat}
        onChange={onChange}
        onClose={onClose}
      />
    </div>
  );
}
