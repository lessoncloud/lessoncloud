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
  Trophy,
} from 'lucide-react';
import {
  ENRICHMENT_KINDS,
  PRESENTATION_TEMPLATES,
  presentationTemplate,
  sceneFor,
  type PresentationTemplateId,
  type PresentationDeck as Deck,
  type SlideBlock,
} from '@lessoncloud/types';

export type DeckPart = { label: string; body: string };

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
  const [built, setBuilt] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [votes, setVotes] = useState<Record<string, number[]>>({});
  const [board, setBoard] = useState<Record<string, string[]>>({});
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [part, setPart] = useState(0);
  const [note, setNote] = useState(false);
  const [modelBig, setModelBig] = useState(false);
  const [teams, setTeams] = useTeams();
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
  }, []);

  const ground = useMemo(
    () => (t.split ? `linear-gradient(90deg, ${t.ground} 50%, ${t.split} 50%)` : t.ground),
    [t],
  );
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
            {mine && clock!.on ? <Pause size={18} /> : <Play size={18} />}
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
        if (!parts.length) return null;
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
    return upTo > 0 ? block(u.b, u.n, upTo) : null;
  };
  const shownExtras = extras.filter((u) => visible(u) > 0);
  const more = !showAll && built < plan.total;

  return (
    <div
      className="deck"
      data-template={t.id}
      data-scene={shownScene}
      data-model={model ? 'yes' : 'no'}
      style={{ background: shownScene === 'mystery' ? undefined : ground }}
    >
      <svg className="deck-shapes" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
        {SHAPES[t.id]}
      </svg>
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
          data-text-size={slide.textSize ?? 'regular'}
          data-alignment={slide.alignment ?? 'left'}
          aria-live="polite"
        >
          <p className="deck-kicker">
            {slide.step}
            {title ? ` · ${title}` : ''}
          </p>
          <h2 className="deck-question">{slide.question}</h2>
          {slide.text && <p className="deck-text">{slide.text}</p>}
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
      {note && slide.say && <p className="deck-note">{slide.say}</p>}
      <footer className="deck-bar">
        <button type="button" onClick={() => prev()} disabled={si === 0 && (showAll || built === 0)} aria-label="Back">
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
            {modelBig ? 'Back to the slide' : 'Show the model'}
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
