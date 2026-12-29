'use client';
/**
 * A classroom slide deck from one of the presentation templates, made for a projector.
 *
 * - Every slide has a scene (see `sceneFor`): the 3D model takes the stage, sits beside the words,
 *   waits in a corner, hides for a mystery, or makes way for a class game. The model stays mounted
 *   throughout; only the layout around it changes, so it never reloads.
 * - Slides build up one thing at a time: → / Page Down (or a clicker) brings in the next point,
 *   then the next slide, then the next section. "Show all" turns this off.
 * - Teams keep score across the lesson. The teacher counts hands, runs timers and types what
 *   students say; nothing is saved beyond this browser tab.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  BookA,
  Box,
  ChevronLeft,
  ChevronRight,
  Footprints,
  Layers,
  Lightbulb,
  MapPin,
  Minus,
  Pause,
  Play,
  Plus,
  Quote,
  RotateCw,
  Search,
  StickyNote,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Trophy,
} from 'lucide-react';
import { ListenButton } from './listen-button';
import {
  ENRICHMENT_KINDS,
  PRESENTATION_TEMPLATES,
  presentationTemplate,
  sceneFor,
  slideLabel,
  type PresentationTemplateId,
  type PresentationDeck as Deck,
  type SlideBlock,
} from '@lessoncloud/types';

export type DeckPart = { label: string; body: string };

/**
 * Edit mode: the slide drawn exactly as projected, with its words typed in place and each card
 * selectable for the editor's side panel. Navigation, builds, teams and notes are left out.
 */
export type DeckEdit = {
  slide: number;
  selected: number | null;
  onSelect: (block: number | null) => void;
  onText: (field: 'step' | 'question' | 'text', value: string) => void;
};

/** Text typed into the slide where it sits, keeping the slide's own type. */
function InPlace({
  value,
  onChange,
  label,
  placeholder,
  max,
  single = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  max: number;
  single?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      className="deck-inplace"
      rows={1}
      aria-label={label}
      placeholder={placeholder}
      maxLength={max}
      value={value}
      onChange={(e) => onChange(single ? e.target.value.replace(/\n/g, ' ') : e.target.value)}
      onKeyDown={(e) => {
        if (single && e.key === 'Enter') e.preventDefault();
      }}
    />
  );
}

/** The slide's label. It shows the class's wording until the teacher types, then exactly what they type. */
function LabelInPlace({ step, onChange }: { step: string; onChange: (value: string) => void }) {
  const [typed, setTyped] = useState(false);
  return (
    <InPlace
      single
      label="Slide label"
      placeholder="Label"
      max={24}
      value={typed ? step : slideLabel(step)}
      onChange={(value) => {
        setTyped(true);
        onChange(value);
      }}
    />
  );
}

/** What each card is called in the editor. */
export const BLOCK_NAMES: Record<SlideBlock['kind'], string> = {
  timer: 'Timer',
  vote: 'Class vote',
  board: 'Class board',
  reveal: 'Hidden answer',
  parts: 'Model parts',
  list: 'Bullet points',
  photo: 'Photo',
  fact: 'Did you know?',
  analogy: 'Think of it like…',
  example: 'In real life',
  myth: 'Myth or fact',
  terms: 'Key words',
  steps: 'Step by step',
  mystery: 'Mystery',
  truefalse: 'True or false',
  bignumber: 'Big number',
};

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.ceil(s % 60)).padStart(2, '0')}`;

/** How many clicks a block takes to show in full; 0 means it shows with the question. */
function buildsOf(b: SlideBlock) {
  // Timers are tools, and a mystery is the slide itself: both show with the question.
  if (b.kind === 'timer' || b.kind === 'mystery') return 0;
  if (b.kind === 'list' || b.kind === 'steps' || b.kind === 'truefalse') return b.items.length;
  return 1;
}
/** The order blocks come in: the story or the big number first, then the activity, then cards. */
function orderOf(b: SlideBlock) {
  if (b.kind === 'mystery') return 0;
  if (b.kind === 'bignumber') return 1;
  if (b.kind === 'truefalse' || !(ENRICHMENT_KINDS as readonly string[]).includes(b.kind)) return 2;
  return 3;
}

/** What the class can already see of a block, as it is read aloud. Hidden answers stay hidden. */
function spokenOf(b: SlideBlock, upTo: number): string[] {
  switch (b.kind) {
    case 'list':
    case 'steps':
      return b.items.slice(0, upTo);
    case 'truefalse':
      return b.items.slice(0, upTo).map((x) => x.text);
    case 'fact':
    case 'analogy':
    case 'example':
    case 'mystery':
      return [b.text];
    case 'myth':
      return [b.myth];
    case 'bignumber':
      return [`${b.value} ${b.label}`];
    case 'vote':
      return b.options;
    default:
      return [];
  }
}

type Team = { name: string; score: number };
const TEAM_KEY = 'lc-deck-teams';
const BUILD_KEY = 'lc-deck-builds';

function useTeams() {
  const [teams, setTeams] = useState<Team[] | null>(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(TEAM_KEY) ?? 'null') as Team[] | null;
      if (Array.isArray(saved)) setTeams(saved);
    } catch {
      /* A broken entry just starts without teams. */
    }
  }, []);
  const update = useCallback((next: Team[] | null) => {
    setTeams(next);
    try {
      if (next) sessionStorage.setItem(TEAM_KEY, JSON.stringify(next));
      else sessionStorage.removeItem(TEAM_KEY);
    } catch {
      /* Private mode: scores just aren't kept. */
    }
  }, []);
  return [teams, update] as const;
}

export function PresentationDeck({
  deck,
  parts = [],
  model,
  visualName = 'model',
  title,
  onTemplate,
  edit,
  thumb = false,
  language,
}: {
  deck: Deck;
  parts?: DeckPart[];
  model?: ReactNode;
  /** What `model` is called on its button. */
  visualName?: 'model' | 'picture';
  /** The lesson's language, for reading a slide aloud. */
  language?: string;
  /** The section title, shown small above the question. */
  title?: string;
  /** Lets the teacher switch this section to another template. */
  onTemplate?: (id: PresentationTemplateId) => void;
  /** Draws one slide for the editor instead of running the deck. */
  edit?: DeckEdit;
  /** Draws one slide small, as a still picture, for a slide list. Uses `edit.slide` when given. */
  thumb?: boolean | number;
}) {
  const still = !!edit || thumb !== false;
  const t = presentationTemplate(deck.template);
  const [siState, setSi] = useState(0);
  const si = edit ? edit.slide : typeof thumb === 'number' ? thumb : siState;
  const [built, setBuilt] = useState(0);
  const [showAllState, setShowAll] = useState(false);
  const showAll = still || showAllState;
  const [votes, setVotes] = useState<Record<string, number[]>>({});
  const [board, setBoard] = useState<Record<string, string[]>>({});
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [part, setPart] = useState(0);
  const [note, setNote] = useState(false);
  const [modelBig, setModelBig] = useState(false);
  const [teamsState, setTeams] = useTeams();
  const teams = still ? null : teamsState;
  const [clock, setClock] = useState<{ key: string; left: number; on: boolean } | null>(null);
  const slide = deck.slides[Math.min(si, deck.slides.length - 1)]!;
  const scene = sceneFor(slide, si);
  const shownScene = modelBig && model && scene !== 'stage' ? 'split' : scene;

  useEffect(() => {
    setShowAll(localStorage.getItem(BUILD_KEY) === 'all');
  }, []);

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

  // Blocks in the order they come in, each with the click that first shows it.
  const plan = useMemo(() => {
    const ordered = slide.blocks
      .map((b, n) => ({ b, n, count: buildsOf(b) }))
      .sort((a, z) => orderOf(a.b) - orderOf(z.b) || a.n - z.n);
    let at = 0;
    const units = ordered.map((u) => {
      const start = at;
      at += u.count;
      return { ...u, start };
    });
    return { units, total: at };
  }, [slide]);
  const total = showAll ? 0 : plan.total;
  const visible = (u: { start: number; count: number }) =>
    showAll || u.count === 0 ? Math.max(1, u.count) : Math.max(0, Math.min(u.count, built - u.start));

  const go = useCallback(
    (i: number, toEnd = false) => {
      if (i < 0 || i >= deck.slides.length) return;
      setSi(i);
      setModelBig(false);
      setClock(null);
      if (toEnd) {
        const s2 = deck.slides[i]!;
        setBuilt(s2.blocks.reduce((sum, b) => sum + buildsOf(b), 0));
      } else setBuilt(0);
    },
    [deck.slides],
  );
  /** One step forward: the next point, else the next slide. False at the very end. */
  const next = useCallback(() => {
    if (built < total) {
      setBuilt((b) => b + 1);
      return true;
    }
    if (si < deck.slides.length - 1) {
      go(si + 1);
      return true;
    }
    return false;
  }, [built, total, si, deck.slides.length, go]);
  const prev = useCallback(() => {
    if (!showAll && built > 0) {
      setBuilt((b) => b - 1);
      return true;
    }
    if (si > 0) {
      go(si - 1, true);
      return true;
    }
    return false;
  }, [built, showAll, si, go]);

  // Arrow keys and clickers move through the slide first; at either end they fall through to the
  // lesson, which changes section.
  const keys = useRef({ next, prev });
  keys.current = { next, prev };
  useEffect(() => {
    if (still) return;
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null;
      if (el?.closest('input,textarea,select,dialog,[contenteditable="true"]')) return;
      const forward = event.key === 'ArrowRight' || event.key === 'PageDown';
      const back = event.key === 'ArrowLeft' || event.key === 'PageUp';
      if (!forward && !back) return;
      if (forward ? keys.current.next() : keys.current.prev()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [still]);

  const toggle = (k: string) => setShown((s) => ({ ...s, [k]: !s[k] }));

  const block = (b: SlideBlock, n: number, upTo: number) => {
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
            data-running={(mine && clock!.on) || undefined}
            aria-label={mine && clock!.on ? 'Pause the timer' : 'Start the timer'}
            onClick={() =>
              setClock(mine && clock!.left > 0 ? { ...clock!, on: !clock!.on } : { key, left: b.seconds, on: true })
            }
          >
            {mine && clock!.on ? <Pause size={18} /> : mine && left > 0 ? <Play size={18} /> : <Timer size={19} />}
            {!mine && 'Start timer'}
            <span>{left > 0 ? fmt(left) : 'Time!'}</span>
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
            const nextCounts = [...(v[b.id] ?? b.options.map(() => 0))];
            nextCounts[i] = Math.max(0, (nextCounts[i] ?? 0) + d);
            return { ...v, [b.id]: nextCounts };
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
                <li key={o + i} data-state={reveal ? (i === b.answer ? 'right' : 'wrong') : undefined}>
                  <i style={{ width: `${counts[i] ? ((counts[i] ?? 0) / max) * 100 : 0}%` }} />
                  <em aria-hidden>{String.fromCharCode(65 + i)}</em>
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
              <button type="button" className="deck-btn" aria-pressed={!!reveal} onClick={() => toggle(`ans:${b.id}`)}>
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
                const said = input.value.trim();
                if (!said) return;
                setBoard((x) => ({ ...x, [id]: [...(x[id] ?? []), said].slice(-6) }));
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
                    <input name="say" maxLength={80} autoComplete="off" placeholder="A student said…" aria-label={head} />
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
          <div key={key} className="deck-reveal" data-open={open || undefined}>
            {open && <p>{b.answer}</p>}
            <button type="button" className="deck-btn" aria-pressed={open} onClick={() => toggle(key)}>
              {open ? 'Hide it' : b.label}
            </button>
          </div>
        );
      }
      case 'parts': {
        if (!parts.length) return <p key={key} className="deck-text">
          {b.prompt || 'Sketch one feature and explain how it contributes to the whole.'}
        </p>;
        const i = Math.min(part, parts.length - 1);
        const p = parts[i]!;
        const named = !b.quiz || !!shown[`part:${key}:${i}`];
        return (
          <div key={key} className="deck-parts" data-quiz={b.quiz || undefined}>
            <div className="deck-part-buttons">
              {parts.map((x, k) => (
                <button key={x.label + k} type="button" aria-pressed={k === i} onClick={() => setPart(k)}>
                  {b.quiz && !shown[`part:${key}:${k}`] ? `Part ${k + 1}` : x.label}
                </button>
              ))}
            </div>
            <div className="deck-part">
              {b.quiz && <span className="deck-card-tag">Guess the part</span>}
              {named ? <strong>{p.label}</strong> : <strong className="deck-part-hidden">Which part is this?</strong>}
              {p.body && <p>{p.body}</p>}
              {b.prompt && <p className="deck-hint">Ask: {b.prompt}</p>}
              {b.quiz && (
                <button type="button" className="deck-btn" onClick={() => toggle(`part:${key}:${i}`)}>
                  {named ? 'Hide the name' : 'Show the name'}
                </button>
              )}
            </div>
          </div>
        );
      }
      case 'list':
        return (
          <ul key={key} className="deck-list">
            {b.items.slice(0, upTo).map((x, i) => (
              <li key={i} className="deck-in">
                {x}
              </li>
            ))}
          </ul>
        );
      case 'photo':
        if (!/^https:\/\/[^/\s]+\.[^/\s]+/.test(b.url))
          return (
            <div key={key} className="deck-photo-empty">
              Add a photo link
            </div>
          );
        return (
          <figure key={key} className="deck-photo">
            <img src={b.url} alt={b.alt} />
            <figcaption>{b.credit}</figcaption>
          </figure>
        );
      case 'fact':
        return (
          <aside key={key} className="deck-card deck-fact">
            <span className="deck-card-tag">
              <Lightbulb size={15} aria-hidden /> Did you know?
            </span>
            <p>{b.text}</p>
          </aside>
        );
      case 'analogy':
        return (
          <aside key={key} className="deck-card deck-analogy">
            <span className="deck-card-tag">
              <Quote size={15} aria-hidden /> Think of it like…
            </span>
            <p>{b.text}</p>
          </aside>
        );
      case 'example':
        return (
          <aside key={key} className="deck-card deck-example">
            <span className="deck-card-tag">
              <MapPin size={15} aria-hidden /> In real life
            </span>
            <p>{b.text}</p>
          </aside>
        );
      case 'myth': {
        const flipped = !!shown[key];
        return (
          <button
            key={key}
            type="button"
            className="deck-card deck-myth"
            data-flipped={flipped || undefined}
            aria-pressed={flipped}
            onClick={() => toggle(key)}
          >
            <span className="deck-myth-face deck-myth-front">
              <span className="deck-card-tag">Myth or fact?</span>
              <p>“{b.myth}”</p>
              <small>
                <RotateCw size={13} aria-hidden /> Ask the class, then flip
              </small>
            </span>
            <span className="deck-myth-face deck-myth-back" aria-hidden={!flipped}>
              <span className="deck-card-tag">Myth busted</span>
              <p>{b.truth}</p>
            </span>
          </button>
        );
      }
      case 'terms':
        return (
          <aside key={key} className="deck-card deck-terms">
            <span className="deck-card-tag">
              <BookA size={15} aria-hidden /> Key words
            </span>
            <ul>
              {b.items.map((x, i) => {
                const id = `${key}:${i}`;
                const open = !!shown[id];
                return (
                  <li key={x.term + i} data-open={open || undefined}>
                    <button type="button" aria-expanded={open} onClick={() => toggle(id)}>
                      {x.term}
                    </button>
                    {open && <span>{x.meaning}</span>}
                  </li>
                );
              })}
            </ul>
          </aside>
        );
      case 'steps':
        return (
          <aside key={key} className="deck-card deck-steps">
            <span className="deck-card-tag">
              <Footprints size={15} aria-hidden /> Step by step
            </span>
            <ol>
              {b.items.map((x, i) => (
                <li key={i} data-shown={i < upTo || undefined} aria-hidden={i >= upTo}>
                  <b>{i + 1}</b>
                  <span>{i < upTo ? x : '…'}</span>
                </li>
              ))}
            </ol>
          </aside>
        );
      case 'mystery': {
        const solved = !!shown[key];
        return (
          <div key={key} className="deck-mystery">
            <span className="deck-scene-tag">
              <Search size={15} aria-hidden /> A mystery to solve
            </span>
            <p className="deck-mystery-text">{b.text}</p>
            {b.answer && (
              <div className="deck-reveal" data-open={solved || undefined}>
                {solved && <p>{b.answer}</p>}
                <button type="button" className="deck-btn" aria-pressed={solved} onClick={() => toggle(key)}>
                  {solved ? 'Hide the answer' : 'Solve it'}
                </button>
              </div>
            )}
          </div>
        );
      }
      case 'truefalse':
        return (
          <ol key={key} className="deck-tf">
            {b.items.slice(0, upTo).map((x, i) => {
              const id = `${key}:${i}`;
              const open = !!shown[id];
              return (
                <li key={i} className="deck-in" data-state={open ? (x.answer ? 'true' : 'false') : undefined}>
                  <p>{x.text}</p>
                  {open ? (
                    <div className="deck-tf-verdict">
                      <b>{x.answer ? 'True' : 'False'}</b>
                      {x.why && <span>{x.why}</span>}
                    </div>
                  ) : (
                    <div className="deck-tf-ask">
                      <span aria-hidden>
                        <ThumbsUp size={18} /> or <ThumbsDown size={18} />
                      </span>
                      <button type="button" className="deck-btn" onClick={() => toggle(id)}>
                        Reveal
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        );
      case 'bignumber':
        return (
          <div key={key} className="deck-bignum">
            <b>{b.value}</b>
            <span>{b.label}</span>
          </div>
        );
    }
  };

  const isExtra = (b: SlideBlock) =>
    (ENRICHMENT_KINDS as readonly string[]).includes(b.kind) &&
    !['mystery', 'truefalse', 'bignumber'].includes(b.kind);
  const lead = plan.units.filter((u) => !isExtra(u.b));
  const extras = plan.units.filter((u) => isExtra(u.b));
  const draw = (u: (typeof plan.units)[number]) => {
    const upTo = visible(u);
    const drawn = upTo > 0 ? block(u.b, u.n, upTo) : null;
    if (!edit || !drawn) return drawn;
    return (
      <div
        key={`edit:${u.n}`}
        className="deck-edit-block"
        data-selected={edit.selected === u.n || undefined}
        role="button"
        tabIndex={0}
        aria-label={`Edit this ${BLOCK_NAMES[u.b.kind] ?? u.b.kind}`}
        aria-pressed={edit.selected === u.n}
        onClick={(e) => {
          e.stopPropagation();
          edit.onSelect(u.n);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            edit.onSelect(u.n);
          }
        }}
      >
        <span className="deck-edit-tag" aria-hidden>
          {BLOCK_NAMES[u.b.kind] ?? u.b.kind}
        </span>
        <div className="deck-edit-content" inert>
          {drawn}
        </div>
      </div>
    );
  };
  const shownExtras = extras.filter((u) => visible(u) > 0);
  const more = !showAll && built < plan.total;
  const spoken = [
    slide.question,
    slide.text,
    ...plan.units.flatMap((u) => (visible(u) > 0 ? spokenOf(u.b, visible(u)) : [])),
  ]
    .filter((x) => x.trim())
    .join('\n');

  return (
    <div
      className="deck"
      data-template={t.id}
      data-scene={shownScene}
      data-model={model ? 'yes' : 'no'}
      data-mode={edit ? 'edit' : thumb !== false ? 'thumb' : undefined}
      style={{ background: shownScene === 'mystery' ? undefined : '#fff' }}
      onClick={edit ? () => edit.onSelect(null) : undefined}
    >
      {teams && (
        <div className="deck-teams" aria-label="Team scores">
          <Trophy size={16} aria-hidden />
          {teams.map((team, i) => (
            <span key={i} className="deck-team">
              <b>{team.name}</b>
              <button
                type="button"
                aria-label={`One point fewer for ${team.name}`}
                onClick={() => setTeams(teams.map((x, k) => (k === i ? { ...x, score: Math.max(0, x.score - 1) } : x)))}
              >
                <Minus size={13} />
              </button>
              <em key={team.score} className="deck-team-score">
                {team.score}
              </em>
              <button
                type="button"
                aria-label={`One point for ${team.name}`}
                onClick={() => setTeams(teams.map((x, k) => (k === i ? { ...x, score: x.score + 1 } : x)))}
              >
                <Plus size={13} />
              </button>
            </span>
          ))}
          {teams.length < 4 && (
            <button
              type="button"
              className="deck-team-add"
              onClick={() => setTeams([...teams, { name: `Team ${teams.length + 1}`, score: 0 }])}
            >
              + Team
            </button>
          )}
          <button type="button" className="deck-team-add" onClick={() => setTeams(teams.map((x) => ({ ...x, score: 0 })))}>
            Reset
          </button>
        </div>
      )}
      <div className="deck-body">
        <section
          key={si}
          className="deck-slide"
          data-density={slide.question.length > 80 ? "long" : undefined}
          data-text-size={slide.textSize ?? 'regular'}
          data-alignment={slide.alignment ?? 'left'}
          aria-live="polite"
        >
          {edit ? (
            <>
              <p className="deck-kicker deck-kicker-edit">
                <LabelInPlace step={slide.step} onChange={(v) => edit.onText('step', v)} />
                {title ? <span> · {title}</span> : null}
              </p>
              <h2 className="deck-question">
                <InPlace
                  label="Slide title or question"
                  placeholder="Add a title or question"
                  max={200}
                  value={slide.question}
                  onChange={(v) => edit.onText('question', v)}
                />
              </h2>
              <div className="deck-text" data-empty={!slide.text.trim() || undefined}>
                <InPlace
                  label="Slide text"
                  placeholder="Add a short sentence (optional)"
                  max={400}
                  value={slide.text}
                  onChange={(v) => edit.onText('text', v)}
                />
              </div>
            </>
          ) : (
            <>
              <p className="deck-kicker">
                {slideLabel(slide.step)}
                {title ? ` · ${title}` : ''}
              </p>
              <h2 className="deck-question">{slide.question}</h2>
              {slide.text && <p className="deck-text">{slide.text}</p>}
              {!still && (
                <ListenButton
                  label
                  centered={shownScene === 'spotlight' || slide.alignment === 'center'}
                  className="deck-listen"
                  text={spoken}
                  language={language}
                />
              )}
            </>
          )}
          {lead.length > 0 && <div className="deck-blocks">{lead.map(draw)}</div>}
          {shownExtras.length > 0 && (
            <div className="deck-extras" data-count={shownExtras.length}>
              {shownExtras.map((u) => (
                <div key={u.n} className="deck-extra">
                  {draw(u)}
                </div>
              ))}
            </div>
          )}
          {more && (
            <button type="button" className="deck-more" onClick={() => next()}>
              <ChevronRight size={16} aria-hidden /> Next point
            </button>
          )}
        </section>
        {model && <div className="deck-model">{model}</div>}
      </div>
      {!still && note && slide.say && <p className="deck-note">{slide.say}</p>}
      {!still && (
      <footer className="deck-bar">
        <button type="button" onClick={() => prev()} disabled={si === 0 && (showAll || built === 0)} aria-label="Back">
          <ChevronLeft size={18} />
        </button>
        <ol>
          {deck.slides.map((x, i) => (
            <li key={i}>
              <button type="button" aria-current={i === si ? 'step' : undefined} onClick={() => go(i)}>
                {slideLabel(x.step)}
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="deck-next"
          onClick={() => next()}
          disabled={!more && si === deck.slides.length - 1}
          aria-label={more ? 'Next point' : 'Next slide'}
        >
          <ChevronRight size={18} />
        </button>
        {!showAll && plan.total > 0 && (
          <span className="deck-dots" aria-label={`${built} of ${plan.total} points shown`}>
            {Array.from({ length: plan.total }, (_, i) => (
              <i key={i} data-on={i < built || undefined} />
            ))}
          </span>
        )}
        <span className="deck-gap" />
        {model && scene !== 'stage' && scene !== 'split' && (
          <button type="button" className="deck-note-btn" aria-pressed={modelBig} onClick={() => setModelBig(!modelBig)}>
            <Box size={15} />
            {modelBig ? 'Back to the slide' : `Show the ${visualName}`}
          </button>
        )}
        <button
          type="button"
          className="deck-note-btn"
          aria-pressed={showAll}
          title="Show every point at once instead of one click at a time"
          onClick={() => {
            const all = !showAll;
            setShowAll(all);
            localStorage.setItem(BUILD_KEY, all ? 'all' : 'one');
          }}
        >
          <Layers size={15} />
          {showAll ? 'One at a time' : 'Show all'}
        </button>
        <button
          type="button"
          className="deck-note-btn"
          aria-pressed={!!teams}
          onClick={() => setTeams(teams ? null : [{ name: 'Team 1', score: 0 }, { name: 'Team 2', score: 0 }])}
        >
          <Trophy size={15} />
          Teams
        </button>
        {onTemplate && (
          <label className="deck-template">
            <span className="sr-only">Template</span>
            <select value={t.id} onChange={(e) => onTemplate(e.target.value as PresentationTemplateId)}>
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
          Notes
        </button>
      </footer>
      )}
    </div>
  );
}
