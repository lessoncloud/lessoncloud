import { LESSONCLOUD_ORIGIN } from './catalog';
import { canReach, connectionMessage, createConnection, statusMessage, wasCancelled } from './connection';

export type Me = { user: { id: string; fullName: string; email: string; avatarUrl: string | null } };
export const signIn = LESSONCLOUD_ORIGIN + '/login?next=/academy-return';
export const connection = createConnection(canReach(LESSONCLOUD_ORIGIN + '/api/v1/status'));
let renewal: Promise<boolean> | undefined;
let pending: Promise<Me | null> | undefined;

/** Waits for LessonCloud. No answer becomes words a person can use, never the browser's own. */
async function answered<T>(waiting: Promise<T>): Promise<T> {
  try {
    return await waiting;
  } catch (error) {
    if (wasCancelled(error)) throw error;
    void connection.check();
    throw Error(connectionMessage());
  }
}

async function request(path: string, body?: object) {
  const send = () =>
    answered(
      fetch(LESSONCLOUD_ORIGIN + '/api/v1' + path, {
        credentials: 'include',
        cache: 'no-store',
        ...(body
          ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
          : {}),
      }),
    );
  let r = await send();
  if (r.status === 401) {
    renewal ??= answered(fetch(LESSONCLOUD_ORIGIN + '/api/v1/auth/refresh', { method: 'POST', credentials: 'include' }))
      .then((x) => x.ok)
      .finally(() => {
        renewal = undefined;
      });
    if (await renewal) r = await send();
  }
  if (r.status === 502 || r.status === 504) void connection.check();
  return r;
}
export function loadMe() {
  return (pending ??= request('/auth/me?optional=true')
    .then(async (r) => {
      if (r.status === 401) return null;
      if (!r.ok) throw Error('We couldn’t check your sign-in just now.');
      return (await answered(r.json())) as Me | null;
    })
    .finally(() => {
      pending = undefined;
    }));
}
export async function academy<T>(body?: object): Promise<T> {
  const r = await request(body ? '/academy/workshops' : '/academy/profile', body);
  if (!r.ok) {
    const error = await r.json().catch(() => null);
    throw Error(r.status !== 401 && r.status < 500 && error?.message ? error.message : statusMessage(r.status));
  }
  return (await answered(r.json())) as T;
}
