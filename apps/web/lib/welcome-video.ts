/** The welcome video, shown to new teachers, on the landing page and in Help. New footage gets a new file name. */
export const WELCOME_POSTER = '/welcome/poster-v1.webp';

/** Phones get the smaller copy. */
export const welcomeSource = () =>
  window.matchMedia('(max-width: 700px)').matches
    ? '/welcome/lessoncloud-welcome-small-v1.mp4'
    : '/welcome/lessoncloud-welcome-v1.mp4';

export const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where each part of the film starts, in seconds. */
export const WELCOME_CHAPTERS = [
  { at: 4, title: 'One sentence', detail: 'Type what you teach.' },
  { at: 9, title: '3D and simulations', detail: 'Bring in a model, or build one.' },
  { at: 14, title: 'Quickstarts', detail: 'Begin from a ready idea.' },
  { at: 18, title: 'You decide', detail: 'Leo drafts, you edit.' },
  { at: 22, title: 'Find and share', detail: 'Discover lessons, keep your own.' },
] as const;

/** The part being shown at this moment, or -1 during the opening. */
export function chapterAt(seconds: number): number {
  let current = -1;
  WELCOME_CHAPTERS.forEach((chapter, i) => {
    if (seconds >= chapter.at) current = i;
  });
  return current;
}
