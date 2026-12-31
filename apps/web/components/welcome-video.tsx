'use client';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useSession } from '../lib/session';
import { WELCOME_POSTER, prefersStill, welcomeSource } from '../lib/welcome-video';
import './welcome-video.css';

/** The film over the page. The words are in the picture, so it also works without sound. */
function WelcomeDialog({ first, onClose }: { first: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const [muted, setMuted] = useState(first);
  const [playing, setPlaying] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const box = dialog.current;
    const film = video.current;
    if (!box || !film) return;
    if (!box.open) box.showModal();
    skip.current?.focus();
    film.src = welcomeSource();
    // A browser that refuses to start the film leaves the picture and the Play button.
    if (!prefersStill()) film.play().catch(() => undefined);
    return () => {
      film.pause();
      box.close();
    };
  }, []);

  // The last picture is Home itself, so the film fades into the real page.
  const leave = () => setLeaving(true);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(onClose, prefersStill() ? 0 : 450);
    return () => clearTimeout(timer);
  }, [leaving, onClose]);

  const toggle = () => {
    const film = video.current;
    if (!film) return;
    if (film.paused) film.play().catch(() => undefined);
    else film.pause();
  };

  return (
    <dialog
      ref={dialog}
      className="welcome-dialog"
      data-leaving={leaving || undefined}
      aria-label="Welcome to LessonCloud"
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
    >
      <video
        ref={video}
        poster={WELCOME_POSTER}
        muted={muted}
        playsInline
        preload="auto"
        aria-label="A 30-second tour of LessonCloud"
        onClick={toggle}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={leave}
        onError={leave}
      />
      <div className="welcome-controls">
        <button type="button" onClick={toggle}>
          {playing ? <Pause size={17} /> : <Play size={17} />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" onClick={() => setMuted((value) => !value)}>
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          {muted ? 'Sound on' : 'Sound off'}
        </button>
        <button ref={skip} type="button" className="welcome-skip" onClick={leave}>
          {first ? 'Skip' : 'Close'}
        </button>
      </div>
    </dialog>
  );
}

const seenKey = (userId: string) => `lc-welcome-seen:${userId}`;
function remember(userId: string) {
  try {
    localStorage.setItem(seenKey(userId), '1');
  } catch {
    // Storage can be blocked; the account still remembers.
  }
}
function remembered(userId: string) {
  try {
    return localStorage.getItem(seenKey(userId)) === '1';
  } catch {
    return false;
  }
}

/** Shows a new teacher the welcome video once, the first time they reach Home. */
export function FirstVisitWelcome() {
  const { session } = useSession();
  const userId = session?.user.id;
  // The film is about making lessons, so students don't get it.
  const teaches = !!session?.user.permissions.includes('learning:manage') && !session.readOnly;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!userId || !teaches || remembered(userId)) return;
    let current = true;
    apiFetch<{ show: boolean }>('/auth/welcome')
      .then(({ show }) => {
        if (!current) return;
        if (!show) return remember(userId);
        // Someone already typing or in another window on the page is not interrupted.
        const active = document.activeElement as HTMLTextAreaElement | null;
        if (document.querySelector('dialog[open], [role="dialog"]') || active?.value) return;
        setOpen(true);
        remember(userId);
        apiFetch('/auth/welcome/seen', { method: 'POST' }).catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [userId, teaches]);

  return open ? <WelcomeDialog first onClose={() => setOpen(false)} /> : null;
}

/** Help: watch it again. */
export function WelcomeReplay() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="welcome-replay" onClick={() => setOpen(true)}>
        <img src={WELCOME_POSTER} alt="" width="1600" height="900" loading="lazy" />
        <span>
          <b>Watch the welcome video</b>
          <span>A 30-second tour of LessonCloud.</span>
        </span>
        <Play size={20} />
      </button>
      {open && <WelcomeDialog first={false} onClose={() => setOpen(false)} />}
    </>
  );
}
