'use client';
import { LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';

import { LESSONCLOUD_ORIGIN } from '@/lib/catalog';

import { connection, loadMe, signIn, type Me } from '@/lib/academy-api';

export function AccountMenu() {
  const [me, setMe] = useState<Me | null | undefined>();
  useEffect(() => {
    let active = true;
    const load = () =>
      loadMe()
        .then((value) => active && setMe(value))
        .catch(() => active && setMe(null));
    void load();
    const stop = connection.onRestored(() => void load());
    return () => {
      active = false;
      stop();
    };
  }, []);

  if (me === undefined) return <span className="h-8 w-8 animate-pulse rounded-full bg-hairline" aria-hidden />;
  if (!me)
    return (
      <a
        href={signIn}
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
        <a href="/profile" className="mt-1 block rounded-lg px-3 py-2 text-brand hover:bg-hairline">Academy profile</a>
        <a href={`${LESSONCLOUD_ORIGIN}/workspace`} className="mt-1 block rounded-lg px-3 py-2 text-ink hover:bg-hairline">
          Open my workspace
        </a>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-ink hover:bg-hairline"
          onClick={async () => {
            await fetch(`${LESSONCLOUD_ORIGIN}/api/v1/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined);
            location.assign('/');
          }}
        >
          <LogOut size={15} /> Sign out
        </button>
      </div>
    </details>
  );
}
