'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';

type PublicLesson = {
  id: string;
  title: string;
  summary: string;
  durationMinutes: number;
  audience: string;
  authorLabel: string;
};

export function usePublicLessons(search: string, enabled = true) {
  const query = search.trim().slice(0, 100);
  const [term, setTerm] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query), query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [query]);
  const waiting = term !== query;
  const result = useQuery({
    queryKey: ['public-lessons', term],
    queryFn: ({ signal }) =>
      apiFetch<{ lessons: PublicLesson[] }>(
        '/learning/public-lessons' + (term ? '?q=' + encodeURIComponent(term) : ''),
        { signal },
      ),
    enabled: enabled && !waiting,
    staleTime: 60_000,
    retry: false,
  });
  return { ...result, searching: waiting || result.isPending };
}
