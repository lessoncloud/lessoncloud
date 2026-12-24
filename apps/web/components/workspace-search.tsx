'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { BookOpen, CornerDownLeft, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';

export type SearchPage = {
  href: string;
  label: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number }>;
  group: string;
  keywords?: string | undefined;
};

type Result = { key: string; href: string; label: string; detail: string; icon: SearchPage['icon'] };
type Listing = { plans: { id: string; title: string }[] };

/** ⌘K search over the workspace's pages and the teacher's own lessons. */
export function WorkspaceSearch({
  open,
  pages,
  onClose,
}: {
  open: boolean;
  pages: SearchPage[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const lessons = useQuery({
    queryKey: ['lesson-plans'],
    enabled: open,
    staleTime: 30_000,
    queryFn: () => apiFetch<Listing>('/learning/lesson-plans'),
  });

  useEffect(() => {
    if (!open) return;
    setTerm('');
    setActive(0);
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const results = useMemo<Result[]>(() => {
    const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const match = (text: string) => words.every((word) => text.toLowerCase().includes(word));
    const pageResults = pages
      .filter((page) => match(`${page.label} ${page.group} ${page.keywords ?? ''}`))
      .map((page) => ({ key: page.href, href: page.href, label: page.label, detail: page.group, icon: page.icon }));
    const lessonResults = (lessons.data?.plans ?? [])
      .filter((plan) => words.length && match(plan.title))
      .slice(0, 8)
      .map((plan) => ({
        key: plan.id,
        href: `/workspace/drafts/${plan.id}`,
        label: plan.title,
        detail: 'Lesson',
        icon: BookOpen,
      }));
    const more = words.length
      ? [
          {
            key: 'all-lessons',
            href: `/workspace/lessons?q=${encodeURIComponent(term.trim())}`,
            label: `Search all lessons for “${term.trim()}”`,
            detail: 'Lessons',
            icon: Search,
          },
        ]
      : [];
    return [...pageResults, ...lessonResults, ...more];
  }, [term, pages, lessons.data]);

  useEffect(() => setActive(0), [term]);

  if (!open) return null;
  const go = (result: Result | undefined) => {
    if (!result) return;
    onClose();
    router.push(result.href);
  };

  return (
    <div className="workspace-search-backdrop" role="presentation" onClick={onClose}>
      <div
        className="workspace-search"
        role="dialog"
        aria-modal="true"
        aria-label="Search everything"
        onClick={(event) => event.stopPropagation()}
      >
        <label className="workspace-search-field">
          <Search size={17} aria-hidden />
          <input
            ref={input}
            value={term}
            placeholder="Search pages and lessons…"
            aria-label="Search pages and lessons"
            aria-controls="workspace-search-results"
            aria-activedescendant={results[active] ? `workspace-search-${active}` : undefined}
            onChange={(event) => setTerm(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') onClose();
              else if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((index) => Math.min(index + 1, results.length - 1));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((index) => Math.max(index - 1, 0));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                go(results[active]);
              }
            }}
          />
          <kbd>Esc</kbd>
        </label>
        <ul id="workspace-search-results" role="listbox" aria-label="Results">
          {results.map((result, index) => (
            <li
              key={result.key}
              id={`workspace-search-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseEnter={() => setActive(index)}
              onClick={() => go(result)}
            >
              <result.icon size={16} strokeWidth={1.6} />
              <span>{result.label}</span>
              <small>{result.detail}</small>
              {index === active && <CornerDownLeft size={13} aria-hidden />}
            </li>
          ))}
          {!results.length && <li className="workspace-search-empty">Nothing matches “{term}”.</li>}
        </ul>
      </div>
    </div>
  );
}
