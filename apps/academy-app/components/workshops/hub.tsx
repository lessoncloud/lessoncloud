'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Award,
  BookOpen,
  Box,
  CalendarDays,
  Copy,
  Download,
  Eye,
  EyeOff,
  GraduationCap,
  LayoutList,
  MapPin,
  Plus,
  RefreshCw,
  Users,
  Video,
  X,
} from 'lucide-react';
import { academy, connection, loadMe, signIn, type Me } from '@/lib/academy-api';
import {
  WORKSHOP_REWARD,
  frames,
  pathway,
  sessions,
  version,
  workshopTitle,
  type Answer,
  type Profile,
  WORKSHOP_FORMATS,
  WORKSHOP_FORMAT_NAMES,
  type WorkshopFormat,
} from '@/lib/workshop';
import { ActionProblem, InlineProblem, LoadProblem, Picture } from '../feedback';
import { Player } from './player';
import './workshop.css';

type Where = 'load' | 'join' | 'create' | 'step' | 'action';

/** A link that signs the attendee in if needed and joins the workshop in one step. */
function joinLink(code: string) {
  return location.origin + '/workshops?code=' + code + '&join=1';
}

const EMPTY_DETAILS = {
  institution: '',
  venue: '',
  city: '',
  country: '',
  from: '',
  to: '',
  format: 'in_person' as WorkshopFormat,
  expected: '',
  meeting: '',
};

function when(from: string, to: string) {
  const f = (d: string) =>
    new Date(d + 'T00:00:00').toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  return from === to ? f(from) : `${f(from)} – ${f(to)}`;
}

export function Hub({ personal = false }: { personal?: boolean }) {
  const [copied, copy] = useState('');
  async function invite(code: string, link: boolean) {
    const text = link ? joinLink(code) : code;
    try {
      await navigator.clipboard.writeText(text);
      copy(code + (link ? ' link copied' : ' code copied'));
    } catch {
      window.prompt('Copy this invitation', text);
    }
  }
  const [me, user] = useState<Me | null>(),
    [data, set] = useState<Profile>(),
    [busy, wait] = useState(false),
    [error, warn] = useState<{ where: Where; text: string } | null>(null),
    [active, open] = useState(''),
    [code, enter] = useState(''),
    [name, title] = useState(''),
    [details, describe] = useState(EMPTY_DETAILS),
    [modal, setModal] = useState<null | 'create' | 'view'>(null),
    [revealed, setRevealed] = useState<Set<string>>(() => new Set()),
    [created, announce] = useState<{
      code: string;
      name: string;
      emailed: boolean;
    } | null>(null);
  /** `where` decides how a failure is shown: in the page's own place, beside a form, or floating. */
  async function run(fn: () => Promise<void>, where: Where = 'action') {
    wait(true);
    warn(null);
    try {
      await fn();
      return true;
    } catch (e) {
      warn({ where, text: e instanceof Error ? e.message : 'Try again in a moment.' });
      return false;
    } finally {
      wait(false);
    }
  }
  function start() {
    const stored =
      new URLSearchParams(location.search).get('code')?.toUpperCase() ??
      sessionStorage.getItem('academy-code') ??
      '';
    enter(/^[A-Z0-9]{6}$/.test(stored) ? stored : '');
    const params = new URLSearchParams(location.search);
    const direct = params.get('join') === '1' || sessionStorage.getItem('academy-join') === '1';
    return run(async () => {
      const u = await loadMe();
      user(u);
      if (!u) {
        // Remember the direct link through sign-in, so the attendee joins when they come back.
        if (direct && /^[A-Z0-9]{6}$/.test(stored)) {
          sessionStorage.setItem('academy-code', stored);
          sessionStorage.setItem('academy-join', '1');
        }
        return;
      }
      set(await academy<Profile>());
      if (direct && /^[A-Z0-9]{6}$/.test(stored)) {
        sessionStorage.removeItem('academy-join');
        const joined = await academy<{ id: string }>({
          action: 'join',
          code: stored,
        });
        sessionStorage.removeItem('academy-code');
        enter('');
        set(await academy<Profile>());
        show(joined.id);
      }
    }, 'load');
  }
  const unloaded = useRef(false);
  unloaded.current = error?.where === 'load';
  useEffect(() => {
    void start();
    // What an interruption kept from loading loads by itself afterwards.
    return connection.onRestored(() => {
      if (unloaded.current) void start();
    });
  }, []);
  function show(id = '') {
    open(id);
    warn(null);
    window.scrollTo(0, 0);
  }
  const course = data?.courses.find((x) => x.id === active);
  useEffect(() => {
    if (data?.trainer && location.hash === '#host') document.getElementById('host')?.scrollIntoView();
  }, [data?.trainer]);
  function perform(body?: object, join = false) {
    return run(async () => {
      const result = body ? await academy<{ id: string }>(body) : null;
      set(await academy<Profile>());
      if (join && result) {
        sessionStorage.removeItem('academy-code');
        enter('');
        show(result.id);
      }
    }, join ? 'join' : 'action');
  }
  function save(index: number, answer: Answer) {
    return run(async () => {
      const result = await academy<{ certificate: string | null }>({
        action: 'save',
        id: active,
        index,
        pathway,
        answer,
      });
      if (!data || !course) return;
      set({
        ...data,
        courses: data.courses.map((c) =>
          c === course
            ? {
                ...c,
                records: [...c.records, { ...answer, saved: new Date().toISOString() }],
                certificate: result.certificate,
              }
            : c,
        ),
      });
    }, 'step');
  }
  const today = new Date().toISOString().slice(0, 10);
  const hostedList = data?.hosted ?? [];
  const isPast = (r: (typeof hostedList)[number]) =>
    Boolean(r.details && (r.details.to || r.details.from) < today);
  const upcoming = hostedList.filter((r) => !isPast(r));
  const past = hostedList.filter(isPast);
  const activeWorkshops = upcoming.filter((r) => r.open);
  const reveal = (id: string) =>
    setRevealed((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const hostedCard = (r: (typeof hostedList)[number]) => (
    <article className="lab hosted" key={r.id}>
      <header className="hosted-head">
        <strong className="hosted-title">{r.name}</strong>
        <span className={r.open ? 'pill open' : 'pill'}>
          {r.open ? 'Registration open' : 'Registration closed'}
        </span>
      </header>
      <ol className="hosted-days" aria-label="Workshop days">
        <li className="done">
          <span>1</span> Day 1 · open
        </li>
        <li className={r.day >= 2 ? 'done' : ''}>
          <span>2</span> Day 2 · {r.day >= 2 ? 'open' : 'not released yet'}
        </li>
      </ol>
      <ul className="hosted-facts">
        <li>
          <Users size={14} aria-hidden /> {r.attendees.length} joined ·{' '}
          {r.attendees.filter((x) => x.completed).length} completed
          {r.rewarded && <strong> · +{WORKSHOP_REWARD.toLocaleString('en-US')} credits earned</strong>}
        </li>
        {r.details && (
          <>
            <li>
              <MapPin size={14} aria-hidden /> {r.details.institution} · {r.details.city}, {r.details.country}
            </li>
            <li>
              <CalendarDays size={14} aria-hidden /> Days 1–2: {when(r.details.from, r.details.to)} ·{' '}
              {WORKSHOP_FORMAT_NAMES[r.details.format]}
              {r.details.expected ? ` · ${r.details.expected} expected` : ''}
            </li>
          </>
        )}
        {r.details?.meeting && (
          <li>
            <Video size={14} aria-hidden />{' '}
            <a href={r.details.meeting} target="_blank" rel="noopener noreferrer">
              {r.details.meeting}
            </a>
          </li>
        )}
      </ul>
      <div className="hosted-code">
        <span className="hosted-code-label">Joining link</span>
        <a className="hosted-link" href={joinLink(r.code)} target="_blank" rel="noopener noreferrer">
          {joinLink(r.code)}
        </a>
        <button
          type="button"
          className="mini icon"
          aria-label="Copy joining link"
          title="Copy joining link"
          onClick={() => invite(r.code, true)}
        >
          <Copy size={14} aria-hidden />
        </button>
      </div>
      <div className="hosted-code quiet">
        <span className="hosted-code-label">Code</span>
        <strong aria-label={revealed.has(r.id) ? r.code : 'Hidden code'}>
          {revealed.has(r.id) ? r.code : '••••••'}
        </strong>
        <button
          type="button"
          className="mini icon"
          aria-label={revealed.has(r.id) ? 'Hide code' : 'Show code'}
          title={revealed.has(r.id) ? 'Hide code' : 'Show code'}
          onClick={() => reveal(r.id)}
        >
          {revealed.has(r.id) ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
        </button>
        <button
          type="button"
          className="mini icon"
          aria-label="Copy code"
          title="Copy code"
          onClick={() => invite(r.code, false)}
        >
          <Copy size={14} aria-hidden />
        </button>
        <span role="status" className="hosted-copied">
          {copied.startsWith(r.code) ? copied : ''}
        </span>
      </div>
      <div className="hosted-actions">
        {[r.open ? 'close' : 'open', ...(r.day === 1 ? ['day2'] : [])].map((command) => (
          <button
            type="button"
            disabled={busy}
            key={command}
            className="mini"
            onClick={() => {
              if (
                command !== 'day2' ||
                confirm('Release Day 2 for everyone in this workshop? This cannot be undone.')
              )
                void perform({
                  action: 'manage',
                  command,
                  id: r.id,
                });
            }}
          >
            {command === 'day2' ? 'Release Day 2' : r.open ? 'Close registration' : 'Reopen registration'}
          </button>
        ))}
        {r.attendees.length > 0 && (
          <button
            type="button"
            className="mini"
            onClick={() => {
              const rows = [
                ['Participant', 'Joined', 'Last activity', 'Steps', 'Completed'],
                ...r.attendees.map((x) => [x.name, x.joined, x.updated, String(x.count), x.completed ?? '']),
              ];
              const csv = rows
                .map((row) =>
                  row
                    .map((v) => '"' + (/^\s*[=+@-]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"')
                    .join(','),
                )
                .join('\r\n');
              const link = document.createElement('a');
              link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
              link.download = 'academy-attendance.csv';
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            }}
          >
            <Download size={14} aria-hidden /> Attendance CSV
          </button>
        )}
      </div>
      {r.attendees.map((x) => (
        <div className="border-t py-3" key={x.id}>
          <div className="buttons">
            <strong>{x.name}</strong>{' '}
            <span>
              {x.count} of {frames.length} steps
            </span>
            {x.completed ? (
              <strong className="ml-auto text-brand">Completed · {x.completed}</strong>
            ) : (
              r.day === 2 && (
                <button
                  disabled={busy}
                  className="action secondary ml-auto"
                  onClick={() => {
                    if (
                      confirm(
                        'Confirm that ' +
                          x.name +
                          ' completed both days of ' +
                          r.name +
                          '? This issues a certificate immediately and locks their recorded responses.',
                      )
                    )
                      void perform({
                        action: 'complete',
                        id: r.id,
                        attendee: x.id,
                      });
                  }}
                >
                  Mark complete
                </button>
              )
            )}
          </div>
          <progress aria-label={x.name + ' recorded steps'} max={frames.length} value={x.count} />
          <small>
            Joined {x.joined} · Last activity {x.updated}
          </small>
        </div>
      ))}
    </article>
  );
  return (
    <div className="workshop">
      {error?.where === 'action' && <ActionProblem message={error.text} close={() => warn(null)} />}
      {active ? (
        <Player course={course} leave={() => show()} busy={busy} save={save} problem={error?.where === 'step' ? error.text : ''} />
      ) : (
        <>
          {personal ? (
            <section>
              <p className="eyebrow">LessonCloud Academy</p>
              <h1>{me?.user.fullName || 'My profile'}</h1>
              <p>Resume your workshop, review your notes and share your credentials.</p>
              <a className="action secondary" href="/workshops">
                Browse workshops →
              </a>
            </section>
          ) : null}
          {personal && !data && error?.where === 'load' && (
            <LoadProblem title="Your profile didn’t load" retry={() => void start()} pending={busy}>
              {error.text} Your saved steps and certificates are safe.
            </LoadProblem>
          )}
          {data && (
            <section>
              <h2>My pathways & credentials</h2>
              {!data.ready ? (
                <p>Registration is awaiting setup. You can preview all activities below.</p>
              ) : !data.courses.length ? (
                <p>Join with your trainer’s code to start recording progress.</p>
              ) : (
                data.courses.map((c) => (
                  <article className="panel" key={c.id}>
                    <div className="buttons">
                      <Award />
                      <strong>{c.name}</strong> · {workshopTitle} · {version}
                      <span className="ml-auto">
                        {c.records.length}/{frames.length} steps
                      </span>
                    </div>
                    <progress value={c.records.length} max={frames.length} />
                    <div className="buttons">
                      {c.certificate && (
                        <a className="action" href={'/credentials/' + c.certificate}>
                          View & share certificate ↗
                        </a>
                      )}
                      {(!c.certificate || c.records.length > 0) && (
                        <button className="action secondary" onClick={() => show(c.id)}>
                          {c.certificate ? 'Review responses' : 'Resume pathway →'}
                        </button>
                      )}
                    </div>
                  </article>
                ))
              )}
            </section>
          )}
          {!personal && (
            <section className="split hero">
              <div>
                <p className="eyebrow">Facilitated workshop · {version}</p>
                <h1>{workshopTitle}</h1>
                <p>
                  Turn one tricky concept into a 3D lesson. Build a labelled model, test a simulation and
                  practise teaching with colleagues.
                </p>
                <div className="buttons">
                  <BookOpen size={18} /> 2 days · 14 sessions · 12 hours
                </div>
                <button className="action secondary" onClick={() => show('preview')}>
                  Preview the workshop →
                </button>
              </div>
              <Picture
                priority
                src="/workshops/creating-v1.webp"
                alt="Educators exploring 3D learning together"
                width={1080}
                height={720}
              />
            </section>
          )}
          <section id="join" className="panel split scroll-mt-6">
            <div>
              <h2>Join a workshop</h2>
              <p>
                Use the code on your trainer’s screen. Academy saves each completed step to your profile. Your
                trainer sees your name and progress and can confirm completion on Day 2. Your notes stay
                private. Anyone with your certificate link can see your name, workshop and completion date.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!me) {
                  sessionStorage.setItem('academy-code', code);
                  location.assign(signIn);
                } else void perform({ action: 'join', code }, true);
              }}
            >
              <label>
                Workshop code
                <input
                  required={!!me}
                  pattern="[a-zA-Z0-9]{6}"
                  maxLength={6}
                  autoCapitalize="characters"
                  autoComplete="off"
                  title="Enter six letters or digits"
                  placeholder="6 letters or digits"
                  value={code}
                  onChange={(e) => enter(e.target.value.trim().toUpperCase())}
                />
              </label>
              {error?.where === 'join' && <InlineProblem>{error.text}</InlineProblem>}
              {me === undefined && error?.where === 'load' ? (
                <button type="button" className="action" disabled={busy} onClick={() => void start()}>
                  {busy ? 'Checking sign-in…' : 'Check sign-in again'}
                </button>
              ) : (
                <button className="action" disabled={busy || me === undefined || data?.ready === false}>
                  {me === undefined ? 'Checking sign-in…' : me ? 'Join workshop →' : 'Sign in to join →'}
                </button>
              )}
            </form>
          </section>
          {data?.trainer && data.pioneer && data.ready && (
            <section id="host" className="panel">
              <h2>{data.pioneer ? 'Pioneer workshops' : 'Trainer desk'}</h2>
              <p>
                Create a workshop and share its joining link. Release Day 2 when the group is ready, then
                confirm attendance.
              </p>
              {data.pioneer && (
                <p className="lab">
                  Earn <strong>{WORKSHOP_REWARD.toLocaleString('en-US')} credits</strong> when the first
                  attendee completes Day 2 online or you confirm their completion. Each workshop earns one
                  reward.
                </p>
              )}
              <div className="buttons host-actions">
                <button
                  type="button"
                  className="action"
                  onClick={() => {
                    announce(null);
                    setModal('create');
                  }}
                >
                  <Plus size={16} aria-hidden /> Create workshop
                </button>
                <button type="button" className="action secondary" onClick={() => setModal('view')}>
                  <LayoutList size={16} aria-hidden /> View workshops
                  {activeWorkshops.length ? ` (${activeWorkshops.length})` : ''}
                </button>
                <button type="button" className="mini" disabled={busy} onClick={() => perform()}>
                  <RefreshCw size={14} aria-hidden /> Refresh attendance
                </button>
              </div>
              <Sheet
                open={modal === 'create'}
                title={created ? 'Workshop created' : 'Create a workshop'}
                close={() => setModal(null)}
              >
                {created && (
                  <div className="created" role="status">
                    <p>
                      <strong>{created.name}</strong> is ready.{' '}
                      {created.emailed
                        ? 'We’ve emailed you the code and link.'
                        : 'Copy the code or link below.'}
                    </p>
                    <p className="created-link">{joinLink(created.code)}</p>
                    <div className="buttons">
                      <button
                        type="button"
                        className="action secondary"
                        onClick={() => invite(created.code, false)}
                      >
                        Copy code
                      </button>
                      <button type="button" className="action" onClick={() => invite(created.code, true)}>
                        Copy joining link
                      </button>
                      <span role="status">{copied.startsWith(created.code) ? copied : ''}</span>
                    </div>
                    <button
                      type="button"
                      className="action secondary"
                      onClick={() => {
                        announce(null);
                        setModal(null);
                      }}
                    >
                      Done
                    </button>
                  </div>
                )}
                {!created && (
                  <form
                    className="host-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const body = {
                        action: 'create',
                        name,
                        institution: details.institution,
                        venue: details.venue,
                        city: details.city,
                        country: details.country,
                        from: details.from,
                        to: details.to || details.from,
                        format: details.format,
                        expected: details.expected ? Number(details.expected) : null,
                        meeting: details.format === 'in_person' ? '' : details.meeting.trim(),
                      };
                      void run(async () => {
                        const result = await academy<{
                          id: string;
                          code: string;
                          emailed: boolean;
                        }>(body);
                        announce({
                          code: result.code,
                          name,
                          emailed: result.emailed,
                        });
                        title('');
                        describe(EMPTY_DETAILS);
                        set(await academy<Profile>());
                      }, 'create');
                    }}
                  >
                    <label className="wide">
                      Workshop name
                      <input
                        required
                        minLength={3}
                        maxLength={100}
                        placeholder="e.g. 3D lessons for science teachers"
                        value={name}
                        onChange={(e) => title(e.target.value)}
                      />
                    </label>
                    <label className="wide">
                      Institution
                      <input
                        required
                        minLength={2}
                        maxLength={160}
                        placeholder="School, college or university"
                        value={details.institution}
                        onChange={(e) => describe({ ...details, institution: e.target.value })}
                      />
                    </label>
                    <label className="wide">
                      <span>
                        Venue or address <small>optional</small>
                      </span>
                      <input
                        maxLength={200}
                        placeholder="Building, room or street"
                        value={details.venue ?? ''}
                        onChange={(e) => describe({ ...details, venue: e.target.value })}
                      />
                    </label>
                    <label>
                      City
                      <input
                        required
                        minLength={2}
                        maxLength={100}
                        value={details.city}
                        onChange={(e) => describe({ ...details, city: e.target.value })}
                      />
                    </label>
                    <label>
                      Country
                      <input
                        required
                        minLength={2}
                        maxLength={80}
                        list="workshop-countries"
                        value={details.country}
                        onChange={(e) => describe({ ...details, country: e.target.value })}
                      />
                      <datalist id="workshop-countries">
                        {[
                          'India',
                          'Malaysia',
                          'Indonesia',
                          'Bangladesh',
                          'Sri Lanka',
                          'Nepal',
                          'Singapore',
                          'Philippines',
                          'United Arab Emirates',
                          'United Kingdom',
                          'United States',
                        ].map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </label>
                    <label>
                      <span>
                        Starts <small>Day 1</small>
                      </span>
                      <input
                        type="date"
                        required
                        value={details.from}
                        onChange={(e) =>
                          describe({
                            ...details,
                            from: e.target.value,
                            to: details.to && details.to >= e.target.value ? details.to : e.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      <span>
                        Ends <small>Day 2 · same date if both days are together</small>
                      </span>
                      <input
                        type="date"
                        required
                        min={details.from || undefined}
                        value={details.to}
                        onChange={(e) => describe({ ...details, to: e.target.value })}
                      />
                    </label>
                    <label>
                      How it runs
                      <select
                        value={details.format}
                        onChange={(e) =>
                          describe({
                            ...details,
                            format: e.target.value as WorkshopFormat,
                          })
                        }
                      >
                        {WORKSHOP_FORMATS.map((f) => (
                          <option key={f} value={f}>
                            {WORKSHOP_FORMAT_NAMES[f]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>
                        Expected attendees <small>optional</small>
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        inputMode="numeric"
                        value={details.expected ?? ''}
                        onChange={(e) => describe({ ...details, expected: e.target.value })}
                      />
                    </label>
                    {details.format !== 'in_person' && (
                      <label className="wide">
                        <span>
                          Meeting link <small>optional</small>
                        </span>
                        <input
                          type="url"
                          maxLength={300}
                          pattern="https://.+"
                          title="A link starting with https://"
                          placeholder="https://meet.google.com/… or a Zoom or Teams link"
                          value={details.meeting ?? ''}
                          onChange={(e) => describe({ ...details, meeting: e.target.value })}
                        />
                      </label>
                    )}
                    {error?.where === 'create' && (
                      <div className="wide">
                        <InlineProblem>{error.text}</InlineProblem>
                      </div>
                    )}
                    <div className="buttons wide">
                      <button className="action" disabled={busy}>
                        Create workshop
                      </button>
                      <button
                        type="button"
                        className="action secondary"
                        disabled={busy}
                        onClick={() => setModal(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </Sheet>
              <Sheet open={modal === 'view'} title="Active workshops" close={() => setModal(null)} wide>
                {activeWorkshops.length ? (
                  activeWorkshops.map(hostedCard)
                ) : (
                  <p className="hosted-empty">No workshops are open for registration right now.</p>
                )}
              </Sheet>
              <h3 className="hosted-heading">Upcoming workshops</h3>
              {upcoming.length ? (
                upcoming.map(hostedCard)
              ) : (
                <p className="hosted-empty">No upcoming workshops. Create one to get a joining link.</p>
              )}
              {past.length > 0 && (
                <details className="hosted-past">
                  <summary>Past workshops ({past.length})</summary>
                  {past.map(hostedCard)}
                </details>
              )}
            </section>
          )}
          {!personal && (
            <>
              <section>
                <p className="eyebrow">Your guide to LessonCloud Academy</p>
                <h2>Follow along on your own screen</h2>
                <div className="grid gap-4 md:grid-cols-3">
                  <article className="lab">
                    <Box />
                    <strong>Explore the examples</strong>
                    <p>
                      Rotate the heart, inspect a crater and run a circuit. Use the step menu to revisit a
                      saved response.
                    </p>
                  </article>
                  <article className="lab">
                    <BookOpen />
                    <strong>Build in LessonCloud</strong>
                    <p>Open the creation tools in a second tab. Return here to record your decisions.</p>
                    <a href="/docs" target="_blank">
                      Open Academy guides ↗
                    </a>
                  </article>
                  <article className="lab">
                    <GraduationCap />
                    <strong>Earn your certificate</strong>
                    <p>
                      Finish both days in a registered workshop. Your shareable certificate appears
                      immediately in <a href="/profile">My profile</a>.
                    </p>
                  </article>
                </div>
              </section>
              <section className="split">
                {[1, 2].map((day) => (
                  <div key={day}>
                    <h2>
                      Day {day} · {day === 1 ? 'Explore and plan' : 'Build and teach'}
                    </h2>
                    {sessions.slice((day - 1) * 7, day * 7).map(([start, time, duration, label]) => (
                      <div className="buttons border-b py-3" key={start}>
                        <span className="font-mono text-brand">{time}</span>
                        {label}
                        <small className="ml-auto">{duration} min</small>
                      </div>
                    ))}
                  </div>
                ))}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** A modal sheet on the native <dialog>, so focus and Escape work as expected. */
function Sheet({
  open,
  title,
  close,
  wide,
  children,
}: {
  open: boolean;
  title: string;
  close: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={wide ? 'sheet wide' : 'sheet'}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {open && (
        <div className="sheet-body">
          <header className="sheet-head">
            <h2>{title}</h2>
            <button type="button" className="mini icon" aria-label="Close" onClick={close}>
              <X size={16} aria-hidden />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}
