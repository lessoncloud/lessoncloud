'use client';
import { useEffect, useRef, useState } from 'react';
import {
  showPicture,
  sketchfabModelId,
  type LessonPlan,
  type SketchfabModel,
} from '@lessoncloud/types';
import dynamic from 'next/dynamic';
import { LoadingState, MODEL_HINTS } from './orbit-loader';
const ModelStage = dynamic(() => import('./model-stage').then((m) => m.ModelStage), {
  ssr: false,
  loading: () => (
    <LoadingState variant="block" label="Loading section model…" hints={MODEL_HINTS} />
  ),
});
import { ModelPicker } from './model-picker';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';
import { action, control } from './learning-ui';
import { LessonPicture } from './lesson-picture';
import { PictureEditor } from './picture-editor';
import { InlineProblem } from './ui/problem';

type Section = LessonPlan['sections'][number];
type Visual = NonNullable<Section['visual']>;
export function LessonSectionVisual({ visual, sourceUrl }: { visual: Visual; sourceUrl?: string }) {
  if (visual.kind === 'none') return null;
  if (visual.kind === 'picture') return <LessonPicture picture={visual} src={sourceUrl} />;
  if (visual.kind === 'sketchfab') return <LibraryCopy uid={visual.uid} title={visual.title} />;
  return (
    <figure className="section-model-view">
      <ModelStage
        className="lesson-model-canvas"
        key={visual.kind === 'private' ? visual.sourceId : visual.media.versionId}
        presentation
        cid={visual.kind === 'asset' ? visual.media.cid : null}
        sourceUrl={
          sourceUrl ??
          (visual.kind === 'private'
            ? `${API_PUBLIC_BASE}/learning/library/${visual.sourceId}/file`
            : undefined)
        }
        format={visual.kind === 'private' ? 'glb' : visual.media.format}
        name={visual.kind === 'private' ? visual.title : visual.media.name}
        polycount={visual.kind === 'private' ? null : visual.media.polycount}
      />
      <figcaption>{visual.kind === 'private' ? visual.title : visual.media.name}</figcaption>
    </figure>
  );
}

export function LessonSectionVisualPicker({
  section,
  onChange,
}: {
  section: Section;
  onChange: (next: Section) => void;
}) {
  const [query, setQuery] = useState(''),
    [results, setResults] = useState<SketchfabModel[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );
  const locked = section.activity?.steps.some((s) => ['identify', 'operate'].includes(s.kind));
  const setVisual = (visual?: Visual) => {
    const { visual: _old, ...rest } = section;
    const { annotationStudio: _studio, ...withoutStudio } = rest;
    const next = visual ? { ...withoutStudio, visual } : withoutStudio;
    // The slides leave room for a new picture, as they do for one Leo draws.
    const placed = visual?.kind === 'picture' && _old?.kind !== 'picture' && section.slides;
    onChange(placed ? { ...next, slides: { ...placed, slides: showPicture(placed.slides) } } : next);
  };
  async function selectModel(reference: string) {
    const token = ++request.current;
    setBusy(true);
    setError('');
    try {
      const [kind, id] = reference.split(':');
      if (kind === 'private') {
        const { item } = await apiFetch<{ item: { title: string } }>(
          `/learning/model-picker/selected?reference=${encodeURIComponent(reference)}`,
        );
        if (token !== request.current) return;
        setVisual({
          kind: 'private',
          sourceId: id!,
          title: item.title.slice(0, 200),
        });
      } else {
        const { asset } = await apiFetch<{
          asset: {
            id: string;
            name: string;
            versionId: string;
            cid: string;
            format: string;
            polycount: number | null;
          };
        }>(`/learning/lesson-plans/assets/${id}`);
        if (token !== request.current) return;
        setVisual({
          kind: 'asset',
          assetId: asset.id,
          media: {
            versionId: asset.versionId,
            cid: asset.cid,
            format: asset.format,
            name: asset.name,
            polycount: asset.polycount,
          },
        });
      }
    } catch (e) {
      if (token === request.current) setError((e as Error).message);
    } finally {
      if (token === request.current) setBusy(false);
    }
  }
  async function search() {
    const token = ++request.current;
    setBusy(true);
    setError('');
    try {
      const uid = sketchfabModelId(query);
      const data = uid
        ? await apiFetch<{ model: SketchfabModel }>(`/tools/sketchfab/models/${uid}`).then((r) => [
            r.model,
          ])
        : await apiFetch<{ models: SketchfabModel[] }>(
            `/tools/sketchfab/find?q=${encodeURIComponent(query.trim())}`,
          ).then((r) => r.models);
      if (token === request.current) {
        setResults(data);
        if (!data.length)
          setError(
            'No models matched. Try another name, paste a Sketchfab link, or keep the lesson model.',
          );
      }
    } catch (e) {
      if (token === request.current) setError((e as Error).message);
    } finally {
      if (token === request.current) setBusy(false);
    }
  }
  return (
    <section className="section-visual-picker" aria-label="Section model">
      <header>
        <strong>Model or picture for this section</strong>
        <p>
          Show a 3D model, keep the lesson’s model, or use a picture that explains this section:
          one Leo draws, or one from your other lessons.
        </p>
      </header>
      {locked ? (
        <p>
          This activity checks specific model parts. Keep its model and reviewed pins together; edit
          them in the Annotations tab.
        </p>
      ) : (
        <>
          <div className="section-visual-actions">
            <ModelPicker
              label="Choose a model for this section"
              value={
                section.visual?.kind === 'private'
                  ? `private:${section.visual.sourceId}`
                  : section.visual?.kind === 'asset'
                    ? `asset:${section.visual.assetId}`
                    : ''
              }
              onChange={(r) => void selectModel(r)}
              disabled={busy}
            />
            <button
              type="button"
              className={action}
              disabled={!section.visual || busy}
              onClick={() => setVisual()}
            >
              {section.visual?.kind === 'picture' ? 'Remove picture' : 'Use lesson model'}
            </button>
            <button
              type="button"
              className={action}
              disabled={busy || section.visual?.kind === 'none'}
              onClick={() => setVisual({ kind: 'none' })}
            >
              No visual here
            </button>
          </div>
          <PictureEditor section={section} onVisual={setVisual} />
          <details>
            <summary>Find on Sketchfab or paste a model link</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
            >
              <label>
                Model name or Sketchfab link
                <input
                  className={control}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Heart cross-section, valves…"
                  maxLength={1000}
                />
              </label>
              <button className={action} disabled={busy || query.trim().length < 3}>
                {busy ? 'Finding models…' : 'Find models'}
              </button>
            </form>
            <div className="section-model-results">
              {results.map((model) => (
                <button
                  key={model.uid}
                  type="button"
                  className="section-model-result"
                  disabled={busy}
                  onClick={() => {
                    setVisual({
                      kind: 'sketchfab',
                      uid: model.uid,
                      title: model.name.slice(0, 200),
                    });
                    setResults([]);
                  }}
                >
                  {model.thumbnail ? (
                    <img
                      src={model.thumbnail}
                      alt={`Preview of ${model.name}`}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span>Preview unavailable</span>
                  )}
                  <strong>{model.name}</strong>
                  <span>
                    {model.author} · {model.license}
                  </span>
                  <span>Use in this section</span>
                </button>
              ))}
            </div>
          </details>
          <p>
            Or <a href="/workspace/sources">upload your own model in My sources</a>, then choose
            it above. Skip this to keep studying without another model.
          </p>
        </>
      )}
      {section.visual && (
        <p role="status">
          {section.visual.kind === 'none'
            ? 'No visual selected for this section.'
            : section.visual.kind === 'asset'
              ? section.visual.media.name
              : section.visual.title}
        </p>
      )}
      {error && <InlineProblem>{error}</InlineProblem>}
    </section>
  );
}

/**
 * A Sketchfab model, shown from the teacher's own library in LessonCloud's viewer. If it hasn't
 * been saved yet, the teacher can save it here: it is downloaded into MSS once, then shown from
 * there. Sketchfab's own player is never embedded.
 */
export function LibraryCopy({ uid, title }: { uid: string; title: string }) {
  const [state, setState] = useState<
    { kind: 'looking' } | { kind: 'ready'; id: string; title: string } | { kind: 'missing' } | { kind: 'adding' } | { kind: 'failed'; message: string }
  >({ kind: 'looking' });
  useEffect(() => {
    let live = true;
    setState({ kind: 'looking' });
    apiFetch<{ model: { id: string; title: string } | null }>(`/learning/library/sketchfab/${uid}`)
      .then((r) => live && setState(r.model ? { kind: 'ready', ...r.model } : { kind: 'missing' }))
      .catch(() => live && setState({ kind: 'missing' }));
    return () => {
      live = false;
    };
  }, [uid]);
  const add = async () => {
    setState({ kind: 'adding' });
    try {
      const { saveSketchfabModel } = await import('../lib/annotation-studio');
      const id = await saveSketchfabModel(uid, title);
      setState({ kind: 'ready', id, title });
    } catch (error) {
      setState({ kind: 'failed', message: (error as Error).message });
    }
  };
  if (state.kind === 'ready')
    return (
      <figure className="section-model-view">
        <ModelStage
          className="lesson-model-canvas"
          key={state.id}
          presentation
          cid={null}
          sourceUrl={`${API_PUBLIC_BASE}/learning/library/${state.id}/file`}
          format="glb"
          name={state.title}
          polycount={null}
        />
        <figcaption>{state.title}</figcaption>
      </figure>
    );
  if (state.kind === 'looking' || state.kind === 'adding')
    return (
      <LoadingState
        variant="block"
        label={state.kind === 'adding' ? `Adding “${title}” to your library…` : 'Loading section model…'}
        hints={MODEL_HINTS}
      />
    );
  return (
    <figure className="section-model-view section-model-missing">
      <div>
        <strong>“{title}” isn’t in your library yet</strong>
        <p>
          {state.kind === 'failed'
            ? state.message
            : 'Add it once and it will show here in LessonCloud’s viewer, with its labels.'}
        </p>
        <button type="button" className={action} onClick={() => void add()}>
          Add it to my library
        </button>
      </div>
    </figure>
  );
}
