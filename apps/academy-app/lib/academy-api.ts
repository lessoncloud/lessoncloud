import { LESSONCLOUD_ORIGIN } from './catalog';

export type Me = { user: { id: string; fullName: string; email: string; avatarUrl: string | null } };
export const signIn = LESSONCLOUD_ORIGIN + '/login?next=/academy-return';
let renewal: Promise<boolean> | undefined;
let pending: Promise<Me | null> | undefined;
async function request(path: string, body?: object) {
  const send = () =>
    fetch(LESSONCLOUD_ORIGIN + '/api/v1' + path, {
      credentials: 'include',
      cache: 'no-store',
      ...(body
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : {}),
    });
  let r = await send();
  if (r.status === 401) {
    renewal ??= fetch(LESSONCLOUD_ORIGIN + '/api/v1/auth/refresh', { method: 'POST', credentials: 'include' })
      .then((x) => x.ok)
      .finally(() => {
        renewal = undefined;
      });
    if (await renewal) r = await send();
  }
  return r;
}
export function loadMe() {
  return (pending ??= request('/auth/me?optional=true')
    .then(async (r) => {
      if (r.status === 401) return null;
      if (!r.ok) throw Error('Could not check your sign-in. Please retry.');
      return (await r.json()) as Me | null;
    })
    .finally(() => {
      pending = undefined;
    }));
}
export async function academy<T>(body?: object): Promise<T> {
  const r = await request(body ? '/academy/workshops' : '/academy/profile', body);
  if (r.status === 401) throw Error('Please sign in again to continue.');
  if (!r.ok) {
    const error = await r.json().catch(() => null);
    throw Error(
      r.status < 500 && error?.message
        ? error.message
        : 'Academy could not save or load your work. Please retry.',
    );
  }
  return (await r.json()) as T;
}
