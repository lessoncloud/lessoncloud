'use client';
/** My sources: the textbooks, 3D models, pictures and files behind the person's lessons. */
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Box, FileText } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UsedAssets, UsedLesson } from '@lessoncloud/types';
import { Notice, action } from './learning-ui';
import { bookDetail } from './lesson-references';
import { pictureUrl } from './lesson-picture';
import { RowsSkeleton } from './skeletons';
import st from './used-in-lessons.module.css';

type Tab = 'all' | 'books' | 'models' | 'pictures' | 'files';
const TABS: { id: Exclude<Tab, 'all'>; label: string }[] = [
  { id: 'books', label: 'Textbooks' },
  { id: 'models', label: '3D models' },
  { id: 'pictures', label: 'Pictures' },
  { id: 'files', label: 'Your files' },
];
const PAGE = 24;

function Lessons({ lessons }: { lessons: UsedLesson[] }) {
  return (
    <span className={st.lessons}>
      In{' '}
      {lessons.slice(0, 2).map((l, i) => (
        <span key={l.id}>
          {i > 0 && ', '}
          <Link href={`/workspace/drafts/${l.id}`}>{l.title}</Link>
        </span>
      ))}
      {lessons.length > 2 && ` and ${lessons.length - 2} more`}
    </span>
  );
}

export function UsedInLessons() {
  const [tab, setTab] = useState<Tab>('all');
  const [shown, setShown] = useState(PAGE);
  const used = useQuery({
    queryKey: ['used-assets'],
    queryFn: () => apiFetch<UsedAssets>('/learning/used-assets'),
  });
  const data = used.data;
  const items = data
    ? [
        ...data.books.map((b) => ({
          tab: 'books' as const, key: `b:${b.book.title}:${b.book.board}:${b.book.class}`, title: b.book.title,
          detail: ['Textbook', bookDetail(b.book)].filter(Boolean).join(' · '), lessons: b.lessons, image: null, icon: BookOpen,
        })),
        ...data.models.map((m) => ({
          tab: 'models' as const, key: m.reference, title: m.title,
          detail: ['3D model', m.credit].filter(Boolean).join(' · '), lessons: m.lessons, image: m.thumbnailUrl, icon: Box,
        })),
        ...data.pictures.map((p) => ({
          tab: 'pictures' as const, key: p.id, title: p.caption || p.title,
          detail: 'AI picture', lessons: p.lessons, image: pictureUrl(p.id), icon: Box,
        })),
        ...data.files.map((f) => ({
          tab: 'files' as const, key: f.id, title: f.title, detail: 'Your file', lessons: f.lessons, image: null, icon: FileText,
        })),
      ]
    : [];
  const visible = items.filter((i) => tab === 'all' || i.tab === tab);
  return (
    <section className={st.used} aria-labelledby="used-heading">
      <header>
        <h2 id="used-heading">Used in your lessons</h2>
        <p>Every textbook, 3D model, picture and file your lessons are made from.</p>
      </header>
      {used.isLoading ? (
        <RowsSkeleton label="Loading what your lessons use" count={3} />
      ) : used.isError ? (
        <Notice error>
          {used.error.message} <button type="button" className="underline" onClick={() => void used.refetch()}>Try again</button>
        </Notice>
      ) : !items.length ? (
        <p>When you create a lesson, everything it uses is listed here.</p>
      ) : (
        <>
          <div className={st.tabs} role="group" aria-label="Show">
            {[{ id: 'all' as Tab, label: 'All' }, ...TABS].map((t) => {
              const count = t.id === 'all' ? items.length : items.filter((i) => i.tab === t.id).length;
              return count ? (
                <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => { setTab(t.id); setShown(PAGE); }}>
                  {t.label} <span>{count}</span>
                </button>
              ) : null;
            })}
          </div>
          <ul className={st.grid}>
            {visible.slice(0, shown).map((item) => (
              <li key={item.key}>
                <span className={st.thumb}>
                  <item.icon size={22} aria-hidden />
                  {item.image && (
                    <img src={item.image} alt="" loading="lazy" onError={(e) => { e.currentTarget.hidden = true; }} />
                  )}
                </span>
                <div>
                  <strong>{item.title}</strong>
                  <span>{item.detail}</span>
                  <Lessons lessons={item.lessons} />
                </div>
              </li>
            ))}
          </ul>
          {visible.length > shown && (
            <button type="button" className={action} onClick={() => setShown(shown + PAGE)}>
              Show more
            </button>
          )}
        </>
      )}
    </section>
  );
}
