'use client';
import { useEffect, useState } from 'react';
/**
 * The slide editor's side panel: edits the card selected on the slide, or adds a new one. Every
 * card Present mode can show is here, with the same limits as the saved lesson.
 */
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import type { PresentationDeck, Slide, SlideBlock } from '@lessoncloud/types';
import { BLOCK_NAMES } from './presentation-deck';

type Block = SlideBlock;
type Kind = Block['kind'];

const MAX_BLOCKS = 6;

const ADD_OPEN_KEY = 'lc:slide-add-open';

/** What each card does, for the "Add to slide" list. */
const ADDABLE: { kind: Kind; hint: string }[] = [
  { kind: 'list', hint: 'Short points, one per click' },
  { kind: 'steps', hint: 'A process in order' },
  { kind: 'vote', hint: 'The class votes; reveal the answer' },
  { kind: 'truefalse', hint: 'Thumbs up or down, then reveal' },
  { kind: 'reveal', hint: 'An answer behind a button' },
  { kind: 'timer', hint: 'A countdown for pair or group work' },
  { kind: 'board', hint: 'Two columns for what students say' },
  { kind: 'mystery', hint: 'A puzzle the lesson solves' },
  { kind: 'bignumber', hint: 'One striking number, shown huge' },
  { kind: 'fact', hint: 'A surprising true fact' },
  { kind: 'analogy', hint: 'An everyday comparison' },
  { kind: 'example', hint: 'Where students meet it in daily life' },
  { kind: 'myth', hint: 'A wrong idea the class flips' },
  { kind: 'terms', hint: 'Key words and their meanings' },
  { kind: 'parts', hint: 'The 3D model’s labelled parts' },
  { kind: 'photo', hint: 'A photo with its credit' },
];

function voteId(deck: PresentationDeck) {
  const used = new Set(deck.slides.flatMap((s) => s.blocks.flatMap((b) => (b.kind === 'vote' ? [b.id] : []))));
  let n = 1;
  while (used.has(`vote-${n}`)) n++;
  return `vote-${n}`;
}

/** A new card with starter text the teacher replaces. */
export function newBlock(kind: Kind, deck: PresentationDeck): Block {
  switch (kind) {
    case 'timer':
      return { kind, seconds: 60 };
    case 'vote':
      return { kind, id: voteId(deck), options: ['First option', 'Second option'] };
    case 'board':
      return { kind, left: 'Before', right: 'After' };
    case 'reveal':
      return { kind, label: 'Show the answer', answer: 'Write the answer here.' };
    case 'parts':
      return { kind, prompt: '' };
    case 'list':
      return { kind, items: ['New point'] };
    case 'photo':
      return { kind, url: 'https://', alt: 'Describe the photo', credit: 'Photographer, licence' };
    case 'fact':
      return { kind, text: 'A surprising, true fact about the topic.' };
    case 'analogy':
      return { kind, text: 'It works a bit like…' };
    case 'example':
      return { kind, text: 'Where students see this in daily life.' };
    case 'myth':
      return { kind, myth: 'A common wrong idea', truth: 'What is actually true' };
    case 'terms':
      return { kind, items: [{ term: 'Word', meaning: 'What it means' }] };
    case 'steps':
      return { kind, items: ['First step', 'Second step'] };
    case 'mystery':
      return { kind, text: 'A puzzle that opens the lesson.' };
    case 'truefalse':
      return { kind, items: [{ text: 'A statement to judge', answer: true }] };
    case 'bignumber':
      return { kind, value: '100', label: 'What this number means' };
  }
}

function Field({
  label,
  value,
  max,
  long = false,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  long?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="pbi-field">
      <span>{label}</span>
      {long ? (
        <textarea value={value} maxLength={max} rows={3} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

/** A list of short texts with add and remove, kept within the card's limits. */
function Items({
  label,
  items,
  min,
  maxItems,
  max,
  onChange,
}: {
  label: string;
  items: string[];
  min: number;
  maxItems: number;
  max: number;
  onChange: (items: string[]) => void;
}) {
  return (
    <fieldset className="pbi-items">
      <legend>{label}</legend>
      {items.map((value, i) => (
        <div key={i} className="pbi-row">
          <input
            aria-label={`${label} ${i + 1}`}
            value={value}
            maxLength={max}
            onChange={(e) => onChange(items.map((v, j) => (j === i ? e.target.value : v)))}
          />
          <button
            type="button"
            className="pbi-icon"
            disabled={items.length <= min}
            aria-label={`Remove ${label.toLowerCase()} ${i + 1}`}
            onClick={() => onChange(items.filter((_, j) => j !== i))}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="pbi-add-row"
        disabled={items.length >= maxItems}
        onClick={() => onChange([...items, 'New point'])}
      >
        <Plus size={14} aria-hidden /> Add
      </button>
    </fieldset>
  );
}

function BlockFields({
  block,
  deck,
  onChange,
}: {
  block: Block;
  deck: PresentationDeck;
  onChange: (block: Block) => void;
}) {
  switch (block.kind) {
    case 'timer':
      return (
        <>
          <label className="pbi-field">
            <span>Seconds</span>
            <input
              type="number"
              min={10}
              max={900}
              step={5}
              value={block.seconds}
              onChange={(e) =>
                onChange({ ...block, seconds: Math.min(900, Math.max(10, Math.round(Number(e.target.value) || 10))) })
              }
            />
          </label>
          <div className="pbi-chips">
            {[30, 60, 120, 180, 300].map((s) => (
              <button key={s} type="button" aria-pressed={block.seconds === s} onClick={() => onChange({ ...block, seconds: s })}>
                {s < 60 ? `${s} s` : `${s / 60} min`}
              </button>
            ))}
          </div>
        </>
      );
    case 'vote': {
      const earlier = deck.slides
        .flatMap((s) => s.blocks)
        .flatMap((b) => (b.kind === 'vote' && b.id !== block.id ? [b] : []));
      return (
        <>
          <fieldset className="pbi-items">
            <legend>Options · tick the right answer</legend>
            {block.options.map((value, i) => (
              <div key={i} className="pbi-row">
                <input
                  type="radio"
                  name={`answer-${block.id}`}
                  aria-label={`Option ${i + 1} is the right answer`}
                  checked={block.answer === i}
                  onChange={() => onChange({ ...block, answer: i })}
                />
                <input
                  aria-label={`Option ${i + 1}`}
                  value={value}
                  maxLength={80}
                  onChange={(e) => onChange({ ...block, options: block.options.map((v, j) => (j === i ? e.target.value : v)) })}
                />
                <button
                  type="button"
                  className="pbi-icon"
                  disabled={block.options.length <= 2}
                  aria-label={`Remove option ${i + 1}`}
                  onClick={() => {
                    const options = block.options.filter((_, j) => j !== i);
                    const answer =
                      block.answer === undefined || block.answer === i
                        ? undefined
                        : block.answer > i
                          ? block.answer - 1
                          : block.answer;
                    const { answer: _old, ...rest } = block;
                    onChange(answer === undefined ? { ...rest, options } : { ...rest, options, answer });
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            <div className="pbi-row-actions">
              <button
                type="button"
                className="pbi-add-row"
                disabled={block.options.length >= 6}
                onClick={() => onChange({ ...block, options: [...block.options, `Option ${block.options.length + 1}`] })}
              >
                <Plus size={14} aria-hidden /> Add option
              </button>
              {block.answer !== undefined && (
                <button
                  type="button"
                  className="pbi-add-row"
                  onClick={() => {
                    const { answer: _old, ...rest } = block;
                    onChange(rest);
                  }}
                >
                  No right answer
                </button>
              )}
            </div>
          </fieldset>
          {earlier.length > 0 && (
            <label className="pbi-field">
              <span>Show an earlier vote beside it</span>
              <select
                value={block.compareWith ?? ''}
                onChange={(e) => {
                  const { compareWith: _old, ...rest } = block;
                  onChange(e.target.value ? { ...rest, compareWith: e.target.value } : rest);
                }}
              >
                <option value="">No</option>
                {earlier.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.options.join(' / ').slice(0, 60)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      );
    }
    case 'board':
      return (
        <>
          <Field label="Left column" value={block.left} max={40} onChange={(left) => onChange({ ...block, left })} />
          <Field label="Right column" value={block.right} max={40} onChange={(right) => onChange({ ...block, right })} />
        </>
      );
    case 'reveal':
      return (
        <>
          <Field label="Button text" value={block.label} max={40} onChange={(label) => onChange({ ...block, label })} />
          <Field label="Hidden answer" long value={block.answer} max={600} onChange={(answer) => onChange({ ...block, answer })} />
        </>
      );
    case 'parts':
      return (
        <>
          <Field label="Question to ask (optional)" value={block.prompt} max={160} onChange={(prompt) => onChange({ ...block, prompt })} />
          <label className="pbi-check">
            <input
              type="checkbox"
              checked={!!block.quiz}
              onChange={(e) => {
                const { quiz: _old, ...rest } = block;
                onChange(e.target.checked ? { ...rest, quiz: true } : rest);
              }}
            />
            Guess the part: hide each name until the class answers
          </label>
          <p className="pbi-note">The parts come from the labels on this section’s 3D model.</p>
        </>
      );
    case 'list':
      return <Items label="Point" items={block.items} min={1} maxItems={6} max={200} onChange={(items) => onChange({ ...block, items })} />;
    case 'steps':
      return <Items label="Step" items={block.items} min={2} maxItems={5} max={120} onChange={(items) => onChange({ ...block, items })} />;
    case 'photo':
      return (
        <>
          <Field label="Photo link (https://…)" value={block.url} max={1000} onChange={(url) => onChange({ ...block, url })} />
          <Field label="What the photo shows" value={block.alt} max={200} onChange={(alt) => onChange({ ...block, alt })} />
          <Field label="Credit and licence" value={block.credit} max={200} onChange={(credit) => onChange({ ...block, credit })} />
        </>
      );
    case 'fact':
    case 'analogy':
    case 'example':
      return <Field label="Text" long value={block.text} max={280} onChange={(text) => onChange({ ...block, text })} />;
    case 'myth':
      return (
        <>
          <Field label="The wrong idea" long value={block.myth} max={200} onChange={(myth) => onChange({ ...block, myth })} />
          <Field label="What is true" long value={block.truth} max={300} onChange={(truth) => onChange({ ...block, truth })} />
        </>
      );
    case 'terms':
      return (
        <fieldset className="pbi-items">
          <legend>Words</legend>
          {block.items.map((x, i) => (
            <div key={i} className="pbi-pair">
              <input
                aria-label={`Word ${i + 1}`}
                value={x.term}
                maxLength={40}
                onChange={(e) => onChange({ ...block, items: block.items.map((y, j) => (j === i ? { ...y, term: e.target.value } : y)) })}
              />
              <textarea
                aria-label={`Meaning of word ${i + 1}`}
                value={x.meaning}
                maxLength={160}
                rows={2}
                onChange={(e) => onChange({ ...block, items: block.items.map((y, j) => (j === i ? { ...y, meaning: e.target.value } : y)) })}
              />
              <button
                type="button"
                className="pbi-icon"
                disabled={block.items.length <= 1}
                aria-label={`Remove word ${i + 1}`}
                onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="pbi-add-row"
            disabled={block.items.length >= 4}
            onClick={() => onChange({ ...block, items: [...block.items, { term: 'Word', meaning: 'What it means' }] })}
          >
            <Plus size={14} aria-hidden /> Add word
          </button>
        </fieldset>
      );
    case 'mystery':
      return (
        <>
          <Field label="The mystery" long value={block.text} max={280} onChange={(text) => onChange({ ...block, text })} />
          <Field
            label="The answer (optional, hidden until “Solve it”)"
            long
            value={block.answer ?? ''}
            max={300}
            onChange={(answer) => {
              const { answer: _old, ...rest } = block;
              onChange(answer.trim() ? { ...rest, answer } : rest);
            }}
          />
        </>
      );
    case 'truefalse':
      return (
        <fieldset className="pbi-items">
          <legend>Statements</legend>
          {block.items.map((x, i) => (
            <div key={i} className="pbi-pair">
              <input
                aria-label={`Statement ${i + 1}`}
                value={x.text}
                maxLength={140}
                onChange={(e) => onChange({ ...block, items: block.items.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)) })}
              />
              <div className="pbi-chips" role="radiogroup" aria-label={`Statement ${i + 1} is`}>
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    role="radio"
                    aria-checked={x.answer === v}
                    onClick={() => onChange({ ...block, items: block.items.map((y, j) => (j === i ? { ...y, answer: v } : y)) })}
                  >
                    {v ? 'True' : 'False'}
                  </button>
                ))}
              </div>
              <input
                aria-label={`Why, for statement ${i + 1} (optional)`}
                placeholder="Why (optional)"
                value={x.why ?? ''}
                maxLength={200}
                onChange={(e) =>
                  onChange({
                    ...block,
                    items: block.items.map((y, j) => {
                      if (j !== i) return y;
                      const { why: _old, ...rest } = y;
                      return e.target.value.trim() ? { ...rest, why: e.target.value } : rest;
                    }),
                  })
                }
              />
              <button
                type="button"
                className="pbi-icon"
                disabled={block.items.length <= 1}
                aria-label={`Remove statement ${i + 1}`}
                onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="pbi-add-row"
            disabled={block.items.length >= 5}
            onClick={() => onChange({ ...block, items: [...block.items, { text: 'Another statement', answer: false }] })}
          >
            <Plus size={14} aria-hidden /> Add statement
          </button>
        </fieldset>
      );
    case 'bignumber':
      return (
        <>
          <Field label="The number" value={block.value} max={16} onChange={(value) => onChange({ ...block, value })} />
          <Field label="What it means" value={block.label} max={120} onChange={(label) => onChange({ ...block, label })} />
        </>
      );
  }
}

export function PresentationBlockInspector({
  deck,
  slide,
  selected,
  onSelect,
  onSlide,
}: {
  deck: PresentationDeck;
  slide: Slide;
  selected: number | null;
  onSelect: (block: number | null) => void;
  onSlide: (slide: Slide) => void;
}) {
  const block = selected !== null ? slide.blocks[selected] : undefined;
  const full = slide.blocks.length >= MAX_BLOCKS;
  // The "Add to slide" list folds into a slim bar (the default), so the slide gets the room.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (window.localStorage.getItem(ADD_OPEN_KEY) === '1') setOpen(true);
  }, []);
  const toggle = (next: boolean) => {
    setOpen(next);
    try {
      window.localStorage.setItem(ADD_OPEN_KEY, next ? '1' : '0');
    } catch {}
  };

  if (block && selected !== null) {
    const move = (delta: -1 | 1) => {
      const to = selected + delta;
      if (to < 0 || to >= slide.blocks.length) return;
      const blocks = [...slide.blocks];
      [blocks[selected], blocks[to]] = [blocks[to]!, blocks[selected]!];
      onSlide({ ...slide, blocks });
      onSelect(to);
    };
    return (
      <aside className="pbi" aria-label={`Edit ${BLOCK_NAMES[block.kind]}`}>
        <header className="pbi-head">
          <strong>{BLOCK_NAMES[block.kind]}</strong>
          <div>
            <button type="button" className="pbi-icon" aria-label="Move earlier on the slide" disabled={selected === 0} onClick={() => move(-1)}>
              <ArrowUp size={15} />
            </button>
            <button
              type="button"
              className="pbi-icon"
              aria-label="Move later on the slide"
              disabled={selected === slide.blocks.length - 1}
              onClick={() => move(1)}
            >
              <ArrowDown size={15} />
            </button>
            <button
              type="button"
              className="pbi-icon pbi-danger"
              aria-label="Remove from the slide"
              onClick={() => {
                onSlide({ ...slide, blocks: slide.blocks.filter((_, i) => i !== selected) });
                onSelect(null);
              }}
            >
              <Trash2 size={15} />
            </button>
            <button type="button" className="pbi-icon" aria-label="Done" onClick={() => onSelect(null)}>
              <X size={15} />
            </button>
          </div>
        </header>
        <div className="pbi-body">
          <BlockFields
            block={block}
            deck={deck}
            onChange={(next) => onSlide({ ...slide, blocks: slide.blocks.map((b, i) => (i === selected ? next : b)) })}
          />
        </div>
      </aside>
    );
  }

  if (!open)
    return (
      <aside className="pbi pbi-folded" aria-label="Add to slide">
        <button type="button" aria-expanded={false} title="Show Add to slide" onClick={() => toggle(true)}>
          <ChevronLeft size={16} aria-hidden />
          <span>Add to slide</span>
          <small>
            {slide.blocks.length}/{MAX_BLOCKS}
          </small>
        </button>
      </aside>
    );

  return (
    <aside className="pbi" aria-label="Add to slide">
      <header className="pbi-head">
        <strong>Add to slide</strong>
        <div>
          <span className="pbi-count">
            {slide.blocks.length} of {MAX_BLOCKS}
          </span>
          <button type="button" className="pbi-icon" aria-expanded aria-label="Hide Add to slide" onClick={() => toggle(false)}>
            <ChevronRight size={15} />
          </button>
        </div>
      </header>
      <p className="pbi-note">Click anything on the slide to edit it. Type straight into the title and text.</p>
      <div className="pbi-add-list">
        {ADDABLE.map(({ kind, hint }) => (
          <button
            key={kind}
            type="button"
            disabled={full}
            onClick={() => {
              onSlide({ ...slide, blocks: [...slide.blocks, newBlock(kind, deck)] });
              onSelect(slide.blocks.length);
            }}
          >
            <b>{BLOCK_NAMES[kind]}</b>
            <span>{hint}</span>
          </button>
        ))}
      </div>
      {full && <p className="pbi-note">A slide holds up to {MAX_BLOCKS} cards. Remove one to add another.</p>}
    </aside>
  );
}
