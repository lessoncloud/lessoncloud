'use client';
import { LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';

import { LESSONCLOUD_ORIGIN } from '@/lib/catalog';

type Me = { user: { fullName: string; email: string; avatarUrl: string | null } } | null;

/**
 * Who is signed in to LessonCloud. Academy has no sign-in of its own: it asks lessoncloud.app,
 * whose session cookie the browser sends because both sites are on lessoncloud.app. When the
 * 15-minute access cookie has lapsed, it renews it once and asks again.
 */
async function loadMe(): Promise<Me> {
  const ask = () => fetch(`${LESSONCLOUD_ORIGIN}/api/v1/auth/me?optional=true`, { credentials: 'include' });
  let r = await ask();
  if (r.status === 401) {
    const renewed = await fetch(`${LESSONCLOUD_ORIGIN}/api/v1/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (!renewed.ok) return null;
    r = await ask();
  }
  return r.ok ? ((await r.json()) as Me) : null;
}

export function AccountMenu() {
  const [me, setMe] = useState<Me | undefined>();
  useEffect(() => {
    let active = true;
    loadMe()
      .then((value) => active && setMe(value))
      .catch(() => active && setMe(null));
    return () => {
      active = false;
    };
  }, []);

  if (me === undefined) return <span className="h-8 w-8 animate-pulse rounded-full bg-hairline" aria-hidden />;
  if (!me)
    return (
      <a
        href={`${LESSONCLOUD_ORIGIN}/login`}
        className="rounded-full bg-brand px-4 py-1.5 text-white hover:opacity-90"
      >
        Sign in
      </a>
    );

  const { fullName, email, avatarUrl } = me.user;
  const name = fullName || email;
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
  return (
    <details className="relative">
      <summary
        className="flex cursor-pointer list-none items-center gap-2 rounded-full p-0.5 hover:bg-hairline [&::-webkit-details-marker]:hidden"
        aria-label={`Signed in as ${name}`}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" width={32} height={32} className="h-8 w-8 rounded-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className="grid h-8 w-8 place-items-center rounded-full bg-brand text-xs font-bold text-white">{initials}</span>
        )}
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-hairline bg-white p-2 shadow-lg">
        <div className="border-b border-hairline px-3 pb-2 pt-1">
          <p className="truncate font-semibold text-ink">{name}</p>
          <p className="truncate text-xs font-normal text-ink-dim">{email}</p>
        </div>
        <a href={`${LESSONCLOUD_ORIGIN}/workspace`} className="mt-1 block rounded-lg px-3 py-2 text-ink hover:bg-hairline">
          Open my workspace
        </a>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-ink hover:bg-hairline"
          onClick={async () => {
            await fetch(`${LESSONCLOUD_ORIGIN}/api/v1/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined);
            setMe(null);
          }}
        >
          <LogOut size={15} /> Sign out
        </button>
      </div>
    </details>
  );
}
