'use client';

import * as React from 'react';

import { cn } from '../../lib/cn';

/**
 * People.
 *
 * An avatar is initials on a coloured disc. The hue is chosen by hashing the name, so the same person
 * keeps the same colour on every screen without anyone maintaining a map — and it is a *literal* hex
 * applied as an inline style rather than a Tailwind class, because "pick one of six by hash" cannot be
 * expressed as a static class without a safelist, and a safelist is a build step nobody will remember
 * to update.
 *
 * The palette deliberately avoids the lifecycle states: a person is not a status.
 */
const AVATAR_TONES = ['#4338ca', '#c2410c', '#15803d', '#7c3aed', '#0e7490', '#be185d'] as const;

export function initialsOf(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '·';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function Avatar({
  name,
  src,
  size = 'md',
  className,
}: {
  name: string;
  src?: string | null | undefined;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const [failed, setFailed] = React.useState<string>();
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 100_000;
  }
  const tone = AVATAR_TONES[hash % AVATAR_TONES.length];

  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex overflow-hidden shrink-0 items-center justify-center rounded-full font-semibold tracking-[0.02em] !text-white',
        size === 'sm' ? 'h-6 w-6 text-[10px]' : 'h-8 w-8 text-[11.5px]',
        className,
      )}
      style={{ background: tone }}
    >
      {initialsOf(name)}
      {src && failed !== src && (
        <img
          key={src}
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full rounded-full object-cover"
          onError={() => setFailed(src)}
        />
      )}
    </span>
  );
}
