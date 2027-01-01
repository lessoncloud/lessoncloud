'use client';
import { useEffect, useRef, useState } from 'react';
import { prefersStill } from '../lib/welcome-video';
import './new-year-wish.css';

/**
 * The planet's lap that ends as the 0 of 2027, then 2027 floating with the moon circling it for as long
 * as the banner is open. Silent. Two films: the opening, and a part that repeats and starts where it ends.
 */
export function NewYearWish() {
  const opening = useRef<HTMLVideoElement>(null);
  const loop = useRef<HTMLVideoElement>(null);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (prefersStill()) return setOpened(true);
    if (loop.current) loop.current.src = '/new-year/2027-loop-v2.mp4';
    const film = opening.current;
    if (!film) return;
    film.src = '/new-year/2027-open-v2.mp4';
    film.play().catch(() => setOpened(true));
  }, []);
  const repeat = () => {
    void loop.current?.play().catch(() => undefined);
    setOpened(true);
  };
  return (
    <div className="new-year-wish" role="img" aria-label="2027, with a blue ringed planet as the zero and an orange moon circling it">
      <video ref={loop} poster="/new-year/2027-v2.webp" muted loop playsInline preload="auto" />
      <video ref={opening} poster="/new-year/2027-start-v2.webp" muted playsInline preload="auto" hidden={opened} onEnded={repeat} />
    </div>
  );
}
