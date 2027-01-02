'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { connection } from '../lib/site-connection';
import { OrbitMark } from './orbit-loader';

const WORDS = {
  offline: ['You’re offline', 'We’ll reconnect by ourselves.'],
  unreachable: ['Reconnecting to LessonCloud…', 'Keep this page open while we reconnect.'],
  back: ['You’re back online', ''],
} as const;

/** One small floating notice for the whole site while the connection is down. */
export function ConnectionNotice() {
  const queryClient = useQueryClient();
  const state = useSyncExternalStore(connection.subscribe, connection.get, () => 'ok' as const);
  useEffect(() => {
    const check = () => void connection.check();
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    const stop = connection.onRestored(() => {
      void queryClient.refetchQueries({ type: 'active', predicate: (query) => query.state.status === 'error' });
    });
    return () => {
      window.removeEventListener('online', check);
      window.removeEventListener('offline', check);
      stop();
    };
  }, [queryClient]);
  if (state === 'ok') return null;
  const [title, detail] = WORDS[state];
  return (
    <div className="lc-toast lc-connection" data-state={state}>
      <OrbitMark key={state === 'back' ? 'back' : 'down'} size={34} settled={state === 'back'} intro={false} />
      <div>
        <strong>{title}</strong>
        {detail && <span>{detail}</span>}
      </div>
    </div>
  );
}
