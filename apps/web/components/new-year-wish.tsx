'use client';
import { useEffect, useRef } from 'react';
import { prefersStill } from '../lib/welcome-video';
import './new-year-wish.css';

/** The planet's lap that ends as the 0 of 2027. Silent, plays once and stays on its last picture. */
export function NewYearWish() {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const film = video.current;
    if (!film) return;
    if (prefersStill()) {
      film.poster = '/new-year/2027-v1.webp';
      return;
    }
    film.src = '/new-year/2027-v1.mp4';
    film.play().catch(() => {
      film.removeAttribute('src');
      film.poster = '/new-year/2027-v1.webp';
      film.load();
    });
  }, []);
  return (
    <video
      ref={video}
      className="new-year-wish"
      poster="/new-year/2027-start-v1.webp"
      width="960"
      height="800"
      muted
      playsInline
      preload="none"
      role="img"
      aria-label="2027, with a blue ringed planet as the zero and an orange moon circling it"
    />
  );
}
