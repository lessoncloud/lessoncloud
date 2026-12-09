'use client';
import { useEffect, useRef, useState } from 'react';
import { annotationStudioDocumentSchema, type AnnotationStudioDocument } from '@void-space/types';
import { studioContentSignature } from '../lib/annotation-studio';
import { Notice } from './learning-ui';
/** An opaque-origin frame keeps the supplied renderer away from cookies, storage and parent DOM. */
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
  const frame = useRef<HTMLIFrameElement>(null),
    callbacks = useRef({ onChange, onClose });
  callbacks.current = { onChange, onClose };
  const initial = useRef({ document, modelUrl, title, mode, attribution, modelFormat }),
    [error, setError] = useState(''),
    [opened, setOpened] = useState(false);
  const lastPublished = useRef<string | undefined>(undefined);
  if (lastPublished.current === undefined) {
    const baseline = annotationStudioDocumentSchema.safeParse(initial.current.document);
    lastPublished.current = baseline.success ? studioContentSignature(baseline.data) : '';
  }
  const hasThumbnail = useRef(!!initial.current.document?.thumbnail);
  useEffect(() => {
    const controller = new AbortController();
    let started = false;
    const listen = async (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        event.data?.channel !== 'dam-annotation-studio'
      )
        return;
      if (event.data.type === 'ready' && !started) {
        started = true;
        try {
          const props = initial.current;
          let model: Blob | undefined;
          if (props.modelUrl) {
            const res = await fetch(props.modelUrl, {
              credentials: 'include',
              signal: controller.signal,
            });
            if (!res.ok)
              throw Error('The lesson model could not be opened. Check your access and try again.');
            model = await res.blob();
            if (model.size > 50 * 1024 * 1024)
              throw Error('The studio supports model files up to 50 MB.');
          }
          if (!controller.signal.aborted)
            frame.current?.contentWindow?.postMessage(
              { channel: 'dam-annotation-studio', type: 'init', ...props, model },
              '*',
            );
        } catch (e) {
          if (!controller.signal.aborted) setError((e as Error).message);
        }
      }
      if (event.data.type === 'opened') setOpened(true);
      if (event.data.type === 'close') callbacks.current.onClose?.();
      if (event.data.type === 'error') setError(String(event.data.message).slice(0, 500));
      if (event.data.type === 'change' && initial.current.mode === 'edit') {
        const result = annotationStudioDocumentSchema.safeParse(event.data.document);
        if (!result.success) {
          setError('These annotations could not be saved: ' + result.error.issues[0]?.message);
          return;
        }
        if (!(event.data.model instanceof Blob) || event.data.model.size > 50 * 1024 * 1024) {
          setError('The studio needs a model under 50 MB before saving.');
          return;
        }
        const signature = studioContentSignature(result.data);
        const firstThumbnail = !!result.data.thumbnail && !hasThumbnail.current;
        if (signature === lastPublished.current && !firstThumbnail) return;
        if (result.data.thumbnail) hasThumbnail.current = true;
        lastPublished.current = signature;
        setError('');
        callbacks.current.onChange?.(result.data, event.data.model, !!event.data.newModel);
      }
    };
    window.addEventListener('message', listen);
    return () => {
      controller.abort();
      window.removeEventListener('message', listen);
    };
  }, []);
  return (
    <div className="annotation-studio-frame">
      {error && <Notice error>{error}</Notice>}
      {!opened && !error && (
        <p className="studio-opening" role="status">
          Opening the 3D studio…
        </p>
      )}
      <iframe
        ref={frame}
        title={`${title} — ${mode === 'edit' ? 'annotation editor' : 'interactive 3D lesson'}`}
        src="/annotation-studio/index.html"
        onLoad={() =>
          frame.current?.contentWindow?.postMessage(
            { channel: 'dam-annotation-studio', type: 'ping' },
            '*',
          )
        }
        sandbox="allow-scripts allow-downloads"
        allow="fullscreen"
        allowFullScreen
      />
    </div>
  );
}
