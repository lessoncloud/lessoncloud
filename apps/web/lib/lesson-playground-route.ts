/** Keep application chrome out of authenticated lesson authoring and playback. */
export function isLessonPlaygroundRoute(pathname: string) {
  return /^\/workspace\/(?:create|(?:drafts|lessons)\/[^/]+)\/?$/.test(pathname);
}
