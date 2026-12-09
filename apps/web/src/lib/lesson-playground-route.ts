/** Keep application chrome out of authenticated lesson authoring and playback. */
export function isLessonPlaygroundRoute(pathname: string) {
  return /^\/console\/learn\/(?:drafts|lessons)\/[^/]+\/?$/.test(pathname);
}
