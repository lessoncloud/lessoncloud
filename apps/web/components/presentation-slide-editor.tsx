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
  slideLabel,
  teachingLayouts,
  teachingSlide,
  type TeachingLayout,
  type LessonPlan,
  type PresentationDeck as Deck,
  type Slide,
} from '@lessoncloud/types';
import { Image as ImageIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LessonSectionVisualPicker } from './lesson-section-visual';
import { LessonModelView } from './lesson-model-view';
import { PresentationDeck, type DeckPart } from './presentation-deck';
import { PresentationBlockInspector } from './presentation-block-inspector';
import { PanelHandle } from './panel-handle';

/**
 * The size Present mode draws a slide at on this screen. The editor draws the slide at that size
 * and scales it down, so type, spacing and layout match the projected slide exactly.
 */
function useStageSize() {
  const [size, setSize] = useState({ width: 1440, height: 810 });
  useEffect(() => {
    const measure = () => {
      const width = Math.round(Math.min(1920, Math.max(1024, window.innerWidth - 48)));
      setSize({ width, height: Math.round((width * 9) / 16) });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return size;
}

/** Draws its child at a fixed design size, scaled to the width it is given. */
function ScaledSlide({
  width,
  height,
  className,
  still = false,
  children,
}: {
  width: number;
  height: number;
  className?: string;
  /** A picture only: nothing inside can be clicked or tabbed to. */
  still?: boolean;
  children: ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width]);
  return (
    <div ref={outer} className={'deck-frame ' + (className ?? '')} style={{ height: scale ? height * scale : undefined, aspectRatio: scale ? undefined : `${width} / ${height}` }}>
      {scale > 0 && (
        <div className="deck-frame-inner" inert={still} style={{ width, height, transform: `scale(${scale})` }}>
          {children}
        </div>
      )}
    </div>
  );
}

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
  const stage = useStageSize();
  const [selectedBlock, setSelectedBlock] = useState<number | null>(null);
  useEffect(() => setSelectedBlock(null), [slideIndex]);
  const hasModel = !!section.visual && section.visual.kind !== 'none';
  const isPicture = section.visual?.kind === 'picture';
  // The model's labelled parts, as Present mode shows them in "Model parts" cards.
  const parts: DeckPart[] = (() => {
    const doc = section.annotationStudio;
    if (!doc) return [];
    return [...doc.annotations]
      .sort((a, b) => a.order_index - b.order_index)
      .map((a) => {
        const t = doc.translations.find((x) => x.annotation_id === a.id);
        return { label: t?.title || a.label, body: t?.body ?? '' };
      })
      .filter((x) => x.label.trim());
  })();

  function updateDeck(next: Deck, nextIndex = slideIndex) {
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
          <button
            type="button"
            className="presentation-tool-button"
            title="Add a short sentence under the title"
            onClick={() =>
              (document.querySelector('.presentation-slide-stage [aria-label="Slide text"]') as HTMLTextAreaElement | null)?.focus()
            }
          >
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
            <Box size={15} aria-hidden /> Model or picture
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
            // A div acting as a button: the small slide inside holds real buttons, and a button
            // can't contain buttons.
            <div
              key={`${section.id}-${index}`}
              role="button"
              tabIndex={0}
              className="presentation-slide-thumb"
              aria-current={index === slideIndex ? 'true' : undefined}
              aria-label={`Slide ${index + 1}: ${slideLabel(item.step) || item.question}`}
              onClick={() => setSlideIndex(index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setSlideIndex(index);
                }
              }}
            >
              <ScaledSlide width={stage.width} height={stage.height} className="presentation-slide-thumb-real" still>
                <PresentationDeck
                  deck={deck}
                  thumb={index}
                  title={section.title}
                  parts={parts}
                  model={hasModel ? <span className="deck-thumb-model" aria-hidden>{isPicture ? <ImageIcon size={96} /> : <Box size={96} />}</span> : undefined}
                />
              </ScaledSlide>
              <span className="presentation-slide-thumb-caption"><b>{index + 1}</b>{slideLabel(item.step) || `Slide ${index + 1}`}</span>
            </div>
          ))}
          <button type="button" className="presentation-add-thumb" onClick={addSlide} disabled={deck.slides.length >= 6}>
            <Plus size={16} aria-hidden /> Add slide
          </button>
        </nav>
        <PanelHandle panel="slides" label="slide list" />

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

          <div className="presentation-slide-stage-row">
            <div className="presentation-slide-main">
            <ScaledSlide width={stage.width} height={stage.height} className="presentation-slide-stage">
              <PresentationDeck
                deck={deck}
                title={section.title}
                parts={parts}
                visualName={isPicture ? 'picture' : 'model'}
                model={
                  hasModel ? (
                    <div className="presentation-deck-model">
                      <LessonModelView section={section} minimal />
                      <button
                        type="button"
                        aria-label={isPicture ? 'Edit picture' : 'Edit 3D model'}
                        className="presentation-deck-model-edit"
                        onClick={isPicture ? openModelPicker : onEditModel}
                      >
                        <Pencil size={18} aria-hidden /> Edit
                      </button>
                    </div>
                  ) : undefined
                }
                edit={{
                  slide: slideIndex,
                  selected: selectedBlock,
                  onSelect: setSelectedBlock,
                  onText: (field, value) => updateSlide({ ...slide, [field]: value }),
                }}
              />
            </ScaledSlide>
          {!hasModel && (
            <p className="presentation-slide-model-hint">
              <Box size={15} aria-hidden /> Nothing to look at in this section yet.{' '}
              <button type="button" onClick={openModelPicker}>Choose a model or draw a picture</button>
            </p>
          )}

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
            </div>
            <PanelHandle panel="inspector" label="slide options" after />
            <PresentationBlockInspector
              deck={deck}
              slide={slide}
              selected={selectedBlock}
              onSelect={setSelectedBlock}
              onSlide={updateSlide}
            />
          </div>

          <details id="slide-model-picker" className="presentation-model-picker">
            <summary><Box size={16} aria-hidden /> Model or picture for this section <span>{hasModel ? 'Change' : 'Add'}</span></summary>
            <LessonSectionVisualPicker section={section} onChange={onChange} />
          </details>
        </div>
      </div>
    </div>
  );
}
