import { safeNextPath } from './safe-next-path';

/**
 * The workspace pages visited in this tab, so a full-screen view (a presented or studied lesson)
 * can return to where it was opened from instead of a fixed page. Kept in sessionStorage because
 * some entry points open the lesson with a full page load, which remounts the shell.
 */
const KEY = 'lc-route-trail';

export type RouteTrail = { current: string | null; previous: string | null };

const pathOf = (url: string) => url.split(/[?#]/, 1)[0];

/** Record a visit. Changes within the same page (query, section) keep the earlier page. */
export function nextTrail(trail: RouteTrail, url: string): RouteTrail {
  if (trail.current === url) return trail;
  if (trail.current && pathOf(trail.current) === pathOf(url)) return { ...trail, current: url };
  return { current: url, previous: trail.current };
}

/** The last page that is not `pathname`, whether or not `pathname` was recorded yet. */
export function returnFrom(trail: RouteTrail, pathname: string, fallback: string): string {
  const candidate =
    trail.current && pathOf(trail.current) !== pathname ? trail.current : trail.previous;
  if (!candidate || pathOf(candidate) === pathname) return fallback;
  return safeNextPath(candidate, fallback);
}

function read(): RouteTrail {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<RouteTrail> | null;
    return {
      current: typeof value?.current === 'string' ? value.current : null,
      previous: typeof value?.previous === 'string' ? value.previous : null,
    };
  } catch {
    return { current: null, previous: null };
  }
}

export function recordRoute(url: string) {
  try {
    const trail = read();
    const next = nextTrail(trail, url);
    if (next !== trail) sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable (private mode, quota); the fallback page still works.
  }
}

export function returnPath(pathname: string, fallback: string): string {
  return returnFrom(read(), pathname, fallback);
}
