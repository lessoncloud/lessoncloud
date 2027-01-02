'use client';
/** My sources: the textbooks, 3D models, pictures and files behind the person's lessons. */
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Box, FileText, Globe } from 'lucide-react';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';
import { createLessonPath } from '../lib/workspace-nav';
import type { UsedAssets, UsedLesson } from '@lessoncloud/types';
import { action } from './learning-ui';
import { bookDetail, webDetail } from './lesson-references';
import { pictureUrl } from './lesson-picture';
import { RowsSkeleton } from './skeletons';
import st from './used-in-lessons.module.css';
import { ActionProblem, LoadProblem } from './ui/problem';

type Tab = 'all' | 'books' | 'pages' | 'models' | 'pictures' | 'files';
const TABS: { id: Exclude<Tab, 'all'>; label: string }[] = [
  { id: 'books', label: 'Textbooks' },
  { id: 'pages', label: 'Web pages' },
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

/** Puts a web page in the person's own material, where any lesson can use it. */
function SavePage({ url }: { url: string }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      const { results } = await apiFetch<{ results: { sourceId?: string; error?: string }[] }>('/learning/sources/links', {
        method: 'POST',
        body: { urls: [url] },
      });
      const id = results[0]?.sourceId;
      if (!id) throw new Error(results[0]?.error ?? 'This page couldn’t be saved. Try again.');
      return id;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['learning-sources'] });
      void client.invalidateQueries({ queryKey: ['material-files'] });
    },
  });
  if (save.data) return <Link href={`${createLessonPath}?sources=${save.data}`}>Saved. Use in a new lesson</Link>;
  return (
    <>
      <button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? 'Saving…' : 'Save to my material'}
      </button>
      {save.isError && <ActionProblem message={save.error.message} />}
    </>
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
          detail: ['Textbook', bookDetail(b.book)].filter(Boolean).join(' · '), lessons: b.lessons, image: null, icon: BookOpen, actions: null,
        })),
        ...data.pages.map(({ page, lessons }) => ({
          tab: 'pages' as const, key: `w:${page.url}`, title: page.title, detail: webDetail(page), lessons, image: null, icon: Globe,
          actions: (
            <>
              <a href={page.url} target="_blank" rel="noopener noreferrer">Open page</a>
              <SavePage url={page.url} />
            </>
          ),
        })),
        ...data.models.map((m) => ({
          tab: 'models' as const, key: m.reference, title: m.title,
          detail: ['3D model', m.credit].filter(Boolean).join(' · '), lessons: m.lessons, image: m.thumbnailUrl, icon: Box,
          actions: m.reference.startsWith('private:') ? <Link href={`/workspace/library/${m.reference.slice(8)}`}>Open model</Link> : null,
        })),
        ...data.pictures.map((p) => ({
          tab: 'pictures' as const, key: p.id, title: p.caption || p.title,
          detail: 'AI picture', lessons: p.lessons, image: pictureUrl(p.id), icon: Box,
          actions: <a href={pictureUrl(p.id)} target="_blank" rel="noopener noreferrer">Open picture</a>,
        })),
        ...data.files.map((f) => ({
          tab: 'files' as const, key: f.id, title: f.title, detail: 'Your file', lessons: f.lessons,
          image: f.mime.startsWith('image/') ? `${API_PUBLIC_BASE}/learning/sources/${f.id}/file` : null, icon: FileText,
          actions: <Link href={`${createLessonPath}?sources=${f.id}`}>Use in a new lesson</Link>,
        })),
      ]
    : [];
  const visible = items.filter((i) => tab === 'all' || i.tab === tab);
  return (
    <section className={st.used} aria-labelledby="used-heading">
      <header>
        <h2 id="used-heading">Used in your lessons</h2>
        <p>Every textbook, web page, 3D model, picture and file your lessons are made from. To use a picture again, open a lesson, choose a section and pick “Use a picture from my lessons”.</p>
      </header>
      {used.isLoading ? (
        <RowsSkeleton label="Loading what your lessons use" count={3} />
      ) : used.isError ? (
        <LoadProblem title="What your lessons use didn’t load" error={used.error} retry={() => void used.refetch()} pending={used.isFetching} />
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
                  {item.actions && <div className={st.actions}>{item.actions}</div>}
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
