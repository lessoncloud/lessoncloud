'use client';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { Award, BookOpen, Box, GraduationCap } from 'lucide-react';
import { academy, loadMe, signIn, type Me } from '@/lib/academy-api';
import {
  WORKSHOP_REWARD,
  frames,
  pathway,
  sessions,
  version,
  workshopTitle,
  type Answer,
  type Profile,
} from '@/lib/workshop';
import { Player } from './player';
import './workshop.css';

export function Hub({ personal = false }: { personal?: boolean }) {
  const [copied, copy] = useState('');
  async function invite(code: string, link: boolean) {
    const text = link ? location.origin + '/workshops?code=' + code : code;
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
    [error, warn] = useState(''),
    [active, open] = useState(''),
    [code, enter] = useState(''),
    [name, title] = useState('');
  async function run(fn: () => Promise<void>) {
    wait(true);
    warn('');
    try {
      await fn();
      return true;
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Please retry.');
      return false;
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    const stored =
      new URLSearchParams(location.search).get('code')?.toUpperCase() ??
      sessionStorage.getItem('academy-code') ??
      '';
    enter(/^[A-Z0-9]{6}$/.test(stored) ? stored : '');
    void run(async () => {
      const u = await loadMe();
      user(u);
      if (u) set(await academy<Profile>());
    });
  }, []);
  function show(id = '') {
    open(id);
    warn('');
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
    });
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
    });
  }
  return (
    <div className="workshop">
      {error && (
        <div role="alert">
          {error} <button onClick={() => location.reload()}>Reload</button>
        </div>
      )}
      {active ? (
        <Player course={course} leave={() => show()} busy={busy} save={save} />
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
              <Image
                priority
                src="/workshops/creating-v1.webp"
                alt="Educators exploring 3D learning together"
                width={1080}
                height={720}
              />
            </section>
          )}
          <section className="panel split">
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
              <button className="action" disabled={busy || me === undefined || data?.ready === false}>
                {me === undefined ? 'Checking sign-in…' : me ? 'Join workshop →' : 'Sign in to join →'}
              </button>
            </form>
          </section>
          {data?.trainer && data.ready && (
            <section id="host" className="panel">
              <h2>{data.pioneer ? 'Pioneer workshops' : 'Trainer desk'}</h2>
              <p>
                Create a workshop and share its six-character ID. Release Day 2 before confirming attendance
                in person.
              </p>
              {data.pioneer && (
                <p className="lab">
                  Earn <strong>{WORKSHOP_REWARD.toLocaleString('en-US')} credits</strong> when the first
                  attendee completes Day 2 online or you confirm their completion. Each workshop earns one
                  reward.
                </p>
              )}
              <form
                className="buttons"
                onSubmit={(e) => {
                  e.preventDefault();
                  void perform({ action: 'create', name }).then((ok) => {
                    if (ok) title('');
                  });
                }}
              >
                <input
                  className="flex-1"
                  aria-label="Workshop name"
                  placeholder="Institution and workshop date"
                  required
                  minLength={3}
                  maxLength={100}
                  value={name}
                  onChange={(e) => title(e.target.value)}
                />
                <button className="action" disabled={busy}>
                  Create workshop
                </button>
                <button type="button" disabled={busy} onClick={() => perform()}>
                  Refresh attendance
                </button>
              </form>
              {data.hosted.map((r) => (
                <article className="lab" key={r.id}>
                  <strong>
                    {r.name} · Day {r.day} · {r.attendees.length} joined
                  </strong>
                  <div className="buttons">
                    <strong className="font-mono text-3xl tracking-widest">{r.code}</strong>
                    <button className="action secondary" onClick={() => invite(r.code, false)}>
                      Copy ID
                    </button>
                    <button className="action" onClick={() => invite(r.code, true)}>
                      Copy invite link
                    </button>
                    <span role="status">{copied.startsWith(r.code) ? copied : ''}</span>
                  </div>
                  <p>
                    {r.open ? 'Registration open' : 'Registration closed'} ·{' '}
                    {r.attendees.filter((x) => x.completed).length} completed{' '}
                    {r.rewarded && (
                      <strong> · +{WORKSHOP_REWARD.toLocaleString('en-US')} credits earned</strong>
                    )}
                  </p>
                  <div className="buttons">
                    {[r.open ? 'close' : 'open', ...(r.day === 1 ? ['day2'] : [])].map((command) => (
                      <button
                        disabled={busy}
                        key={command}
                        className="action secondary"
                        onClick={() => {
                          if (
                            command !== 'day2' ||
                            confirm('Release Day 2 for everyone in this workshop? This cannot be undone.')
                          )
                            void perform({ action: 'manage', command, id: r.id });
                        }}
                      >
                        {command === 'day2'
                          ? 'Release Day 2'
                          : r.open
                            ? 'Close registration'
                            : 'Reopen registration'}
                      </button>
                    ))}
                  </div>
                  {r.attendees.length > 0 && (
                    <button
                      className="action secondary"
                      onClick={() => {
                        const rows = [
                          ['Participant', 'Joined', 'Last activity', 'Steps', 'Completed'],
                          ...r.attendees.map((x) => [
                            x.name,
                            x.joined,
                            x.updated,
                            String(x.count),
                            x.completed ?? '',
                          ]),
                        ];
                        const csv = rows
                          .map((row) =>
                            row
                              .map(
                                (v) =>
                                  '"' + (/^\s*[=+@-]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"',
                              )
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
                      Download attendance CSV
                    </button>
                  )}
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
                                  void perform({ action: 'complete', id: r.id, attendee: x.id });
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
              ))}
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
