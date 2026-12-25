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
} from 'lucide-react';
import {
  PRESENTATION_TEMPLATES,
  appendPresentationSlide,
  duplicatePresentationSlide,
  movePresentationSlide,
  removePresentationSlide,
  scaffoldDeck,
  slideScenes,
  type LessonPlan,
  type PresentationDeck,
  type Slide,
} from '@lessoncloud/types';
import { LessonSectionVisualPicker } from './lesson-section-visual';
import { LessonSectionVisual } from './lesson-section-visual';

type Section = LessonPlan['sections'][number];

export function PresentationSlideEditor({
  section,
  onChange,
  onCreateWithLeo,
  onEditModel,
  activeSlide,
  setSlideIndex,
  leoDisabled = false,
}: {
  section: Section;
  onChange: (section: Section) => void;
  onCreateWithLeo: () => void;
  onEditModel: () => void;
  activeSlide: number;
  setSlideIndex: (index: number) => void;
  leoDisabled?: boolean;
}) {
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
              value={slide.scene ?? 'split'}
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
          <button type="button" className="presentation-tool-button" onClick={onCreateWithLeo} disabled={leoDisabled}>
            <Sparkles size={15} aria-hidden /> Create slide with Leo
          </button>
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
              <span className="presentation-slide-thumb-preview" data-layout={item.scene ?? 'split'}>
                <b>{item.question || item.step}</b>
                {section.visual?.kind !== 'none' && section.visual ? <span className="presentation-slide-thumb-model"><Box size={18} /></span> : null}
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

          <div className="presentation-slide-canvas" data-layout={slide.scene ?? 'split'} data-text-size={slide.textSize ?? 'regular'} data-alignment={slide.alignment ?? 'left'}>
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
              {slide.blocks.filter((block) => block.kind === 'list').map((block, blockIndex) => (
                <label className="presentation-slide-list-editor" key={blockIndex}>
                  <span>Bullet points</span>
                  <textarea
                    aria-label="Slide bullet points, one per line"
                    value={block.items.join('\n')}
                    onChange={(event) => {
                      const items = event.target.value.split('\n').map((item) => item.trim()).filter(Boolean).slice(0, 6);
                      const blocks = slide.blocks.flatMap((candidate) =>
                        candidate !== block || !items.length
                          ? candidate === block ? [] : [candidate]
                          : [{ kind: 'list', items } as Slide['blocks'][number]],
                      );
                      updateSlide({ ...slide, blocks });
                    }}
                  />
                  <button type="button" className="presentation-inline-remove" onClick={() => updateSlide({ ...slide, blocks: slide.blocks.filter((candidate) => candidate !== block) })}>Remove list</button>
                </label>
              ))}
            </div>
            {section.visual && section.visual.kind !== 'none' ? (
              <div className="presentation-slide-model-preview relative isolate" aria-label="Selected 3D model preview">
                <LessonSectionVisual visual={section.visual} />
                <button
                  type="button"
                  aria-label="Edit 3D model"
                  className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white shadow-md hover:brightness-110 focus-visible:ring-2 focus-visible:ring-white"
                  onClick={onEditModel}
                >
                  <Pencil size={15} aria-hidden /> Edit
                </button>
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
