'use client';

import {
  ArrowDown,
  ArrowUp,
  AlignCenter,
  AlignLeft,
  Box,
  Copy,
  LayoutTemplate,
  ListPlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Undo2,
  Redo2,
} from 'lucide-react';
import {
  PRESENTATION_TEMPLATES,
  appendPresentationSlide,
  duplicatePresentationSlide,
  movePresentationSlide,
  removePresentationSlide,
  scaffoldDeck,
  slideScenes,
  sceneFor,
  teachingLayouts,
  teachingSlide,
  type TeachingLayout,
  type LessonPlan,
  type PresentationDeck,
  type Slide,
} from '@lessoncloud/types';
import { Image as ImageIcon } from 'lucide-react';
import { LessonSectionVisualPicker } from './lesson-section-visual';
import { LessonModelView } from './lesson-model-view';

type Section = LessonPlan['sections'][number];

export function PresentationSlideEditor({
  section,
  onChange,
  onCreateWithLeo,
  onEditModel,
  activeSlide,
  setSlideIndex,
  leoDisabled = false,
  onUndo,
  onRedo,
}: {
  section: Section;
  onChange: (section: Section) => void;
  onCreateWithLeo?: () => void;
  onEditModel: () => void;
  activeSlide: number;
  setSlideIndex: (index: number) => void;
  leoDisabled?: boolean;
  /** Absent when there is nothing to undo or redo. */
  onUndo?: () => void;
  onRedo?: () => void;
}) {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const deck = section.slides ?? scaffoldDeck('freeform', {
    title: section.title,
    body: section.body,
    parts: [],
  });
  const slideIndex = Math.min(activeSlide, deck.slides.length - 1);
  const slide = deck.slides[slideIndex]!;
  const template = PRESENTATION_TEMPLATES.find((item) => item.id === deck.template);

  function updateDeck(next: PresentationDeck, nextIndex = slideIndex) {
    onChange({ ...section, slides: next });
    setSlideIndex(Math.min(nextIndex, next.slides.length - 1));
  }

  function updateSlide(next: Slide) {
    updateDeck({
      ...deck,
      slides: deck.slides.map((item, index) => (index === slideIndex ? next : item)),
    });
  }

  function addSlide() {
    if (deck.slides.length >= 6) return;
    const next: Slide = {
      step: 'New slide',
      question: 'Slide title',
      text: '',
      say: '',
      blocks: [],
      scene: 'split',
    };
    updateDeck(appendPresentationSlide(deck, next), deck.slides.length);
  }

  function duplicateSlide() {
    if (deck.slides.length >= 6) return;
    updateDeck(duplicatePresentationSlide(deck, slideIndex), slideIndex + 1);
  }

  function moveSlide(delta: -1 | 1) {
    const target = slideIndex + delta;
    if (target < 0 || target >= deck.slides.length) return;
    updateDeck(movePresentationSlide(deck, slideIndex, delta), target);
  }

  function removeSlide() {
    if (deck.slides.length <= 2) return;
    updateDeck(removePresentationSlide(deck, slideIndex), Math.max(0, slideIndex - 1));
  }

  function openModelPicker() {
    const picker = document.getElementById('slide-model-picker') as HTMLDetailsElement | null;
    if (picker) {
      picker.open = true;
      picker.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  return (
    <div className="presentation-editor" aria-label="Presentation slide editor">
      <div className="presentation-editor-toolbar" role="toolbar" aria-label="Slide tools">
        <div className="presentation-editor-tool-group">
          <button type="button" className="presentation-tool-button presentation-history-button"
            onClick={onUndo} disabled={!onUndo}
            aria-label="Undo" aria-keyshortcuts={mac ? 'Meta+Z' : 'Control+Z'}
            title={mac ? 'Undo (⌘Z)' : 'Undo (Ctrl+Z)'}>
            <Undo2 size={16} aria-hidden />
          </button>
          <button type="button" className="presentation-tool-button presentation-history-button"
            onClick={onRedo} disabled={!onRedo}
            aria-label="Redo" aria-keyshortcuts={mac ? 'Meta+Shift+Z' : 'Control+Y Control+Shift+Z'}
            title={mac ? 'Redo (⇧⌘Z)' : 'Redo (Ctrl+Y)'}>
            <Redo2 size={16} aria-hidden />
          </button>
          <span className="presentation-tool-divider" aria-hidden />
          {deck.template !== 'freeform' && (
            <button type="button" className="presentation-tool-button" title="Keep slide content and use plain layouts"
              onClick={() => updateDeck({ template: 'freeform', slides: deck.slides.map(item => ({
                ...item, scene: item.text || item.blocks.length ? 'split' : 'stage',
              })) })}>Freeform 3D</button>
          )}
          <label className="presentation-layout-control">
            <LayoutTemplate size={16} aria-hidden />
            <span className="sr-only">Slide layout</span>
            <select
              value={sceneFor(slide, slideIndex)}
              onChange={(event) => updateSlide({ ...slide, scene: event.target.value as NonNullable<Slide['scene']> })}
            >
              {slideScenes.map((scene) => <option key={scene} value={scene}>{scene[0]!.toUpperCase() + scene.slice(1)} layout</option>)}
            </select>
          </label>
          <label className="presentation-layout-control">
            <span className="sr-only">Text size</span>
            <select
              aria-label="Text size"
              value={slide.textSize ?? 'regular'}
              onChange={(event) => updateSlide({ ...slide, textSize: event.target.value as NonNullable<Slide['textSize']> })}
            >
              <option value="regular">Regular text</option>
              <option value="large">Large title</option>
            </select>
          </label>
          <button
            type="button"
            className="presentation-tool-button"
            aria-label={slide.alignment === 'center' ? 'Align text left' : 'Align text center'}
            aria-pressed={slide.alignment === 'center'}
            title={slide.alignment === 'center' ? 'Align text left' : 'Align text center'}
            onClick={() => updateSlide({ ...slide, alignment: slide.alignment === 'center' ? 'left' : 'center' })}
          >
            {slide.alignment === 'center' ? <AlignCenter size={15} /> : <AlignLeft size={15} />}
          </button>
          <button type="button" className="presentation-tool-button" onClick={() => updateSlide({ ...slide, text: slide.text ? `${slide.text}\n` : 'Add a supporting sentence.' })}>
            Text
          </button>
          <button
            type="button"
            className="presentation-tool-button"
            onClick={() => updateSlide({ ...slide, blocks: [...slide.blocks, { kind: 'list', items: ['New point'] } as Slide['blocks'][number]].slice(0, 6) })}
            disabled={slide.blocks.length >= 6}
          >
            <ListPlus size={15} aria-hidden /> Bullet list
          </button>
          <button type="button" className="presentation-tool-button" onClick={openModelPicker}>
            <Box size={15} aria-hidden /> Add 3D model
          </button>
        </div>
        <div className="presentation-editor-tool-group">
          <label className="presentation-layout-control">
            <select aria-label="Insert teaching layout" value="" disabled={deck.slides.length >= 6}
              onChange={(event) => {
                const layout = event.target.value as TeachingLayout;
                if (!layout) return;
                const labels = section.annotationStudio?.annotations.map(a => a.label.trim()).filter(Boolean) ?? [];
                const next = teachingSlide(layout, section.title, section.body, labels);
                updateDeck(appendPresentationSlide(deck, next), deck.slides.length);
              }}>
              <option value="" disabled>{deck.slides.length >= 6 ? 'Slide limit reached' : 'Insert teaching layout'}</option>
              {Object.entries(teachingLayouts).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          {onCreateWithLeo && <button type="button" className="presentation-tool-button" onClick={onCreateWithLeo} disabled={leoDisabled}>
            <Sparkles size={15} aria-hidden /> Create slide with Leo
          </button>}
          <button type="button" className="presentation-tool-button" onClick={addSlide} disabled={deck.slides.length >= 6}>
            <Plus size={15} aria-hidden /> Add slide
          </button>
        </div>
      </div>

      <div className="presentation-editor-workspace">
        <nav className="presentation-slide-rail" aria-label="Slides in this section">
          <div className="presentation-slide-rail-heading">
            <strong>Slides</strong>
            <span>{deck.slides.length}</span>
          </div>
          {deck.slides.map((item, index) => (
            <button
              key={`${section.id}-${index}`}
              type="button"
              className="presentation-slide-thumb"
              aria-current={index === slideIndex ? 'true' : undefined}
              onClick={() => setSlideIndex(index)}
            >
              <span className="presentation-slide-thumb-preview" data-layout={sceneFor(item, index)}>
                <b>{item.question || item.step}</b>
                {section.visual?.kind !== 'none' && section.visual ? <span className="presentation-slide-thumb-model">{section.visual.kind === 'picture' ? <ImageIcon size={18} /> : <Box size={18} />}</span> : null}
              </span>
              <span className="presentation-slide-thumb-caption"><b>{index + 1}</b>{item.step || `Slide ${index + 1}`}</span>
            </button>
          ))}
          <button type="button" className="presentation-add-thumb" onClick={addSlide} disabled={deck.slides.length >= 6}>
            <Plus size={16} aria-hidden /> Add slide
          </button>
        </nav>

        <div className="presentation-slide-workarea">
          <div className="presentation-slide-workarea-heading">
            <span>{template?.name ?? 'Presentation'} · Slide {slideIndex + 1} of {deck.slides.length}</span>
            <div>
              <button type="button" aria-label="Move slide up" title="Move slide up" onClick={() => moveSlide(-1)} disabled={slideIndex === 0}><ArrowUp size={16} /></button>
              <button type="button" aria-label="Move slide down" title="Move slide down" onClick={() => moveSlide(1)} disabled={slideIndex === deck.slides.length - 1}><ArrowDown size={16} /></button>
              <button type="button" aria-label="Duplicate slide" title="Duplicate slide" onClick={duplicateSlide} disabled={deck.slides.length >= 6}><Copy size={16} /></button>
              <button type="button" aria-label="Delete slide" title="Delete slide" onClick={removeSlide} disabled={deck.slides.length <= 2}><Trash2 size={16} /></button>
            </div>
          </div>

          <div className="presentation-slide-canvas" data-layout={sceneFor(slide, slideIndex)} data-text-size={slide.textSize ?? 'regular'} data-alignment={slide.alignment ?? 'left'}>
            <div className="presentation-slide-canvas-copy">
              <label className="presentation-slide-step">
                <span>Slide label</span>
                <input aria-label="Slide label" maxLength={24} value={slide.step} onChange={(event) => updateSlide({ ...slide, step: event.target.value })} />
              </label>
              <input
                className="presentation-slide-question"
                aria-label="Slide title or question"
                placeholder="Add a title or question"
                maxLength={200}
                value={slide.question}
                onChange={(event) => updateSlide({ ...slide, question: event.target.value })}
              />
              <textarea
                className="presentation-slide-body"
                aria-label="Slide text"
                placeholder="Add a short explanation students can read from the back of the room."
                maxLength={400}
                value={slide.text}
                onChange={(event) => updateSlide({ ...slide, text: event.target.value })}
              />
              {slide.blocks.map((block, index) => {
                function replace(next?: Slide['blocks'][number]) {
                  updateSlide({ ...slide, blocks: slide.blocks.flatMap((item, i) =>
                    i !== index ? [item] : next ? [next] : []) });
                }
                if (block.kind === 'steps' || block.kind === 'list') {
                  const minimum = block.kind === 'steps' ? 2 : 1;
                  const limit = block.kind === 'steps' ? 5 : 6;
                  return (
                    <div className="presentation-slide-list-editor" key={index}>
                      <span>{block.kind === 'steps' ? 'Process steps' : 'Bullet points'}</span>
                      {block.items.map((value, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input className="min-w-0 flex-1" aria-label={`Point ${i + 1}`}
                            maxLength={block.kind === 'steps' ? 120 : 200} value={value}
                            onChange={e => replace({ ...block, items: block.items.map((v, j) => j === i ? e.target.value : v) })} />
                          <button type="button" disabled={block.items.length <= minimum} aria-label={`Remove point ${i + 1}`}
                            onClick={() => replace({ ...block, items: block.items.filter((_, j) => i !== j) })}>×</button>
                        </div>
                      ))}
                      <button type="button" disabled={block.items.length >= limit}
                        onClick={() => replace({ ...block, items: [...block.items, 'New point'] })}>Add point</button>
                      <button type="button" onClick={() => replace()}>Remove list</button>
                    </div>
                  );
                }
                if (block.kind === 'board' || block.kind === 'reveal' || block.kind === 'parts') {
                  const fields = block.kind === 'board' ? ['left', 'right']
                    : block.kind === 'reveal' ? ['label', 'answer'] : ['prompt'];
                  return <div key={index} className="presentation-slide-list-editor">
                    {fields.map(field => <label key={field}>
                      {field === 'left' ? 'Left column' : field === 'right' ? 'Right column'
                        : field === 'answer' ? 'Hidden answer' : field === 'label' ? 'Reveal button' : 'Detail prompt'}
                      <textarea value={String(Reflect.get(block, field) ?? '')}
                        maxLength={field === 'answer' ? 600 : field === 'prompt' ? 160 : 40}
                        onChange={e => replace({ ...block, [field]: e.target.value })} />
                    </label>)}
                    <button type="button" onClick={() => replace()}>Remove {block.kind}</button>
                  </div>;
                }
                return null;
              })}
            </div>
            {section.visual && section.visual.kind !== 'none' ? (
              <div className="presentation-slide-model-preview relative isolate" aria-label={section.visual.kind === 'picture' ? 'Section picture' : 'Selected 3D model preview'}>
                <LessonModelView section={section} minimal />
                {section.visual.kind === 'picture' ? null : <button
                  type="button"
                  aria-label="Edit 3D model"
                  className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white shadow-md hover:brightness-110 focus-visible:ring-2 focus-visible:ring-white"
                  onClick={onEditModel}
                >
                  <Pencil size={15} aria-hidden /> Edit
                </button>}
              </div>
            ) : (
              <div className="presentation-slide-model-empty">
                <Box size={28} aria-hidden />
                <strong>Make this slide 3D</strong>
                <span>Add a model from your library or Sketchfab.</span>
                <button type="button" onClick={openModelPicker}>Choose a model</button>
              </div>
            )}
          </div>

          <div className="presentation-slide-notes-row">
            <label>
              <span>Speaker notes</span>
              <textarea
                aria-label="Speaker notes for this slide"
                maxLength={400}
                placeholder="Private delivery notes and questions for this slide."
                value={slide.say}
                onChange={(event) => updateSlide({ ...slide, say: event.target.value })}
              />
            </label>
            <p>Keep on-slide text brief. Put explanations and delivery cues in speaker notes.</p>
          </div>

          <details id="slide-model-picker" className="presentation-model-picker">
            <summary><Box size={16} aria-hidden /> 3D model for this section <span>{section.visual && section.visual.kind !== 'none' ? 'Change model' : 'Add model'}</span></summary>
            <LessonSectionVisualPicker section={section} onChange={onChange} />
          </details>
        </div>
      </div>
    </div>
  );
}
