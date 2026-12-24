'use client';
/**
 * A classroom slide deck from one of the presentation templates. The section's 3D model stays on
 * the right while the slides change on the left. The teacher counts hands, runs timers and types
 * what students say; nothing is saved, and it all clears when the section changes.
 */
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, StickyNote } from 'lucide-react';
import {
  PRESENTATION_TEMPLATES,
  presentationTemplate,
  type PresentationTemplateId,
  type PresentationDeck as Deck,
  type SlideBlock,
} from '@lessoncloud/types';

export type DeckPart = { label: string; body: string };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.ceil(s % 60)).padStart(2, '0')}`;

export function PresentationDeck({
  deck,
  parts = [],
  model,
  title,
  onTemplate,
}: {
  deck: Deck;
  parts?: DeckPart[];
  model?: ReactNode;
  /** The section title, shown small above the question. */
  title?: string;
  /** Lets the teacher switch this section to another template. */
  onTemplate?: (id: PresentationTemplateId) => void;
}) {
  const t = presentationTemplate(deck.template);
  const [si, setSi] = useState(0);
  const [votes, setVotes] = useState<Record<string, number[]>>({});
  const [board, setBoard] = useState<Record<string, string[]>>({});
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [part, setPart] = useState(0);
  const [note, setNote] = useState(false);
  const [clock, setClock] = useState<{ key: string; left: number; on: boolean } | null>(null);
  const slide = deck.slides[Math.min(si, deck.slides.length - 1)]!;

  useEffect(() => {
    if (!clock?.on) return;
    const timer = setInterval(
      () =>
        setClock((c) =>
          c && c.on ? { ...c, left: Math.max(0, c.left - 0.25), on: c.left - 0.25 > 0 } : c,
        ),
      250,
    );
    return () => clearInterval(timer);
  }, [clock?.on]);

  const go = (i: number) => {
    if (i < 0 || i >= deck.slides.length) return;
    setSi(i);
    setClock(null);
  };
  const ground = useMemo(
    () =>
      t.split
        ? `linear-gradient(90deg, ${t.ground} 50%, ${t.split} 50%)`
        : t.ground,
    [t],
  );

  const block = (b: SlideBlock, n: number) => {
    const key = `${si}:${n}`;
    switch (b.kind) {
      case 'timer': {
        const mine = clock?.key === key;
        const left = mine ? clock!.left : b.seconds;
        return (
          <button
            key={key}
            type="button"
            className="deck-timer"
            aria-label={mine && clock!.on ? 'Pause the timer' : 'Start the timer'}
            onClick={() =>
              setClock(
                mine && clock!.left > 0
                  ? { ...clock!, on: !clock!.on }
                  : { key, left: b.seconds, on: true },
              )
            }
          >
            {mine && clock!.on ? <Pause size={18} /> : <Play size={18} />}
            <span>{left > 0 ? fmt(left) : 'Time'}</span>
          </button>
        );
      }
      case 'vote': {
        const counts = votes[b.id] ?? b.options.map(() => 0);
        const max = Math.max(1, ...counts);
        const reveal = b.answer !== undefined && shown[`ans:${b.id}`];
        const first = b.compareWith ? votes[b.compareWith] : undefined;
        const bump = (i: number, d: number) =>
          setVotes((v) => {
            const next = [...(v[b.id] ?? b.options.map(() => 0))];
            next[i] = Math.max(0, (next[i] ?? 0) + d);
            return { ...v, [b.id]: next };
          });
        return (
          <div key={key} className="deck-vote-wrap">
            {first && (
              <p className="deck-hint">
                First vote: {b.options.map((o, i) => `${first[i] ?? 0} ${o.toLowerCase()}`).join(', ')}
              </p>
            )}
            <ol className="deck-vote">
              {b.options.map((o, i) => (
                <li
                  key={o + i}
                  data-state={reveal ? (i === b.answer ? 'right' : 'wrong') : undefined}
                >
                  <i style={{ width: `${counts[i] ? ((counts[i] ?? 0) / max) * 100 : 0}%` }} />
                  <span>{o}</span>
                  {!reveal && (
                    <>
                      <button type="button" onClick={() => bump(i, -1)} aria-label={`One fewer for ${o}`}>
                        −
                      </button>
                      <button type="button" onClick={() => bump(i, 1)} aria-label={`One more for ${o}`}>
                        +
                      </button>
                      <button type="button" onClick={() => bump(i, 5)} aria-label={`Five more for ${o}`}>
                        +5
                      </button>
                    </>
                  )}
                  <b>{counts[i] ?? 0}</b>
                </li>
              ))}
            </ol>
            {b.answer !== undefined && (
              <button
                type="button"
                className="deck-btn"
                aria-pressed={!!reveal}
                onClick={() => setShown((s) => ({ ...s, [`ans:${b.id}`]: !s[`ans:${b.id}`] }))}
              >
                {reveal ? 'Hide the answer' : 'Show the answer'}
              </button>
            )}
          </div>
        );
      }
      case 'board':
        return (
          <div key={key} className="deck-board">
            {[b.left, b.right].map((head, col) => {
              const id = `${si}:${n}:${col}`;
              const add = (e: FormEvent<HTMLFormElement>) => {
                e.preventDefault();
                const input = e.currentTarget.elements.namedItem('say') as HTMLInputElement;
                const text = input.value.trim();
                if (!text) return;
                setBoard((x) => ({ ...x, [id]: [...(x[id] ?? []), text].slice(-6) }));
                input.value = '';
              };
              return (
                <div key={head}>
                  <h3>{head}</h3>
                  <ul>
                    {(board[id] ?? []).map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                  <form onSubmit={add}>
                    <input
                      name="say"
                      maxLength={80}
                      autoComplete="off"
                      placeholder="A student said…"
                      aria-label={head}
                    />
                    <button type="submit" aria-label={`Add to ${head}`}>
                      +
                    </button>
                  </form>
                </div>
              );
            })}
          </div>
        );
      case 'reveal': {
        const open = !!shown[key];
        return (
          <div key={key} className="deck-reveal">
            {open && <p>{b.answer}</p>}
            <button
              type="button"
              className="deck-btn"
              aria-pressed={open}
              onClick={() => setShown((s) => ({ ...s, [key]: !s[key] }))}
            >
              {open ? 'Hide it' : b.label}
            </button>
          </div>
        );
      }
      case 'parts': {
        if (!parts.length) return null;
        const p = parts[Math.min(part, parts.length - 1)]!;
        return (
          <div key={key} className="deck-parts">
            <div className="deck-part-buttons">
              {parts.map((x, i) => (
                <button key={x.label + i} type="button" aria-pressed={i === part} onClick={() => setPart(i)}>
                  {x.label}
                </button>
              ))}
            </div>
            <div className="deck-part">
              <strong>{p.label}</strong>
              {p.body && <p>{p.body}</p>}
              {b.prompt && <p className="deck-hint">Ask: {b.prompt}</p>}
            </div>
          </div>
        );
      }
      case 'list':
        return (
          <ul key={key} className="deck-list">
            {b.items.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        );
      case 'photo':
        return (
          <figure key={key} className="deck-photo">
            <img src={b.url} alt={b.alt} />
            <figcaption>{b.credit}</figcaption>
          </figure>
        );
    }
  };

  return (
    <div className="deck" data-template={t.id} style={{ background: ground }}>
      <svg className="deck-shapes" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
        {SHAPES[t.id]}
      </svg>
      <div className="deck-body">
        <section className="deck-slide" aria-live="polite">
          <p className="deck-kicker">
            {t.name} · {slide.step}
            {title ? ` · ${title}` : ''}
          </p>
          <h2 className="deck-question">{slide.question}</h2>
          {slide.text && <p className="deck-text">{slide.text}</p>}
          <div className="deck-blocks">{slide.blocks.map(block)}</div>
        </section>
        {model && <div className="deck-model">{model}</div>}
      </div>
      {note && slide.say && <p className="deck-note">{slide.say}</p>}
      <footer className="deck-bar">
        <button type="button" onClick={() => go(si - 1)} disabled={si === 0} aria-label="Previous slide">
          <ChevronLeft size={18} />
        </button>
        <ol>
          {deck.slides.map((x, i) => (
            <li key={i}>
              <button type="button" aria-current={i === si ? 'step' : undefined} onClick={() => go(i)}>
                {x.step}
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="deck-next"
          onClick={() => go(si + 1)}
          disabled={si === deck.slides.length - 1}
          aria-label="Next slide"
        >
          <ChevronRight size={18} />
        </button>
        <span className="deck-gap" />
        {onTemplate && (
          <label className="deck-template">
            <span className="sr-only">Template</span>
            <select
              value={t.id}
              onChange={(e) => onTemplate(e.target.value as PresentationTemplateId)}
            >
              {PRESENTATION_TEMPLATES.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="deck-note-btn" aria-pressed={note} onClick={() => setNote(!note)}>
          <StickyNote size={15} />
          Teacher note
        </button>
      </footer>
    </div>
  );
}

/** Faint line drawings behind each template, so the subject is recognisable at a glance. */
const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 3 } as const;
const SHAPES: Record<string, ReactNode> = {
  'look-closely': (
    <g {...line}>
      {[90, 170, 250, 330].map((r) => (
        <circle key={r} cx="1320" cy="760" r={r} />
      ))}
      <path d="M60 120h220M60 160h140" />
    </g>
  ),
  'predict-first': (
    <g {...line}>
      {[
        [1260, 700, 120],
        [1440, 560, 80],
        [180, 140, 70],
      ].map(([x, y, r]) => (
        <g key={x}>
          <circle cx={x} cy={y} r={r} />
          <circle cx={x} cy={y} r={r! * 0.3} />
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return (
              <path
                key={i}
                d={`M${x! + Math.cos(a) * r!} ${y! + Math.sin(a) * r!}L${x! + Math.cos(a) * (r! + 22)} ${y! + Math.sin(a) * (r! + 22)}`}
              />
            );
          })}
        </g>
      ))}
    </g>
  ),
  'side-by-side': (
    <g {...line}>
      <rect x="120" y="620" width="300" height="200" rx="30" />
      <circle cx="270" cy="720" r="40" />
      <ellipse cx="1330" cy="720" rx="170" ry="120" />
      <circle cx="1330" cy="720" r="40" />
    </g>
  ),
  'take-a-side': (
    <g {...line}>
      <path d="M1300 860V520M1160 560h280M1160 560l-60 140h120zM1440 560l-60 140h120z" />
      <path d="M80 820c120-80 240-80 360 0s240 80 360 0" />
    </g>
  ),
  'teach-back': (
    <g {...line}>
      <path d="M1120 600h300a30 30 0 0 1 30 30v130a30 30 0 0 1-30 30h-200l-70 60v-60h-30a30 30 0 0 1-30-30V630a30 30 0 0 1 30-30z" />
      <path d="M120 100h220a24 24 0 0 1 24 24v90a24 24 0 0 1-24 24H200l-50 44v-44h-30a24 24 0 0 1-24-24v-90a24 24 0 0 1 24-24z" />
    </g>
  ),
  'find-the-rule': (
    <g {...line}>
      <path d="M1180 820l140-300 140 300zM1180 820h280" />
      <ellipse cx="1320" cy="820" rx="140" ry="30" />
      <path d="M80 90h120v120H80zM80 90l120 120" />
    </g>
  ),
  'zoom-in': (
    <g {...line}>
      {[
        [1260, 640],
        [1380, 710],
        [1300, 800],
        [1440, 590],
      ].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <circle cx={x} cy={y} r="34" />
          <circle cx={x! + 40} cy={y! - 26} r="16" />
          <circle cx={x! - 40} cy={y! - 26} r="16" />
        </g>
      ))}
    </g>
  ),
  'read-the-evidence': (
    <g {...line}>
      <path d="M1140 840V600h360v240M1140 600l180-90 180 90" />
      {[1190, 1270, 1350, 1430].map((x) => (
        <path key={x} d={`M${x} 840V640`} />
      ))}
    </g>
  ),
};
