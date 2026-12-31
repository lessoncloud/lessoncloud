/** The welcome video, shown to new teachers, on the landing page and in Help. New footage gets a new file name. */
export const WELCOME_POSTER = '/welcome/poster-v3.webp';
/** The landing page's still shows the 3D heart, which says more than the logo does. */
export const LANDING_POSTER = '/welcome/poster-3d-v2.webp';

/** Phones get the smaller copy. */
export const welcomeSource = () =>
  window.matchMedia('(max-width: 700px)').matches
    ? '/welcome/lessoncloud-welcome-small-v3.mp4'
    : '/welcome/lessoncloud-welcome-v3.mp4';

export const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where each part of the film starts, in seconds. Details stay under 22 characters: each is one line on the landing page. */
export const WELCOME_CHAPTERS = [
  { at: 4, title: 'One sentence', detail: 'Type what you teach.' },
  { at: 9.3, title: 'Three tools', detail: 'Choose how to build.' },
  { at: 13.6, title: 'Real 3D models', detail: 'Turn it and ask why.' },
  { at: 20, title: 'Quickstarts', detail: 'Start from an idea.' },
  { at: 24.2, title: 'You decide', detail: 'Leo drafts, you edit.' },
  { at: 28, title: 'Find and share', detail: 'Lessons by teachers.' },
] as const;
/** When the last part gives way to the closing words. */
export const WELCOME_CHAPTERS_END = 32;

/** The part being shown at this moment, or -1 during the opening. */
export function chapterAt(seconds: number): number {
  let current = -1;
  WELCOME_CHAPTERS.forEach((chapter, i) => {
    if (seconds >= chapter.at) current = i;
  });
  return current;
}
