'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { LANDING_POSTER, WELCOME_CHAPTERS, WELCOME_CHAPTERS_END, chapterAt, prefersStill, welcomeSource } from '../lib/welcome-video';
import './welcome-video.css';
import './landing-film.css';

/**
 * The welcome video as a product window that rises to face the visitor as they scroll. It plays without
 * sound while in view, its parts can be opened from the list, and it ends by handing over to the visitor.
 */
export function LandingFilm({ onStart }: { onStart: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  /** Set when the visitor pauses, so scrolling doesn't start it again. */
  const held = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [ended, setEnded] = useState(false);
  const [time, setTime] = useState(0);

  const load = () => {
    const film = video.current;
    if (film && !film.getAttribute('src')) film.src = welcomeSource();
    return film;
  };
  const play = () => load()?.play().catch(() => undefined);

  useEffect(() => {
    const film = video.current;
    if (!film || !stage.current) return;
    held.current = prefersStill();
    // Nothing is downloaded until the film is on screen.
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.intersectionRatio < 0.2) film.pause();
        else if (entry.intersectionRatio >= 0.45 && !held.current && !film.ended) play();
      },
      { threshold: [0, 0.2, 0.45] },
    );
    watcher.observe(stage.current);
    return () => watcher.disconnect();
  }, []);

  const jump = (seconds: number) => {
    const film = load();
    if (!film) return;
    held.current = false;
    setEnded(false);
    film.currentTime = seconds;
    play();
  };
  const toggle = () => {
    const film = video.current;
    if (!film) return;
    if (ended) return jump(0);
    held.current = !film.paused;
    if (film.paused) play();
    else film.pause();
  };
  const sound = () => {
    setMuted(!muted);
    if (muted && !playing) jump(ended ? 0 : time);
  };
  const current = chapterAt(time);

  return (
    <section className="landing-film" aria-labelledby="film-heading">
      <div className="film-head">
        <h2 id="film-heading">Take a look inside.</h2>
        <p>The real LessonCloud, in under 40 seconds.</p>
      </div>
      <div className="film-stage" ref={stage}>
        <div className="film-window">
          <video
            ref={video}
            poster={LANDING_POSTER}
            muted={muted}
            playsInline
            preload="none"
            aria-label="A short tour of LessonCloud"
            onClick={toggle}
            onPlay={() => {
              setPlaying(true);
              setEnded(false);
            }}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
            onEnded={() => setEnded(true)}
          />
          {ended && (
            <div className="film-end">
              <p>Your turn.</p>
              <button type="button" className="film-start" onClick={onStart}>
                Plan your first lesson <ArrowRight size={18} />
              </button>
              <button type="button" onClick={() => jump(0)}>
                <RotateCcw size={16} /> Watch again
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="film-controls">
        <button type="button" onClick={toggle}>
          {playing ? <Pause size={17} /> : <Play size={17} />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" onClick={sound}>
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          {muted ? 'Sound on' : 'Sound off'}
        </button>
      </div>
      <ol className="film-parts" aria-label="Parts of the video">
        {WELCOME_CHAPTERS.map((chapter, i) => {
          const end = WELCOME_CHAPTERS[i + 1]?.at ?? WELCOME_CHAPTERS_END;
          const done = Math.min(1, Math.max(0, (time - chapter.at) / (end - chapter.at)));
          return (
            <li key={chapter.title}>
              <button type="button" aria-current={i === current || undefined} onClick={() => jump(chapter.at)}>
                <i aria-hidden="true"><i style={{ transform: `scaleX(${done})` }} /></i>
                <b>{chapter.title}</b>
                <span>{chapter.detail}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
