'use client';
import { useMemo, useEffect } from 'react';
import { useSession } from './session';
import { LessonModelCache } from './lesson-model-cache';

export function useLessonModels(scope: string, current?: string, next?: string) {
  const { session } = useSession();
  const cache = useMemo(
    () => new LessonModelCache(),
    [scope, session?.user.id, session?.tenant.id],
  );
  useEffect(() => () => cache.clear(), [cache]);
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    const ahead = connection?.saveData ? undefined : next;
    if (current || ahead) void import('../components/annotation-studio-frame').catch(() => {});
    cache.warm(current, ahead);
  }, [cache, current, next]);
  return cache;
}
