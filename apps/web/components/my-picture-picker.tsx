'use client';
/** The pictures already in the person's lessons, to use again in another section. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { UsedAssets } from '@lessoncloud/types';
import { apiFetch } from '../lib/api';
import { pictureUrl, type Picture } from './lesson-picture';
import { RowsSkeleton } from './skeletons';
import st from './picture-editor.module.css';
import { LoadProblem } from './ui/problem';

export function MyPicturePicker({ current, onPick }: { current?: string; onPick: (picture: Picture) => void }) {
  const [open, setOpen] = useState(false);
  const used = useQuery({
    queryKey: ['used-assets'],
    queryFn: () => apiFetch<UsedAssets>('/learning/used-assets'),
    enabled: open,
  });
  const pictures = used.data?.pictures ?? [];
  return (
    <details className={st.mine} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Use a picture from my lessons</summary>
      {used.isLoading && <RowsSkeleton label="Loading your pictures" count={2} compact />}
      {used.isError && (
        <LoadProblem compact title="Your pictures didn’t load" error={used.error} retry={() => void used.refetch()} pending={used.isFetching} />
      )}
      {used.data && !pictures.length && <p>Pictures from your saved lessons appear here.</p>}
      {pictures.length > 0 && (
        <ul>
          {pictures.map((p) => (
            <li key={p.id}>
              <button type="button" aria-pressed={p.id === current} onClick={() => onPick(p.visual)}>
                <img src={pictureUrl(p.id)} alt="" loading="lazy" />
                <span>{p.caption || p.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
