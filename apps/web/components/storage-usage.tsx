'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { formatBytes } from '../lib/format';
import { useSession } from '../lib/session';
import { ActionProblem } from './ui/problem';

type Usage = { library: number; sources: number; lessons: number; incomplete: boolean };

export function StorageUsage() {
  const { session } = useSession();
  const { data, isError, refetch, isFetching } = useQuery({
    queryKey: ['storage-usage', session?.tenant.id, session?.user.id],
    enabled: !!session,
    queryFn: () => apiFetch<Usage>('/learning/storage/usage'),
    refetchOnMount: 'always',
  });
  if (!data && !isError) return <p role="status">Checking storage…</p>;
  const groups = [
    ['library', 'Models, simulations & views', '/workspace/library', '#4f46e5'],
    ['sources', 'Documents, images & text', '/workspace/sources', '#0d9488'],
    ['lessons', 'Lessons & saved versions', '/workspace/lessons', '#d97706'],
  ] as const;
  const total = data ? data.library + data.sources + data.lessons : 0;
  return (
    <div className="settings-storage">
      <header>
        <h2>Storage used</h2>
        <button type="button" disabled={isFetching} onClick={() => void refetch()}>
          {isFetching ? 'Checking…' : 'Refresh'}
        </button>
      </header>
      {isError && <ActionProblem message="We couldn’t check your storage. Try again in a moment." />}
      {data && (
        <>
          <strong>{data.incomplete ? 'At least ' : ''}{formatBytes(total)}</strong>
          <p>Your teaching materials in this workspace</p>
          <div className="storage-bar" aria-hidden>
            {groups.map(([key, , , color]) => (
              <span key={key} style={{ background: color, width: total ? data[key] / total * 100 + '%' : 0 }} />
            ))}
          </div>
          <dl>
            {groups.map(([key, title, href, color]) => (
              <div key={key}>
                <dt><span style={{ background: color }} /><Link href={href}>{title}</Link></dt>
                <dd>{formatBytes(data[key])}</dd>
              </div>
            ))}
          </dl>
          {data.incomplete && <p role="status">Some file sizes are unavailable. Refresh to check again.</p>}
        </>
      )}
    </div>
  );
}
