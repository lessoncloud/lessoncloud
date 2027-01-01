'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Reloads the page's data while something is being made. Stops when it is no longer shown. */
export function AutoRefresh({ seconds = 10 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
